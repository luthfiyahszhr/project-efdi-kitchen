import fs from 'fs/promises';
import path from 'path';
import PDFDocument from 'pdfkit';
import type { Request, RequestHandler } from 'express';
import { dayjs, nowWIB, toWIB } from '../utils/datetime';
import { getPool, sql } from '../config/database';
import { env } from '../config/env';
import { AppError } from '../utils/errors';
import { ok } from '../utils/response';
import * as orderService from '../services/pesanan.service';
import * as paymentService from '../services/pembayaran.service';
import * as cancellationService from '../services/pembatalan.service';
import * as operationalService from '../services/operasional.service';
import * as cabangService from '../services/cabang.service';
import * as reviewService from '../services/ulasan.service';
import { getActiveMenuAddonsByProduct } from '../services/addon.service';
import {
  getPhotoBuffer,
  getPhotoStream,
  isS3NotFoundError,
} from '../services/storage.service';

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

export const catalogSearch = endpoint(async (req) => {
  const { kata_kunci, jenis_paket, harga_min, harga_max } = req.body;
  const pool = await getPool();
  const query = pool.request();
  query.input('keyword', sql.NVarChar(100), `%${kata_kunci}%`);
  const conditions = ['aktif = 1', '(nama_paket LIKE @keyword OR isi_paket LIKE @keyword)'];
  if (jenis_paket) {
    query.input('jenis', sql.NVarChar(50), jenis_paket);
    conditions.push('jenis_paket = @jenis');
  }
  if (harga_min !== undefined) {
    query.input('hargaMin', sql.Decimal(12, 2), Number(harga_min));
    conditions.push('harga_per_porsi >= @hargaMin');
  }
  if (harga_max !== undefined) {
    query.input('hargaMax', sql.Decimal(12, 2), Number(harga_max));
    conditions.push('harga_per_porsi <= @hargaMax');
  }

  const [result, addonsByProduct, ratingsByProduct] = await Promise.all([
    query.query(`
      SELECT id_produk, nama_paket, jenis_paket, deskripsi, isi_paket, harga_per_porsi,
             CASE WHEN foto_path IS NULL THEN NULL ELSE CONCAT('/media/produk/', id_produk, '?v=', LOWER(CONVERT(VARCHAR(32), HASHBYTES('MD5', foto_path), 2))) END AS foto_url
      FROM dbo.produk
      WHERE ${conditions.join(' AND ')}
      ORDER BY nama_paket
    `),
    getActiveMenuAddonsByProduct(),
    reviewService.getRatingSummariesByProduct(),
  ]);

  return {
    produk: result.recordset.map((row) => {
      const ratingSummary = ratingsByProduct.get(row.id_produk);
      return {
        id_produk: row.id_produk,
        nama_paket: row.nama_paket,
        jenis_paket: row.jenis_paket,
        deskripsi: row.deskripsi,
        isi_paket: row.isi_paket,
        harga_per_porsi: Number(row.harga_per_porsi).toFixed(2),
        foto_url: row.foto_url,
        grupAddOn: addonsByProduct.get(row.id_produk) ?? [],
        rata_rating: ratingSummary?.rataRating ?? null,
        jumlah_ulasan: ratingSummary?.jumlahUlasan ?? 0,
      };
    }),
    ...(result.recordset.length === 0 ? { info: 'ERR-CAT-01' } : {}),
  };
});

export const catalogDetail = endpoint(async (req) => {
  const id = Number(req.params.id_produk);
  const pool = await getPool();
  const [result, addonsByProduct, ratingsByProduct] = await Promise.all([
    pool.request()
      .input('id', sql.Int, id)
      .query(`
        SELECT id_produk, nama_paket, jenis_paket, deskripsi, isi_paket, harga_per_porsi,
               CASE WHEN foto_path IS NULL THEN NULL ELSE CONCAT('/media/produk/', id_produk, '?v=', LOWER(CONVERT(VARCHAR(32), HASHBYTES('MD5', foto_path), 2))) END AS foto_url,
               aktif
        FROM dbo.produk
        WHERE id_produk = @id AND aktif = 1
      `),
    getActiveMenuAddonsByProduct(id),
    reviewService.getRatingSummariesByProduct(id),
  ]);
  if (!result.recordset[0]) throw new AppError('ERR-CAT-04', 409, 'Paket tidak tersedia, pilih paket lain');
  const product = result.recordset[0];
  const ratingSummary = ratingsByProduct.get(id);
  return {
    ...product,
    harga_per_porsi: Number(product.harga_per_porsi).toFixed(2),
    grupAddOn: addonsByProduct.get(id) ?? [],
    rata_rating: ratingSummary?.rataRating ?? null,
    jumlah_ulasan: ratingSummary?.jumlahUlasan ?? 0,
  };
});

