import { getPool, sql, type TransactionContext, withTransaction } from '../config/database';
import { AppError } from '../utils/errors';

export interface MenuAddonOption {
  id_opsi: number;
  nama_opsi: string;
  harga_tambahan: number;
  is_default: boolean;
  urutan_opsi: number;
}

export interface MenuAddonGroup {
  id_grup_addon: number;
  nama_grup: string;
  min_pilih: number;
  maks_pilih: number | null;
  urutan_grup: number;
  opsi: MenuAddonOption[];
}

interface RawMenuAddonRow {
  id_produk: number;
  id_grup_addon: number;
  nama_grup: string;
  min_pilih: number;
  maks_pilih: number | null;
  urutan_grup: number;
  id_opsi: number;
  nama_opsi: string;
  harga_tambahan: number | string;
  is_default: boolean | number;
  urutan_opsi: number;
}

function groupMenuAddonRows(rows: RawMenuAddonRow[]): Map<number, MenuAddonGroup[]> {
  const byProduct = new Map<number, Map<number, MenuAddonGroup>>();

  for (const row of rows) {
    let groupsMap = byProduct.get(row.id_produk);
    if (!groupsMap) {
      groupsMap = new Map<number, MenuAddonGroup>();
      byProduct.set(row.id_produk, groupsMap);
    }

    let group = groupsMap.get(row.id_grup_addon);
    if (!group) {
      group = {
        id_grup_addon: row.id_grup_addon,
        nama_grup: row.nama_grup,
        min_pilih: Number(row.min_pilih),
        maks_pilih: row.maks_pilih === null ? null : Number(row.maks_pilih),
        urutan_grup: Number(row.urutan_grup),
        opsi: [],
      };
      groupsMap.set(row.id_grup_addon, group);
    }

    group.opsi.push({
      id_opsi: row.id_opsi,
      nama_opsi: row.nama_opsi,
      harga_tambahan: Number(row.harga_tambahan),
      is_default: Boolean(row.is_default),
      urutan_opsi: Number(row.urutan_opsi),
    });
  }

  const result = new Map<number, MenuAddonGroup[]>();
  for (const [productId, groupsMap] of byProduct.entries()) {
    result.set(productId, Array.from(groupsMap.values()));
  }
  return result;
}

/**
 * Mengambil konfigurasi add-on aktif per produk dari view dbo.v_menu_addon.
 */
export async function getActiveMenuAddonsByProduct(
  idProduk?: number,
): Promise<Map<number, MenuAddonGroup[]>> {
  const pool = await getPool();
  const req = pool.request();
  let where = '';
  if (idProduk !== undefined) {
    req.input('idProduk', sql.Int, idProduk);
    where = 'WHERE id_produk = @idProduk';
  }
  const res = await req.query<RawMenuAddonRow>(`
    SELECT id_produk, id_grup_addon, nama_grup, min_pilih, maks_pilih, urutan_grup,
           id_opsi, nama_opsi, harga_tambahan, is_default, urutan_opsi
    FROM dbo.v_menu_addon
    ${where}
    ORDER BY id_produk, urutan_grup, id_grup_addon, urutan_opsi, id_opsi
  `);
  return groupMenuAddonRows(res.recordset);
}

/**
 * Untuk bootstrap Admin/Owner: memuat grupAddOn untuk produk aktif (setara v_menu_addon)
 * maupun produk nonaktif yang sudah dipetakan ke grup_addon aktif.
 */
export async function getBootstrapMenuAddons(
  includeInactiveProducts: boolean,
): Promise<Map<number, MenuAddonGroup[]>> {
  if (!includeInactiveProducts) {
    return getActiveMenuAddonsByProduct();
  }
  const pool = await getPool();
  const res = await pool.request().query<RawMenuAddonRow>(`
    SELECT p.id_produk, g.id_grup_addon, g.nama_grup, g.min_pilih, g.maks_pilih,
           pg.urutan AS urutan_grup,
           o.id_opsi, o.nama_opsi, o.harga_tambahan, o.is_default,
           o.urutan AS urutan_opsi
    FROM dbo.produk p
    JOIN dbo.produk_grup_addon pg ON pg.id_produk = p.id_produk
    JOIN dbo.grup_addon g ON g.id_grup_addon = pg.id_grup_addon AND g.aktif = 1
    JOIN dbo.opsi_addon o ON o.id_grup_addon = g.id_grup_addon AND o.aktif = 1
    WHERE pg.aktif = 1
    ORDER BY p.id_produk, pg.urutan, g.id_grup_addon, o.urutan, o.id_opsi
  `);
  return groupMenuAddonRows(res.recordset);
}

