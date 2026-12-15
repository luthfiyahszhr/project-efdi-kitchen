import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import path from 'path';
import type { Request, RequestHandler } from 'express';
import { getPool, sql, queryWithContext, withTransaction } from '../config/database';
import { AppError } from '../utils/errors';
import { requestContext } from '../utils/context';
import { dayjs, nowWIB, SQL_NOW_UTC, toWIB } from '../utils/datetime';
import { ok } from '../utils/response';
import * as logService from '../services/log.service';
import * as reviewService from '../services/ulasan.service';
import * as paymentService from '../services/pembayaran.service';
import * as inventoryService from '../services/inventaris.service';
import * as cabangService from '../services/cabang.service';
import * as cancellationService from '../services/pembatalan.service';
import {
  deletePhoto,
  generateStorageKey,
  isS3NotFoundError,
  uploadPhoto,
} from '../services/storage.service';
import * as addonService from '../services/addon.service';
import * as supplierService from '../services/supplier.service';
import * as pegawaiService from '../services/pegawai.service';
import { getOrderDetailsWithAddons, readPaymentProof } from './tsd-public.controller';

function endpoint(
  action: (req: Request) => Promise<unknown>,
  status = 200,
): RequestHandler {
  return async (req, res, next) => {
    try {
      return ok(res, await action(req), status);
    } catch (error) {
      next(error);
    }
  };
}

function pageOffset(page: number, pageSize: number, total: number): number | undefined {
  const offset = (BigInt(page) - 1n) * BigInt(pageSize);
  return offset < BigInt(total) ? Number(offset) : undefined;
}

function paginated(items: unknown[], page: number, pageSize: number, total: number) {
  return { items, meta: { page, page_size: pageSize, total } };
}

function imageMime(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  throw new AppError('ERR-SYS-02', 500, 'Format file bukti tidak dikenal');
}

async function removeStoredPhoto(key: string): Promise<void> {
  try {
    await deletePhoto(key);
  } catch (error) {
    if (!isS3NotFoundError(error)) {
      console.error('[UPLOAD] Gagal menghapus foto dari Garage:', error);
    }
  }
}

async function persistProduct(req: Request, create: boolean) {
  const {
    nama_paket,
    jenis_paket,
    deskripsi,
    isi_paket,
    harga_per_porsi,
    aktif,
    komposisi,
    grup_addon,
  } = req.body;
  const file = req.file;
  let uploadedKey: string | null = null;
  let oldImage: string | null = null;
  const compositionState = new Map<number, { jumlah_per_porsi: number; aktif: boolean }>();
  if (file) {
    uploadedKey = generateStorageKey('produk', file.originalname);
    await uploadPhoto(uploadedKey, file.buffer, file.mimetype);
  }
  try {
    const data = await withTransaction(async (trx) => {
      let id: number;
      if (create) {
        const inserted = await new sql.Request(trx)
          .input('nama', sql.NVarChar(100), nama_paket)
          .input('jenis', sql.NVarChar(50), jenis_paket)
          .input('deskripsi', sql.NVarChar(1000), deskripsi)
          .input('isi', sql.NVarChar(1000), isi_paket)
          .input('harga', sql.Decimal(12, 2), Number(harga_per_porsi))
          .input('foto', sql.NVarChar(255), uploadedKey)
          .input('aktif', sql.Bit, aktif)
          .query(`
            DECLARE @created TABLE (id_produk INT);
            INSERT INTO dbo.produk (nama_paket, jenis_paket, deskripsi, isi_paket, harga_per_porsi, foto_path, aktif)
            OUTPUT INSERTED.id_produk INTO @created
            VALUES (@nama, @jenis, @deskripsi, @isi, @harga, @foto, @aktif);
            SELECT * FROM @created;
          `);
        id = inserted.recordset[0].id_produk;
      } else {
        id = Number(req.params.id_produk);
        const previous = await new sql.Request(trx)
          .input('id', sql.Int, id)
          .query(`SELECT foto_path FROM dbo.produk WITH (UPDLOCK, ROWLOCK) WHERE id_produk = @id`);
        if (!previous.recordset[0]) throw new AppError('ERR-CAT-03', 404, 'Paket tidak ditemukan');
        oldImage = previous.recordset[0].foto_path;
        const existingComposition = await new sql.Request(trx)
          .input('id', sql.Int, id)
          .query(`SELECT id_item, jumlah_per_porsi, aktif FROM dbo.komposisi_paket WHERE id_produk = @id`);
        for (const row of existingComposition.recordset) {
          compositionState.set(row.id_item, {
            jumlah_per_porsi: Number(row.jumlah_per_porsi),
            aktif: Boolean(row.aktif),
          });
        }
        await new sql.Request(trx)
          .input('id', sql.Int, id)
          .input('nama', sql.NVarChar(100), nama_paket)
          .input('jenis', sql.NVarChar(50), jenis_paket)
          .input('deskripsi', sql.NVarChar(1000), deskripsi)
          .input('isi', sql.NVarChar(1000), isi_paket)
          .input('harga', sql.Decimal(12, 2), Number(harga_per_porsi))
          .input('foto', sql.NVarChar(255), uploadedKey ?? oldImage)
          .input('aktif', sql.Bit, aktif)
          .query(`
            UPDATE dbo.produk
            SET nama_paket = @nama, jenis_paket = @jenis, deskripsi = @deskripsi,
                isi_paket = @isi, harga_per_porsi = @harga, foto_path = @foto,
                aktif = @aktif, diubah_pada = ${SQL_NOW_UTC}
            WHERE id_produk = @id
          `);
      }

      const desiredItemIds = new Set((komposisi as Array<{ id_item: number }>).map((item) => item.id_item));
      for (const [itemId, existing] of compositionState) {
        if (existing.aktif && !desiredItemIds.has(itemId)) {
          await new sql.Request(trx)
            .input('produk', sql.Int, id)
            .input('item', sql.Int, itemId)
            .query(`UPDATE dbo.komposisi_paket SET aktif = 0 WHERE id_produk = @produk AND id_item = @item`);
        }
      }

      for (const composition of komposisi as Array<{ id_item: number; jumlah_per_porsi: string }>) {
        const item = await new sql.Request(trx)
          .input('id', sql.Int, composition.id_item)
          .query(`SELECT id_item FROM dbo.item_inventaris WHERE id_item = @id AND aktif = 1 AND tipe IN ('BAHAN_BAKU', 'KEMASAN')`);
        if (!item.recordset[0]) throw new AppError('ERR-CAT-02', 422, 'Komposisi hanya dapat memakai item Bahan Baku atau Kemasan yang aktif');
        const existing = compositionState.get(composition.id_item);
        const request = new sql.Request(trx)
          .input('produk', sql.Int, id)
          .input('item', sql.Int, composition.id_item)
          .input('jumlah', sql.Decimal(10, 3), Number(composition.jumlah_per_porsi));
        if (existing) {
          await request.query(`
            UPDATE dbo.komposisi_paket
            SET jumlah_per_porsi = @jumlah, aktif = 1
            WHERE id_produk = @produk AND id_item = @item
          `);
        } else {
          await request.query(`
            INSERT INTO dbo.komposisi_paket (id_produk, id_item, jumlah_per_porsi, aktif)
            VALUES (@produk, @item, @jumlah, 1)
          `);
        }
      }

      if (grup_addon !== undefined) {
        await addonService.syncProductAddonGroupsInTrx(trx, id, grup_addon);
      }
      return { id_produk: id, aktif };
    }, { actorId: req.user?.id ?? null, ip: req.ip });

    if (uploadedKey && oldImage && oldImage !== uploadedKey) {
      await removeStoredPhoto(oldImage);
    }
    return data;
  } catch (error) {
    if (uploadedKey) await removeStoredPhoto(uploadedKey);
    throw error;
  }
}

