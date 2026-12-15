import { getPool, sql } from '../config/database';
import { AppError } from '../utils/errors';
import type { AuthUser } from '../types/express';

export interface CabangRow {
  id_cabang: number;
  kode_cabang: string;
  nama_cabang: string;
  kota: string;
  alamat: string;
  no_kontak: string | null;
  aktif: boolean;
}

export async function listCabang(onlyActive = true): Promise<CabangRow[]> {
  const pool = await getPool();
  const result = await pool.request().query(`
    SELECT id_cabang, kode_cabang, nama_cabang, kota, alamat, no_kontak, aktif
    FROM dbo.cabang
    ${onlyActive ? 'WHERE aktif = 1' : ''}
    ORDER BY id_cabang
  `);
  return result.recordset.map((row) => ({
    id_cabang: Number(row.id_cabang),
    kode_cabang: row.kode_cabang,
    nama_cabang: row.nama_cabang,
    kota: row.kota ?? 'Solo',
    alamat: row.alamat,
    no_kontak: row.no_kontak ?? null,
    aktif: Boolean(row.aktif),
  }));
}

export async function assertActiveCabang(idCabang: number): Promise<CabangRow> {
  const pool = await getPool();
  const result = await pool.request()
    .input('id', sql.Int, idCabang)
    .query(`
      SELECT id_cabang, kode_cabang, nama_cabang, kota, alamat, no_kontak, aktif
      FROM dbo.cabang
      WHERE id_cabang = @id AND aktif = 1
    `);
  const row = result.recordset[0];
  if (!row) {
    throw new AppError('ERR-VAL-06', 404, 'Cabang tidak ditemukan atau tidak aktif');
  }
  return {
    id_cabang: Number(row.id_cabang),
    kode_cabang: row.kode_cabang,
    nama_cabang: row.nama_cabang,
    kota: row.kota ?? 'Solo',
    alamat: row.alamat,
    no_kontak: row.no_kontak ?? null,
    aktif: Boolean(row.aktif),
  };
}

/**
 * Menentukan id_cabang untuk operasi Admin/Owner:
 * - Admin selalu terkunci ke cabangnya sendiri; jika mengirim id_cabang lain, ditolak 403.
 * - Owner boleh memilih id_cabang tertentu (atau fallback ke cabang 1 jika wajib satu cabang).
 */
export function resolveStaffBranchId(
  user: AuthUser,
  requestedBranchId?: number,
  fallbackBranchId = 1,
): number {
  if (user.role === 'Admin') {
    if (!user.idCabang) {
      throw new AppError('ERR-AUTH-03', 403, 'Akun Admin belum terhubung ke cabang');
    }
    if (requestedBranchId !== undefined && requestedBranchId !== user.idCabang) {
      throw new AppError('ERR-AUTH-03', 403, 'Admin hanya dapat mengakses data cabangnya sendiri');
    }
    return user.idCabang;
  }
  return requestedBranchId ?? fallbackBranchId;
}