export async function getProductAddonMappings(): Promise<
  Map<number, Array<{ id_grup_addon: number; nama_grup: string; urutan: number; aktif: boolean }>>
> {
  const pool = await getPool();
  const res = await pool.request().query(`
    SELECT pg.id_produk, pg.id_grup_addon, g.nama_grup, pg.urutan, g.aktif
    FROM dbo.produk_grup_addon pg
    JOIN dbo.grup_addon g ON g.id_grup_addon = pg.id_grup_addon
    WHERE pg.aktif = 1
    ORDER BY pg.id_produk, pg.urutan, pg.id_grup_addon
  `);
  const map = new Map<number, Array<{ id_grup_addon: number; nama_grup: string; urutan: number; aktif: boolean }>>();
  for (const row of res.recordset) {
    const list = map.get(row.id_produk) ?? [];
    list.push({
      id_grup_addon: row.id_grup_addon,
      nama_grup: row.nama_grup,
      urutan: Number(row.urutan),
      aktif: Boolean(row.aktif),
    });
    map.set(row.id_produk, list);
  }
  return map;
}

export async function listAddonGroups(filters: { kata_kunci?: string; aktif?: boolean } = {}) {
  const pool = await getPool();
  const req = pool.request();
  const conds: string[] = filters.aktif === undefined ? ['g.aktif = 1'] : ['1 = 1'];
  if (filters.kata_kunci) {
    req.input('kw', sql.NVarChar(105), `%${filters.kata_kunci}%`);
    conds.push('g.nama_grup LIKE @kw');
  }
  if (filters.aktif !== undefined) {
    req.input('aktif', sql.Bit, filters.aktif);
    conds.push('g.aktif = @aktif');
  }

  const optionsReq = pool.request().input('includeInactive', sql.Bit, filters.aktif === false);
  const [groupsRes, optionsRes, compRes] = await Promise.all([
    req.query(`
      SELECT g.id_grup_addon, g.nama_grup, g.min_pilih, g.maks_pilih, g.aktif
      FROM dbo.grup_addon g
      WHERE ${conds.join(' AND ')}
      ORDER BY g.id_grup_addon
    `),
    optionsReq.query(`
      SELECT o.id_opsi, o.id_grup_addon, o.nama_opsi, o.harga_tambahan, o.is_default, o.urutan, o.aktif
      FROM dbo.opsi_addon o
      WHERE @includeInactive = 1 OR o.aktif = 1
      ORDER BY o.id_grup_addon, o.urutan, o.id_opsi
    `),
    pool.request().query(`
      SELECT ka.id_opsi, ka.id_item, ii.nama_item, ii.satuan, ka.jumlah_per_porsi
      FROM dbo.komposisi_addon ka
      JOIN dbo.item_inventaris ii ON ii.id_item = ka.id_item
      WHERE ka.aktif = 1
      ORDER BY ka.id_opsi, ka.id_item
    `),
  ]);

  const compByOption = new Map<number, Array<{
    id_item: number;
    nama_item: string;
    satuan: string;
    jumlah_per_porsi: string;
  }>>();
  for (const row of compRes.recordset) {
    const list = compByOption.get(row.id_opsi) ?? [];
    list.push({
      id_item: row.id_item,
      nama_item: row.nama_item,
      satuan: row.satuan,
      jumlah_per_porsi: Number(row.jumlah_per_porsi).toFixed(3),
    });
    compByOption.set(row.id_opsi, list);
  }

  const optionsByGroup = new Map<number, Array<{
    id_opsi: number;
    id_grup_addon: number;
    nama_opsi: string;
    harga_tambahan: string;
    is_default: boolean;
    urutan: number;
    aktif: boolean;
    komposisi: Array<{ id_item: number; nama_item: string; satuan: string; jumlah_per_porsi: string }>;
  }>>();
  for (const row of optionsRes.recordset) {
    const list = optionsByGroup.get(row.id_grup_addon) ?? [];
    list.push({
      id_opsi: row.id_opsi,
      id_grup_addon: row.id_grup_addon,
      nama_opsi: row.nama_opsi,
      harga_tambahan: Number(row.harga_tambahan).toFixed(2),
      is_default: Boolean(row.is_default),
      urutan: Number(row.urutan),
      aktif: Boolean(row.aktif),
      komposisi: compByOption.get(row.id_opsi) ?? [],
    });
    optionsByGroup.set(row.id_grup_addon, list);
  }

  return groupsRes.recordset.map((g) => ({
    id_grup_addon: g.id_grup_addon,
    nama_grup: g.nama_grup,
    min_pilih: Number(g.min_pilih),
    maks_pilih: g.maks_pilih === null ? null : Number(g.maks_pilih),
    aktif: Boolean(g.aktif),
    opsi: optionsByGroup.get(g.id_grup_addon) ?? [],
  }));
}

