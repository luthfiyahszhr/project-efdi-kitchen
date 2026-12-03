import { sql, queryWithContext, withTransaction } from '../config/database';
import { AppError } from '../utils/errors';
import type { AuthUser } from '../types/express';
import * as logSvc from './log.service';
import { deletePhoto, generateStorageKey, uploadPhoto } from './storage.service';

const sen = (n: number | string) => Math.round(Number(n) * 100);

export async function uploadBukti({
  user, kode, body, file, ip,
}: {
  user: AuthUser;
  kode: string;
  body: { jenis: 'DP' | 'PELUNASAN'; metode: 'QRIS' | 'TRANSFER' | 'TUNAI'; nominal: string | number };
  file?: Express.Multer.File;
  ip?: string;
}) {
  const { jenis, metode } = body;
  const nominal = Number(body.nominal);
  const isStaff = user.role !== 'Customer';

  // CK_Bayar_bukti: TUNAI tanpa bukti, selain TUNAI wajib ada bukti
  if (metode === 'TUNAI') {
    if (!isStaff) throw new AppError('ERR-PAY-04', 409);
  } else if (!file) {
    throw new AppError('ERR-VAL-05', 422, 'File bukti wajib diunggah');
  }

  let uploadedKey: string | null = null;
  if (metode !== 'TUNAI' && file) {
    uploadedKey = generateStorageKey('bukti', file.originalname);
    await uploadPhoto(uploadedKey, file.buffer, file.mimetype);
  }

  try {
    return await withTransaction(async (trx) => {
      const r = await new sql.Request(trx)
        .input('kode', sql.NVarChar(10), kode)
        .query(`
          SELECT id_pesanan, status_pesanan, status_pembayaran, id_pelanggan, total_harga
          FROM dbo.pesanan WITH (UPDLOCK, ROWLOCK)
          WHERE kode_pesanan = @kode
        `);
      const order = r.recordset[0];
      if (!order) throw new AppError('ERR-ORD-01', 404);
      if (order.status_pesanan === 'DIBATALKAN') throw new AppError('ERR-PAY-06', 409);

      // Customer hanya boleh untuk pesanannya sendiri
      if (user.role === 'Customer' && order.id_pelanggan !== user.id) {
        throw new AppError('ERR-AUTH-03', 403);
      }

      // Tidak boleh ada pembayaran jenis sama yang masih menunggu verifikasi
      const pending = await new sql.Request(trx)
        .input('idPesanan', sql.Int, order.id_pesanan)
        .input('jenis', sql.NVarChar(15), jenis)
        .query(`
          SELECT TOP 1 id_pembayaran FROM dbo.pembayaran
          WHERE id_pesanan = @idPesanan AND jenis = @jenis AND status = 'MENUNGGU_VERIFIKASI'
        `);
      if (pending.recordset[0]) throw new AppError('ERR-PAY-01', 409);

      if (jenis === 'DP') {
        if (order.status_pembayaran !== 'BELUM_BAYAR') throw new AppError('ERR-PAY-01', 409);
        const nota = await new sql.Request(trx)
          .input('idPesanan', sql.Int, order.id_pesanan)
          .query(`SELECT nominal_dp FROM dbo.nota_digital WHERE id_pesanan = @idPesanan`);
        if (!nota.recordset[0]) throw new AppError('ERR-SYS-01', 500, 'Nota pesanan tidak ditemukan');
        if (sen(nominal) < sen(nota.recordset[0].nominal_dp) || sen(nominal) > sen(order.total_harga)) {
          throw new AppError('ERR-PAY-05', 422);
        }
      } else {
        if (order.status_pembayaran !== 'DP_DITERIMA') throw new AppError('ERR-PAY-01', 409);
        const saldoRes = await new sql.Request(trx)
          .input('idPesanan', sql.Int, order.id_pesanan)
          .query(`
            SELECT o.total_harga - ISNULL(SUM(CASE WHEN p.status = 'DITERIMA' THEN p.nominal ELSE 0 END), 0) AS saldo
            FROM dbo.pesanan o
            LEFT JOIN dbo.pembayaran p ON p.id_pesanan = o.id_pesanan
            WHERE o.id_pesanan = @idPesanan
            GROUP BY o.total_harga
          `);
        if (sen(nominal) !== sen(saldoRes.recordset[0].saldo)) throw new AppError('ERR-PAY-05', 422);
      }

      const inserted = await new sql.Request(trx)
        .input('idPesanan', sql.Int, order.id_pesanan)
        .input('jenis', sql.NVarChar(15), jenis)
        .input('metode', sql.NVarChar(15), metode)
        .input('nominal', sql.Decimal(14, 2), nominal)
        .input('buktiPath', sql.NVarChar(255), uploadedKey)
        .input('statusSebelum', sql.NVarChar(25), order.status_pembayaran)
        .input('dicatatOleh', sql.Int, isStaff ? user.id : null)
        .query(`
          INSERT INTO dbo.pembayaran (id_pesanan, jenis, metode, nominal, bukti_path, status, status_sebelum_verifikasi, dicatat_oleh)
          OUTPUT INSERTED.id_pembayaran
          VALUES (@idPesanan, @jenis, @metode, @nominal, @buktiPath, 'MENUNGGU_VERIFIKASI', @statusSebelum, @dicatatOleh)
        `);
      const idPembayaran: number = inserted.recordset[0].id_pembayaran;

      // DP -> status pembayaran pesanan jadi MENUNGGU_VERIFIKASI; PELUNASAN -> tetap DP_DITERIMA
      if (jenis === 'DP') {
        await new sql.Request(trx)
          .input('idPesanan', sql.Int, order.id_pesanan)
          .query(`UPDATE dbo.pesanan SET status_pembayaran = 'MENUNGGU_VERIFIKASI' WHERE id_pesanan = @idPesanan`);
      }

      await logSvc.log({
        transaction: trx,
        actorId: user.id,
        aksi: 'UNGGAH_BUKTI',
        entitas: 'Pembayaran',
        entitasId: idPembayaran,
        dataBaru: { kode_pesanan: kode, jenis, metode, nominal },
        ip,
      });

      return {
        id_pembayaran: idPembayaran,
        jenis,
        status: 'MENUNGGU_VERIFIKASI',
        nominal,
        status_pembayaran_pesanan: jenis === 'DP' ? 'MENUNGGU_VERIFIKASI' : 'DP_DITERIMA',
      };
    }, { actorId: user.id, ip: ip ?? null });
  } catch (err) {
    if (uploadedKey) {
      try {
        await deletePhoto(uploadedKey);
      } catch (cleanupError) {
        console.error('[UPLOAD] Gagal menghapus file dari Garage setelah transaksi gagal:', cleanupError);
      }
    }
    throw err;
  }
}

