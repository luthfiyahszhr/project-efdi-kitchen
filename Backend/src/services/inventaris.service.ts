import { getPool, queryWithContext, sql, withTransaction } from '../config/database';
import { AppError } from '../utils/errors';
import type { AuthUser } from '../types/express';
import * as logSvc from './log.service';

const round3 = (n: number) => Math.round(n * 1000) / 1000;

export async function list(idCabang = 1) {
  const pool = await getPool();
  const r = await pool.request()
    .input('idCabang', sql.Int, idCabang)
    .query(`
      SELECT i.id_item, i.nama_item, i.tipe, i.satuan,
             COALESCE(sc.stok_saat_ini, 0) AS stok_saat_ini,
             sc.batas_minimum, i.aktif,
             COALESCE(sc.diubah_pada, i.diubah_pada) AS diubah_pada,
             CASE WHEN i.aktif = 1 AND sc.batas_minimum IS NOT NULL AND sc.stok_saat_ini <= sc.batas_minimum THEN 1 ELSE 0 END AS menipis
      FROM dbo.item_inventaris i
      LEFT JOIN dbo.stok_cabang sc ON sc.id_item = i.id_item AND sc.id_cabang = @idCabang
      ORDER BY i.nama_item
    `);
  return r.recordset;
}

/**
 * Set stok ke nilai absolut (stok opname) pada stok_cabang. Dicatat sebagai mutasi KOREKSI.
 */
export async function updateStock({
  user, idCabang = 1, idItem, stokBaru, keterangan, ip,
}: { user: AuthUser; idCabang?: number; idItem: number; stokBaru: number; keterangan: string; ip?: string }) {
  const targetBranch = user.role === 'Admin' ? (user.idCabang ?? 0) : idCabang;
  if (user.role === 'Admin' && targetBranch !== idCabang) {
    throw new AppError('ERR-AUTH-03', 403, 'Admin hanya dapat mengelola stok cabangnya sendiri');
  }
  return withTransaction(async (trx) => {
    const r = await new sql.Request(trx)
      .input('id', sql.Int, idItem)
      .input('idCabang', sql.Int, targetBranch)
      .query(`
        SELECT sc.stok_saat_ini
        FROM dbo.stok_cabang sc WITH (UPDLOCK, ROWLOCK)
        WHERE sc.id_cabang = @idCabang AND sc.id_item = @id
      `);
    if (!r.recordset[0]) throw new AppError('ERR-STK-02', 404);

    const sebelum = round3(Number(r.recordset[0].stok_saat_ini));
    const sesudah = round3(stokBaru);
    const selisih = round3(Math.abs(sesudah - sebelum));

    if (selisih > 0) {
      await new sql.Request(trx)
        .input('idCabang', sql.Int, targetBranch)
        .input('id', sql.Int, idItem)
        .input('jumlah', sql.Decimal(12, 3), selisih)
        .input('sebelum', sql.Decimal(12, 3), sebelum)
        .input('sesudah', sql.Decimal(12, 3), sesudah)
        .input('ket', sql.NVarChar(255), keterangan)
        .input('by', sql.Int, user.id)
        .query(`
          INSERT INTO dbo.mutasi_stok (id_cabang, id_item, jenis, jumlah, stok_sebelum, stok_sesudah, keterangan, id_pengguna)
          VALUES (@idCabang, @id, 'KOREKSI', @jumlah, @sebelum, @sesudah, @ket, @by);

          UPDATE dbo.stok_cabang SET stok_saat_ini = @sesudah, diubah_pada = SYSUTCDATETIME()
          WHERE id_cabang = @idCabang AND id_item = @id;
        `);

      await logSvc.log({
        transaction: trx,
        actorId: user.id,
        aksi: 'STOK_DIKOREKSI',
        entitas: 'StokCabang',
        entitasId: idItem,
        dataLama: { stok_saat_ini: sebelum },
        dataBaru: { id_cabang: targetBranch, stok_saat_ini: sesudah, keterangan },
        ip,
      });
    }

    const after = await new sql.Request(trx)
      .input('id', sql.Int, idItem)
      .input('idCabang', sql.Int, targetBranch)
      .query(`
        SELECT i.id_item, i.nama_item, i.tipe, i.satuan, sc.stok_saat_ini, sc.batas_minimum, i.aktif
        FROM dbo.item_inventaris i
        JOIN dbo.stok_cabang sc ON sc.id_item = i.id_item AND sc.id_cabang = @idCabang
        WHERE i.id_item = @id
      `);
    return after.recordset[0];
  }, { actorId: user.id, ip: ip ?? null });
}

