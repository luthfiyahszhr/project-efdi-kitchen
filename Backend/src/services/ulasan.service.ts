import { getPool, sql, withTransaction } from '../config/database';
import type { AuthUser } from '../types/express';
import { dayjs, toWIB } from '../utils/datetime';
import { AppError } from '../utils/errors';
import * as logService from './log.service';

export interface ProductRatingSummary {
  rataRating: number | null;
  jumlahUlasan: number;
}

export interface ProductReviewItem {
  id_ulasan: number;
  id_produk: number;
  id_pesanan: number;
  kode_pesanan: string;
  id_pengguna: number;
  nama_pelanggan: string;
  rating: number;
  komentar: string;
  balasan_admin: string | null;
  nama_pembalas: string | null;
  role_pembalas: string | null;
  dibalas_pada: string | null;
  tampil: boolean;
  dibuat_pada: string;
  terverifikasi: true;
}

export interface EligibleReviewOrder {
  id_pesanan: number;
  kode_pesanan: string;
  tanggal_acara: string;
}

export interface ProductReviewsResult {
  id_produk: number;
  rata_rating: number | null;
  jumlah_ulasan: number;
  distribusi: Record<'1' | '2' | '3' | '4' | '5', number>;
  ulasan: ProductReviewItem[];
  eligible_orders: EligibleReviewOrder[];
}

function isMissingTableError(error: unknown): boolean {
  const err = error as { number?: number; originalError?: { info?: { number?: number } } };
  return err?.number === 208 || err?.originalError?.info?.number === 208;
}

export async function getRatingSummariesByProduct(
  productId?: number
): Promise<Map<number, ProductRatingSummary>> {
  const map = new Map<number, ProductRatingSummary>();
  try {
    const pool = await getPool();
    const request = pool.request();
    let whereClause = 'WHERE tampil = 1';
    if (productId !== undefined) {
      request.input('productId', sql.Int, productId);
      whereClause += ' AND id_produk = @productId';
    }
    const result = await request.query(`
      SELECT
        id_produk,
        COUNT(*) AS jumlah_ulasan,
        CAST(AVG(CAST(rating AS DECIMAL(4,2))) AS DECIMAL(4,2)) AS rata_rating
      FROM dbo.ulasan_produk
      ${whereClause}
      GROUP BY id_produk
    `);

    for (const row of result.recordset) {
      map.set(Number(row.id_produk), {
        rataRating: row.rata_rating === null ? null : Number(Number(row.rata_rating).toFixed(1)),
        jumlahUlasan: Number(row.jumlah_ulasan ?? 0),
      });
    }
  } catch (error) {
    if (isMissingTableError(error)) return map;
    throw error;
  }
  return map;
}

