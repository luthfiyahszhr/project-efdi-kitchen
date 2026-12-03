import { sql, withTransaction } from '../config/database';
import { AppError } from '../utils/errors';
import { nowWIB } from '../utils/datetime';
import { randomInt } from 'crypto';
import type { AuthUser } from '../types/express';
import * as operasional from './operasional.service';
import * as notaSvc from './nota.service';
import * as logSvc from './log.service';

export interface CreateOrderPayload {
  nama_pelanggan: string;
  no_kontak: string;
  tanggal_acara: string; // YYYY-MM-DD
  waktu_acara: string; // HH:mm atau HH:mm:ss
  catatan?: string | null;
  detail: { id_produk: number; jumlah_porsi: number; opsi_addon_ids?: number[] }[];
}

const INT_MAX = 2147483647n;
const MAX_DECIMAL_12_2_SEN = 999999999999n; // harga_satuan DECIMAL(12,2)
const MAX_DECIMAL_14_2_SEN = 99999999999999n; // subtotal / total_harga DECIMAL(14,2)

interface AddonOptionRow {
  id_opsi: number;
  id_grup_addon: number;
  nama_opsi: string;
  harga_sen: bigint;
  is_default: boolean;
}

interface AddonGroupConfig {
  id_grup_addon: number;
  nama_grup: string;
  min_pilih: number;
  maks_pilih: number | null;
  opsi: AddonOptionRow[];
}

interface ProductConfig {
  id_produk: number;
  nama_paket: string;
  harga_sen: bigint;
  groups: Map<number, AddonGroupConfig>;
  options: Map<number, AddonOptionRow>;
}

interface ResolvedLine {
  id_produk: number;
  opsi: AddonOptionRow[];
  porsi: bigint;
}

const toSen = (value: number | string) => BigInt(Math.round(Number(value) * 100));
const senToNumber = (sen: bigint) => Number(sen) / 100;

/**
 * Kode pesanan memakai EFD- diikuti enam karakter alfanumerik sesuai kontrak TSD.
 */
async function generateKodePesanan(trx: sql.Transaction): Promise<string> {
  const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  for (let attempt = 0; attempt < 5; attempt++) {
    let suffix = '';
    for (let i = 0; i < 6; i++) suffix += alphabet[randomInt(alphabet.length)];
    const code = `EFD-${suffix}`;
    const existing = await new sql.Request(trx)
      .input('code', sql.NVarChar(10), code)
      .query(`SELECT TOP 1 id_pesanan FROM dbo.pesanan WITH (UPDLOCK, HOLDLOCK) WHERE kode_pesanan = @code`);
    if (!existing.recordset[0]) return code;
  }
  throw new AppError('ERR-SYS-01', 503, 'Kode pesanan tidak dapat dibuat saat ini');
}

async function loadProductConfigs(trx: sql.Transaction, productIds: number[]): Promise<Map<number, ProductConfig>> {
  const productReq = new sql.Request(trx);
  const placeholders = productIds.map((id, i) => {
    productReq.input(`p${i}`, sql.Int, id);
    return `@p${i}`;
  });
  const products = await productReq.query(`
    SELECT id_produk, nama_paket, harga_per_porsi
    FROM dbo.produk
    WHERE aktif = 1 AND id_produk IN (${placeholders.join(', ')})
  `);

  const configs = new Map<number, ProductConfig>();
  for (const row of products.recordset) {
    configs.set(row.id_produk, {
      id_produk: row.id_produk,
      nama_paket: row.nama_paket,
      harga_sen: toSen(row.harga_per_porsi),
      groups: new Map(),
      options: new Map(),
    });
  }
  for (const id of productIds) {
    if (!configs.has(id)) throw new AppError('ERR-CAT-04', 409, 'Paket tidak tersedia, pilih paket lain');
  }

  const addonReq = new sql.Request(trx);
  const addonPlaceholders = productIds.map((id, i) => {
    addonReq.input(`a${i}`, sql.Int, id);
    return `@a${i}`;
  });
  const addons = await addonReq.query(`
    SELECT pg.id_produk, g.id_grup_addon, g.nama_grup, g.min_pilih, g.maks_pilih,
           o.id_opsi, o.nama_opsi, o.harga_tambahan, o.is_default
    FROM dbo.produk_grup_addon pg
    JOIN dbo.grup_addon g ON g.id_grup_addon = pg.id_grup_addon AND g.aktif = 1
    LEFT JOIN dbo.opsi_addon o ON o.id_grup_addon = g.id_grup_addon AND o.aktif = 1
    WHERE pg.aktif = 1 AND pg.id_produk IN (${addonPlaceholders.join(', ')})
    ORDER BY pg.id_produk, pg.urutan, g.id_grup_addon, o.urutan, o.id_opsi
  `);

  for (const row of addons.recordset) {
    const product = configs.get(row.id_produk)!;
    let group = product.groups.get(row.id_grup_addon);
    if (!group) {
      group = {
        id_grup_addon: row.id_grup_addon,
        nama_grup: row.nama_grup,
        min_pilih: Number(row.min_pilih),
        maks_pilih: row.maks_pilih === null ? null : Number(row.maks_pilih),
        opsi: [],
      };
      product.groups.set(row.id_grup_addon, group);
    }
    if (row.id_opsi == null) continue;
    const option: AddonOptionRow = {
      id_opsi: row.id_opsi,
      id_grup_addon: row.id_grup_addon,
      nama_opsi: row.nama_opsi,
      harga_sen: toSen(row.harga_tambahan),
      is_default: Boolean(row.is_default),
    };
    group.opsi.push(option);
    product.options.set(option.id_opsi, option);
  }
  return configs;
}