/**
 * Verifikasi pembayaran (Admin/Owner).
 * - TERIMA + DP == total -> LUNAS tanpa pelunasan nol (BR-26)
 * - TERIMA + DP < total  -> DP_DITERIMA, dan pesanan MENUNGGU_DP -> PESANAN_BARU
 * - TERIMA + PELUNASAN   -> LUNAS
 * - TOLAK                -> status pembayaran pesanan kembali ke status_sebelum_verifikasi (alasan wajib)
 */
export async function verify({
  user, idPembayaran, aksi, catatan, ip,
}: {
  user: AuthUser;
  idPembayaran: number;
  aksi: 'DITERIMA' | 'DITOLAK';
  catatan?: string | null;
  ip?: string;
}) {
  const alasan = (catatan ?? '').trim();
  if (aksi === 'DITOLAK' && !alasan) {
    throw new AppError('ERR-PAY-02', 422, 'Alasan penolakan wajib diisi');
  }

  const result = await queryWithContext({ actorId: user.id, ip }, (request) => request
    .input('id', sql.Int, idPembayaran)
    .input('user', sql.Int, user.id)
    .input('keputusan', sql.NVarChar(10), aksi === 'DITERIMA' ? 'TERIMA' : 'TOLAK')
    .input('alasan', sql.NVarChar(255), alasan || null)
    .input('ip', sql.NVarChar(45), (ip || '0.0.0.0').slice(0, 45)), `
      EXEC dbo.sp_verifikasi_pembayaran @id_pembayaran = @id, @keputusan = @keputusan,
        @alasan = @alasan, @id_pengguna = @user, @alamat_ip = @ip;
      SELECT py.id_pembayaran, py.status, ps.status_pesanan, ps.status_pembayaran
      FROM dbo.pembayaran py JOIN dbo.pesanan ps ON ps.id_pesanan = py.id_pesanan
      WHERE py.id_pembayaran = @id;
    `);
  return result.recordset[0];
}