export const listProductReviews = endpoint(async (req) => {
  const id = Number(req.params.id_produk);
  return reviewService.getProductReviews(id, req.user);
});

export const createProductReview = endpoint(async (req) => {
  const productId = Number(req.params.id_produk);
  const { id_pesanan, rating, komentar } = req.body;
  return reviewService.createProductReview({
    productId,
    orderId: Number(id_pesanan),
    userId: req.user!.id,
    rating: Number(rating),
    komentar: String(komentar),
    ip: req.ip,
  });
}, 201);

export const operationalStatus = endpoint(async (req) => {
  const idCabang = req.body?.id_cabang ? Number(req.body.id_cabang) : 1;
  const result = await operationalService.cekStatus(idCabang);
  return { ...result, id_cabang: idCabang, waktu_server: nowWIB().format() };
});

export const operationalBranches = endpoint(async () => {
  const branches = await cabangService.listCabang(true);
  const items = await Promise.all(
    branches.map(async (b) => {
      try {
        const st = await operationalService.cekStatus(b.id_cabang);
        return { ...b, ...st };
      } catch {
        return {
          ...b,
          status: 'TUTUP' as const,
          persen_dp: 50,
          mode_pemesanan: null,
          jam_buka_berikutnya: null,
          tanpa_jadwal: true,
        };
      }
    }),
  );
  return { cabang: items, waktu_server: nowWIB().format() };
});

export const createOrder = endpoint(async (req) => {
  const user = req.user!;
  const expectedChannel = user.role === 'Customer' ? 'ONLINE' : 'DATANG_LANGSUNG';
  if (req.body.kanal !== expectedChannel) {
    throw new AppError('ERR-VAL-06', 422, 'Kanal pesanan tidak sesuai dengan role pengguna');
  }
  const data = await orderService.create({ user, payload: req.body, ip: req.ip });
  return data;
}, 201);

export const uploadPayment = endpoint(async (req) => {
  if (!req.file) throw new AppError('ERR-VAL-05', 422, 'File bukti wajib diunggah');
  const pool = await getPool();
  const orderResult = await pool.request()
    .input('id', sql.Int, Number(req.params.id_pesanan))
    .query(`SELECT kode_pesanan FROM dbo.pesanan WHERE id_pesanan = @id`);
  const kode = orderResult.recordset[0]?.kode_pesanan;
  if (!kode) throw new AppError('ERR-ORD-01', 404);

  const result = await paymentService.uploadBukti({
    user: req.user!,
    kode,
    body: req.body,
    file: req.file,
    ip: req.ip,
  });
  return {
    id_pembayaran: result.id_pembayaran,
    status: result.status,
    status_pembayaran: result.status_pembayaran_pesanan,
  };
}, 201);

