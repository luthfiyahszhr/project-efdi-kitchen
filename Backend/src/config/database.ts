import * as sql from 'mssql';
import { env } from './env';

/**
 * Kolom datetime2 menyimpan UTC, sedangkan kolom TIME jadwal operasional menyimpan jam WIB.
 * Gunakan SYSUTCDATETIME() untuk timestamp yang dibuat di SQL dan dayjs.utc() untuk nilai TIME.
 */
const poolConfig: sql.config = {
  server: env.db.host,
  port: env.db.port,
  database: env.db.name,
  user: env.db.user,
  password: env.db.password,
  options: {
    encrypt: env.db.encrypt,
    trustServerCertificate: env.db.trustServerCertificate,
    useUTC: true,
  },
  pool: {
    max: 10,
    min: 0,
    idleTimeoutMillis: 30000,
  },
};

let poolPromise: Promise<sql.ConnectionPool> | null = null;

export function getPool(): Promise<sql.ConnectionPool> {
  if (!poolPromise) {
    poolPromise = new sql.ConnectionPool(poolConfig)
      .connect()
      .then((pool) => {
        pool.on('error', (err) => console.error('[SQL] Pool error:', err));
        return pool;
      })
      .catch((err) => {
        poolPromise = null; // izinkan percobaan ulang
        throw err;
      });
  }
  return poolPromise;
}

export async function closePool(): Promise<void> {
  if (poolPromise) {
    const pool = await poolPromise;
    poolPromise = null;
    await pool.close();
  }
}

export interface TransactionContext {
  actorId?: number | null;
  ip?: string | null;
}

/**
 * Menjalankan fn di dalam satu transaksi: commit jika sukses, rollback jika error.
 * Selalu menimpa SESSION_CONTEXT (id_pengguna & alamat_ip) tepat setelah trx.begin()
 * termasuk nilai NULL agar tidak membocorkan konteks pengguna sebelumnya di connection pool.
 */
export async function withTransaction<T>(
  fn: (trx: sql.Transaction) => Promise<T>,
  context?: TransactionContext,
): Promise<T> {
  const pool = await getPool();
  const trx = new sql.Transaction(pool);
  await trx.begin();
  try {
    const actorId = context?.actorId ?? null;
    const ip = context?.ip ? context.ip.slice(0, 45) : null;
    await new sql.Request(trx)
      .input('actorId', sql.Int, actorId)
      .input('ip', sql.NVarChar(45), ip)
      .query(`
        EXEC sys.sp_set_session_context @key = N'id_pengguna', @value = @actorId;
        EXEC sys.sp_set_session_context @key = N'alamat_ip',   @value = @ip;
      `);
    const result = await fn(trx);
    await trx.commit();
    return result;
  } catch (err) {
    try {
      await trx.rollback();
    } catch {
      /* transaksi sudah di-abort oleh server */
    }
    throw err;
  }
}

/**
 * Menjalankan satu batch SQL (umumnya EXEC stored procedure) pada SATU koneksi,
 * diawali penimpaan SESSION_CONTEXT agar trigger audit menerima aktor & IP yang benar.
 * Dipakai untuk SP yang mengelola transaksinya sendiri (sp_mulai_produksi, dll.).
 */
export async function queryWithContext(
  context: TransactionContext,
  configure: (req: sql.Request) => sql.Request,
  statement: string,
): Promise<sql.IResult<any>> {
  const pool = await getPool();
  const req = configure(pool.request())
    .input('__ctxActor', sql.Int, context.actorId ?? null)
    .input('__ctxIp', sql.NVarChar(45), context.ip ? context.ip.slice(0, 45) : null);
  return req.query(`
    EXEC sys.sp_set_session_context @key = N'id_pengguna', @value = @__ctxActor;
    EXEC sys.sp_set_session_context @key = N'alamat_ip',   @value = @__ctxIp;
    ${statement}
  `);
}

export { sql };