export async function createAddonGroup(
  payload: { nama_grup: string; min_pilih: number; maks_pilih: number | null; aktif: boolean },
  context: TransactionContext,
) {
  return withTransaction(async (trx) => {
    const inserted = await new sql.Request(trx)
      .input('nama', sql.NVarChar(100), payload.nama_grup)
      .input('min', sql.TinyInt, payload.min_pilih)
      .input('maks', sql.TinyInt, payload.maks_pilih)
      .input('aktif', sql.Bit, payload.aktif)
      .query(`
        DECLARE @created TABLE (id_grup_addon INT);
        INSERT INTO dbo.grup_addon (nama_grup, min_pilih, maks_pilih, aktif)
        OUTPUT INSERTED.id_grup_addon INTO @created
        VALUES (@nama, @min, @maks, @aktif);
        SELECT * FROM @created;
      `);
    return {
      id_grup_addon: inserted.recordset[0].id_grup_addon as number,
      nama_grup: payload.nama_grup,
      min_pilih: payload.min_pilih,
      maks_pilih: payload.maks_pilih,
      aktif: payload.aktif,
    };
  }, context);
}

export async function updateAddonGroup(
  idGrupAddon: number,
  payload: { nama_grup: string; min_pilih: number; maks_pilih: number | null; aktif: boolean },
  context: TransactionContext,
) {
  return withTransaction(async (trx) => {
    const existing = await new sql.Request(trx)
      .input('id', sql.Int, idGrupAddon)
      .query(`SELECT id_grup_addon FROM dbo.grup_addon WITH (UPDLOCK, ROWLOCK) WHERE id_grup_addon = @id`);
    if (!existing.recordset[0]) {
      throw new AppError('ERR-VAL-06', 404, 'Grup add-on tidak ditemukan');
    }

    await new sql.Request(trx)
      .input('id', sql.Int, idGrupAddon)
      .input('nama', sql.NVarChar(100), payload.nama_grup)
      .input('min', sql.TinyInt, payload.min_pilih)
      .input('maks', sql.TinyInt, payload.maks_pilih)
      .input('aktif', sql.Bit, payload.aktif)
      .query(`
        UPDATE dbo.grup_addon
        SET nama_grup = @nama, min_pilih = @min, maks_pilih = @maks, aktif = @aktif
        WHERE id_grup_addon = @id
      `);

    return {
      id_grup_addon: idGrupAddon,
      nama_grup: payload.nama_grup,
      min_pilih: payload.min_pilih,
      maks_pilih: payload.maks_pilih,
      aktif: payload.aktif,
    };
  }, context);
}

