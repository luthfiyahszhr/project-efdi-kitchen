import { getPool, sql, withTransaction } from '../config/database';
import { AppError } from '../utils/errors';
import { dayjs, nowWIB, toWIB } from '../utils/datetime';
import type { AuthUser } from '../types/express';
import * as cabangSvc from './cabang.service';
import * as logSvc from './log.service';

export interface SupplierInput {
  kode_supplier: string;
  nama_supplier: string;
  nama_kontak?: string | null;
  no_kontak?: string | null;
  alamat?: string | null;
  catatan?: string | null;
  aktif?: boolean;
}

export interface PurchaseItemInput {
  id_item: number;
  jumlah: number;
  harga_satuan: number;
}

export interface CreatePurchaseInput {
  id_cabang?: number;
  id_supplier: number;
  tanggal_beli: string;
  catatan?: string | null;
  items: PurchaseItemInput[];
}

export async function listSuppliers(params?: { kata_kunci?: string; aktif?: boolean }) {
  const pool = await getPool();
  const request = pool.request();
  const conditions: string[] = [];
  if (params?.kata_kunci) {
    request.input('kw', sql.NVarChar(100), `%${params.kata_kunci.trim()}%`);
    conditions.push('(nama_supplier LIKE @kw OR kode_supplier LIKE @kw OR COALESCE(nama_kontak, \'\') LIKE @kw)');
  }
  if (params?.aktif !== undefined) {
    request.input('aktif', sql.Bit, params.aktif);
    conditions.push('aktif = @aktif');
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const result = await request.query(`
    SELECT id_supplier, kode_supplier, nama_supplier, nama_kontak, no_kontak, alamat, catatan, aktif, dibuat_pada, diubah_pada
    FROM dbo.supplier
    ${where}
    ORDER BY aktif DESC, nama_supplier, id_supplier
  `);
  return result.recordset.map((row) => ({
    id_supplier: Number(row.id_supplier),
    kode_supplier: row.kode_supplier,
    nama_supplier: row.nama_supplier,
    nama_kontak: row.nama_kontak ?? null,
    no_kontak: row.no_kontak ?? null,
    alamat: row.alamat ?? null,
    catatan: row.catatan ?? null,
    aktif: Boolean(row.aktif),
    dibuat_pada: toWIB(row.dibuat_pada),
    diubah_pada: toWIB(row.diubah_pada),
  }));
}

export async function createSupplier(
  input: SupplierInput,
  ctx: { actorId?: number | null; ip?: string | null },
) {
  return withTransaction(async (trx) => {
    const dup = await new sql.Request(trx)
      .input('kode', sql.NVarChar(20), input.kode_supplier.trim().toUpperCase())
      .input('nama', sql.NVarChar(100), input.nama_supplier.trim())
      .query(`
        SELECT TOP 1 id_supplier FROM dbo.supplier
        WHERE UPPER(kode_supplier) = @kode OR LOWER(nama_supplier) = LOWER(@nama)
      `);
    if (dup.recordset[0]) {
      throw new AppError('ERR-VAL-06', 409, 'Kode atau nama supplier sudah terdaftar');
    }

    const inserted = await new sql.Request(trx)
      .input('kode', sql.NVarChar(20), input.kode_supplier.trim().toUpperCase())
      .input('nama', sql.NVarChar(100), input.nama_supplier.trim())
      .input('kontakNama', sql.NVarChar(100), input.nama_kontak?.trim() || null)
      .input('noKontak', sql.NVarChar(20), input.no_kontak?.trim() || null)
      .input('alamat', sql.NVarChar(255), input.alamat?.trim() || null)
      .input('catatan', sql.NVarChar(255), input.catatan?.trim() || null)
      .input('aktif', sql.Bit, input.aktif ?? true)
      .query(`
        DECLARE @out TABLE (id_supplier INT);
        INSERT INTO dbo.supplier (kode_supplier, nama_supplier, nama_kontak, no_kontak, alamat, catatan, aktif)
        OUTPUT INSERTED.id_supplier INTO @out
        VALUES (@kode, @nama, @kontakNama, @noKontak, @alamat, @catatan, @aktif);
        SELECT id_supplier FROM @out;
      `);
    return { id_supplier: Number(inserted.recordset[0].id_supplier) };
  }, { actorId: ctx.actorId, ip: ctx.ip ?? null });
}

export async function updateSupplier(
  idSupplier: number,
  input: SupplierInput,
  ctx: { actorId?: number | null; ip?: string | null },
) {
  return withTransaction(async (trx) => {
    const existing = await new sql.Request(trx)
      .input('id', sql.Int, idSupplier)
      .query(`SELECT id_supplier FROM dbo.supplier WITH (UPDLOCK, ROWLOCK) WHERE id_supplier = @id`);
    if (!existing.recordset[0]) {
      throw new AppError('ERR-VAL-06', 404, 'Supplier tidak ditemukan');
    }

    const dup = await new sql.Request(trx)
      .input('id', sql.Int, idSupplier)
      .input('kode', sql.NVarChar(20), input.kode_supplier.trim().toUpperCase())
      .input('nama', sql.NVarChar(100), input.nama_supplier.trim())
      .query(`
        SELECT TOP 1 id_supplier FROM dbo.supplier
        WHERE id_supplier <> @id
          AND (UPPER(kode_supplier) = @kode OR LOWER(nama_supplier) = LOWER(@nama))
      `);
    if (dup.recordset[0]) {
      throw new AppError('ERR-VAL-06', 409, 'Kode atau nama supplier sudah digunakan oleh supplier lain');
    }

    await new sql.Request(trx)
      .input('id', sql.Int, idSupplier)
      .input('kode', sql.NVarChar(20), input.kode_supplier.trim().toUpperCase())
      .input('nama', sql.NVarChar(100), input.nama_supplier.trim())
      .input('kontakNama', sql.NVarChar(100), input.nama_kontak?.trim() || null)
      .input('noKontak', sql.NVarChar(20), input.no_kontak?.trim() || null)
      .input('alamat', sql.NVarChar(255), input.alamat?.trim() || null)
      .input('catatan', sql.NVarChar(255), input.catatan?.trim() || null)
      .input('aktif', sql.Bit, input.aktif ?? true)
      .query(`
        UPDATE dbo.supplier
        SET kode_supplier = @kode,
            nama_supplier = @nama,
            nama_kontak = @kontakNama,
            no_kontak = @noKontak,
            alamat = @alamat,
            catatan = @catatan,
            aktif = @aktif
        WHERE id_supplier = @id
      `);
    return { id_supplier: idSupplier };
  }, { actorId: ctx.actorId, ip: ctx.ip ?? null });
}

export async function setSupplierActive(
  idSupplier: number,
  aktif: boolean,
  ctx: { actorId?: number | null; ip?: string | null },
) {
  return withTransaction(async (trx) => {
    const existing = await new sql.Request(trx)
      .input('id', sql.Int, idSupplier)
      .query(`SELECT id_supplier FROM dbo.supplier WITH (UPDLOCK, ROWLOCK) WHERE id_supplier = @id`);
    if (!existing.recordset[0]) {
      throw new AppError('ERR-VAL-06', 404, 'Supplier tidak ditemukan');
    }
    await new sql.Request(trx)
      .input('id', sql.Int, idSupplier)
      .input('aktif', sql.Bit, aktif)
      .query(`UPDATE dbo.supplier SET aktif = @aktif WHERE id_supplier = @id`);
    return { id_supplier: idSupplier, aktif };
  }, { actorId: ctx.actorId, ip: ctx.ip ?? null });
}

export async function listPurchases(user: AuthUser, filter?: { id_cabang?: number; id_supplier?: number }) {
  const pool = await getPool();
  const branchFilter = user.role === 'Admin'
    ? cabangSvc.resolveStaffBranchId(user, filter?.id_cabang)
    : filter?.id_cabang;

  const request = pool.request();
  const conditions: string[] = [];
  if (branchFilter !== undefined) {
    request.input('idCabang', sql.Int, branchFilter);
    conditions.push('pb.id_cabang = @idCabang');
  }
  if (filter?.id_supplier !== undefined) {
    request.input('idSupplier', sql.Int, filter.id_supplier);
    conditions.push('pb.id_supplier = @idSupplier');
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const [headerRes, detailRes] = await Promise.all([
    request.query(`
      SELECT pb.id_pembelian, pb.nomor_pembelian, pb.id_cabang, c.nama_cabang,
             pb.id_supplier, s.kode_supplier, s.nama_supplier,
             pb.tanggal_beli, pb.total_biaya, pb.catatan,
             pb.dicatat_oleh, u.nama_lengkap AS nama_pencatat, pb.dibuat_pada
      FROM dbo.pembelian_supplier pb
      JOIN dbo.cabang c ON c.id_cabang = pb.id_cabang
      JOIN dbo.supplier s ON s.id_supplier = pb.id_supplier
      JOIN dbo.pengguna u ON u.id_pengguna = pb.dicatat_oleh
      ${where}
      ORDER BY pb.tanggal_beli DESC, pb.id_pembelian DESC
    `),
    pool.request().query(`
      SELECT d.id_detail_beli, d.id_pembelian, d.id_item, i.nama_item, i.satuan,
             d.jumlah, d.harga_satuan, d.subtotal
      FROM dbo.detail_pembelian_supplier d
      JOIN dbo.item_inventaris i ON i.id_item = d.id_item
      ORDER BY d.id_detail_beli
    `),
  ]);

  const itemsByPurchase = new Map<number, Array<{
    id_detail_beli: number;
    id_item: number;
    nama_item: string;
    satuan: string;
    jumlah: number;
    harga_satuan: number;
    subtotal: number;
  }>>();
  for (const row of detailRes.recordset) {
    const list = itemsByPurchase.get(Number(row.id_pembelian)) ?? [];
    list.push({
      id_detail_beli: Number(row.id_detail_beli),
      id_item: Number(row.id_item),
      nama_item: row.nama_item,
      satuan: row.satuan,
      jumlah: Number(row.jumlah),
      harga_satuan: Number(row.harga_satuan),
      subtotal: Number(row.subtotal),
    });
    itemsByPurchase.set(Number(row.id_pembelian), list);
  }

  return headerRes.recordset.map((row) => ({
    id_pembelian: Number(row.id_pembelian),
    nomor_pembelian: row.nomor_pembelian,
    id_cabang: Number(row.id_cabang),
    nama_cabang: row.nama_cabang,
    id_supplier: Number(row.id_supplier),
    kode_supplier: row.kode_supplier,
    nama_supplier: row.nama_supplier,
    tanggal_beli: dayjs.utc(row.tanggal_beli).format('YYYY-MM-DD'),
    total_biaya: Number(row.total_biaya),
    catatan: row.catatan ?? '',
    nama_pencatat: row.nama_pencatat,
    dibuat_pada: toWIB(row.dibuat_pada),
    items: itemsByPurchase.get(Number(row.id_pembelian)) ?? [],
  }));
}

async function generateNomorPembelian(trx: sql.Transaction): Promise<string> {
  const tanggal = nowWIB().format('YYYYMMDD');
  const r = await new sql.Request(trx)
    .input('pola', sql.NVarChar(40), `BELI-${tanggal}-[0-9][0-9][0-9][0-9]`)
    .query(`
      SELECT ISNULL(MAX(CAST(RIGHT(nomor_pembelian, 4) AS INT)), 0) AS terakhir
      FROM dbo.pembelian_supplier WITH (UPDLOCK, HOLDLOCK)
      WHERE nomor_pembelian LIKE @pola
    `);
  const seq = Number(r.recordset[0].terakhir) + 1;
  return `BELI-${tanggal}-${String(seq).padStart(4, '0')}`;
}

export async function createPurchase(
  user: AuthUser,
  input: CreatePurchaseInput,
  ip?: string,
) {
  const idCabang = cabangSvc.resolveStaffBranchId(user, input.id_cabang);
  await cabangSvc.assertActiveCabang(idCabang);

  return withTransaction(async (trx) => {
    const supplierRes = await new sql.Request(trx)
      .input('id', sql.Int, input.id_supplier)
      .query(`SELECT id_supplier, nama_supplier, aktif FROM dbo.supplier WHERE id_supplier = @id`);
    const supplier = supplierRes.recordset[0];
    if (!supplier || !supplier.aktif) {
      throw new AppError('ERR-VAL-06', 404, 'Supplier tidak ditemukan atau tidak aktif');
    }

    // Gabungkan item duplikat jika ada, lalu hitung subtotal & total
    const merged = new Map<number, { jumlah: number; harga_satuan: number }>();
    for (const item of input.items) {
      const prev = merged.get(item.id_item);
      if (prev) {
        merged.set(item.id_item, {
          jumlah: Math.round((prev.jumlah + item.jumlah) * 1000) / 1000,
          harga_satuan: item.harga_satuan,
        });
      } else {
        merged.set(item.id_item, {
          jumlah: Math.round(item.jumlah * 1000) / 1000,
          harga_satuan: item.harga_satuan,
        });
      }
    }

    const lines: Array<{ id_item: number; nama_item: string; jumlah: number; harga_satuan: number; subtotal: number }> = [];
    let totalBiaya = 0;

    for (const [idItem, val] of merged.entries()) {
      const itemRes = await new sql.Request(trx)
        .input('id', sql.Int, idItem)
        .query(`SELECT id_item, nama_item, aktif FROM dbo.item_inventaris WHERE id_item = @id`);
      const itemRow = itemRes.recordset[0];
      if (!itemRow || !itemRow.aktif) {
        throw new AppError('ERR-STK-02', 404, `Item inventaris #${idItem} tidak ditemukan atau tidak aktif`);
      }
      const subtotal = Math.round(val.jumlah * val.harga_satuan * 100) / 100;
      totalBiaya = Math.round((totalBiaya + subtotal) * 100) / 100;
      lines.push({
        id_item: idItem,
        nama_item: itemRow.nama_item,
        jumlah: val.jumlah,
        harga_satuan: val.harga_satuan,
        subtotal,
      });
    }

    const nomor = await generateNomorPembelian(trx);
    const headerInsert = await new sql.Request(trx)
      .input('nomor', sql.NVarChar(25), nomor)
      .input('idCabang', sql.Int, idCabang)
      .input('idSupplier', sql.Int, input.id_supplier)
      .input('tgl', sql.NVarChar(10), input.tanggal_beli)
      .input('total', sql.Decimal(14, 2), totalBiaya)
      .input('catatan', sql.NVarChar(255), input.catatan?.trim() || null)
      .input('user', sql.Int, user.id)
      .query(`
        INSERT INTO dbo.pembelian_supplier (nomor_pembelian, id_cabang, id_supplier, tanggal_beli, total_biaya, catatan, dicatat_oleh)
        OUTPUT INSERTED.id_pembelian
        VALUES (@nomor, @idCabang, @idSupplier, CAST(@tgl AS DATE), @total, @catatan, @user)
      `);
    const idPembelian = Number(headerInsert.recordset[0].id_pembelian);

    for (const line of lines) {
      await new sql.Request(trx)
        .input('idPembelian', sql.Int, idPembelian)
        .input('idItem', sql.Int, line.id_item)
        .input('jumlah', sql.Decimal(12, 3), line.jumlah)
        .input('harga', sql.Decimal(12, 2), line.harga_satuan)
        .input('subtotal', sql.Decimal(14, 2), line.subtotal)
        .query(`
          INSERT INTO dbo.detail_pembelian_supplier (id_pembelian, id_item, jumlah, harga_satuan, subtotal)
          VALUES (@idPembelian, @idItem, @jumlah, @harga, @subtotal)
        `);

      // Lock & tambah stok_cabang
      const stokRes = await new sql.Request(trx)
        .input('idCabang', sql.Int, idCabang)
        .input('idItem', sql.Int, line.id_item)
        .query(`
          SELECT stok_saat_ini FROM dbo.stok_cabang WITH (UPDLOCK, ROWLOCK)
          WHERE id_cabang = @idCabang AND id_item = @idItem
        `);
      const stokSebelum = stokRes.recordset[0] ? Number(stokRes.recordset[0].stok_saat_ini) : 0;
      const stokSesudah = Math.round((stokSebelum + line.jumlah) * 1000) / 1000;

      if (stokRes.recordset[0]) {
        await new sql.Request(trx)
          .input('idCabang', sql.Int, idCabang)
          .input('idItem', sql.Int, line.id_item)
          .input('stok', sql.Decimal(12, 3), stokSesudah)
          .query(`
            UPDATE dbo.stok_cabang SET stok_saat_ini = @stok, diubah_pada = SYSUTCDATETIME()
            WHERE id_cabang = @idCabang AND id_item = @idItem
          `);
      } else {
        await new sql.Request(trx)
          .input('idCabang', sql.Int, idCabang)
          .input('idItem', sql.Int, line.id_item)
          .input('stok', sql.Decimal(12, 3), stokSesudah)
          .query(`
            INSERT INTO dbo.stok_cabang (id_cabang, id_item, stok_saat_ini)
            VALUES (@idCabang, @idItem, @stok)
          `);
      }

      await new sql.Request(trx)
        .input('idCabang', sql.Int, idCabang)
        .input('idItem', sql.Int, line.id_item)
        .input('idPembelian', sql.Int, idPembelian)
        .input('jumlah', sql.Decimal(12, 3), line.jumlah)
        .input('sebelum', sql.Decimal(12, 3), stokSebelum)
        .input('sesudah', sql.Decimal(12, 3), stokSesudah)
        .input('ket', sql.NVarChar(255), `Restock ${nomor} dari ${supplier.nama_supplier}`)
        .input('user', sql.Int, user.id)
        .query(`
          INSERT INTO dbo.mutasi_stok (id_cabang, id_item, id_pembelian, jenis, jumlah, stok_sebelum, stok_sesudah, keterangan, id_pengguna)
          VALUES (@idCabang, @idItem, @idPembelian, 'PENAMBAHAN', @jumlah, @sebelum, @sesudah, @ket, @user)
        `);
    }

    await logSvc.log({
      transaction: trx,
      actorId: user.id,
      aksi: 'PEMBELIAN_SUPPLIER_DIBUAT',
      entitas: 'PembelianSupplier',
      entitasId: idPembelian,
      dataBaru: {
        nomor_pembelian: nomor,
        id_cabang: idCabang,
        id_supplier: input.id_supplier,
        total_biaya: totalBiaya,
        jumlah_item: lines.length,
      },
      ip,
    });

    return {
      id_pembelian: idPembelian,
      nomor_pembelian: nomor,
      id_cabang: idCabang,
      total_biaya: totalBiaya.toFixed(2),
    };
  }, { actorId: user.id, ip: ip ?? null });
}
