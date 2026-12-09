import { createHash, randomInt, timingSafeEqual } from 'crypto';
import { getPool, sql } from '../config/database';
import { AppError } from '../utils/errors';
import { sendOtpEmail, type OtpEmailPurpose } from './email.service';

export const OTP_EXPIRY_MINUTES = 10;
export const OTP_COOLDOWN_SECONDS = 60;
export const OTP_MAX_ATTEMPTS = 5;

function hashOtp(email: string, purpose: OtpEmailPurpose, code: string): Buffer {
  return createHash('sha256')
    .update(`${email.trim().toLowerCase()}:${purpose}:${code.trim()}`, 'utf8')
    .digest();
}

export async function requestEmailOtp(
  rawEmail: string,
  purpose: OtpEmailPurpose
): Promise<{ expiresInSeconds: number; cooldownSeconds: number }> {
  const email = rawEmail.trim().toLowerCase();
  const pool = await getPool();

  const recent = await pool.request()
    .input('email', sql.NVarChar(150), email)
    .input('tujuan', sql.NVarChar(30), purpose)
    .query(`
      SELECT TOP 1
        DATEDIFF(SECOND, dibuat_pada, SYSUTCDATETIME()) AS elapsed_seconds
      FROM dbo.email_otp
      WHERE email = @email AND tujuan = @tujuan AND dipakai_pada IS NULL
      ORDER BY dibuat_pada DESC, id_otp DESC
    `);

  const elapsed = recent.recordset[0]?.elapsed_seconds;
  if (typeof elapsed === 'number' && elapsed >= 0 && elapsed < OTP_COOLDOWN_SECONDS) {
    const waitSeconds = OTP_COOLDOWN_SECONDS - elapsed;
    throw new AppError(
      'ERR-RATE-01',
      429,
      `Tunggu ${waitSeconds} detik sebelum meminta kode OTP baru.`
    );
  }

  const code = String(randomInt(100000, 1000000));
  const otpHash = hashOtp(email, purpose, code);

  await pool.request()
    .input('email', sql.NVarChar(150), email)
    .input('tujuan', sql.NVarChar(30), purpose)
    .query(`
      UPDATE dbo.email_otp
      SET dipakai_pada = SYSUTCDATETIME()
      WHERE email = @email AND tujuan = @tujuan AND dipakai_pada IS NULL
    `);

  const inserted = await pool.request()
    .input('email', sql.NVarChar(150), email)
    .input('tujuan', sql.NVarChar(30), purpose)
    .input('otpHash', sql.VarBinary(32), otpHash)
    .query(`
      INSERT INTO dbo.email_otp (email, tujuan, otp_hash, kedaluwarsa_pada)
      OUTPUT INSERTED.id_otp
      VALUES (@email, @tujuan, @otpHash, DATEADD(MINUTE, ${OTP_EXPIRY_MINUTES}, SYSUTCDATETIME()))
    `);

  const otpId = inserted.recordset[0]?.id_otp as number | undefined;

  try {
    await sendOtpEmail(email, code, purpose, OTP_EXPIRY_MINUTES);
  } catch (error) {
    if (otpId) {
      await pool.request()
        .input('id', sql.Int, otpId)
        .query('UPDATE dbo.email_otp SET dipakai_pada = SYSUTCDATETIME() WHERE id_otp = @id')
        .catch(() => {});
    }
    throw error;
  }

  return {
    expiresInSeconds: OTP_EXPIRY_MINUTES * 60,
    cooldownSeconds: OTP_COOLDOWN_SECONDS,
  };
}

export async function incrementOtpAttempt(idOtp: number): Promise<void> {
  const pool = await getPool();
  await pool.request()
    .input('id', sql.Int, idOtp)
    .query('UPDATE dbo.email_otp SET jumlah_coba = jumlah_coba + 1 WHERE id_otp = @id');
}

export type VerifyOtpResult =
  | { ok: true }
  | { ok: false; otpId: number; remaining: number };

export async function verifyAndConsumeOtp(
  trx: sql.Transaction,
  rawEmail: string,
  purpose: OtpEmailPurpose,
  rawCode: string
): Promise<VerifyOtpResult> {
  const email = rawEmail.trim().toLowerCase();
  const code = rawCode.trim();

  const result = await new sql.Request(trx)
    .input('email', sql.NVarChar(150), email)
    .input('tujuan', sql.NVarChar(30), purpose)
    .query(`
      SELECT TOP 1
        id_otp,
        otp_hash,
        jumlah_coba,
        CASE WHEN kedaluwarsa_pada <= SYSUTCDATETIME() THEN 1 ELSE 0 END AS sudah_kedaluwarsa
      FROM dbo.email_otp WITH (UPDLOCK, ROWLOCK)
      WHERE email = @email AND tujuan = @tujuan AND dipakai_pada IS NULL
      ORDER BY dibuat_pada DESC, id_otp DESC
    `);

  const row = result.recordset[0] as
    | { id_otp: number; otp_hash: Buffer; jumlah_coba: number; sudah_kedaluwarsa: number }
    | undefined;

  if (!row || row.sudah_kedaluwarsa === 1) {
    throw new AppError(
      'ERR-VAL-06',
      422,
      'Kode OTP tidak ditemukan atau sudah kedaluwarsa. Silakan minta kode baru.'
    );
  }

  if (row.jumlah_coba >= OTP_MAX_ATTEMPTS) {
    throw new AppError(
      'ERR-VAL-06',
      422,
      'Terlalu banyak percobaan OTP salah. Silakan minta kode OTP baru.'
    );
  }

  const candidateHash = hashOtp(email, purpose, code);
  const storedHash = Buffer.from(row.otp_hash);
  const matches =
    candidateHash.length === storedHash.length &&
    timingSafeEqual(candidateHash, storedHash);

  if (!matches) {
    const remaining = Math.max(0, OTP_MAX_ATTEMPTS - (row.jumlah_coba + 1));
    return { ok: false, otpId: row.id_otp, remaining };
  }

  await new sql.Request(trx)
    .input('id', sql.Int, row.id_otp)
    .query('UPDATE dbo.email_otp SET dipakai_pada = SYSUTCDATETIME() WHERE id_otp = @id');

  return { ok: true };
}
