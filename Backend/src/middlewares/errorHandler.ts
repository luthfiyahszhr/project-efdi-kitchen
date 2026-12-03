import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError } from '../utils/errors';
import { fail } from '../utils/response';

// Pemetaan custom THROW 51001..51046 dari Trigger & Stored Procedure (db/(02)-schema.sql)
const SQL_CUSTOM_ERRORS: Record<number, { code: string; status: number }> = {
  // Trigger integritas (6.1 - 6.7)
  51001: { code: 'ERR-AUTH-03', status: 403 }, // trg_log_append_only
  51002: { code: 'ERR-ORD-02', status: 409 },  // trg_nota_immutable
  51003: { code: 'ERR-CAT-04', status: 409 },  // trg_produk_no_delete
  51004: { code: 'ERR-STK-04', status: 409 },  // trg_item_no_delete
  51005: { code: 'ERR-STK-04', status: 409 },  // trg_item_satuan_tetap

  // sp_batalkan_pesanan (8.1)
  51010: { code: 'ERR-AUTH-01', status: 403 },
  51011: { code: 'ERR-ORD-01', status: 404 },
  51012: { code: 'ERR-ORD-02', status: 409 },
  51013: { code: 'ERR-AUTH-03', status: 403 },
  51014: { code: 'ERR-ORD-06', status: 403 },
  51015: { code: 'ERR-ORD-07', status: 403 },
  51016: { code: 'ERR-ORD-05', status: 422 },
  51017: { code: 'ERR-ORD-02', status: 409 },

  // sp_lihat_audit_log (8.4)
  51020: { code: 'ERR-AUTH-03', status: 403 },

  // sp_mulai_produksi (8.2)
  51030: { code: 'ERR-AUTH-03', status: 403 },
  51031: { code: 'ERR-ORD-01', status: 404 },
  51032: { code: 'ERR-ORD-02', status: 409 },
  51033: { code: 'ERR-ORD-03', status: 409 },
  51034: { code: 'ERR-STK-01', status: 409 },
  51035: { code: 'ERR-ORD-02', status: 409 },

  // sp_verifikasi_pembayaran (8.3)
  51040: { code: 'ERR-AUTH-03', status: 403 },
  51041: { code: 'ERR-VAL-06', status: 422 },
  51042: { code: 'ERR-ORD-01', status: 404 },
  51043: { code: 'ERR-PAY-03', status: 409 },
  51044: { code: 'ERR-PAY-06', status: 409 },
  51045: { code: 'ERR-PAY-02', status: 422 },
  51046: { code: 'ERR-PAY-05', status: 422 },
};

function resolveSqlCustomError(sqlNumber: number): { code: string; status: number } | null {
  if (SQL_CUSTOM_ERRORS[sqlNumber]) return SQL_CUSTOM_ERRORS[sqlNumber];
  if (sqlNumber >= 51001 && sqlNumber <= 51009) return { code: 'ERR-VAL-06', status: 409 };
  if (sqlNumber >= 51010 && sqlNumber <= 51019) return { code: 'ERR-ORD-02', status: 409 };
  if (sqlNumber >= 51020 && sqlNumber <= 51029) return { code: 'ERR-AUTH-03', status: 403 };
  if (sqlNumber >= 51030 && sqlNumber <= 51039) return { code: 'ERR-STK-01', status: 409 };
  if (sqlNumber >= 51040 && sqlNumber <= 51046) return { code: 'ERR-PAY-01', status: 409 };
  return null;
}

export const notFound: RequestHandler = (req, res) => {
  return fail(res, 'ERR-SYS-01', 404, `Route ${req.method} ${req.originalUrl} not found`);
};

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err);

  if (err instanceof AppError) {
    return fail(res, err.code, err.httpStatus, err.message, err.fields);
  }

  if (err?.name === 'MulterError') {
    return fail(res, 'ERR-VAL-05', 422, 'File terlalu besar atau tidak valid');
  }
  if (['ENOENT', 'EACCES', 'ENOSPC'].includes(err?.code)) {
    console.error('[FILE STORAGE]', err);
    return fail(res, 'ERR-SYS-02', 500);
  }

  const sqlErrors = [err, err?.originalError?.info, ...(err?.precedingErrors ?? [])];
  const custom = sqlErrors.find((candidate) => resolveSqlCustomError(Number(candidate?.number)));
  const sqlNumber: number | undefined = custom?.number ?? sqlErrors.find((candidate) => candidate?.number)?.number;
  if (sqlNumber !== undefined) {
    const mapped = resolveSqlCustomError(sqlNumber);
    if (mapped) {
      return fail(res, mapped.code, mapped.status, custom?.message ?? err.message);
    }
    if (sqlNumber === 2627 || sqlNumber === 2601) {
      console.error('[SQL duplicate]', err.message);
      const message = String(err.message).toLowerCase();
      if (message.includes('uq_pengguna_email')) {
        return fail(res, 'ERR-AUTH-05', 409);
      }
      if (message.includes('uq_produk_nama')) {
        return fail(res, 'ERR-CAT-03', 409);
      }
      if (message.includes('uq_item_nama')) {
        return fail(res, 'ERR-VAL-06', 422, 'Nama item sudah digunakan');
      }
      if (message.includes('uq_grup_addon_nama')) {
        return fail(res, 'ERR-VAL-06', 409, 'Nama grup add-on sudah digunakan');
      }
      if (message.includes('uq_opsi_addon_grup_nama')) {
        return fail(res, 'ERR-VAL-06', 409, 'Nama opsi add-on sudah digunakan pada grup ini');
      }
      if (message.includes('pk_produk_grup_addon')) {
        return fail(res, 'ERR-VAL-06', 409, 'Grup add-on sudah terpasang pada produk ini');
      }
      if (message.includes('ux_pembayaran_pending')) {
        return fail(res, 'ERR-PAY-01', 409);
      }
      return fail(res, 'ERR-DB-DUP', 409, 'Data duplikat');
    }
    if (sqlNumber === 547) {
      console.error('[SQL constraint]', err.message);
      return fail(res, 'ERR-DB-CONSTRAINT', 422, 'Data melanggar aturan basis data');
    }
  }

  console.error('[UNHANDLED]', err);
  return fail(res, 'ERR-SYS-01', 503, 'Layanan sementara tidak tersedia');
};