export async function listAddonOptions(filters: {
  id_grup_addon?: number;
  kata_kunci?: string;
  aktif?: boolean;
} = {}) {
  const pool = await getPool();
  const req = pool.request();
  const conds: string[] = ['g.aktif = 1'];
  if (filters.id_grup_addon !== undefined) {
    req.input('idGrup', sql.Int, filters.id_grup_addon);
    conds.push('o.id_grup_addon = @idGrup');
  }
  if (filters.kata_kunci) {
    req.input('kw', sql.NVarChar(105), `%${filters.kata_kunci}%`);
    conds.push('o.nama_opsi LIKE @kw');
  }
  if (filters.aktif !== undefined) {
    req.input('aktif', sql.Bit, filters.aktif);
    conds.push('o.aktif = @aktif');
  }

  const [optionsRes, compRes] = await Promise.all([
    req.query(`
      SELECT o.id_opsi, o.id_grup_addon, g.nama_grup, o.nama_opsi,
             o.harga_tambahan, o.is_default, o.urutan, o.aktif
      FROM dbo.opsi_addon o
      JOIN dbo.grup_addon g ON g.id_grup_addon = o.id_grup_addon
      WHERE ${conds.join(' AND ')}
      ORDER BY o.id_grup_addon, o.urutan, o.id_opsi
    `),
    pool.request().query(`
      SELECT ka.id_opsi, ka.id_item, ii.nama_item, ii.satuan, ka.jumlah_per_porsi
      FROM dbo.komposisi_addon ka
      JOIN dbo.item_inventaris ii ON ii.id_item = ka.id_item
      WHERE ka.aktif = 1
      ORDER BY ka.id_opsi, ka.id_item
    `),
  ]);

  const compByOption = new Map<number, Array<{
    id_item: number;
    nama_item: string;
    satuan: string;
    jumlah_per_porsi: string;
  }>>();
  for (const row of compRes.recordset) {
    const list = compByOption.get(row.id_opsi) ?? [];
    list.push({
      id_item: row.id_item,
      nama_item: row.nama_item,
      satuan: row.satuan,
      jumlah_per_porsi: Number(row.jumlah_per_porsi).toFixed(3),
    });
    compByOption.set(row.id_opsi, list);
  }

  return optionsRes.recordset.map((o) => ({
    id_opsi: o.id_opsi,
    id_grup_addon: o.id_grup_addon,
    nama_grup: o.nama_grup,
    nama_opsi: o.nama_opsi,
    harga_tambahan: Number(o.harga_tambahan).toFixed(2),
    is_default: Boolean(o.is_default),
    urutan: Number(o.urutan),
    aktif: Boolean(o.aktif),
    komposisi: compByOption.get(o.id_opsi) ?? [],
  }));
}

async function persistOptionCompositions(
  trx: sql.Transaction,
  idOpsi: number,
  komposisi: Array<{ id_item: number; jumlah_per_porsi: string }>,
) {
  const existingResult = await new sql.Request(trx)
    .input('idOpsi', sql.Int, idOpsi)
    .query(`SELECT id_item, jumlah_per_porsi, aktif FROM dbo.komposisi_addon WHERE id_opsi = @idOpsi`);
  const existingByItem = new Map<number, { jumlah: number; aktif: boolean }>();
  for (const row of existingResult.recordset) {
    existingByItem.set(row.id_item, {
      jumlah: Number(row.jumlah_per_porsi),
      aktif: Boolean(row.aktif),
    });
  }
  const desiredIds = new Set(komposisi.map((comp) => comp.id_item));
  for (const [idItem, existing] of existingByItem) {
    if (existing.aktif && !desiredIds.has(idItem)) {
      await new sql.Request(trx)
        .input('idOpsi', sql.Int, idOpsi)
        .input('idItem', sql.Int, idItem)
        .query(`UPDATE dbo.komposisi_addon SET aktif = 0 WHERE id_opsi = @idOpsi AND id_item = @idItem`);
    }
  }

  for (const comp of komposisi) {
    const item = await new sql.Request(trx)
      .input('idItem', sql.Int, comp.id_item)
      .query(`SELECT id_item FROM dbo.item_inventaris WHERE id_item = @idItem AND aktif = 1`);
    if (!item.recordset[0]) {
      throw new AppError('ERR-CAT-02', 422, 'Komposisi add-on memakai item inventaris yang tidak tersedia');
    }
    const request = new sql.Request(trx)
      .input('idOpsi', sql.Int, idOpsi)
      .input('idItem', sql.Int, comp.id_item)
      .input('jumlah', sql.Decimal(10, 3), Number(comp.jumlah_per_porsi));
    if (existingByItem.has(comp.id_item)) {
      await request.query(`
        UPDATE dbo.komposisi_addon
        SET jumlah_per_porsi = @jumlah, aktif = 1
        WHERE id_opsi = @idOpsi AND id_item = @idItem
      `);
    } else {
      await request.query(`
        INSERT INTO dbo.komposisi_addon (id_opsi, id_item, jumlah_per_porsi, aktif)
        VALUES (@idOpsi, @idItem, @jumlah, 1)
      `);
    }
  }
}

