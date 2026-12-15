import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { getPool, sql, withTransaction } from '../config/database';
import { AppError } from '../utils/errors';
import { dayjs, nowWIB, toWIB } from '../utils/datetime';
import type { AuthUser } from '../types/express';
import * as cabangSvc from './cabang.service';

export type JabatanPegawai = 'Admin' | 'Koki' | 'Quality Control' | 'Kurir' | 'Owner';

export const JABATAN_GAJI_STANDAR: Record<JabatanPegawai, number> = {
  Admin: 4500000,
  Koki: 3800000,
  'Quality Control': 3200000,
  Kurir: 2800000,
  Owner: 0,
};

export interface CreatePegawaiInput {
  kode_pegawai: string;
  nama_lengkap: string;
  email: string;
  no_kontak?: string | null;
  jabatan: Exclude<JabatanPegawai, 'Owner'>;
  id_cabang: number;
  gaji_pokok?: number;
  tanggal_masuk: string;
  no_rekening?: string | null;
}

export interface UpdatePegawaiInput {
  nama_lengkap: string;
  no_kontak?: string | null;
  jabatan: JabatanPegawai;
  id_cabang: number | null;
  gaji_pokok: number;
  tanggal_masuk: string;
  no_rekening?: string | null;
  aktif: boolean;
}

export interface CreatePenggajianInput {
  id_pegawai: number;
  periode: string; // YYYY-MM
  gaji_pokok?: number;
  tunjangan?: number;
  potongan?: number;
  metode_bayar: 'TRANSFER' | 'TUNAI';
  catatan?: string | null;
}

export async function listPegawai(user: AuthUser, filter?: { id_cabang?: number }) {
  const pool = await getPool();
  const branchFilter = user.role === 'Admin'
    ? cabangSvc.resolveStaffBranchId(user, filter?.id_cabang)
    : filter?.id_cabang;

  const request = pool.request();
  const conditions = [`p.role IN ('Owner', 'Admin', 'Pegawai')`];
  if (branchFilter !== undefined) {
    request.input('idCabang', sql.Int, branchFilter);
    conditions.push('p.id_cabang = @idCabang');
  }

  const result = await request.query(`
    SELECT p.id_pengguna, pg.kode_pegawai, p.nama_lengkap, p.email, p.no_kontak,
           p.role, p.id_cabang, c.nama_cabang, pg.jabatan, pg.gaji_pokok,
           pg.tanggal_masuk, pg.no_rekening, p.aktif, p.dibuat_pada
    FROM dbo.pengguna p
    JOIN dbo.pegawai pg ON pg.id_pengguna = p.id_pengguna
    LEFT JOIN dbo.cabang c ON c.id_cabang = p.id_cabang
    WHERE ${conditions.join(' AND ')}
    ORDER BY p.aktif DESC, p.id_cabang, pg.jabatan, p.nama_lengkap
  `);

  return result.recordset.map((row) => ({
    id_pengguna: Number(row.id_pengguna),
    kode_pegawai: row.kode_pegawai,
    nama_lengkap: row.nama_lengkap,
    email: row.email,
    no_kontak: row.no_kontak ?? null,
    role: row.role,
    id_cabang: row.id_cabang ?? null,
    nama_cabang: row.nama_cabang ?? null,
    jabatan: row.jabatan,
    gaji_pokok: Number(row.gaji_pokok),
    tanggal_masuk: dayjs.utc(row.tanggal_masuk).format('YYYY-MM-DD'),
    no_rekening: row.no_rekening ?? null,
    aktif: Boolean(row.aktif),
    dibuat_pada: toWIB(row.dibuat_pada),
  }));
}