export async function getProductReviews(
  productId: number,
  viewer?: AuthUser
): Promise<ProductReviewsResult> {
  const pool = await getPool();
  const isStaff = viewer?.role === 'Admin' || viewer?.role === 'Owner';

  const productCheck = await pool.request()
    .input('id', sql.Int, productId)
    .query(`
      SELECT TOP 1 id_produk
      FROM dbo.produk
      WHERE id_produk = @id ${isStaff ? '' : 'AND aktif = 1'}
    `);
  if (!productCheck.recordset[0]) {
    throw new AppError('ERR-CAT-01', 404, 'Produk tidak ditemukan');
  }

  let reviewRows: Array<Record<string, unknown>> = [];
  let eligibleOrders: EligibleReviewOrder[] = [];

  try {
    const reviewsResult = await pool.request()
      .input('productId', sql.Int, productId)
      .query(`
        SELECT
          u.id_ulasan,
          u.id_produk,
          u.id_pesanan,
          ps.kode_pesanan,
          u.id_pengguna,
          pg.nama_lengkap AS nama_pelanggan,
          u.rating,
          u.komentar,
          u.balasan_admin,
          pm.nama_lengkap AS nama_pembalas,
          pm.role AS role_pembalas,
          u.dibalas_pada,
          u.tampil,
          u.dibuat_pada
        FROM dbo.ulasan_produk u
        JOIN dbo.pengguna pg ON pg.id_pengguna = u.id_pengguna
        JOIN dbo.pesanan ps ON ps.id_pesanan = u.id_pesanan
        LEFT JOIN dbo.pengguna pm ON pm.id_pengguna = u.dibalas_oleh
        WHERE u.id_produk = @productId
          ${isStaff ? '' : 'AND u.tampil = 1'}
        ORDER BY u.dibuat_pada DESC, u.id_ulasan DESC
      `);
    reviewRows = reviewsResult.recordset as Array<Record<string, unknown>>;

    if (viewer?.role === 'Customer') {
      const eligibleResult = await pool.request()
        .input('userId', sql.Int, viewer.id)
        .input('productId', sql.Int, productId)
        .query(`
          SELECT DISTINCT
            p.id_pesanan,
            p.kode_pesanan,
            p.tanggal_acara,
            p.dibuat_pada
          FROM dbo.pesanan p
          JOIN dbo.detail_pesanan d ON d.id_pesanan = p.id_pesanan
          WHERE p.id_pelanggan = @userId
            AND p.status_pesanan = N'SELESAI'
            AND d.id_produk = @productId
            AND NOT EXISTS (
              SELECT 1
              FROM dbo.ulasan_produk u
              WHERE u.id_pesanan = p.id_pesanan
                AND u.id_produk = @productId
            )
          ORDER BY p.dibuat_pada DESC, p.id_pesanan DESC
        `);

      eligibleOrders = eligibleResult.recordset.map((row) => ({
        id_pesanan: Number(row.id_pesanan),
        kode_pesanan: String(row.kode_pesanan),
        tanggal_acara: dayjs.utc(row.tanggal_acara).format('YYYY-MM-DD'),
      }));
    }
  } catch (error) {
    if (!isMissingTableError(error)) throw error;
  }

  const distribusi: Record<'1' | '2' | '3' | '4' | '5', number> = {
    '1': 0,
    '2': 0,
    '3': 0,
    '4': 0,
    '5': 0,
  };

  let visibleSum = 0;
  let visibleCount = 0;

  const ulasan: ProductReviewItem[] = reviewRows.map((row) => {
    const rating = Number(row.rating);
    const tampil = Boolean(row.tampil);
    if (tampil && rating >= 1 && rating <= 5) {
      distribusi[String(rating) as '1' | '2' | '3' | '4' | '5'] += 1;
      visibleSum += rating;
      visibleCount += 1;
    }

    return {
      id_ulasan: Number(row.id_ulasan),
      id_produk: Number(row.id_produk),
      id_pesanan: Number(row.id_pesanan),
      kode_pesanan: String(row.kode_pesanan),
      id_pengguna: Number(row.id_pengguna),
      nama_pelanggan: String(row.nama_pelanggan),
      rating,
      komentar: String(row.komentar),
      balasan_admin: row.balasan_admin ? String(row.balasan_admin) : null,
      nama_pembalas: row.nama_pembalas ? String(row.nama_pembalas) : null,
      role_pembalas: row.role_pembalas ? String(row.role_pembalas) : null,
      dibalas_pada: row.dibalas_pada ? toWIB(row.dibalas_pada as Date | string) : null,
      tampil,
      dibuat_pada: toWIB(row.dibuat_pada as Date | string),
      terverifikasi: true,
    };
  });

  const rataRating = visibleCount > 0 ? Number((visibleSum / visibleCount).toFixed(1)) : null;

  return {
    id_produk: productId,
    rata_rating: rataRating,
    jumlah_ulasan: visibleCount,
    distribusi,
    ulasan,
    eligible_orders: eligibleOrders,
  };
}

export async function createProductReview(params: {
  productId: number;
  orderId: number;
  userId: number;
  rating: number;
  komentar: string;
  ip?: string | null;
}): Promise<{ id_ulasan: number }> {
  const { productId, orderId, userId, rating, komentar, ip } = params;
  const trimmedComment = komentar.trim();

  return withTransaction(async (trx) => {
    const productCheck = await new sql.Request(trx)
      .input('productId', sql.Int, productId)
      .query('SELECT TOP 1 id_produk FROM dbo.produk WHERE id_produk = @productId AND aktif = 1');
    if (!productCheck.recordset[0]) {
      throw new AppError('ERR-CAT-01', 404, 'Produk tidak ditemukan atau tidak aktif');
    }

    // Pastikan pesanan milik Customer ini, berstatus SELESAI, dan memuat produk tersebut
    const orderCheck = await new sql.Request(trx)
      .input('orderId', sql.Int, orderId)
      .input('userId', sql.Int, userId)
      .input('productId', sql.Int, productId)
      .query(`
        SELECT TOP 1 p.id_pesanan, p.kode_pesanan
        FROM dbo.pesanan p
        JOIN dbo.detail_pesanan d ON d.id_pesanan = p.id_pesanan
        WHERE p.id_pesanan = @orderId
          AND p.id_pelanggan = @userId
          AND p.status_pesanan = N'SELESAI'
          AND d.id_produk = @productId
      `);
    if (!orderCheck.recordset[0]) {
      throw new AppError(
        'ERR-AUTH-03',
        403,
        'Ulasan hanya dapat ditulis untuk menu dari pesanan Anda yang sudah berstatus Pesanan Selesai.'
      );
    }

    const dupCheck = await new sql.Request(trx)
      .input('orderId', sql.Int, orderId)
      .input('productId', sql.Int, productId)
      .query(`
        SELECT TOP 1 id_ulasan
        FROM dbo.ulasan_produk
        WHERE id_pesanan = @orderId AND id_produk = @productId
      `);
    if (dupCheck.recordset[0]) {
      throw new AppError(
        'ERR-VAL-06',
        409,
        'Anda sudah memberikan ulasan untuk menu ini pada pesanan tersebut.'
      );
    }

    const inserted = await new sql.Request(trx)
      .input('productId', sql.Int, productId)
      .input('orderId', sql.Int, orderId)
      .input('userId', sql.Int, userId)
      .input('rating', sql.TinyInt, rating)
      .input('komentar', sql.NVarChar(1000), trimmedComment)
      .query(`
        INSERT INTO dbo.ulasan_produk (id_produk, id_pesanan, id_pengguna, rating, komentar)
        OUTPUT INSERTED.id_ulasan
        VALUES (@productId, @orderId, @userId, @rating, @komentar)
      `);

    const reviewId = Number(inserted.recordset[0].id_ulasan);

    await logService.log({
      transaction: trx,
      actorId: userId,
      aksi: 'ULASAN_DIBUAT',
      entitas: 'UlasanProduk',
      entitasId: reviewId,
      dataBaru: {
        id_produk: productId,
        id_pesanan: orderId,
        rating,
      },
      ip,
    });

    return { id_ulasan: reviewId };
  }, { actorId: userId, ip });
}