export const createProduct = endpoint((req) => persistProduct(req, true), 201);
export const updateProduct = endpoint((req) => persistProduct(req, false));

export const setProductActive = endpoint(async (req) => {
  const id = Number(req.params.id_produk);
  const { aktif } = req.body;
  return withTransaction(async (trx) => {
    const product = await new sql.Request(trx)
      .input('id', sql.Int, id)
      .query(`SELECT nama_paket FROM dbo.produk WITH (UPDLOCK, ROWLOCK) WHERE id_produk = @id`);
    if (!product.recordset[0]) throw new AppError('ERR-CAT-04', 409);
    if (aktif) {
      const composition = await new sql.Request(trx)
        .input('id', sql.Int, id)
        .query(`SELECT TOP 1 id_item FROM dbo.komposisi_paket WHERE id_produk = @id AND aktif = 1`);
      if (!composition.recordset[0]) {
        throw new AppError('ERR-CAT-02', 422, `Paket ${product.recordset[0].nama_paket} belum memiliki komposisi bahan`);
      }
    }
    await new sql.Request(trx)
      .input('id', sql.Int, id)
      .input('aktif', sql.Bit, aktif)
      .query(`UPDATE dbo.produk SET aktif = @aktif, diubah_pada = ${SQL_NOW_UTC} WHERE id_produk = @id`);
    return { id_produk: id, aktif };
  }, { actorId: req.user?.id ?? null, ip: req.ip });
});

export const searchPayments = endpoint(async (req) => {
  const pool = await getPool();
  const { page, page_size: pageSize } = req.body;
  const branchFilter = req.user!.role === 'Admin'
    ? cabangService.resolveStaffBranchId(req.user!, req.body.id_cabang)
    : req.body.id_cabang;
  const createQuery = () => {
    const query = pool.request().input('status', sql.NVarChar(25), req.body.status);
    if (req.body.id_pesanan !== undefined) query.input('idPesanan', sql.Int, req.body.id_pesanan);
    if (branchFilter !== undefined) query.input('idCabang', sql.Int, branchFilter);
    return query;
  };
  let filter = 'py.status = @status';
  if (req.body.id_pesanan !== undefined) {
    filter += ' AND py.id_pesanan = @idPesanan';
  }
  if (branchFilter !== undefined) {
    filter += ' AND ps.id_cabang = @idCabang';
  }
  const count = await createQuery().query(`
    SELECT COUNT(*) AS total
    FROM dbo.pembayaran py
    JOIN dbo.pesanan ps ON ps.id_pesanan = py.id_pesanan
    WHERE ${filter}
  `);
  const total = Number(count.recordset[0].total);
  const offset = pageOffset(page, pageSize, total);
  if (offset === undefined) return paginated([], page, pageSize, total);

  const result = await createQuery()
    .input('offset', sql.Int, offset)
    .input('pageSize', sql.Int, pageSize)
    .query(`
    SELECT py.id_pembayaran, py.id_pesanan, py.jenis, py.metode, py.nominal, py.status,
           py.diunggah_pada, ps.kode_pesanan
    FROM dbo.pembayaran py
    JOIN dbo.pesanan ps ON ps.id_pesanan = py.id_pesanan
    WHERE ${filter}
    ORDER BY py.diunggah_pada DESC, py.id_pembayaran DESC
    OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY
  `);
  return paginated(result.recordset.map((row) => ({
    ...row,
    nominal: Number(row.nominal).toFixed(2),
    diunggah_pada: toWIB(row.diunggah_pada),
  })), page, pageSize, total);
});