export async function createAddonOption(
  payload: {
    id_grup_addon: number;
    nama_opsi: string;
    harga_tambahan: string;
    is_default: boolean;
    urutan: number;
    aktif: boolean;
    komposisi: Array<{ id_item: number; jumlah_per_porsi: string }>;
  },
  context: TransactionContext,
) {
  return withTransaction(async (trx) => {
    const group = await new sql.Request(trx)
      .input('idGrup', sql.Int, payload.id_grup_addon)
      .query(`SELECT id_grup_addon FROM dbo.grup_addon WHERE id_grup_addon = @idGrup`);
    if (!group.recordset[0]) {
      throw new AppError('ERR-VAL-06', 404, 'Grup add-on tidak ditemukan');
    }

    const harga = Number(payload.harga_tambahan);
    const inserted = await new sql.Request(trx)
      .input('idGrup', sql.Int, payload.id_grup_addon)
      .input('nama', sql.NVarChar(100), payload.nama_opsi)
      .input('harga', sql.Decimal(12, 2), harga)
      .input('isDefault', sql.Bit, payload.is_default)
      .input('urutan', sql.TinyInt, payload.urutan)
      .input('aktif', sql.Bit, payload.aktif)
      .query(`
        DECLARE @created TABLE (id_opsi INT);
        INSERT INTO dbo.opsi_addon (id_grup_addon, nama_opsi, harga_tambahan, is_default, urutan, aktif)
        OUTPUT INSERTED.id_opsi INTO @created
        VALUES (@idGrup, @nama, @harga, @isDefault, @urutan, @aktif);
        SELECT * FROM @created;
      `);
    const idOpsi = inserted.recordset[0].id_opsi as number;

    await persistOptionCompositions(trx, idOpsi, payload.komposisi);

    return {
      id_opsi: idOpsi,
      id_grup_addon: payload.id_grup_addon,
      nama_opsi: payload.nama_opsi,
      harga_tambahan: harga.toFixed(2),
      is_default: payload.is_default,
      urutan: payload.urutan,
      aktif: payload.aktif,
    };
  }, context);
}

export async function updateAddonOption(
  idOpsi: number,
  payload: {
    id_grup_addon: number;
    nama_opsi: string;
    harga_tambahan: string;
    is_default: boolean;
    urutan: number;
    aktif: boolean;
    komposisi: Array<{ id_item: number; jumlah_per_porsi: string }>;
  },
  context: TransactionContext,
) {
  return withTransaction(async (trx) => {
    const existing = await new sql.Request(trx)
      .input('idOpsi', sql.Int, idOpsi)
      .query(`SELECT id_opsi FROM dbo.opsi_addon WITH (UPDLOCK, ROWLOCK) WHERE id_opsi = @idOpsi`);
    if (!existing.recordset[0]) {
      throw new AppError('ERR-VAL-06', 404, 'Opsi add-on tidak ditemukan');
    }

    const group = await new sql.Request(trx)
      .input('idGrup', sql.Int, payload.id_grup_addon)
      .query(`SELECT id_grup_addon FROM dbo.grup_addon WHERE id_grup_addon = @idGrup`);
    if (!group.recordset[0]) {
      throw new AppError('ERR-VAL-06', 404, 'Grup add-on tidak ditemukan');
    }

    const harga = Number(payload.harga_tambahan);
    await new sql.Request(trx)
      .input('idOpsi', sql.Int, idOpsi)
      .input('idGrup', sql.Int, payload.id_grup_addon)
      .input('nama', sql.NVarChar(100), payload.nama_opsi)
      .input('harga', sql.Decimal(12, 2), harga)
      .input('isDefault', sql.Bit, payload.is_default)
      .input('urutan', sql.TinyInt, payload.urutan)
      .input('aktif', sql.Bit, payload.aktif)
      .query(`
        UPDATE dbo.opsi_addon
        SET id_grup_addon = @idGrup, nama_opsi = @nama, harga_tambahan = @harga,
            is_default = @isDefault, urutan = @urutan, aktif = @aktif
        WHERE id_opsi = @idOpsi
      `);

    await persistOptionCompositions(trx, idOpsi, payload.komposisi);

    return {
      id_opsi: idOpsi,
      id_grup_addon: payload.id_grup_addon,
      nama_opsi: payload.nama_opsi,
      harga_tambahan: harga.toFixed(2),
      is_default: payload.is_default,
      urutan: payload.urutan,
      aktif: payload.aktif,
    };
  }, context);
}