export async function createPegawai(
  input: CreatePegawaiInput,
  ctx: { actorId?: number | null; ip?: string | null },
) {
  await cabangSvc.assertActiveCabang(input.id_cabang);
  const emailNorm = input.email.trim().toLowerCase();
  const kodeNorm = input.kode_pegawai.trim().toUpperCase();
  const roleTarget = input.jabatan === 'Admin' ? 'Admin' : 'Pegawai';
  const gajiPokok = input.gaji_pokok ?? JABATAN_GAJI_STANDAR[input.jabatan];
  const placeholderPass = await bcrypt.hash(`Efdi${crypto.randomBytes(12).toString('base64url')}9`, 10);

  return withTransaction(async (trx) => {
    const dupEmail = await new sql.Request(trx)
      .input('email', sql.NVarChar(150), emailNorm)
      .query(`SELECT TOP 1 id_pengguna FROM dbo.pengguna WHERE LOWER(email) = @email`);
    if (dupEmail.recordset[0]) {
      throw new AppError('ERR-AUTH-05', 409, 'Email sudah terdaftar di sistem');
    }

    const dupKode = await new sql.Request(trx)
      .input('kode', sql.NVarChar(20), kodeNorm)
      .query(`SELECT TOP 1 id_pengguna FROM dbo.pegawai WHERE UPPER(kode_pegawai) = @kode`);
    if (dupKode.recordset[0]) {
      throw new AppError('ERR-VAL-06', 409, 'Kode pegawai sudah digunakan');
    }

    if (roleTarget === 'Admin') {
      const existingAdmin = await new sql.Request(trx)
        .input('idCabang', sql.Int, input.id_cabang)
        .query(`SELECT TOP 1 id_pengguna FROM dbo.pengguna WHERE role = 'Admin' AND id_cabang = @idCabang AND aktif = 1`);
      if (existingAdmin.recordset[0]) {
        throw new AppError('ERR-VAL-06', 409, 'Cabang ini sudah memiliki Admin aktif (maksimal 1 Admin aktif per cabang)');
      }
    }

    const insertedUser = await new sql.Request(trx)
      .input('nama', sql.NVarChar(100), input.nama_lengkap.trim())
      .input('email', sql.NVarChar(150), emailNorm)
      .input('kontak', sql.NVarChar(20), input.no_kontak?.trim() || null)
      .input('hash', sql.NVarChar(255), placeholderPass)
      .input('role', sql.NVarChar(20), roleTarget)
      .input('idCabang', sql.Int, input.id_cabang)
      .query(`
        DECLARE @out TABLE (id_pengguna INT);
        INSERT INTO dbo.pengguna (nama_lengkap, email, no_kontak, password_hash, role, id_cabang, aktif)
        OUTPUT INSERTED.id_pengguna INTO @out
        VALUES (@nama, @email, @kontak, @hash, @role, @idCabang, 1);
        SELECT id_pengguna FROM @out;
      `);
    const idPengguna = Number(insertedUser.recordset[0].id_pengguna);

    await new sql.Request(trx)
      .input('id', sql.Int, idPengguna)
      .input('kode', sql.NVarChar(20), kodeNorm)
      .input('jabatan', sql.NVarChar(50), input.jabatan)
      .input('gaji', sql.Decimal(14, 2), gajiPokok)
      .input('tgl', sql.NVarChar(10), input.tanggal_masuk)
      .input('rek', sql.NVarChar(50), input.no_rekening?.trim() || null)
      .query(`
        INSERT INTO dbo.pegawai (id_pengguna, kode_pegawai, jabatan, gaji_pokok, tanggal_masuk, no_rekening)
        VALUES (@id, @kode, @jabatan, @gaji, CAST(@tgl AS DATE), @rek)
      `);

    return { id_pengguna: idPengguna, kode_pegawai: kodeNorm };
  }, { actorId: ctx.actorId, ip: ctx.ip ?? null });
}

export async function updatePegawai(
  idPengguna: number,
  input: UpdatePegawaiInput,
  ctx: { actorId?: number | null; ip?: string | null },
) {
  return withTransaction(async (trx) => {
    const existing = await new sql.Request(trx)
      .input('id', sql.Int, idPengguna)
      .query(`
        SELECT p.id_pengguna, p.role
        FROM dbo.pengguna p WITH (UPDLOCK, ROWLOCK)
        JOIN dbo.pegawai pg ON pg.id_pengguna = p.id_pengguna
        WHERE p.id_pengguna = @id
      `);
    const row = existing.recordset[0];
    if (!row) throw new AppError('ERR-VAL-06', 404, 'Data pegawai tidak ditemukan');

    const isOwnerAccount = row.role === 'Owner';
    const nextRole = isOwnerAccount ? 'Owner' : (input.jabatan === 'Admin' ? 'Admin' : 'Pegawai');
    const nextBranch = isOwnerAccount ? null : input.id_cabang;
    if (!isOwnerAccount && !nextBranch) {
      throw new AppError('ERR-VAL-06', 422, 'Pegawai cabang wajib terikat ke cabang');
    }

    if (nextRole === 'Admin' && input.aktif && nextBranch) {
      const otherAdmin = await new sql.Request(trx)
        .input('id', sql.Int, idPengguna)
        .input('idCabang', sql.Int, nextBranch)
        .query(`
          SELECT TOP 1 id_pengguna FROM dbo.pengguna
          WHERE role = 'Admin' AND id_cabang = @idCabang AND aktif = 1 AND id_pengguna <> @id
        `);
      if (otherAdmin.recordset[0]) {
        throw new AppError('ERR-VAL-06', 409, 'Cabang ini sudah memiliki Admin aktif lain');
      }
    }

    await new sql.Request(trx)
      .input('id', sql.Int, idPengguna)
      .input('nama', sql.NVarChar(100), input.nama_lengkap.trim())
      .input('kontak', sql.NVarChar(20), input.no_kontak?.trim() || null)
      .input('role', sql.NVarChar(20), nextRole)
      .input('idCabang', sql.Int, nextBranch)
      .input('aktif', sql.Bit, input.aktif)
      .query(`
        UPDATE dbo.pengguna
        SET nama_lengkap = @nama,
            no_kontak = @kontak,
            role = @role,
            id_cabang = @idCabang,
            aktif = @aktif
        WHERE id_pengguna = @id
      `);

    await new sql.Request(trx)
      .input('id', sql.Int, idPengguna)
      .input('jabatan', sql.NVarChar(50), isOwnerAccount ? 'Owner' : input.jabatan)
      .input('gaji', sql.Decimal(14, 2), input.gaji_pokok)
      .input('tgl', sql.NVarChar(10), input.tanggal_masuk)
      .input('rek', sql.NVarChar(50), input.no_rekening?.trim() || null)
      .query(`
        UPDATE dbo.pegawai
        SET jabatan = @jabatan,
            gaji_pokok = @gaji,
            tanggal_masuk = CAST(@tgl AS DATE),
            no_rekening = @rek
        WHERE id_pengguna = @id
      `);

    return { id_pengguna: idPengguna };
  }, { actorId: ctx.actorId, ip: ctx.ip ?? null });
}