async function findOrder(req: Request) {
  const user = req.user!;
  const isCustomer = user.role === 'Customer';
  const pool = await getPool();
  const request = pool.request();
  let where: string;
  if (isCustomer) {
    const { kode_pesanan, no_kontak } = req.body;
    request.input('kode', sql.NVarChar(10), kode_pesanan);
    request.input('kontak', sql.NVarChar(20), no_kontak);
    request.input('userId', sql.Int, user.id);
    where = 'p.kode_pesanan = @kode AND p.no_kontak = @kontak AND p.id_pelanggan = @userId';
  } else {
    request.input('id', sql.Int, Number(req.body.id_pesanan));
    if (user.role === 'Admin') {
      request.input('idCabang', sql.Int, user.idCabang ?? 0);
      where = 'p.id_pesanan = @id AND p.id_cabang = @idCabang';
    } else {
      where = 'p.id_pesanan = @id';
    }
  }
  const result = await request.query(`
    SELECT p.id_pesanan, p.kode_pesanan, p.id_cabang, c.kode_cabang, c.nama_cabang, c.kota, c.alamat AS alamat_cabang, c.no_kontak AS kontak_cabang,
           p.nama_pelanggan, p.no_kontak, p.id_pelanggan,
           p.tanggal_acara, p.waktu_acara, p.catatan, p.kanal, p.metode_pengambilan, p.alamat_pengiriman,
           p.status_pesanan, p.status_pembayaran, p.total_harga,
           n.nomor_nota, n.total_tagihan, n.nominal_dp, n.sisa_pembayaran
    FROM dbo.pesanan p
    JOIN dbo.cabang c ON c.id_cabang = p.id_cabang
    LEFT JOIN dbo.nota_digital n ON n.id_pesanan = p.id_pesanan
    WHERE ${where}
  `);
  const order = result.recordset[0];
  if (!order) throw new AppError('ERR-ORD-01', 404);
  return { pool, order };
}

export async function getOrderDetailsWithAddons(pool: sql.ConnectionPool, idPesanan: number) {
  const [detailRes, addonRes] = await Promise.all([
    pool.request()
      .input('id', sql.Int, idPesanan)
      .query(`
        SELECT dp.id_detail, dp.id_produk, pr.nama_paket, pr.jenis_paket,
               dp.jumlah_porsi, dp.harga_satuan, dp.subtotal
        FROM dbo.detail_pesanan dp
        JOIN dbo.produk pr ON pr.id_produk = dp.id_produk
        WHERE dp.id_pesanan = @id
        ORDER BY dp.id_detail
      `),
    pool.request()
      .input('id', sql.Int, idPesanan)
      .query(`
        SELECT dpa.id_detail, dpa.id_opsi, dpa.nama_opsi, dpa.harga_tambahan
        FROM dbo.detail_pesanan_addon dpa
        JOIN dbo.detail_pesanan dp ON dp.id_detail = dpa.id_detail
        WHERE dp.id_pesanan = @id
        ORDER BY dpa.id_detail_addon
      `),
  ]);

  const addonsByDetail = new Map<number, Array<{ id_opsi: number; nama_opsi: string; harga_tambahan: string }>>();
  for (const row of addonRes.recordset) {
    const list = addonsByDetail.get(row.id_detail) ?? [];
    list.push({
      id_opsi: row.id_opsi,
      nama_opsi: row.nama_opsi,
      harga_tambahan: Number(row.harga_tambahan).toFixed(2),
    });
    addonsByDetail.set(row.id_detail, list);
  }

  return detailRes.recordset.map((row) => ({
    id_detail: row.id_detail,
    id_produk: row.id_produk,
    nama_paket: row.nama_paket,
    jenis_paket: row.jenis_paket,
    jumlah_porsi: row.jumlah_porsi,
    harga_satuan: Number(row.harga_satuan).toFixed(2),
    subtotal: Number(row.subtotal).toFixed(2),
    addons: addonsByDetail.get(row.id_detail) ?? [],
  }));
}

async function orderStatusData(req: Request) {
  const { pool, order } = await findOrder(req);
  const [history, balance, rincian] = await Promise.all([
    pool.request().input('id', sql.Int, order.id_pesanan).query(`
      SELECT status, waktu FROM dbo.riwayat_status_pesanan
      WHERE id_pesanan = @id ORDER BY waktu, id_riwayat
    `),
    pool.request().input('id', sql.Int, order.id_pesanan).query(`
      SELECT dbo.fn_sisa_berjalan(@id) AS sisa
    `),
    getOrderDetailsWithAddons(pool, order.id_pesanan),
  ]);
  return {
    id_pesanan: order.id_pesanan,
    kode_pesanan: order.kode_pesanan,
    id_cabang: order.id_cabang,
    nama_cabang: order.nama_cabang,
    alamat_cabang: order.alamat_cabang,
    metode_pengambilan: order.metode_pengambilan,
    alamat_pengiriman: order.alamat_pengiriman ?? null,
    nama_pelanggan: order.nama_pelanggan,
    tanggal_acara: dayjs.utc(order.tanggal_acara).format('YYYY-MM-DD'),
    waktu_acara: dayjs.utc(order.waktu_acara).format('HH:mm'),
    status_pesanan: order.status_pesanan,
    status_pembayaran: order.status_pembayaran,
    total_tagihan: Number(order.total_harga).toFixed(2),
    nominal_dp: order.nominal_dp !== null && order.nominal_dp !== undefined
      ? Number(order.nominal_dp).toFixed(2)
      : undefined,
    sisa_pembayaran: Number(balance.recordset[0]?.sisa ?? order.total_harga).toFixed(2),
    nomor_nota: order.nomor_nota ?? null,
    rincian,
    riwayat_status: history.recordset.map((entry) => ({
      ...entry,
      waktu: toWIB(entry.waktu),
    })),
  };
}