/**
 * Validasi pilihan add-on satu baris:
 * - setiap id_opsi harus aktif, dari grup aktif yang terpasang pada produk;
 * - grup wajib (min_pilih >= 1) yang tidak dipilih client otomatis memakai opsi is_default
 *   (backward-compatible untuk Frontend lama), selama jumlahnya memenuhi min..maks;
 * - jumlah pilihan per grup wajib berada di rentang min_pilih..maks_pilih.
 */
function resolveLineAddons(product: ProductConfig, requestedIds: number[]): AddonOptionRow[] {
  const selected = new Map<number, AddonOptionRow>();
  for (const id of new Set(requestedIds)) {
    const option = product.options.get(id);
    if (!option) {
      throw new AppError('ERR-VAL-06', 422, `Opsi add-on #${id} tidak tersedia untuk paket ${product.nama_paket}`);
    }
    selected.set(id, option);
  }

  for (const group of product.groups.values()) {
    const chosen = group.opsi.filter((o) => selected.has(o.id_opsi));
    if (chosen.length === 0 && group.min_pilih >= 1) {
      const defaults = group.opsi.filter((o) => o.is_default);
      const fitsMax = group.maks_pilih === null || defaults.length <= group.maks_pilih;
      if (defaults.length < group.min_pilih || !fitsMax) {
        throw new AppError(
          'ERR-VAL-06',
          422,
          `Pilihan "${group.nama_grup}" wajib dipilih untuk paket ${product.nama_paket}`,
        );
      }
      for (const d of defaults) selected.set(d.id_opsi, d);
      continue;
    }
    if (chosen.length > 0 && chosen.length < group.min_pilih) {
      throw new AppError(
        'ERR-VAL-06',
        422,
        `Pilihan "${group.nama_grup}" minimal ${group.min_pilih} opsi untuk paket ${product.nama_paket}`,
      );
    }
    if (group.maks_pilih !== null && chosen.length > group.maks_pilih) {
      throw new AppError(
        'ERR-VAL-06',
        422,
        `Pilihan "${group.nama_grup}" maksimal ${group.maks_pilih} opsi untuk paket ${product.nama_paket}`,
      );
    }
  }

  return Array.from(selected.values()).sort((a, b) => a.id_opsi - b.id_opsi);
}