export async function listPenggajian(
  user: AuthUser,
  filter?: { id_cabang?: number; periode?: string; status?: 'BELUM_DIBAYAR' | 'DIBAYAR' },
) {
  const pool = await getPool();
  const branchFilter = user.role === 'Admin'
    ? cabangSvc.resolveStaffBranchId(user, filter?.id_cabang)
    : filter?.id_cabang;

  const request = pool.request();
  const conditions: string[] = [];
  if (branchFilter !== undefined) {
    request.input('idCabang', sql.Int, branchFilter);
    conditions.push('g.id_cabang = @idCabang');
  }
  if (filter?.periode) {
    request.input('periode', sql.Char(7), filter.periode);
    conditions.push('g.periode = @periode');
  }
  if (filter?.status) {
    request.input('status', sql.NVarChar(20), filter.status);
    conditions.push('g.status = @status');
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const result = await request.query(`
    SELECT g.id_penggajian, g.nomor_slip, g.id_pegawai, pg.kode_pegawai,
           p.nama_lengkap AS nama_pegawai, pg.jabatan,
           g.id_cabang, c.nama_cabang, g.periode,
           g.gaji_pokok, g.tunjangan, g.potongan, g.total_gaji,
           g.metode_bayar, g.status, g.catatan,
           u.nama_lengkap AS nama_pencatat, g.dibayar_pada, g.dibuat_pada
    FROM dbo.penggajian g
    JOIN dbo.pegawai pg ON pg.id_pengguna = g.id_pegawai
    JOIN dbo.pengguna p ON p.id_pengguna = pg.id_pengguna
    JOIN dbo.pengguna u ON u.id_pengguna = g.dicatat_oleh
    LEFT JOIN dbo.cabang c ON c.id_cabang = g.id_cabang
    ${where}
    ORDER BY g.periode DESC, g.id_penggajian DESC
  `);

  return result.recordset.map((row) => ({
    id_penggajian: Number(row.id_penggajian),
    nomor_slip: row.nomor_slip,
    id_pegawai: Number(row.id_pegawai),
    kode_pegawai: row.kode_pegawai,
    nama_pegawai: row.nama_pegawai,
    jabatan: row.jabatan,
    id_cabang: row.id_cabang ?? null,
    nama_cabang: row.nama_cabang ?? 'Pusat / Global',
    periode: row.periode,
    gaji_pokok: Number(row.gaji_pokok),
    tunjangan: Number(row.tunjangan),
    potongan: Number(row.potongan),
    total_gaji: Number(row.total_gaji),
    metode_bayar: row.metode_bayar,
    status: row.status,
    catatan: row.catatan ?? '',
    nama_pencatat: row.nama_pencatat,
    dibayar_pada: row.dibayar_pada ? toWIB(row.dibayar_pada) : null,
    dibuat_pada: toWIB(row.dibuat_pada),
  }));
}

async function generateNomorSlip(trx: sql.Transaction, periode: string): Promise<string> {
  const ym = periode.replace('-', '');
  const r = await new sql.Request(trx)
    .input('pola', sql.NVarChar(40), `GAJI-${ym}-[0-9][0-9][0-9][0-9]`)
    .query(`
      SELECT ISNULL(MAX(CAST(RIGHT(nomor_slip, 4) AS INT)), 0) AS terakhir
      FROM dbo.penggajian WITH (UPDLOCK, HOLDLOCK)
      WHERE nomor_slip LIKE @pola
    `);
  const seq = Number(r.recordset[0].terakhir) + 1;
  return `GAJI-${ym}-${String(seq).padStart(4, '0')}`;
}

export async function createPenggajian(
  user: AuthUser,
  input: CreatePenggajianInput,
  ip?: string | null,
) {
  return withTransaction(async (trx) => {
    const empRes = await new sql.Request(trx)
      .input('id', sql.Int, input.id_pegawai)
      .query(`
        SELECT p.id_pengguna, p.id_cabang, p.aktif, pg.gaji_pokok, pg.jabatan
        FROM dbo.pengguna p
        JOIN dbo.pegawai pg ON pg.id_pengguna = p.id_pengguna
        WHERE p.id_pengguna = @id
      `);
    const emp = empRes.recordset[0];
    if (!emp || !emp.aktif) {
      throw new AppError('ERR-VAL-06', 404, 'Pegawai tidak ditemukan atau tidak aktif');
    }

    const dup = await new sql.Request(trx)
      .input('id', sql.Int, input.id_pegawai)
      .input('periode', sql.Char(7), input.periode)
      .query(`SELECT TOP 1 id_penggajian FROM dbo.penggajian WHERE id_pegawai = @id AND periode = @periode`);
    if (dup.recordset[0]) {
      throw new AppError('ERR-VAL-06', 409, `Slip gaji periode ${input.periode} untuk pegawai ini sudah dibuat`);
    }

    const gajiPokok = input.gaji_pokok ?? Number(emp.gaji_pokok);
    const tunjangan = input.tunjangan ?? 0;
    const potongan = input.potongan ?? 0;
    const totalGaji = Math.max(0, Math.round((gajiPokok + tunjangan - potongan) * 100) / 100);
    const nomorSlip = await generateNomorSlip(trx, input.periode);

    const inserted = await new sql.Request(trx)
      .input('nomor', sql.NVarChar(25), nomorSlip)
      .input('idPegawai', sql.Int, input.id_pegawai)
      .input('idCabang', sql.Int, emp.id_cabang ?? null)
      .input('periode', sql.Char(7), input.periode)
      .input('pokok', sql.Decimal(14, 2), gajiPokok)
      .input('tunjangan', sql.Decimal(14, 2), tunjangan)
      .input('potongan', sql.Decimal(14, 2), potongan)
      .input('total', sql.Decimal(14, 2), totalGaji)
      .input('metode', sql.NVarChar(15), input.metode_bayar)
      .input('catatan', sql.NVarChar(255), input.catatan?.trim() || null)
      .input('user', sql.Int, user.id)
      .query(`
        DECLARE @out TABLE (id_penggajian INT);
        INSERT INTO dbo.penggajian (
          nomor_slip, id_pegawai, id_cabang, periode,
          gaji_pokok, tunjangan, potongan, total_gaji,
          metode_bayar, status, catatan, dicatat_oleh
        )
        OUTPUT INSERTED.id_penggajian INTO @out
        VALUES (
          @nomor, @idPegawai, @idCabang, @periode,
          @pokok, @tunjangan, @potongan, @total,
          @metode, 'BELUM_DIBAYAR', @catatan, @user
        );
        SELECT id_penggajian FROM @out;
      `);

    return {
      id_penggajian: Number(inserted.recordset[0].id_penggajian),
      nomor_slip: nomorSlip,
      total_gaji: totalGaji.toFixed(2),
    };
  }, { actorId: user.id, ip: ip ?? null });
}

export async function markPenggajianPaid(
  user: AuthUser,
  idPenggajian: number,
  metodeBayar?: 'TRANSFER' | 'TUNAI',
  ip?: string | null,
) {
  return withTransaction(async (trx) => {
    const existing = await new sql.Request(trx)
      .input('id', sql.Int, idPenggajian)
      .query(`SELECT id_penggajian, status, metode_bayar FROM dbo.penggajian WITH (UPDLOCK, ROWLOCK) WHERE id_penggajian = @id`);
    const row = existing.recordset[0];
    if (!row) throw new AppError('ERR-VAL-06', 404, 'Data penggajian tidak ditemukan');
    if (row.status === 'DIBAYAR') {
      throw new AppError('ERR-VAL-06', 409, 'Slip gaji ini sudah ditandai dibayar');
    }

    await new sql.Request(trx)
      .input('id', sql.Int, idPenggajian)
      .input('metode', sql.NVarChar(15), metodeBayar ?? row.metode_bayar)
      .query(`
        UPDATE dbo.penggajian
        SET status = 'DIBAYAR',
            metode_bayar = @metode,
            dibayar_pada = SYSUTCDATETIME()
        WHERE id_penggajian = @id
      `);

    return { id_penggajian: idPenggajian, status: 'DIBAYAR', waktu: nowWIB().format() };
  }, { actorId: user.id, ip: ip ?? null });
}
