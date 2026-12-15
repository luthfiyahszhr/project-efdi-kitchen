import type { Request, RequestHandler } from 'express';
import bcrypt from 'bcryptjs';
import { getPool, sql, withTransaction } from '../config/database';
import { ok } from '../utils/response';
import { AppError } from '../utils/errors';
import { createSession, destroySession, setSessionCookie, clearSessionCookie } from '../services/session.service';
import { incrementOtpAttempt, requestEmailOtp, verifyAndConsumeOtp } from '../services/otp.service';
import * as logSvc from '../services/log.service';

interface UserRow {
  id_pengguna: number;
  nama_lengkap: string;
  email: string;
  role: 'Customer' | 'Admin' | 'Owner' | 'Pegawai';
  password_hash: string;
  jumlah_gagal: number;
  terkunci_sampai: Date | null;
}

async function establishSession(req: Request, res: Parameters<RequestHandler>[1], userId: number) {
  await destroySession(req.session?.id);
  const session = await createSession(userId);
  setSessionCookie(res, session.id);
  res.setHeader('X-CSRF-Token', session.csrfToken);
  return session.csrfToken;
}

export const requestRegisterOtp: RequestHandler = async (req, res, next) => {
  try {
    const normalizedEmail = String(req.body.email).trim().toLowerCase();
    const pool = await getPool();
    const exists = await pool.request()
      .input('email', sql.NVarChar(150), normalizedEmail)
      .query('SELECT TOP 1 id_pengguna FROM dbo.pengguna WHERE LOWER(email) = @email');
    if (exists.recordset[0]) {
      throw new AppError('ERR-AUTH-05', 409, 'Email sudah digunakan. Silakan login atau gunakan email lain.');
    }

    const meta = await requestEmailOtp(normalizedEmail, 'REGISTER');
    res.setHeader('Cache-Control', 'no-store');
    return ok(res, {
      sent: true,
      email: normalizedEmail,
      expires_in_seconds: meta.expiresInSeconds,
      cooldown_seconds: meta.cooldownSeconds,
    });
  } catch (error) {
    next(error);
  }
};