/**
 * Sinkronisasi pemetaan dbo.produk_grup_addon di dalam transaksi produk.
 * Menghitung diff agar trigger trg_produk_grup_addon_audit hanya mencatat pasang/lepas nyata.
 */
export async function syncProductAddonGroupsInTrx(
  trx: sql.Transaction,
  idProduk: number,
  groups: Array<{ id_grup_addon: number; urutan: number }>,
) {
  await new sql.Request(trx).input('idProduk', sql.Int, idProduk)
    .query(`SELECT id_produk FROM dbo.produk WITH (UPDLOCK, HOLDLOCK) WHERE id_produk = @idProduk`);
  for (const g of groups) {
    const exists = await new sql.Request(trx)
      .input('idGrup', sql.Int, g.id_grup_addon)
      .query(`SELECT id_grup_addon FROM dbo.grup_addon WHERE id_grup_addon = @idGrup`);
    if (!exists.recordset[0]) {
      throw new AppError('ERR-VAL-06', 422, `Grup add-on #${g.id_grup_addon} tidak ditemukan`);
    }
  }

  const currentRes = await new sql.Request(trx)
    .input('idProduk', sql.Int, idProduk)
    .query(`SELECT id_grup_addon, urutan, aktif FROM dbo.produk_grup_addon WHERE id_produk = @idProduk`);
  const currentMap = new Map<number, number>();
  const allMap = new Map<number, { urutan: number; aktif: boolean }>();
  for (const row of currentRes.recordset) {
    const mapping = { urutan: Number(row.urutan), aktif: Boolean(row.aktif) };
    allMap.set(row.id_grup_addon, mapping);
    if (mapping.aktif) currentMap.set(row.id_grup_addon, mapping.urutan);
  }

  const desiredIds = new Set(groups.map((g) => g.id_grup_addon));

  // Lepas grup yang dihapus
  for (const existingGroupId of currentMap.keys()) {
    if (!desiredIds.has(existingGroupId)) {
      await new sql.Request(trx)
        .input('idProduk', sql.Int, idProduk)
        .input('idGrup', sql.Int, existingGroupId)
        .query(`UPDATE dbo.produk_grup_addon SET aktif = 0 WHERE id_produk = @idProduk AND id_grup_addon = @idGrup`);
    }
  }

  // Pasang grup baru atau perbarui urutan
  for (const g of groups) {
    const existing = allMap.get(g.id_grup_addon);
    if (!existing) {
      await new sql.Request(trx)
        .input('idProduk', sql.Int, idProduk)
        .input('idGrup', sql.Int, g.id_grup_addon)
        .input('urutan', sql.TinyInt, g.urutan)
        .query(`
          INSERT INTO dbo.produk_grup_addon (id_produk, id_grup_addon, urutan, aktif)
          VALUES (@idProduk, @idGrup, @urutan, 1)
        `);
    } else if (!existing.aktif || existing.urutan !== g.urutan) {
      await new sql.Request(trx)
        .input('idProduk', sql.Int, idProduk)
        .input('idGrup', sql.Int, g.id_grup_addon)
        .input('urutan', sql.TinyInt, g.urutan)
        .query(`
          UPDATE dbo.produk_grup_addon
          SET urutan = @urutan, aktif = 1
          WHERE id_produk = @idProduk AND id_grup_addon = @idGrup
        `);
    }
  }
}