export const orderStatus = endpoint(orderStatusData);

function formatRupiahPdf(value: number | string): string {
  return `Rp${Number(value).toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

async function createNotaPdf(req: Request): Promise<{ nomor_nota: string; filename: string; mime_type: string; content_base64: string }> {
  const { pool, order } = await findOrder(req);
  const [nota, rincian] = await Promise.all([
    pool.request()
      .input('id', sql.Int, order.id_pesanan)
      .query(`
        SELECT nomor_nota, total_tagihan, nominal_dp, sisa_pembayaran, diterbitkan_pada
        FROM dbo.nota_digital WHERE id_pesanan = @id
      `),
    getOrderDetailsWithAddons(pool, order.id_pesanan),
  ]);
  const note = nota.recordset[0];
  if (!note) throw new AppError('ERR-SYS-02', 500, 'Nota digital belum tersedia');

  const document = new PDFDocument({ size: 'A4', margin: 48 });
  const chunks: Buffer[] = [];
  const pdf = new Promise<Buffer>((resolve, reject) => {
    document.on('data', (chunk: Buffer) => chunks.push(chunk));
    document.on('end', () => resolve(Buffer.concat(chunks)));
    document.on('error', reject);
  });

  document.fontSize(18).text('Efdi Kitchen', { align: 'center' });
  document.fontSize(10).text(`${order.nama_cabang} — ${order.alamat_cabang}`, { align: 'center' });
  document.moveDown().fontSize(13).text(`Nota: ${note.nomor_nota}`);
  document.fontSize(10)
    .text(`Cabang: ${order.nama_cabang}`)
    .text(`Kode pesanan: ${order.kode_pesanan}`)
    .text(`Metode: ${order.metode_pengambilan === 'DELIVERY' ? 'Delivery (Gratis Ongkir)' : 'Ambil Sendiri di Cabang'}`);
  if (order.metode_pengambilan === 'DELIVERY' && order.alamat_pengiriman) {
    document.text(`Alamat pengiriman: ${order.alamat_pengiriman}`);
  }
  document
    .text(`Nama pelanggan: ${order.nama_pelanggan}`)
    .text(`Tanggal acara: ${dayjs.utc(order.tanggal_acara).format('YYYY-MM-DD')} ${dayjs.utc(order.waktu_acara).format('HH:mm')} WIB`)
    .text(`Status pembayaran: ${order.status_pembayaran}`)
    .text(`Diterbitkan pada: ${toWIB(note.diterbitkan_pada)}`);

  document.moveDown().fontSize(11).text('Rincian pesanan:');
  document.fontSize(10);
  for (const row of rincian) {
    document.text(
      `• ${row.nama_paket} — ${row.jumlah_porsi} porsi x ${formatRupiahPdf(row.harga_satuan)} = ${formatRupiahPdf(row.subtotal)}`,
    );
    if (row.addons.length > 0) {
      const addonSummary = row.addons
        .map((a) => (Number(a.harga_tambahan) > 0 ? `${a.nama_opsi} (+${formatRupiahPdf(a.harga_tambahan)})` : a.nama_opsi))
        .join(', ');
      document.fontSize(9).fillColor('#444444').text(`    Pilihan/Add-On: ${addonSummary}`).fillColor('#000000').fontSize(10);
    }
  }

  document.moveDown()
    .text(`Total tagihan: ${formatRupiahPdf(note.total_tagihan)}`)
    .text(`Nominal DP minimum: ${formatRupiahPdf(note.nominal_dp)}`)
    .text(`Sisa pembayaran awal: ${formatRupiahPdf(note.sisa_pembayaran)}`);
  document.end();

  const content = await pdf;
  return {
    nomor_nota: note.nomor_nota,
    filename: `${note.nomor_nota}.pdf`,
    mime_type: 'application/pdf',
    content_base64: content.toString('base64'),
  };
}

export const downloadNota = endpoint(createNotaPdf);

export const cancelOrder = endpoint(async (req) => {
  const pool = await getPool();
  const result = await pool.request()
    .input('id', sql.Int, Number(req.params.id_pesanan))
    .query(`SELECT kode_pesanan FROM dbo.pesanan WHERE id_pesanan = @id`);
  const kode = result.recordset[0]?.kode_pesanan;
  if (!kode) throw new AppError('ERR-ORD-01', 404);
  return cancellationService.cancel({
    user: req.user!,
    kode,
    alasan: req.body.alasan_pembatalan,
    ip: req.ip,
  });
}, 200);

export const updateOrderSchedule = endpoint(async (req) => {
  return orderService.updatePickupDate({
    user: req.user!,
    idPesanan: Number(req.params.id_pesanan),
    tanggalAcara: req.body.tanggal_acara,
    waktuAcara: req.body.waktu_acara,
    ip: req.ip,
  });
}, 200);

function inferImageContentType(key: string): string {
  const ext = path.extname(key).toLowerCase();
  if (ext === '.png') return 'image/png';
  return 'image/jpeg';
}

export const serveProductImage: RequestHandler = async (req, res, next) => {
  try {
    const id = Number(req.params.id_produk);
    if (!Number.isInteger(id) || id < 1) throw new AppError('ERR-CAT-04', 404);
    const pool = await getPool();
    const result = await pool.request()
      .input('id', sql.Int, id)
      .query(`SELECT foto_path FROM dbo.produk WHERE id_produk = @id AND aktif = 1`);
    const storedKey = result.recordset[0]?.foto_path;
    if (typeof storedKey !== 'string' || !storedKey) throw new AppError('ERR-CAT-04', 404);

    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    const hasVersion = typeof req.query.v === 'string' && req.query.v.length > 0;
    res.setHeader(
      'Cache-Control',
      hasVersion ? 'public, max-age=31536000, immutable' : 'no-cache'
    );

    try {
      const { stream, contentType, contentLength } = await getPhotoStream(storedKey);
      res.setHeader('Content-Type', contentType || inferImageContentType(storedKey));
      if (contentLength !== undefined) {
        res.setHeader('Content-Length', String(contentLength));
      }
      stream.on('error', (streamError) => {
        if (!res.headersSent) next(streamError);
        else res.destroy(streamError);
      });
      stream.pipe(res);
      return;
    } catch (error) {
      if (!isS3NotFoundError(error)) throw error;

      // Fallback untuk foto lama yang masih tersimpan di disk lokal sebelum migrasi ke Garage
      const filename = path.basename(storedKey);
      const filePath = path.resolve(env.upload.dir, filename);
      if (!filePath.startsWith(path.resolve(env.upload.dir) + path.sep)) throw new AppError('ERR-CAT-04', 404);
      return res.sendFile(filePath, (sendError) => {
        if (sendError && !res.headersSent) {
          if ((sendError as NodeJS.ErrnoException).code === 'ENOENT') {
            next(new AppError('ERR-CAT-04', 404));
          } else {
            next(sendError);
          }
        }
      });
    }
  } catch (error) {
    next(error);
  }
};

export const paymentProofImagePath = (storedPath: string) => path.resolve(env.upload.dir, path.basename(storedPath));
export const readPaymentProof = async (storedPath: string): Promise<Buffer> => {
  try {
    const { buffer } = await getPhotoBuffer(storedPath);
    return buffer;
  } catch (error) {
    if (!isS3NotFoundError(error)) throw error;
    // Fallback untuk bukti pembayaran lama di disk lokal
    return fs.readFile(paymentProofImagePath(storedPath));
  }
};