export const register: RequestHandler = async (req, res, next) => {
  try {
    const {
      nama_lengkap,
      email,
      no_kontak,
      password,
      konfirmasi_password,
      otp_code,
      asal = 'KATALOG',
    } = req.body;

    if (password !== konfirmasi_password) {
      throw new AppError('ERR-AUTH-06', 422, 'Konfirmasi password tidak cocok.');
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const normalizedEmail = String(email).trim().toLowerCase();
    const normalizedPhone = String(no_kontak).trim();

    const regResult = await withTransaction(async (trx) => {
      const exists = await new sql.Request(trx)
        .input('email', sql.NVarChar(150), normalizedEmail)
        .query('SELECT TOP 1 id_pengguna FROM dbo.pengguna WHERE LOWER(email) = @email');
      if (exists.recordset[0]) {
        throw new AppError('ERR-AUTH-05', 409, 'Email sudah digunakan. Silakan login atau gunakan email lain.');
      }

      const otpCheck = await verifyAndConsumeOtp(trx, normalizedEmail, 'REGISTER', String(otp_code));
      if ('otpId' in otpCheck) {
        return {
          user: null as null,
          failedOtp: { otpId: otpCheck.otpId, remaining: otpCheck.remaining },
        };
      }

      const inserted = await new sql.Request(trx)
        .input('nama', sql.NVarChar(100), nama_lengkap.trim())
        .input('email', sql.NVarChar(150), normalizedEmail)
        .input('noKontak', sql.NVarChar(20), normalizedPhone)
        .input('passwordHash', sql.NVarChar(255), passwordHash)
        .query(`
          DECLARE @created TABLE (id_pengguna INT, role NVARCHAR(20));
          INSERT INTO dbo.pengguna (nama_lengkap, email, no_kontak, password_hash, role)
          OUTPUT INSERTED.id_pengguna, INSERTED.role INTO @created
          VALUES (@nama, @email, @noKontak, @passwordHash, 'Customer');
          INSERT INTO dbo.customer (id_pengguna)
          SELECT id_pengguna FROM @created;
          SELECT * FROM @created;
        `);
      const created = inserted.recordset[0] as { id_pengguna: number; role: 'Customer' };
      return { user: created, failedOtp: null as null };
    }, { actorId: null, ip: req.ip });

    if (regResult.failedOtp) {
      await incrementOtpAttempt(regResult.failedOtp.otpId);
      throw new AppError(
        'ERR-VAL-06',
        422,
        regResult.failedOtp.remaining > 0
          ? `Kode OTP tidak sesuai. Sisa percobaan: ${regResult.failedOtp.remaining} kali.`
          : 'Terlalu banyak percobaan OTP salah. Silakan minta kode OTP baru.'
      );
    }

    const user = regResult.user!;
    await establishSession(req, res, user.id_pengguna);
    res.setHeader('Cache-Control', 'no-store');
    return ok(res, {
      id_pengguna: user.id_pengguna,
      role: user.role,
      redirect: asal === 'PESAN' ? '/pesan' : '/paket',
    }, 201);
  } catch (error) {
    next(error);
  }
};

export const requestForgotPasswordOtp: RequestHandler = async (req, res, next) => {
  try {
    const normalizedEmail = String(req.body.email).trim().toLowerCase();
    const pool = await getPool();
    const found = await pool.request()
      .input('email', sql.NVarChar(150), normalizedEmail)
      .query(`
        SELECT TOP 1 id_pengguna
        FROM dbo.pengguna
        WHERE LOWER(email) = @email AND aktif = 1 AND role = N'Customer'
      `);

    if (!found.recordset[0]) {
      throw new AppError(
        'ERR-CUST-01',
        404,
        'Akun pelanggan dengan Gmail tersebut tidak ditemukan atau tidak aktif.'
      );
    }

    const meta = await requestEmailOtp(normalizedEmail, 'RESET_PASSWORD');
    res.setHeader('Cache-Control', 'no-store');
    return ok(res, {
      sent: true,
      email: normalizedEmail,
      expires_in_seconds: meta.expiresInSeconds,
      cooldown_seconds: meta.cooldownSeconds,
    });
  } catch (error) {
    next(error);
  }
};

export const resetForgotPassword: RequestHandler = async (req, res, next) => {
  try {
    const { email, otp_code, password, konfirmasi_password } = req.body;
    if (password !== konfirmasi_password) {
      throw new AppError('ERR-AUTH-06', 422, 'Konfirmasi password tidak cocok.');
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const passwordHash = await bcrypt.hash(password, 12);

    const resetResult = await withTransaction(async (trx) => {
      const found = await new sql.Request(trx)
        .input('email', sql.NVarChar(150), normalizedEmail)
        .query(`
          SELECT TOP 1 id_pengguna
          FROM dbo.pengguna WITH (UPDLOCK, ROWLOCK)
          WHERE LOWER(email) = @email AND aktif = 1 AND role = N'Customer'
        `);
      const userRow = found.recordset[0] as { id_pengguna: number } | undefined;
      if (!userRow) {
        throw new AppError(
          'ERR-CUST-01',
          404,
          'Akun pelanggan dengan Gmail tersebut tidak ditemukan atau tidak aktif.'
        );
      }

      const otpCheck = await verifyAndConsumeOtp(trx, normalizedEmail, 'RESET_PASSWORD', String(otp_code));
      if ('otpId' in otpCheck) {
        return {
          ok: false as const,
          failedOtp: { otpId: otpCheck.otpId, remaining: otpCheck.remaining },
        };
      }

      await new sql.Request(trx)
        .input('id', sql.Int, userRow.id_pengguna)
        .input('hash', sql.NVarChar(255), passwordHash)
        .query(`
          UPDATE dbo.pengguna
          SET password_hash = @hash,
              jumlah_gagal = 0,
              terkunci_sampai = NULL
          WHERE id_pengguna = @id;

          UPDATE dbo.ApiSession
          SET expires_at = SYSUTCDATETIME()
          WHERE id_pengguna = @id AND expires_at > SYSUTCDATETIME();
        `);

      await logSvc.log({
        transaction: trx,
        actorId: userRow.id_pengguna,
        aksi: 'RESET_PASSWORD_MANDIRI',
        entitas: 'Pengguna',
        entitasId: userRow.id_pengguna,
        ip: req.ip,
      });

      return { ok: true as const };
    }, { actorId: null, ip: req.ip });

    if (!resetResult.ok) {
      await incrementOtpAttempt(resetResult.failedOtp.otpId);
      throw new AppError(
        'ERR-VAL-06',
        422,
        resetResult.failedOtp.remaining > 0
          ? `Kode OTP tidak sesuai. Sisa percobaan: ${resetResult.failedOtp.remaining} kali.`
          : 'Terlalu banyak percobaan OTP salah. Silakan minta kode OTP baru.'
      );
    }

    res.setHeader('Cache-Control', 'no-store');
    return ok(res, { reset: true });
  } catch (error) {
    next(error);
  }
};

export const login: RequestHandler = async (req, res, next) => {
  try {
    const rawIdentity = req.body.kredensial ?? req.body.email;
    const identity = String(rawIdentity).trim().toLowerCase();
    const authResult = await withTransaction(async (trx) => {
      const result = await new sql.Request(trx)
        .input('identity', sql.NVarChar(150), identity)
        .query(`
          SELECT TOP 1 id_pengguna, nama_lengkap, email, role, password_hash, jumlah_gagal, terkunci_sampai
          FROM dbo.pengguna WITH (UPDLOCK, ROWLOCK)
          WHERE aktif = 1 AND LOWER(email) = @identity
        `);
      const matchedUser = result.recordset[0] as UserRow | undefined;

      if (matchedUser?.terkunci_sampai && new Date(matchedUser.terkunci_sampai).getTime() > Date.now()) {
        throw new AppError('ERR-LOCK-01', 403);
      }

      const passwordMatches = matchedUser
        ? await bcrypt.compare(req.body.password, matchedUser.password_hash)
        : false;
      if (!matchedUser || !passwordMatches) {
        let locked = false;
        if (matchedUser) {
          const failure = await new sql.Request(trx)
            .input('id', sql.Int, matchedUser.id_pengguna)
            .query(`
            DECLARE @failures TABLE (jumlah_gagal INT);
            UPDATE dbo.pengguna
            SET jumlah_gagal = CASE WHEN terkunci_sampai IS NOT NULL AND terkunci_sampai <= SYSUTCDATETIME()
                                    THEN 1 ELSE jumlah_gagal + 1 END,
                terkunci_sampai = CASE
                  WHEN (CASE WHEN terkunci_sampai IS NOT NULL AND terkunci_sampai <= SYSUTCDATETIME()
                             THEN 1 ELSE jumlah_gagal + 1 END) >= 5
                  THEN DATEADD(MINUTE, 15, SYSUTCDATETIME())
                  ELSE NULL
                END
            OUTPUT INSERTED.jumlah_gagal INTO @failures
            WHERE id_pengguna = @id;
            SELECT jumlah_gagal FROM @failures;
          `);
          locked = Number(failure.recordset[0]?.jumlah_gagal) >= 5;
        }
        await logSvc.log({
          transaction: trx,
          actorId: matchedUser?.id_pengguna ?? null,
          aksi: 'LOGIN_FAILED',
          entitas: 'Pengguna',
          entitasId: matchedUser?.id_pengguna ?? null,
          ip: req.ip,
        });
        return { user: null, locked };
      }

      await new sql.Request(trx)
        .input('id', sql.Int, matchedUser.id_pengguna)
        .query(`
          UPDATE dbo.pengguna
          SET jumlah_gagal = 0, terkunci_sampai = NULL, terakhir_login = SYSUTCDATETIME()
          WHERE id_pengguna = @id
        `);
      await logSvc.log({
        transaction: trx,
        actorId: matchedUser.id_pengguna,
        aksi: 'LOGIN_SUCCESS',
        entitas: 'Pengguna',
        entitasId: matchedUser.id_pengguna,
        ip: req.ip,
      });
      return { user: matchedUser, locked: false };
    }, { actorId: null, ip: req.ip });

    if (authResult.locked) throw new AppError('ERR-LOCK-01', 403);
    const user = authResult.user;
    if (!user) {
      throw new AppError('ERR-AUTH-02', 401, 'Email atau password tidak valid');
    }

    const csrfToken = await establishSession(req, res, user.id_pengguna);
    return ok(res, {
      role: user.role,
      redirect: user.role === 'Admin' || user.role === 'Owner' ? '/admin' : '/paket',
      csrf_token: csrfToken,
    });
  } catch (error) {
    next(error);
  }
};

export const logout: RequestHandler = async (req, res, next) => {
  try {
    await destroySession(req.session?.id);
    clearSessionCookie(res);
    await logSvc.log({
      actorId: req.user!.id,
      aksi: 'LOGOUT',
      entitas: 'Pengguna',
      entitasId: req.user!.id,
      ip: req.ip,
    });
    return ok(res, { logout: true });
  } catch (error) {
    next(error);
  }
};

export const me: RequestHandler = async (req, res, next) => {
  try {
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, req.user!.id)
      .query(`
        SELECT p.id_pengguna, p.nama_lengkap, p.email, p.no_kontak, p.role, p.id_cabang, c.nama_cabang, p.aktif
        FROM dbo.pengguna p
        LEFT JOIN dbo.cabang c ON c.id_cabang = p.id_cabang
        WHERE p.id_pengguna = @id AND p.aktif = 1
      `);
    const user = result.recordset[0];
    if (!user) throw new AppError('ERR-AUTH-04', 401);
    return ok(res, {
      id_pengguna: user.id_pengguna,
      nama_lengkap: user.nama_lengkap,
      email: user.email,
      no_kontak: user.no_kontak ?? '',
      role: user.role,
      id_cabang: user.id_cabang ?? null,
      nama_cabang: user.nama_cabang ?? null,
      aktif: user.aktif,
    });
  } catch (error) {
    next(error);
  }
};