export async function productionNeeds(kode: string) {
  const pool = await getPool();
  const r = await pool
    .request()
    .input('kode', sql.NVarChar(10), kode)
    .query(`
      WITH kebutuhan AS (
        SELECT dp.id_pesanan, kp.id_item, kp.jumlah_per_porsi * dp.jumlah_porsi AS jumlah
        FROM dbo.detail_pesanan dp JOIN dbo.komposisi_paket kp ON kp.id_produk = dp.id_produk AND kp.aktif = 1
        UNION ALL
        SELECT dp.id_pesanan, ka.id_item, ka.jumlah_per_porsi * dp.jumlah_porsi
        FROM dbo.detail_pesanan dp
        JOIN dbo.detail_pesanan_addon dpa ON dpa.id_detail = dp.id_detail
        JOIN dbo.komposisi_addon ka ON ka.id_opsi = dpa.id_opsi AND ka.aktif = 1
      )
      SELECT ii.id_item, ii.nama_item, ii.satuan, SUM(k.jumlah) AS total_kebutuhan,
             COALESCE(sc.stok_saat_ini, 0) AS stok_tersedia,
             CASE WHEN COALESCE(sc.stok_saat_ini, 0) < SUM(k.jumlah) THEN 1 ELSE 0 END AS kurang
      FROM kebutuhan k
      JOIN dbo.pesanan o ON o.id_pesanan = k.id_pesanan
      JOIN dbo.item_inventaris ii ON ii.id_item = k.id_item
      LEFT JOIN dbo.stok_cabang sc ON sc.id_item = ii.id_item AND sc.id_cabang = o.id_cabang
      WHERE o.kode_pesanan = @kode
      GROUP BY ii.id_item, ii.nama_item, ii.satuan, sc.stok_saat_ini
      ORDER BY ii.nama_item
    `);
  return r.recordset;
}

/**
 * Mulai produksi: potong stok sesuai komposisi, catat MutasiStok PENGURANGAN_PRODUKSI,
 * ubah status pesanan PESANAN_BARU -> MULAI_DIMASAK. Semua dalam satu transaksi.
 * Catatan: produk tanpa KomposisiPaket tidak memotong stok apa pun.
 */
export async function consumeStock({ user, kode, ip }: { user: AuthUser; kode: string; ip?: string }) {
  const pool = await getPool();
  const ord = await pool
    .request()
    .input('kode', sql.NVarChar(10), kode)
    .query(`SELECT id_pesanan FROM dbo.pesanan WHERE kode_pesanan = @kode`);

  const id = ord.recordset[0]?.id_pesanan;
  if (!id) throw new AppError('ERR-ORD-01', 404);

  await queryWithContext({ actorId: user.id, ip }, (request) =>
    request
      .input('id', sql.Int, id)
      .input('user', sql.Int, user.id)
      .input('ip', sql.NVarChar(45), (ip || '0.0.0.0').slice(0, 45)),
    `EXEC dbo.sp_mulai_produksi @id_pesanan = @id, @id_pengguna = @user, @alamat_ip = @ip;`
  );

  return { kode_pesanan: kode, status_pesanan: 'MULAI_DIMASAK', item_dikurangi: 0 };
}
