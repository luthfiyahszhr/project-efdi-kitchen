import { getPool, queryWithContext, sql } from '../config/database';
import { AppError } from '../utils/errors';
import type { AuthUser } from '../types/express';

export async function cancel({
  user, kode, alasan, ip,
}: { user: AuthUser; kode: string; alasan?: string; ip?: string }) {
  const pool = await getPool();
  const order = await pool.request().input('kode', sql.NVarChar(10), kode)
    .query(`SELECT id_pesanan FROM dbo.pesanan WHERE kode_pesanan = @kode`);
  const id = order.recordset[0]?.id_pesanan;
  if (!id) throw new AppError('ERR-ORD-01', 404);
  await queryWithContext({ actorId: user.id, ip }, (request) => request
    .input('id', sql.Int, id)
    .input('user', sql.Int, user.id)
    .input('alasan', sql.NVarChar(255), alasan?.trim() || null)
    .input('ip', sql.NVarChar(45), (ip || '0.0.0.0').slice(0, 45)), `
      EXEC dbo.sp_batalkan_pesanan @id_pesanan = @id, @id_pengguna = @user,
        @alasan_pembatalan = @alasan, @alamat_ip = @ip;
    `);
  return { id_pesanan: id, status_pesanan: 'DIBATALKAN' };
}