export const viewPaymentProof = endpoint(async (req) => {
  const pool = await getPool();
  const result = await pool.request()
    .input('id', sql.Int, Number(req.params.id_pembayaran))
    .query(`
      SELECT py.bukti_path, ps.id_cabang
      FROM dbo.pembayaran py
      JOIN dbo.pesanan ps ON ps.id_pesanan = py.id_pesanan
      WHERE py.id_pembayaran = @id
    `);
  const row = result.recordset[0];
  if (row && req.user!.role === 'Admin' && Number(row.id_cabang) !== req.user!.idCabang) {
    throw new AppError('ERR-AUTH-03', 403, 'Admin hanya dapat melihat bukti pembayaran cabangnya sendiri');
  }
  const storedPath: string | undefined = row?.bukti_path;
  if (!storedPath) throw new AppError('ERR-ORD-01', 404, 'Bukti pembayaran tidak ditemukan');
  try {
    const image = await readPaymentProof(storedPath);
    return { mime_type: imageMime(storedPath), content_base64: image.toString('base64') };
  } catch (error) {
    if (isS3NotFoundError(error) || (error as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new AppError('ERR-SYS-02', 500, 'Berkas bukti pembayaran tidak ditemukan di penyimpanan');
    }
    throw error;
  }
});

export const verifyPayment = endpoint(async (req) => {
  const action = req.body.keputusan === 'DITERIMA' ? 'DITERIMA' : 'DITOLAK';
  const result = await paymentService.verify({
    user: req.user!,
    idPembayaran: Number(req.params.id_pembayaran),
    aksi: action,
    catatan: req.body.alasan_penolakan,
    ip: req.ip,
  });
  return result;
});

export const recordCashPayment = endpoint(async (req) => {
  const idPesanan = Number(req.params.id_pesanan);
  const jenis = req.body.jenis as 'DP' | 'PELUNASAN';
  const nominal = Number(req.body.nominal);
  return withTransaction(async (trx) => {
    const result = await new sql.Request(trx)
      .input('id', sql.Int, idPesanan)
      .query(`
        SELECT id_pesanan, id_cabang, kanal, status_pesanan, status_pembayaran, total_harga
        FROM dbo.pesanan WITH (UPDLOCK, ROWLOCK) WHERE id_pesanan = @id
      `);
    const order = result.recordset[0];
    if (!order) throw new AppError('ERR-ORD-01', 404);
    if (req.user!.role === 'Admin' && Number(order.id_cabang) !== req.user!.idCabang) {
      throw new AppError('ERR-AUTH-03', 403, 'Admin hanya dapat mencatat pembayaran cabangnya sendiri');
    }
    if (order.kanal !== 'DATANG_LANGSUNG') throw new AppError('ERR-PAY-04', 409);
    if (order.status_pesanan === 'DIBATALKAN') throw new AppError('ERR-PAY-06', 409);
    const pending = await new sql.Request(trx)
      .input('id', sql.Int, idPesanan)
      .query(`SELECT TOP 1 id_pembayaran FROM dbo.pembayaran WHERE id_pesanan = @id AND status = 'MENUNGGU_VERIFIKASI'`);
    if (pending.recordset[0]) throw new AppError('ERR-PAY-01', 409);

    const paid = await new sql.Request(trx)
      .input('id', sql.Int, idPesanan)
      .query(`SELECT ISNULL(SUM(nominal), 0) AS total FROM dbo.pembayaran WHERE id_pesanan = @id AND status = 'DITERIMA'`);
    const remaining = Math.round((Number(order.total_harga) - Number(paid.recordset[0].total)) * 100) / 100;
    let before: string;
    if (jenis === 'DP') {
      if (order.status_pembayaran !== 'BELUM_BAYAR') throw new AppError('ERR-PAY-01', 409);
      const nota = await new sql.Request(trx)
        .input('id', sql.Int, idPesanan)
        .query(`SELECT nominal_dp FROM dbo.nota_digital WHERE id_pesanan = @id`);
      if (!nota.recordset[0] || nominal < Number(nota.recordset[0].nominal_dp) || nominal > Number(order.total_harga)) {
        throw new AppError('ERR-PAY-05', 422);
      }
      before = 'BELUM_BAYAR';
    } else {
      if (order.status_pembayaran !== 'DP_DITERIMA') throw new AppError('ERR-PAY-01', 409);
      if (Math.round(nominal * 100) !== Math.round(remaining * 100)) {
        throw new AppError('ERR-PAY-05', 422);
      }
      before = 'DP_DITERIMA';
    }
    const inserted = await new sql.Request(trx)
      .input('id', sql.Int, idPesanan)
      .input('jenis', sql.NVarChar(15), jenis)
      .input('nominal', sql.Decimal(14, 2), nominal)
      .input('before', sql.NVarChar(25), before)
      .input('user', sql.Int, req.user!.id)
      .query(`
        INSERT INTO dbo.pembayaran
          (id_pesanan, jenis, metode, nominal, status, status_sebelum_verifikasi, dicatat_oleh, diverifikasi_oleh, diverifikasi_pada)
        OUTPUT INSERTED.id_pembayaran
        VALUES (@id, @jenis, 'TUNAI', @nominal, 'DITERIMA', @before, @user, @user, ${SQL_NOW_UTC})
      `);
    const isPaid = Math.round((Number(paid.recordset[0].total) + nominal) * 100) >= Math.round(Number(order.total_harga) * 100);
    const paymentStatus = isPaid ? 'LUNAS' : 'DP_DITERIMA';
    const promote = jenis === 'DP' && order.status_pesanan === 'MENUNGGU_DP';
    await new sql.Request(trx)
      .input('id', sql.Int, idPesanan)
      .input('paymentStatus', sql.NVarChar(25), paymentStatus)
      .input('promote', sql.Bit, promote)
      .query(`
        UPDATE dbo.pesanan
        SET status_pembayaran = @paymentStatus,
            status_pesanan = CASE WHEN @promote = 1 THEN 'PESANAN_BARU' ELSE status_pesanan END
        WHERE id_pesanan = @id
      `);
    if (promote) {
      await new sql.Request(trx)
        .input('id', sql.Int, idPesanan)
        .input('user', sql.Int, req.user!.id)
        .query(`INSERT INTO dbo.riwayat_status_pesanan (id_pesanan, status, id_pengguna) VALUES (@id, 'PESANAN_BARU', @user)`);
    }
    const paymentId = inserted.recordset[0].id_pembayaran;
    await logService.log({
      transaction: trx,
      actorId: req.user!.id,
      aksi: 'PEMBAYARAN_TUNAI_DICATAT',
      entitas: 'Pembayaran',
      entitasId: paymentId,
      dataBaru: { id_pesanan: idPesanan, jenis, nominal, status_pembayaran: paymentStatus },
      ip: req.ip,
    });
    return { id_pembayaran: paymentId, status: 'DITERIMA', status_pembayaran: paymentStatus };
  }, { actorId: req.user?.id ?? null, ip: req.ip });
}, 201);

export const searchOrders = endpoint(async (req) => {
  const date = req.body.tanggal_acara ?? nowWIB().format('YYYY-MM-DD');
  if (date > nowWIB().format('YYYY-MM-DD')) throw new AppError('ERR-VAL-04', 422);
  const pool = await getPool();
  const { page, page_size: pageSize } = req.body;
  const branchFilter = req.user!.role === 'Admin'
    ? cabangService.resolveStaffBranchId(req.user!, req.body.id_cabang)
    : req.body.id_cabang;
  const createQuery = () => {
    const query = pool.request().input('tanggal', sql.Date, date);
    if (req.body.status_pesanan) query.input('status', sql.NVarChar(20), req.body.status_pesanan);
    if (branchFilter !== undefined) query.input('idCabang', sql.Int, branchFilter);
    return query;
  };
  let filter = 'tanggal_acara = @tanggal';
  if (req.body.status_pesanan) {
    filter += ' AND status_pesanan = @status';
  }
  if (branchFilter !== undefined) {
    filter += ' AND id_cabang = @idCabang';
  }
  const count = await createQuery().query(`
    SELECT COUNT(*) AS total FROM dbo.pesanan WHERE ${filter}
  `);
  const total = Number(count.recordset[0].total);
  const offset = pageOffset(page, pageSize, total);
  if (offset === undefined) return paginated([], page, pageSize, total);

  const result = await createQuery()
    .input('offset', sql.Int, offset)
    .input('pageSize', sql.Int, pageSize)
    .query(`
    SELECT id_pesanan, kode_pesanan, nama_pelanggan, no_kontak, tanggal_acara, waktu_acara,
           status_pesanan, status_pembayaran, total_harga, kanal
    FROM dbo.pesanan WHERE ${filter}
    ORDER BY waktu_acara, id_pesanan
    OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY
  `);
  return paginated(result.recordset.map((row) => ({
    ...row,
    tanggal_acara: dayjs.utc(row.tanggal_acara).format('YYYY-MM-DD'),
    waktu_acara: dayjs.utc(row.waktu_acara).format('HH:mm'),
    total_harga: Number(row.total_harga).toFixed(2),
  })), page, pageSize, total);
});

export const updateOrderStatus = endpoint(async (req) => {
  const id = Number(req.params.id_pesanan);
  const nextStatus = req.body.status_baru as string;
  if (nextStatus === 'DIBATALKAN') {
    const pool = await getPool();
    const order = await pool.request().input('id', sql.Int, id)
      .query(`SELECT kode_pesanan FROM dbo.pesanan WHERE id_pesanan = @id`);
    const code = order.recordset[0]?.kode_pesanan;
    if (!code) throw new AppError('ERR-ORD-01', 404);
    await cancellationService.cancel({
      user: req.user!,
      kode: code,
      alasan: req.body.alasan_pembatalan,
      ip: req.ip,
    });
    return { id_pesanan: id, status_pesanan: 'DIBATALKAN' };
  }
  if (nextStatus === 'MULAI_DIMASAK') {
    const pool = await getPool();
    const order = await pool.request().input('id', sql.Int, id)
      .query(`SELECT kode_pesanan FROM dbo.pesanan WHERE id_pesanan = @id`);
    const code = order.recordset[0]?.kode_pesanan;
    if (!code) throw new AppError('ERR-ORD-01', 404);
    await inventoryService.consumeStock({ user: req.user!, kode: code, ip: req.ip });
    return { id_pesanan: id, status_pesanan: nextStatus };
  }

  return withTransaction(async (trx) => {
    const orderResult = await new sql.Request(trx)
      .input('id', sql.Int, id)
      .query(`SELECT id_cabang, metode_pengambilan, status_pesanan, status_pembayaran FROM dbo.pesanan WITH (UPDLOCK, ROWLOCK) WHERE id_pesanan = @id`);
    const order = orderResult.recordset[0];
    if (!order) throw new AppError('ERR-ORD-01', 404);
    if (req.user!.role === 'Admin' && Number(order.id_cabang) !== req.user!.idCabang) {
      throw new AppError('ERR-AUTH-03', 403, 'Admin hanya dapat mengubah status pesanan cabangnya sendiri');
    }
    const isDelivery = order.metode_pengambilan === 'DELIVERY';
    const expectedNext: Record<string, string> = {
      MULAI_DIMASAK: 'SEDANG_DIPACKING',
      SEDANG_DIPACKING: isDelivery ? 'SEDANG_DIKIRIM' : 'SIAP_DIAMBIL',
      SIAP_DIAMBIL: 'SELESAI',
      SEDANG_DIKIRIM: 'SELESAI',
    };
    if (expectedNext[order.status_pesanan] !== nextStatus) throw new AppError('ERR-ORD-02', 409);
    if (nextStatus === 'SELESAI' && order.status_pembayaran !== 'LUNAS') {
      throw new AppError('ERR-ORD-04', 409);
    }
    if (nextStatus !== 'SELESAI' && !['DP_DITERIMA', 'LUNAS'].includes(order.status_pembayaran)) {
      throw new AppError('ERR-ORD-03', 409);
    }
    await new sql.Request(trx)
      .input('id', sql.Int, id)
      .input('status', sql.NVarChar(20), nextStatus)
      .input('user', sql.Int, req.user!.id)
      .query(`
        UPDATE dbo.pesanan SET status_pesanan = @status WHERE id_pesanan = @id;
        INSERT INTO dbo.riwayat_status_pesanan (id_pesanan, status, id_pengguna) VALUES (@id, @status, @user);
      `);
    await logService.log({
      transaction: trx,
      actorId: req.user!.id,
      aksi: 'STATUS_PESANAN_DIUBAH',
      entitas: 'Pesanan',
      entitasId: id,
      dataLama: { status_pesanan: order.status_pesanan },
      dataBaru: { status_pesanan: nextStatus },
      ip: req.ip,
    });
    return { id_pesanan: id, status_pesanan: nextStatus };
  }, { actorId: req.user?.id ?? null, ip: req.ip });
});

function mapNeeds(rows: Array<Record<string, unknown>>) {
  return rows.map((row) => {
    const needed = Number(row.kebutuhan);
    const stock = Number(row.stok);
    return {
      id_item: row.id_item,
      nama_item: row.nama_item,
      satuan: row.satuan,
      kebutuhan: needed.toFixed(3),
      stok: stock.toFixed(3),
      kekurangan: Math.max(0, needed - stock).toFixed(3),
    };
  });
}

export const calculateNeeds = endpoint(async (req) => {
  const date = req.body.tanggal ?? nowWIB().format('YYYY-MM-DD');
  if (date > nowWIB().format('YYYY-MM-DD')) throw new AppError('ERR-VAL-04', 422);
  const idCabang = cabangService.resolveStaffBranchId(req.user!, req.body.id_cabang);
  const pool = await getPool();
  async function needs(status: string) {
    const result = await pool.request()
      .input('tanggal', sql.Date, date)
      .input('status', sql.NVarChar(20), status)
      .input('idCabang', sql.Int, idCabang)
      .query(`
        WITH kebutuhan AS (
          SELECT dp.id_pesanan, kp.id_item, kp.jumlah_per_porsi * dp.jumlah_porsi AS jumlah
          FROM dbo.detail_pesanan dp
          JOIN dbo.komposisi_paket kp ON kp.id_produk = dp.id_produk AND kp.aktif = 1
          UNION ALL
          SELECT dp.id_pesanan, ka.id_item, ka.jumlah_per_porsi * dp.jumlah_porsi
          FROM dbo.detail_pesanan dp
          JOIN dbo.detail_pesanan_addon dpa ON dpa.id_detail = dp.id_detail
          JOIN dbo.komposisi_addon ka ON ka.id_opsi = dpa.id_opsi AND ka.aktif = 1
        )
        SELECT ii.id_item, ii.nama_item, ii.satuan, SUM(k.jumlah) AS kebutuhan,
               COALESCE(sc.stok_saat_ini, 0) AS stok
        FROM kebutuhan k
        JOIN dbo.pesanan ps ON ps.id_pesanan = k.id_pesanan
        JOIN dbo.item_inventaris ii ON ii.id_item = k.id_item
        LEFT JOIN dbo.stok_cabang sc ON sc.id_item = ii.id_item AND sc.id_cabang = @idCabang
        WHERE ps.tanggal_acara = @tanggal AND ps.status_pesanan = @status AND ps.id_cabang = @idCabang
        GROUP BY ii.id_item, ii.nama_item, ii.satuan, sc.stok_saat_ini
        ORDER BY ii.nama_item
      `);
    return mapNeeds(result.recordset);
  }
  const [active, potential] = await Promise.all([needs('PESANAN_BARU'), needs('MENUNGGU_DP')]);
  return { id_cabang: idCabang, waktu_dihitung: nowWIB().format(), kebutuhan: active, potensi_kebutuhan: potential };
});

export const openStockInput = endpoint(async (req) => {
  await logService.log({
    actorId: req.user!.id,
    aksi: 'BUKA_KELOLA_STOK',
    entitas: 'ItemInventaris',
    ip: req.ip,
  });
  return { redirect: '/admin/stok' };
});

export const searchInventory = endpoint(async (req) => {
  const pool = await getPool();
  const { page, page_size: pageSize } = req.body;
  const idCabang = cabangService.resolveStaffBranchId(req.user!, req.body.id_cabang);
  const keyword = `%${req.body.kata_kunci}%`;
  const count = await pool.request()
    .input('keyword', sql.NVarChar(100), keyword)
    .input('active', sql.Bit, req.body.aktif)
    .query(`
      SELECT COUNT(*) AS total
      FROM dbo.item_inventaris
      WHERE aktif = @active AND nama_item LIKE @keyword
    `);
  const total = Number(count.recordset[0].total);
  const offset = pageOffset(page, pageSize, total);
  if (offset === undefined) return paginated([], page, pageSize, total);

  const result = await pool.request()
    .input('keyword', sql.NVarChar(100), keyword)
    .input('active', sql.Bit, req.body.aktif)
    .input('idCabang', sql.Int, idCabang)
    .input('offset', sql.Int, offset)
    .input('pageSize', sql.Int, pageSize)
    .query(`
      SELECT i.id_item, i.nama_item, i.tipe, i.satuan,
             COALESCE(sc.stok_saat_ini, 0) AS stok_saat_ini,
             sc.batas_minimum,
             i.aktif,
             CASE WHEN sc.batas_minimum IS NULL OR COALESCE(sc.stok_saat_ini, 0) <= sc.batas_minimum THEN 'ERR-STK-05' ELSE NULL END AS info
      FROM dbo.item_inventaris i
      LEFT JOIN dbo.stok_cabang sc ON sc.id_item = i.id_item AND sc.id_cabang = @idCabang
      WHERE i.aktif = @active AND i.nama_item LIKE @keyword
      ORDER BY i.nama_item, i.id_item
      OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY
    `);
  return paginated(result.recordset.map((row) => ({
    ...row,
    id_cabang: idCabang,
    stok_saat_ini: Number(row.stok_saat_ini).toFixed(3),
    batas_minimum: row.batas_minimum === null ? null : Number(row.batas_minimum).toFixed(3),
  })), page, pageSize, total);
});

export const createInventoryItem = endpoint(async (req) => {
  const { nama_item, tipe, satuan, stok_awal, batas_minimum } = req.body;
  const idCabang = cabangService.resolveStaffBranchId(req.user!, req.body.id_cabang);
  const stock = Number(stok_awal);
  return withTransaction(async (trx) => {
    const inserted = await new sql.Request(trx)
      .input('name', sql.NVarChar(100), nama_item)
      .input('type', sql.NVarChar(20), tipe)
      .input('unit', sql.NVarChar(10), satuan)
      .input('stock', sql.Decimal(12, 3), stock)
      .input('minimum', sql.Decimal(12, 3), batas_minimum === null ? null : Number(batas_minimum))
      .query(`
        INSERT INTO dbo.item_inventaris (nama_item, tipe, satuan, stok_saat_ini, batas_minimum, aktif)
        OUTPUT INSERTED.id_item
        VALUES (@name, @type, @unit, @stock, @minimum, 1)
      `);
    const id = inserted.recordset[0].id_item as number;

    await new sql.Request(trx)
      .input('idItem', sql.Int, id)
      .input('idCabangTarget', sql.Int, idCabang)
      .input('stock', sql.Decimal(12, 3), stock)
      .input('minimum', sql.Decimal(12, 3), batas_minimum === null ? null : Number(batas_minimum))
      .query(`
        INSERT INTO dbo.stok_cabang (id_cabang, id_item, stok_saat_ini, batas_minimum)
        SELECT c.id_cabang, @idItem,
               CASE WHEN c.id_cabang = @idCabangTarget THEN @stock ELSE 0 END,
               @minimum
        FROM dbo.cabang c
        WHERE c.aktif = 1
      `);

    if (stock > 0) {
      await new sql.Request(trx)
        .input('idCabang', sql.Int, idCabang)
        .input('id', sql.Int, id)
        .input('stock', sql.Decimal(12, 3), stock)
        .input('user', sql.Int, req.user!.id)
        .query(`
          INSERT INTO dbo.mutasi_stok (id_cabang, id_item, jenis, jumlah, stok_sebelum, stok_sesudah, keterangan, id_pengguna)
          VALUES (@idCabang, @id, 'PENAMBAHAN', @stock, 0, @stock, 'Stok awal item', @user)
        `);
    }
    await logService.log({
      transaction: trx,
      actorId: req.user!.id,
      aksi: 'ITEM_INVENTARIS_DIBUAT',
      entitas: 'ItemInventaris',
      entitasId: id,
      dataBaru: { id_cabang: idCabang, nama_item, tipe, satuan, stok_awal: stock, batas_minimum },
      ip: req.ip,
    });
    return { id_item: id, id_cabang: idCabang, stok_saat_ini: stock.toFixed(3) };
  }, { actorId: req.user?.id ?? null, ip: req.ip });
}, 201);

export const mutateInventory = endpoint(async (req) => {
  const id = Number(req.params.id_item);
  const { jenis_koreksi, jumlah, keterangan } = req.body;
  const idCabang = cabangService.resolveStaffBranchId(req.user!, req.body.id_cabang);
  const amount = Number(jumlah);
  return withTransaction(async (trx) => {
    const result = await new sql.Request(trx)
      .input('id', sql.Int, id)
      .input('idCabang', sql.Int, idCabang)
      .query(`
        SELECT sc.stok_saat_ini
        FROM dbo.stok_cabang sc WITH (UPDLOCK, ROWLOCK)
        JOIN dbo.item_inventaris i ON i.id_item = sc.id_item
        WHERE sc.id_cabang = @idCabang AND sc.id_item = @id AND i.aktif = 1
      `);
    if (!result.recordset[0]) throw new AppError('ERR-STK-02', 404);
    const before = Number(result.recordset[0].stok_saat_ini);
    let after: number;
    let mutation: string;
    let quantity: number;
    if (jenis_koreksi === 'TAMBAH') {
      after = before + amount;
      mutation = 'PENAMBAHAN';
      quantity = amount;
    } else if (jenis_koreksi === 'KURANG') {
      if (amount > before) throw new AppError('ERR-STK-04', 409, 'Stok tidak mencukupi untuk pengurangan');
      after = before - amount;
      mutation = 'PENGURANGAN_MANUAL';
      quantity = amount;
    } else {
      after = amount;
      mutation = 'KOREKSI';
      quantity = Math.abs(after - before);
    }
    after = Math.round(after * 1000) / 1000;
    quantity = Math.round(quantity * 1000) / 1000;
    if (quantity > 0) {
      await new sql.Request(trx)
        .input('idCabang', sql.Int, idCabang)
        .input('id', sql.Int, id)
        .input('quantity', sql.Decimal(12, 3), quantity)
        .input('before', sql.Decimal(12, 3), before)
        .input('after', sql.Decimal(12, 3), after)
        .input('type', sql.NVarChar(30), mutation)
        .input('note', sql.NVarChar(255), keterangan ?? `Mutasi stok ${jenis_koreksi}`)
        .input('user', sql.Int, req.user!.id)
        .query(`
          INSERT INTO dbo.mutasi_stok (id_cabang, id_item, jenis, jumlah, stok_sebelum, stok_sesudah, keterangan, id_pengguna)
          VALUES (@idCabang, @id, @type, @quantity, @before, @after, @note, @user);
          UPDATE dbo.stok_cabang SET stok_saat_ini = @after, diubah_pada = SYSUTCDATETIME()
          WHERE id_cabang = @idCabang AND id_item = @id;
        `);
      await logService.log({
        transaction: trx,
        actorId: req.user!.id,
        aksi: 'STOK_DIMUTASI',
        entitas: 'StokCabang',
        entitasId: id,
        dataLama: { stok_saat_ini: before },
        dataBaru: { id_cabang: idCabang, stok_saat_ini: after, jenis_koreksi, keterangan: keterangan ?? null },
        ip: req.ip,
      });
    }
    return { id_item: id, id_cabang: idCabang, stok_saat_ini: after.toFixed(3) };
  }, { actorId: req.user?.id ?? null, ip: req.ip });
});

export const setMinimumStock = endpoint(async (req) => {
  const id = Number(req.params.id_item);
  const idCabang = cabangService.resolveStaffBranchId(req.user!, req.body.id_cabang);
  const minimum = req.body.batas_minimum === null ? null : Number(req.body.batas_minimum);
  return withTransaction(async (trx) => {
    const previous = await new sql.Request(trx)
      .input('id', sql.Int, id)
      .input('idCabang', sql.Int, idCabang)
      .query(`
        SELECT batas_minimum, stok_saat_ini
        FROM dbo.stok_cabang WITH (UPDLOCK, ROWLOCK)
        WHERE id_cabang = @idCabang AND id_item = @id
      `);
    const item = previous.recordset[0];
    if (!item) throw new AppError('ERR-STK-02', 404);
    await new sql.Request(trx)
      .input('id', sql.Int, id)
      .input('idCabang', sql.Int, idCabang)
      .input('minimum', sql.Decimal(12, 3), minimum)
      .query(`
        UPDATE dbo.stok_cabang
        SET batas_minimum = @minimum, diubah_pada = SYSUTCDATETIME()
        WHERE id_cabang = @idCabang AND id_item = @id
      `);
    await logService.log({
      transaction: trx,
      actorId: req.user!.id,
      aksi: 'BATAS_MINIMUM_DIUBAH',
      entitas: 'StokCabang',
      entitasId: id,
      dataLama: { batas_minimum: item.batas_minimum },
      dataBaru: { id_cabang: idCabang, batas_minimum: minimum },
      ip: req.ip,
    });
    return {
      id_item: id,
      id_cabang: idCabang,
      batas_minimum: minimum === null ? null : minimum.toFixed(3),
      info: minimum === null || Number(item.stok_saat_ini) <= minimum ? 'ERR-STK-05' : null,
    };
  }, { actorId: req.user?.id ?? null, ip: req.ip });
});

export const saveOperationalSettings = endpoint(async (req) => {
  const { mode_pemesanan, jadwal, persen_dp } = req.body;
  const idCabang = cabangService.resolveStaffBranchId(req.user!, req.body.id_cabang);
  return withTransaction(async (trx) => {
    await new sql.Request(trx)
      .input('idCabang', sql.Int, idCabang)
      .input('mode', sql.NVarChar(20), mode_pemesanan)
      .input('persenDp', sql.TinyInt, persen_dp ?? null)
      .input('user', sql.Int, req.user!.id)
      .query(`
        IF EXISTS (SELECT 1 FROM dbo.pengaturan_pemesanan WHERE id = @idCabang)
          UPDATE dbo.pengaturan_pemesanan SET mode = @mode, persen_dp = COALESCE(@persenDp, persen_dp), diubah_oleh = @user, diubah_pada = ${SQL_NOW_UTC} WHERE id = @idCabang;
        ELSE
          INSERT INTO dbo.pengaturan_pemesanan (id, mode, persen_dp, diubah_oleh) VALUES (@idCabang, @mode, COALESCE(@persenDp, 50), @user);
      `);
    for (const day of jadwal as Array<{ hari: string; aktif: boolean; jam_buka: string | null; jam_tutup: string | null }>) {
      await new sql.Request(trx)
        .input('idCabang', sql.Int, idCabang)
        .input('hari', sql.NVarChar(10), day.hari)
        .input('buka', sql.NVarChar(5), day.jam_buka)
        .input('tutup', sql.NVarChar(5), day.jam_tutup)
        .input('aktif', sql.Bit, day.aktif)
        .query(`
          UPDATE dbo.jadwal_operasional
          SET jam_buka = CAST(@buka AS TIME(0)),
              jam_tutup = CAST(@tutup AS TIME(0)),
              aktif = @aktif
          WHERE hari = @hari AND id_pengaturan = @idCabang;

          IF @@ROWCOUNT = 0
            INSERT INTO dbo.jadwal_operasional (hari, id_pengaturan, jam_buka, jam_tutup, aktif)
            VALUES (@hari, @idCabang, CAST(@buka AS TIME(0)), CAST(@tutup AS TIME(0)), @aktif);
        `);
    }
    await logService.log({
      transaction: trx,
      actorId: req.user!.id,
      aksi: 'PENGATURAN_OPERASIONAL_DIUBAH',
      entitas: 'PengaturanPemesanan',
      entitasId: idCabang,
      dataBaru: { id_cabang: idCabang, mode_pemesanan, jadwal, persen_dp },
      ip: req.ip,
    });
    const status = await operationalStatusInTransaction(mode_pemesanan, jadwal);
    const settings = await new sql.Request(trx)
      .input('idCabang', sql.Int, idCabang)
      .query(`SELECT persen_dp FROM dbo.pengaturan_pemesanan WHERE id = @idCabang`);
    return { id_cabang: idCabang, mode_pemesanan, status, persen_dp: Number(settings.recordset[0].persen_dp) };
  }, { actorId: req.user?.id ?? null, ip: req.ip });
});

async function operationalStatusInTransaction(
  mode: string,
  schedule: Array<{ hari: string; aktif: boolean; jam_buka: string | null; jam_tutup: string | null }>,
) {
  if (mode === 'DIBUKA_MANUAL') return 'BUKA';
  if (mode === 'DITUTUP_MANUAL') return 'TUTUP';
  const today = nowWIB().format('dddd');
  const names: Record<string, string> = {
    Monday: 'Senin', Tuesday: 'Selasa', Wednesday: 'Rabu', Thursday: 'Kamis',
    Friday: 'Jumat', Saturday: 'Sabtu', Sunday: 'Minggu',
  };
  const todaysSchedule = schedule.find((day) => day.hari === names[today]);
  const time = nowWIB().format('HH:mm');
  return todaysSchedule?.aktif && todaysSchedule.jam_buka !== null && todaysSchedule.jam_tutup !== null &&
    time >= todaysSchedule.jam_buka && time < todaysSchedule.jam_tutup ? 'BUKA' : 'TUTUP';
}

export const operationalDetail = endpoint(async (req) => {
  const idCabang = cabangService.resolveStaffBranchId(req.user!, req.body?.id_cabang);
  const pool = await getPool();
  const [settings, schedule] = await Promise.all([
    pool.request().input('idCabang', sql.Int, idCabang).query(`SELECT mode, persen_dp FROM dbo.pengaturan_pemesanan WHERE id = @idCabang`),
    pool.request().input('idCabang', sql.Int, idCabang).query(`
      SELECT hari, jam_buka, jam_tutup, aktif FROM dbo.jadwal_operasional
      WHERE id_pengaturan = @idCabang ORDER BY CASE hari WHEN 'Senin' THEN 1 WHEN 'Selasa' THEN 2
        WHEN 'Rabu' THEN 3 WHEN 'Kamis' THEN 4 WHEN 'Jumat' THEN 5 WHEN 'Sabtu' THEN 6 ELSE 7 END
    `),
  ]);
  if (!settings.recordset[0] || schedule.recordset.length !== 7) throw new AppError('ERR-OPS-02', 503);
  return {
    id_cabang: idCabang,
    mode_pemesanan: settings.recordset[0].mode,
    persen_dp: Number(settings.recordset[0].persen_dp),
    jadwal: schedule.recordset.map((day) => ({
      hari: day.hari,
      aktif: day.aktif,
      jam_buka: day.aktif ? dayjs.utc(day.jam_buka).format('HH:mm') : null,
      jam_tutup: day.aktif ? dayjs.utc(day.jam_tutup).format('HH:mm') : null,
    })),
  };
});

export const financeReport = endpoint(async (req) => {
  const currentDate = nowWIB().format('YYYY-MM-DD');
  let start: string;
  let endExclusive: string;
  if (req.body.periode === 'HARIAN') {
    if (req.body.tanggal > currentDate) throw new AppError('ERR-VAL-04', 422);
    start = req.body.tanggal;
    const nextDay = new Date(`${start}T00:00:00.000Z`);
    nextDay.setUTCDate(nextDay.getUTCDate() + 1);
    endExclusive = nextDay.toISOString().slice(0, 10);
  } else {
    const month = req.body.bulan as string;
    if (month > currentDate.slice(0, 7)) throw new AppError('ERR-VAL-04', 422);
    start = `${month}-01`;
    const [year, monthNumber] = month.split('-').map(Number);
    const nextMonth = new Date(Date.UTC(year, monthNumber, 1));
    endExclusive = `${nextMonth.getUTCFullYear()}-${String(nextMonth.getUTCMonth() + 1).padStart(2, '0')}-01`;
  }
  const pool = await getPool();
  const reportReq = pool.request()
    .input('start', sql.Date, start)
    .input('end', sql.Date, endExclusive);
  let branchClause = '';
  if (req.body.id_cabang !== undefined) {
    reportReq.input('idCabang', sql.Int, Number(req.body.id_cabang));
    branchClause = 'AND id_cabang = @idCabang';
  }
  const result = await reportReq.query(`
      SELECT id_pesanan, id_cabang, nama_cabang, status_pesanan, status_pembayaran, total_harga,
             total_diterima AS diterima, piutang
      FROM dbo.v_rekap_harian
      WHERE tanggal_wib >= @start
        AND tanggal_wib < @end
        ${branchClause}
      ORDER BY tanggal_wib, id_pesanan
    `);
  const rows = result.recordset as Array<{
    id_pesanan: number;
    status_pesanan: string;
    status_pembayaran: string;
    total_harga: number;
    diterima: number;
    piutang: number;
  }>;
  const totalSales = rows.reduce((sum, row) => sum + (row.status_pesanan === 'DIBATALKAN' ? 0 : Number(row.total_harga)), 0);
  const totalReceived = rows.reduce((sum, row) => sum + Number(row.diterima), 0);
  const totalReceivable = rows.reduce((sum, row) => sum + Math.max(0, Number(row.piutang)), 0);
  return {
    jumlah_pesanan: rows.length,
    total_penjualan: totalSales.toFixed(2),
    total_diterima: totalReceived.toFixed(2),
    total_piutang: totalReceivable.toFixed(2),
    pesanan: rows.map(({ id_pesanan, status_pembayaran }) => ({ id_pesanan, status_pembayaran })),
    ...(rows.length === 0 ? { info: 'ERR-RPT-01' } : {}),
  };
});

export const searchCustomers = endpoint(async (req) => {
  const pool = await getPool();
  const { page, page_size: pageSize } = req.body;
  const keyword = `%${req.body.kata_kunci}%`;
  const count = await pool.request()
    .input('keyword', sql.NVarChar(152), keyword)
    .query(`
      SELECT COUNT(*) AS total
      FROM dbo.pengguna
      WHERE role = 'Customer' AND (nama_lengkap LIKE @keyword OR email LIKE @keyword)
    `);
  const total = Number(count.recordset[0].total);
  const offset = pageOffset(page, pageSize, total);
  if (offset === undefined) return paginated([], page, pageSize, total);

  const result = await pool.request()
    .input('keyword', sql.NVarChar(152), keyword)
    .input('offset', sql.Int, offset)
    .input('pageSize', sql.Int, pageSize)
    .query(`
      SELECT id_pengguna, nama_lengkap, email, aktif
      FROM dbo.pengguna
      WHERE role = 'Customer' AND (nama_lengkap LIKE @keyword OR email LIKE @keyword)
      ORDER BY nama_lengkap, id_pengguna
      OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY
    `);
  return paginated(result.recordset, page, pageSize, total);
});

export const resetCustomerPassword: RequestHandler = async (req, res, next) => {
  try {
    const temporaryPassword = `Efdi${crypto.randomBytes(9).toString('base64url')}9`;
    const passwordHash = await bcrypt.hash(temporaryPassword, 12);
    const id = Number(req.params.id_pengguna);
    const result = await withTransaction(async (trx) => {
      const customer = await new sql.Request(trx)
        .input('id', sql.Int, id)
        .input('email', sql.NVarChar(150), String(req.body.email_customer).toLowerCase())
        .query(`
          SELECT id_pengguna FROM dbo.pengguna WITH (UPDLOCK, ROWLOCK)
          WHERE id_pengguna = @id AND LOWER(email) = @email AND role = 'Customer' AND aktif = 1
        `);
      if (!customer.recordset[0]) throw new AppError('ERR-CUST-01', 404);
      await new sql.Request(trx)
        .input('id', sql.Int, id)
        .input('hash', sql.NVarChar(255), passwordHash)
        .query(`
          UPDATE dbo.pengguna
          SET password_hash = @hash, jumlah_gagal = 0, terkunci_sampai = NULL
          WHERE id_pengguna = @id
        `);
      await logService.log({
        transaction: trx,
        actorId: req.user!.id,
        aksi: 'RESET_PASSWORD',
        entitas: 'Pengguna',
        entitasId: id,
        ip: req.ip,
      });
      return { id_pengguna: id };
    }, { actorId: req.user?.id ?? null, ip: req.ip });
    res.setHeader('Cache-Control', 'no-store');
    return ok(res, { ...result, password_sementara: temporaryPassword });
  } catch (error) {
    next(error);
  }
};

// Add-on writes share the product audit context and database triggers.
export const searchAddonGroups = endpoint((req) => addonService.listAddonGroups(req.body));
export const createAddonGroup = endpoint((req) => addonService.createAddonGroup(req.body, requestContext(req)), 201);
export const updateAddonGroup = endpoint((req) => addonService.updateAddonGroup(Number(req.params.id_grup_addon), req.body, requestContext(req)));
export const searchAddonOptions = endpoint((req) => addonService.listAddonOptions(req.body));
export const createAddonOption = endpoint((req) => addonService.createAddonOption(req.body, requestContext(req)), 201);
export const updateAddonOption = endpoint((req) => addonService.updateAddonOption(Number(req.params.id_opsi), req.body, requestContext(req)));
export const attachAddonGroup = endpoint((req) => addonService.attachProductAddonGroup(
  Number(req.params.id_produk), req.body.id_grup_addon, req.body.urutan, requestContext(req),
));
export const detachAddonGroup = endpoint((req) => addonService.detachProductAddonGroup(
  Number(req.params.id_produk), req.body.id_grup_addon, requestContext(req),
));

export const searchSuppliers = endpoint((req) => supplierService.listSuppliers({
  kata_kunci: req.body.kata_kunci,
  aktif: req.user!.role === 'Admin' ? true : req.body.aktif,
}));
export const createSupplier = endpoint((req) => supplierService.createSupplier(req.body, requestContext(req)), 201);
export const updateSupplier = endpoint((req) => supplierService.updateSupplier(Number(req.params.id_supplier), req.body, requestContext(req)));
export const setSupplierActive = endpoint((req) => supplierService.setSupplierActive(Number(req.params.id_supplier), req.body.aktif, requestContext(req)));

export const searchSupplierPurchases = endpoint((req) => supplierService.listPurchases(req.user!, req.body));
export const createSupplierPurchase = endpoint((req) => supplierService.createPurchase(req.user!, {
  id_cabang: req.body.id_cabang,
  id_supplier: req.body.id_supplier,
  tanggal_beli: req.body.tanggal_beli,
  catatan: req.body.catatan,
  items: req.body.items.map((it: { id_item: number; jumlah: string; harga_satuan: string }) => ({
    id_item: it.id_item,
    jumlah: Number(it.jumlah),
    harga_satuan: Number(it.harga_satuan),
  })),
}, req.ip), 201);

export const searchPegawai = endpoint((req) => pegawaiService.listPegawai(req.user!, req.body));
export const createPegawai = endpoint((req) => pegawaiService.createPegawai({
  ...req.body,
  gaji_pokok: req.body.gaji_pokok !== undefined ? Number(req.body.gaji_pokok) : undefined,
}, requestContext(req)), 201);
export const updatePegawai = endpoint((req) => pegawaiService.updatePegawai(
  Number(req.params.id_pengguna),
  { ...req.body, gaji_pokok: Number(req.body.gaji_pokok) },
  requestContext(req),
));

export const searchPenggajian = endpoint((req) => pegawaiService.listPenggajian(req.user!, req.body));
export const createPenggajian = endpoint((req) => pegawaiService.createPenggajian(req.user!, {
  id_pegawai: req.body.id_pegawai,
  periode: req.body.periode,
  gaji_pokok: req.body.gaji_pokok !== undefined ? Number(req.body.gaji_pokok) : undefined,
  tunjangan: req.body.tunjangan !== undefined ? Number(req.body.tunjangan) : undefined,
  potongan: req.body.potongan !== undefined ? Number(req.body.potongan) : undefined,
  metode_bayar: req.body.metode_bayar,
  catatan: req.body.catatan,
}, req.ip), 201);
export const markPenggajianPaid = endpoint((req) => pegawaiService.markPenggajianPaid(
  req.user!,
  Number(req.params.id_penggajian),
  req.body.metode_bayar,
  req.ip,
));

export const orderDetail = endpoint(async (req) => {
  const pool = await getPool();
  const id = Number(req.params.id_pesanan);
  const order = await pool.request().input('id', sql.Int, id).query(`
    SELECT p.*, c.nama_cabang, c.alamat AS alamat_cabang, n.nomor_nota, n.nominal_dp, n.sisa_pembayaran AS sisa_nota,
           dbo.fn_sisa_berjalan(p.id_pesanan) AS sisa_pembayaran
    FROM dbo.pesanan p
    JOIN dbo.cabang c ON c.id_cabang = p.id_cabang
    LEFT JOIN dbo.nota_digital n ON n.id_pesanan = p.id_pesanan
    WHERE p.id_pesanan = @id
  `);
  const row = order.recordset[0];
  if (!row) throw new AppError('ERR-ORD-01', 404);
  if (req.user!.role === 'Admin' && Number(row.id_cabang) !== req.user!.idCabang) {
    throw new AppError('ERR-AUTH-03', 403, 'Admin hanya dapat melihat detail pesanan cabangnya sendiri');
  }
  return {
    ...row,
    tanggal_acara: dayjs.utc(row.tanggal_acara).format('YYYY-MM-DD'),
    waktu_acara: dayjs.utc(row.waktu_acara).format('HH:mm'),
    dibuat_pada: toWIB(row.dibuat_pada),
    total_harga: Number(row.total_harga).toFixed(2),
    nominal_dp: row.nominal_dp == null ? null : Number(row.nominal_dp).toFixed(2),
    sisa_nota: row.sisa_nota == null ? null : Number(row.sisa_nota).toFixed(2),
    sisa_pembayaran: Number(row.sisa_pembayaran).toFixed(2),
    rincian: await getOrderDetailsWithAddons(pool, id),
  };
});

// Date-only filters mean midnight WIB; sampai is exclusive, matching the SP.
function auditDate(value: string | null): Date | null {
  if (!value) return null;
  return new Date(value.length === 10 ? `${value}T00:00:00+07:00` : value);
}

export const auditLog = endpoint(async (req) => {
  const { aksi, entitas, dari, sampai, max_baris } = req.body;
  const result = await queryWithContext(requestContext(req), (request) => request
    .input('caller', sql.Int, req.user!.id)
    .input('ip', sql.NVarChar(45), (req.ip || '0.0.0.0').slice(0, 45))
    .input('aksi', sql.NVarChar(50), aksi)
    .input('entitas', sql.NVarChar(50), entitas)
    .input('dari', sql.DateTime2(0), auditDate(dari))
    .input('sampai', sql.DateTime2(0), auditDate(sampai))
    .input('max', sql.Int, max_baris), `
      EXEC dbo.sp_lihat_audit_log @id_pemanggil = @caller, @alamat_ip = @ip,
        @aksi = @aksi, @entitas = @entitas, @dari = @dari, @sampai = @sampai, @max_baris = @max;
    `);
  return result.recordset.map((row) => ({ ...row, waktu: toWIB(row.waktu) }));
});

const inventoryUsed = `EXISTS (SELECT 1 FROM dbo.komposisi_paket WHERE id_item = @id)
  OR EXISTS (SELECT 1 FROM dbo.komposisi_addon WHERE id_item = @id)
  OR EXISTS (SELECT 1 FROM dbo.mutasi_stok WHERE id_item = @id)`;

export const updateInventoryItem = endpoint(async (req) => withTransaction(async (trx) => {
  const id = Number(req.params.id_item);
  const { nama_item, tipe, satuan, batas_minimum, aktif } = req.body;
  const existing = await new sql.Request(trx).input('id', sql.Int, id).query(`
    SELECT satuan, CASE WHEN ${inventoryUsed} THEN 1 ELSE 0 END AS digunakan
    FROM dbo.item_inventaris WITH (UPDLOCK, HOLDLOCK) WHERE id_item = @id
  `);
  const row = existing.recordset[0];
  if (!row) throw new AppError('ERR-STK-02', 404);
  if (row.satuan !== satuan && row.digunakan) {
    throw new AppError('ERR-STK-04', 409, 'Satuan item yang sudah digunakan tidak dapat diubah');
  }
  await new sql.Request(trx).input('id', sql.Int, id)
    .input('nama', sql.NVarChar(100), nama_item).input('tipe', sql.NVarChar(20), tipe)
    .input('satuan', sql.NVarChar(10), satuan).input('aktif', sql.Bit, aktif)
    .input('minimum', sql.Decimal(12, 3), batas_minimum == null ? null : Number(batas_minimum))
    .query(`UPDATE dbo.item_inventaris SET nama_item = @nama, tipe = @tipe, satuan = @satuan,
      aktif = @aktif, batas_minimum = @minimum, diubah_pada = SYSUTCDATETIME() WHERE id_item = @id`);
  await logService.log({ transaction: trx, actorId: req.user!.id, ip: req.ip,
    aksi: 'ITEM_INVENTARIS_DIUBAH', entitas: 'ItemInventaris', entitasId: id, dataBaru: req.body });
  return { id_item: id, aktif };
}, requestContext(req)));

export const setInventoryItemActive = endpoint(async (req) => withTransaction(async (trx) => {
  const id = Number(req.params.id_item);
  const existing = await new sql.Request(trx).input('id', sql.Int, id).query(`
    SELECT id_item, aktif
    FROM dbo.item_inventaris WITH (UPDLOCK, HOLDLOCK) WHERE id_item = @id
  `);
  const item = existing.recordset[0];
  if (!item) throw new AppError('ERR-STK-02', 404);
  const aktif = req.body.aktif as boolean;
  if (Boolean(item.aktif) !== aktif) {
    await new sql.Request(trx).input('id', sql.Int, id).input('aktif', sql.Bit, aktif).query(`
      UPDATE dbo.item_inventaris
      SET aktif = @aktif, diubah_pada = SYSUTCDATETIME()
      WHERE id_item = @id
    `);
    await logService.log({
      transaction: trx,
      actorId: req.user!.id,
      ip: req.ip,
      aksi: aktif ? 'ITEM_INVENTARIS_DIAKTIFKAN' : 'ITEM_INVENTARIS_DINONAKTIFKAN',
      entitas: 'ItemInventaris',
      entitasId: id,
      dataLama: { aktif: Boolean(item.aktif) },
      dataBaru: { aktif },
    });
  }
  return { id_item: id, aktif };
}, requestContext(req)));

export const replyReview = endpoint(async (req) => {
  const reviewId = Number(req.params.id_ulasan);
  return reviewService.replyProductReview({
    reviewId,
    staffId: req.user!.id,
    balasan: String(req.body.balasan),
    ip: req.ip,
  });
});

export const setReviewVisibility = endpoint(async (req) => {
  const reviewId = Number(req.params.id_ulasan);
  return reviewService.setReviewVisibility({
    reviewId,
    staffId: req.user!.id,
    tampil: Boolean(req.body.tampil),
    ip: req.ip,
  });
});