export async function attachProductAddonGroup(
  idProduk: number,
  idGrupAddon: number,
  urutan: number,
  context: TransactionContext,
) {
  return withTransaction(async (trx) => {
    const prodRes = await new sql.Request(trx).input('idProduk', sql.Int, idProduk)
      .query(`SELECT id_produk FROM dbo.produk WITH (UPDLOCK, HOLDLOCK) WHERE id_produk = @idProduk`);
    const grpRes = await new sql.Request(trx).input('idGrup', sql.Int, idGrupAddon)
      .query(`SELECT id_grup_addon FROM dbo.grup_addon WHERE id_grup_addon = @idGrup`);
    const existingRes = await new sql.Request(trx)
      .input('idProduk', sql.Int, idProduk).input('idGrup', sql.Int, idGrupAddon)
      .query(`SELECT urutan, aktif FROM dbo.produk_grup_addon WITH (UPDLOCK, HOLDLOCK)
        WHERE id_produk = @idProduk AND id_grup_addon = @idGrup`);

    if (!prodRes.recordset[0]) throw new AppError('ERR-CAT-01', 404);
    if (!grpRes.recordset[0]) throw new AppError('ERR-VAL-06', 404, 'Grup add-on tidak ditemukan');

    if (existingRes.recordset[0]) {
      await new sql.Request(trx)
        .input('idProduk', sql.Int, idProduk)
        .input('idGrup', sql.Int, idGrupAddon)
        .input('urutan', sql.TinyInt, urutan)
        .query(`
          UPDATE dbo.produk_grup_addon
          SET urutan = @urutan, aktif = 1
          WHERE id_produk = @idProduk AND id_grup_addon = @idGrup
        `);
    } else {
      await new sql.Request(trx)
        .input('idProduk', sql.Int, idProduk)
        .input('idGrup', sql.Int, idGrupAddon)
        .input('urutan', sql.TinyInt, urutan)
        .query(`
          INSERT INTO dbo.produk_grup_addon (id_produk, id_grup_addon, urutan, aktif)
          VALUES (@idProduk, @idGrup, @urutan, 1)
        `);
    }

    return { id_produk: idProduk, id_grup_addon: idGrupAddon, urutan };
  }, context);
}

export async function detachProductAddonGroup(
  idProduk: number,
  idGrupAddon: number,
  context: TransactionContext,
) {
  return withTransaction(async (trx) => {
    const prodRes = await new sql.Request(trx)
      .input('idProduk', sql.Int, idProduk)
      .query(`SELECT id_produk FROM dbo.produk WITH (UPDLOCK, HOLDLOCK) WHERE id_produk = @idProduk`);
    if (!prodRes.recordset[0]) throw new AppError('ERR-CAT-01', 404);

    const existing = await new sql.Request(trx)
      .input('idProduk', sql.Int, idProduk)
      .input('idGrup', sql.Int, idGrupAddon)
      .query(`
        SELECT aktif FROM dbo.produk_grup_addon WITH (UPDLOCK, HOLDLOCK)
        WHERE id_produk = @idProduk AND id_grup_addon = @idGrup
      `);
    if (!existing.recordset[0]) {
      throw new AppError('ERR-VAL-06', 404, 'Pemetaan grup add-on pada produk tidak ditemukan');
    }
    if (existing.recordset[0].aktif) {
      await new sql.Request(trx)
        .input('idProduk', sql.Int, idProduk)
        .input('idGrup', sql.Int, idGrupAddon)
        .query(`
          UPDATE dbo.produk_grup_addon SET aktif = 0
          WHERE id_produk = @idProduk AND id_grup_addon = @idGrup
        `);
    }

    return { id_produk: idProduk, id_grup_addon: idGrupAddon, aktif: false };
  }, context);
}
