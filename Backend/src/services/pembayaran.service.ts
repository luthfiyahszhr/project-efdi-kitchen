import { sql, withTransaction } from '../config/database';
import { AppError } from '../utils/errors';
import { SQL_NOW_UTC } from '../utils/datetime';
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
        .input('nominal', sql.Decimal(12, 2), nominal)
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
    });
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

  return withTransaction(async (trx) => {
    const paymentRef = await new sql.Request(trx)
      .input('id', sql.Int, idPembayaran)
      .query(`
        SELECT id_pesanan
        FROM dbo.pembayaran
        WHERE id_pembayaran = @id
      `);
    const orderId: number | undefined = paymentRef.recordset[0]?.id_pesanan;
    if (orderId === undefined) throw new AppError('ERR-ORD-01', 404, 'Pembayaran tidak ditemukan');

    const orderResult = await new sql.Request(trx)
      .input('id', sql.Int, orderId)
      .query(`
        SELECT id_pesanan, total_harga, status_pesanan
        FROM dbo.pesanan WITH (UPDLOCK, ROWLOCK)
        WHERE id_pesanan = @id
      `);
    const order = orderResult.recordset[0];
    if (!order) throw new AppError('ERR-ORD-01', 404, 'Pesanan tidak ditemukan');

    const paymentResult = await new sql.Request(trx)
      .input('id', sql.Int, idPembayaran)
      .input('orderId', sql.Int, orderId)
      .query(`
        SELECT id_pembayaran, id_pesanan, jenis, nominal, status, status_sebelum_verifikasi
        FROM dbo.pembayaran WITH (UPDLOCK, ROWLOCK)
        WHERE id_pembayaran = @id AND id_pesanan = @orderId
      `);
    const payment = paymentResult.recordset[0];
    const pay = payment && {
      ...payment,
      total_harga: order.total_harga,
      status_pesanan: order.status_pesanan,
    };
    if (!pay) throw new AppError('ERR-ORD-01', 404, 'Pembayaran tidak ditemukan');
    if (pay.status !== 'MENUNGGU_VERIFIKASI') throw new AppError('ERR-PAY-03', 409);
    if (pay.status_pesanan === 'DIBATALKAN') throw new AppError('ERR-PAY-06', 409);

    if (aksi === 'DITERIMA') {
      await new sql.Request(trx)
        .input('id', sql.Int, idPembayaran)
        .input('by', sql.Int, user.id)
        .query(`
          UPDATE dbo.pembayaran
          SET status = 'DITERIMA', diverifikasi_oleh = @by, diverifikasi_pada = ${SQL_NOW_UTC}
          WHERE id_pembayaran = @id
        `);

      let statusBayarBaru: 'LUNAS' | 'DP_DITERIMA';
      if (pay.jenis === 'DP') {
        statusBayarBaru = sen(pay.nominal) >= sen(pay.total_harga) ? 'LUNAS' : 'DP_DITERIMA';
      } else {
        statusBayarBaru = 'LUNAS';
      }

      const naikKePesananBaru = pay.jenis === 'DP' && pay.status_pesanan === 'MENUNGGU_DP';
      await new sql.Request(trx)
        .input('idPesanan', sql.Int, pay.id_pesanan)
        .input('statusBayar', sql.NVarChar(25), statusBayarBaru)
        .input('naik', sql.Bit, naikKePesananBaru)
        .query(`
          UPDATE dbo.pesanan
          SET status_pembayaran = @statusBayar,
              status_pesanan = CASE WHEN @naik = 1 THEN 'PESANAN_BARU' ELSE status_pesanan END
          WHERE id_pesanan = @idPesanan
        `);

      if (naikKePesananBaru) {
        await new sql.Request(trx)
          .input('idPesanan', sql.Int, pay.id_pesanan)
          .input('by', sql.Int, user.id)
          .query(`
            INSERT INTO dbo.riwayat_status_pesanan (id_pesanan, status, id_pengguna)
            VALUES (@idPesanan, 'PESANAN_BARU', @by)
          `);
      }

      await logSvc.log({
        transaction: trx,
        actorId: user.id,
        aksi: 'VERIFIKASI_TERIMA',
        entitas: 'Pembayaran',
        entitasId: idPembayaran,
        dataBaru: { status_pembayaran_pesanan: statusBayarBaru, catatan: alasan || null },
        ip,
      });

      return {
        id_pembayaran: idPembayaran,
        status: 'DITERIMA',
        status_pesanan: naikKePesananBaru ? 'PESANAN_BARU' : pay.status_pesanan,
        status_pembayaran: statusBayarBaru,
      };
    }

    // TOLAK
    const statusKembali: string =
      pay.status_sebelum_verifikasi ?? (pay.jenis === 'DP' ? 'BELUM_BAYAR' : 'DP_DITERIMA');

    await new sql.Request(trx)
      .input('id', sql.Int, idPembayaran)
      .input('by', sql.Int, user.id)
      .input('alasan', sql.NVarChar(255), alasan)
      .query(`
        UPDATE dbo.pembayaran
        SET status = 'DITOLAK', alasan_penolakan = @alasan,
            diverifikasi_oleh = @by, diverifikasi_pada = ${SQL_NOW_UTC}
        WHERE id_pembayaran = @id
      `);
    await new sql.Request(trx)
      .input('idPesanan', sql.Int, pay.id_pesanan)
      .input('statusBayar', sql.NVarChar(25), statusKembali)
      .query(`UPDATE dbo.pesanan SET status_pembayaran = @statusBayar WHERE id_pesanan = @idPesanan`);

    await logSvc.log({
      transaction: trx,
      actorId: user.id,
      aksi: 'VERIFIKASI_TOLAK',
      entitas: 'Pembayaran',
      entitasId: idPembayaran,
      dataBaru: { status_pembayaran_pesanan: statusKembali, alasan },
      ip,
    });

    return {
      id_pembayaran: idPembayaran,
      status: 'DITOLAK',
      status_pesanan: pay.status_pesanan,
      status_pembayaran: statusKembali,
    };
  });
}