export async function replyProductReview(params: {
  reviewId: number;
  staffId: number;
  balasan: string;
  ip?: string | null;
}): Promise<{ id_ulasan: number; balasan_admin: string }> {
  const { reviewId, staffId, balasan, ip } = params;
  const trimmedReply = balasan.trim();

  return withTransaction(async (trx) => {
    const existing = await new sql.Request(trx)
      .input('id', sql.Int, reviewId)
      .query(`
        SELECT TOP 1 id_ulasan, balasan_admin
        FROM dbo.ulasan_produk WITH (UPDLOCK, ROWLOCK)
        WHERE id_ulasan = @id
      `);
    const row = existing.recordset[0];
    if (!row) {
      throw new AppError('ERR-VAL-06', 404, 'Ulasan tidak ditemukan');
    }

    await new sql.Request(trx)
      .input('id', sql.Int, reviewId)
      .input('balasan', sql.NVarChar(1000), trimmedReply)
      .input('staffId', sql.Int, staffId)
      .query(`
        UPDATE dbo.ulasan_produk
        SET balasan_admin = @balasan,
            dibalas_oleh = @staffId,
            dibalas_pada = SYSUTCDATETIME()
        WHERE id_ulasan = @id
      `);

    await logService.log({
      transaction: trx,
      actorId: staffId,
      aksi: 'ULASAN_DIBALAS',
      entitas: 'UlasanProduk',
      entitasId: reviewId,
      dataLama: { balasan_admin: row.balasan_admin ?? null },
      dataBaru: { balasan_admin: trimmedReply },
      ip,
    });

    return { id_ulasan: reviewId, balasan_admin: trimmedReply };
  }, { actorId: staffId, ip });
}

export async function setReviewVisibility(params: {
  reviewId: number;
  staffId: number;
  tampil: boolean;
  ip?: string | null;
}): Promise<{ id_ulasan: number; tampil: boolean }> {
  const { reviewId, staffId, tampil, ip } = params;

  return withTransaction(async (trx) => {
    const existing = await new sql.Request(trx)
      .input('id', sql.Int, reviewId)
      .query(`
        SELECT TOP 1 id_ulasan, tampil
        FROM dbo.ulasan_produk WITH (UPDLOCK, ROWLOCK)
        WHERE id_ulasan = @id
      `);
    const row = existing.recordset[0];
    if (!row) {
      throw new AppError('ERR-VAL-06', 404, 'Ulasan tidak ditemukan');
    }

    const prev = Boolean(row.tampil);
    if (prev !== tampil) {
      await new sql.Request(trx)
        .input('id', sql.Int, reviewId)
        .input('tampil', sql.Bit, tampil)
        .query('UPDATE dbo.ulasan_produk SET tampil = @tampil WHERE id_ulasan = @id');

      await logService.log({
        transaction: trx,
        actorId: staffId,
        aksi: 'ULASAN_DIMODERASI',
        entitas: 'UlasanProduk',
        entitasId: reviewId,
        dataLama: { tampil: prev },
        dataBaru: { tampil },
        ip,
      });
    }

    return { id_ulasan: reviewId, tampil };
  }, { actorId: staffId, ip });
}
