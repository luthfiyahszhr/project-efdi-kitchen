/**
 * Menjalankan file .sql SQL Server yang memakai pemisah `GO`
 * dengan koneksi dari Backend/.env atau environment variable.
 *
 * Cara pakai (dari folder Backend):
 *   node ../db/run-sql.cjs "../db/(02)-schema.sql"
 *
 * Jika ingin menargetkan VPS secara eksplisit (override .env):
 *   DB_HOST=191.222.33.30 DB_PORT=1433 DB_NAME=EfdiKitchenDB DB_USER=sa DB_PASSWORD='password_anda' DB_TRUST_SERVER_CERTIFICATE=true node ../db/run-sql.cjs "../db/(02)-schema.sql"
 */
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const backendRequire = createRequire(path.resolve(__dirname, '../Backend/package.json'));
const dotenv = backendRequire('dotenv');
const sql = backendRequire('mssql');

dotenv.config({ path: path.resolve(__dirname, '../Backend/.env') });

const sqlFileArg = process.argv[2];
if (!sqlFileArg) {
  console.error('Pemakaian: node ../db/run-sql.cjs "<path-file-sql>"');
  process.exit(1);
}

const fullSqlPath = path.resolve(process.cwd(), sqlFileArg);
if (!fs.existsSync(fullSqlPath)) {
  console.error(`File tidak ditemukan: ${fullSqlPath}`);
  process.exit(1);
}

const rawSql = fs.readFileSync(fullSqlPath, 'utf8');
const batches = rawSql
  .split(/^\s*GO\s*;?\s*$/gim)
  .map((b) => b.trim())
  .filter((b) => b.length > 0);

const config = {
  server: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '1433', 10),
  database: process.env.DB_NAME || 'EfdiKitchenDB',
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  options: {
    encrypt: process.env.DB_ENCRYPT === 'true',
    trustServerCertificate: process.env.DB_TRUST_SERVER_CERTIFICATE !== 'false',
  },
  requestTimeout: 60000,
};

(async () => {
  console.log(`Menghubungkan ke ${config.server}:${config.port}/${config.database} sebagai ${config.user}...`);
  const pool = await sql.connect(config);
  console.log(`Terhubung. Menjalankan ${batches.length} batch dari ${path.basename(fullSqlPath)}...`);

  for (let i = 0; i < batches.length; i += 1) {
    try {
      await pool.request().batch(batches[i]);
    } catch (err) {
      console.error(`\n[ERROR] Gagal pada batch #${i + 1}:`);
      console.error(batches[i].slice(0, 300));
      console.error('\nDetail error SQL Server:', err.message);
      await pool.close();
      process.exit(1);
    }
  }

  await pool.close();
  console.log(`SELESAI: Semua ${batches.length} batch berhasil dijalankan tanpa error.`);
})();