export async function create({ user, payload, ip }: { user: AuthUser; payload: CreateOrderPayload; ip?: string }) {
  // 1. Validasi jam operasional (server-side, saat submit)
  const ops = await operasional.cekStatus();
  if (ops.status === 'TUTUP') {
    const msg = ops.tanpa_jadwal
      ? 'Pemesanan sedang ditutup. Silakan hubungi pengelola untuk informasi lebih lanjut.'
      : `Pemesanan sedang ditutup. Buka kembali: ${ops.jam_buka_berikutnya}`;
    throw new AppError('ERR-OPS-01', 403, msg);
  }

  // 2. Kanal ditentukan dari role (CK_pesanan_kanal_pelaku)
  const kanal = user.role === 'Customer' ? 'ONLINE' : 'DATANG_LANGSUNG';

  // 3. Validasi tanggal per kanal (WIB)
  const now = nowWIB();
  const hariIni = now.format('YYYY-MM-DD');
  const besok = now.add(1, 'day').format('YYYY-MM-DD');
  const waktu = payload.waktu_acara.slice(0, 5);
  if (kanal === 'ONLINE') {
    if (payload.tanggal_acara < besok) {
      throw new AppError('ERR-VAL-04', 422, 'Tanggal acara pesanan online minimal H+1');
    }
  } else if (payload.tanggal_acara < hariIni || (payload.tanggal_acara === hariIni && waktu <= now.format('HH:mm'))) {
    throw new AppError('ERR-VAL-04', 422, 'Tanggal/jam acara sudah terlewat');
  }

  return withTransaction(async (trx) => {
    const productIds = Array.from(new Set(payload.detail.map((d) => d.id_produk)));
    const configs = await loadProductConfigs(trx, productIds);

    // 4. Resolusi add-on & penggabungan baris: hanya jika id_produk DAN himpunan opsi identik
    const lines = new Map<string, ResolvedLine>();
    for (const d of payload.detail) {
      const product = configs.get(d.id_produk)!;
      const opsi = resolveLineAddons(product, d.opsi_addon_ids ?? []);
      const key = `${d.id_produk}|${opsi.map((o) => o.id_opsi).join(',')}`;
      const existing = lines.get(key);
      const porsi = (existing?.porsi ?? 0n) + BigInt(d.jumlah_porsi);
      if (porsi > INT_MAX) throw new AppError('ERR-VAL-03', 422);
      lines.set(key, { id_produk: d.id_produk, opsi, porsi });
    }

    // 5. Harga snapshot presisi dalam sen (BigInt)
    let totalSen = 0n;
    const detailFixed = Array.from(lines.values()).map((line) => {
      const product = configs.get(line.id_produk)!;
      const unitSen = product.harga_sen + line.opsi.reduce((sum, o) => sum + o.harga_sen, 0n);
      if (unitSen <= 0n || unitSen > MAX_DECIMAL_12_2_SEN) throw new AppError('ERR-VAL-03', 422, 'Harga per porsi melebihi kapasitas');
      const subtotalSen = unitSen * line.porsi;
      if (subtotalSen > MAX_DECIMAL_14_2_SEN) throw new AppError('ERR-VAL-03', 422, 'Subtotal melebihi kapasitas');
      totalSen += subtotalSen;
      if (totalSen > MAX_DECIMAL_14_2_SEN) throw new AppError('ERR-VAL-03', 422, 'Total pesanan melebihi kapasitas');
      return { ...line, unitSen, subtotalSen };
    });
    if (totalSen < 100n) throw new AppError('ERR-VAL-03', 422);

    // 6. DP minimum dinamis = CEILING(total * persen_dp / 100) dalam Rupiah utuh (selaras fn_hitung_dp)
    const setting = await new sql.Request(trx)
      .query(`SELECT persen_dp FROM dbo.pengaturan_pemesanan WHERE id = 1`);
    const persenDp = BigInt(Number(setting.recordset[0]?.persen_dp ?? 50));
    const dpSen = ((totalSen * persenDp + 9999n) / 10000n) * 100n;
    if (dpSen > totalSen) throw new AppError('ERR-VAL-03', 422, 'Total pecahan Rupiah tidak dapat memenuhi DP bulat sesuai pengaturan');
    const total = senToNumber(totalSen);
    const nominalDp = senToNumber(dpSen);
    const sisaNota = senToNumber(totalSen - dpSen);
    const kode = await generateKodePesanan(trx);

    // 7. INSERT pesanan
    const insertOrder = await new sql.Request(trx)
      .input('kode', sql.NVarChar(10), kode)
      .input('nama', sql.NVarChar(100), payload.nama_pelanggan)
      .input('kontak', sql.NVarChar(20), payload.no_kontak)
      .input('idPelanggan', sql.Int, kanal === 'ONLINE' ? user.id : null)
      .input('idAdmin', sql.Int, kanal === 'DATANG_LANGSUNG' ? user.id : null)
      .input('tgl', sql.NVarChar(10), payload.tanggal_acara)
      .input('waktu', sql.NVarChar(8), payload.waktu_acara)
      .input('catatan', sql.NVarChar(500), payload.catatan || null)
      .input('kanal', sql.NVarChar(20), kanal)
      .input('total', sql.Decimal(14, 2), total)
      .query(`
        INSERT INTO dbo.pesanan (kode_pesanan, nama_pelanggan, no_kontak, id_pelanggan, dibuat_oleh_admin,
          tanggal_acara, waktu_acara, catatan, kanal, status_pesanan, status_pembayaran, total_harga)
        OUTPUT INSERTED.id_pesanan
        VALUES (@kode, @nama, @kontak, @idPelanggan, @idAdmin,
          CAST(@tgl AS DATE), CAST(@waktu AS TIME(0)), @catatan, @kanal, 'MENUNGGU_DP', 'BELUM_BAYAR', @total)
      `);
    const idPesanan: number = insertOrder.recordset[0].id_pesanan;

    // 8. INSERT detail_pesanan + snapshot detail_pesanan_addon
    const rincian: Array<{
      id_detail: number;
      id_produk: number;
      nama_paket: string;
      jumlah_porsi: number;
      harga_satuan: string;
      subtotal: string;
      addons: Array<{ id_opsi: number; nama_opsi: string; harga_tambahan: string }>;
    }> = [];
    for (const d of detailFixed) {
      const inserted = await new sql.Request(trx)
        .input('idPesanan', sql.Int, idPesanan)
        .input('idProduk', sql.Int, d.id_produk)
        .input('porsi', sql.Int, Number(d.porsi))
        .input('harga', sql.Decimal(12, 2), senToNumber(d.unitSen))
        .input('subtotal', sql.Decimal(14, 2), senToNumber(d.subtotalSen))
        .query(`
          INSERT INTO dbo.detail_pesanan (id_pesanan, id_produk, jumlah_porsi, harga_satuan, subtotal)
          OUTPUT INSERTED.id_detail
          VALUES (@idPesanan, @idProduk, @porsi, @harga, @subtotal)
        `);
      const idDetail: number = inserted.recordset[0].id_detail;

      for (const o of d.opsi) {
        await new sql.Request(trx)
          .input('idDetail', sql.Int, idDetail)
          .input('idOpsi', sql.Int, o.id_opsi)
          .input('nama', sql.NVarChar(100), o.nama_opsi)
          .input('harga', sql.Decimal(12, 2), senToNumber(o.harga_sen))
          .query(`
            INSERT INTO dbo.detail_pesanan_addon (id_detail, id_opsi, nama_opsi, harga_tambahan)
            VALUES (@idDetail, @idOpsi, @nama, @harga)
          `);
      }

      rincian.push({
        id_detail: idDetail,
        id_produk: d.id_produk,
        nama_paket: configs.get(d.id_produk)!.nama_paket,
        jumlah_porsi: Number(d.porsi),
        harga_satuan: senToNumber(d.unitSen).toFixed(2),
        subtotal: senToNumber(d.subtotalSen).toFixed(2),
        addons: d.opsi.map((o) => ({
          id_opsi: o.id_opsi,
          nama_opsi: o.nama_opsi,
          harga_tambahan: senToNumber(o.harga_sen).toFixed(2),
        })),
      });
    }

    // 9. Nota digital (snapshot nominal_dp & sisa)
    const nomorNota = await notaSvc.terbitkanNomorNota(trx);
    await notaSvc.simpanNota({ trx, idPesanan, total, nominalDp, sisa: sisaNota, nomorNota });

    // 10. Riwayat awal
    await new sql.Request(trx)
      .input('idPesanan', sql.Int, idPesanan)
      .input('idPengguna', sql.Int, user.id)
      .query(`
        INSERT INTO dbo.riwayat_status_pesanan (id_pesanan, status, id_pengguna)
        VALUES (@idPesanan, 'MENUNGGU_DP', @idPengguna)
      `);

    // 11. Log (pesanan tidak memiliki trigger audit)
    await logSvc.log({
      transaction: trx,
      actorId: user.id,
      aksi: 'PESANAN_DIBUAT',
      entitas: 'Pesanan',
      entitasId: idPesanan,
      dataBaru: { kode_pesanan: kode, kanal, total_harga: total, persen_dp: Number(persenDp) },
      ip,
    });

    return {
      id_pesanan: idPesanan,
      kode_pesanan: kode,
      status_pesanan: 'MENUNGGU_DP',
      status_pembayaran: 'BELUM_BAYAR',
      total_tagihan: total.toFixed(2),
      nominal_dp: nominalDp.toFixed(2),
      sisa_pembayaran: total.toFixed(2),
      persen_dp: Number(persenDp),
      rincian,
      nota: {
        nomor_nota: nomorNota,
        nominal_dp: nominalDp.toFixed(2),
        sisa_pembayaran: sisaNota.toFixed(2),
      },
    };
  }, { actorId: user.id, ip: ip ?? null });
}
