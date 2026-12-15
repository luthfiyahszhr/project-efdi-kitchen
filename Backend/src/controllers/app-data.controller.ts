import type { RequestHandler } from 'express';
import { dayjs, toWIB } from '../utils/datetime';
import { getPool, sql } from '../config/database';
import { ok } from '../utils/response';
import {
  getBootstrapMenuAddons,
  getProductAddonMappings,
  listAddonGroups,
} from '../services/addon.service';
import { getRatingSummariesByProduct } from '../services/ulasan.service';
import { listCabang } from '../services/cabang.service';
import { cekStatus } from '../services/operasional.service';
import { listPurchases, listSuppliers } from '../services/supplier.service';
import { listPegawai, listPenggajian } from '../services/pegawai.service';

const ORDER_STATUS: Record<string, string> = {
  MENUNGGU_DP: 'Menunggu DP',
  PESANAN_BARU: 'Pesanan Baru',
  MULAI_DIMASAK: 'Mulai Dimasak',
  SEDANG_DIPACKING: 'Sedang Dipacking',
  SIAP_DIAMBIL: 'Siap Diambil',
  SEDANG_DIKIRIM: 'Sedang Dikirim',
  SELESAI: 'Pesanan Selesai',
  DIBATALKAN: 'Dibatalkan',
};
const PAYMENT_STATUS: Record<string, string> = {
  BELUM_BAYAR: 'Belum Bayar',
  MENUNGGU_VERIFIKASI: 'Menunggu Verifikasi',
  DP_DITERIMA: 'DP Diterima',
  LUNAS: 'Lunas',
};
const PAYMENT_RECORD_STATUS: Record<string, string> = {
  MENUNGGU_VERIFIKASI: 'Menunggu Verifikasi',
  DITERIMA: 'Diterima',
  DITOLAK: 'Ditolak',
  VOID: 'VOID',
};
const PAYMENT_METHOD: Record<string, string> = {
  QRIS: 'QRIS',
  TRANSFER: 'Transfer Bank',
  TUNAI: 'Tunai',
};

function mapDate(value: Date | string): string {
  return dayjs.utc(value).format('YYYY-MM-DD');
}

export const bootstrap: RequestHandler = async (req, res, next) => {
  try {
    const user = req.user!;
    const isStaff = user.role === 'Admin' || user.role === 'Owner';
    const isAdmin = user.role === 'Admin';
    const adminBranchId = isAdmin ? (user.idCabang ?? 0) : null;
    const pool = await getPool();

    const userResult = await pool.request()
      .input('id', sql.Int, user.id)
      .query(`
        SELECT p.id_pengguna, p.nama_lengkap, p.email, p.no_kontak, p.role, p.id_cabang, c.nama_cabang, p.aktif
        FROM dbo.pengguna p
        LEFT JOIN dbo.cabang c ON c.id_cabang = p.id_cabang
        WHERE p.id_pengguna = @id AND p.aktif = 1
      `);
    const currentUser = userResult.recordset[0];
    if (!currentUser) return res.status(401).json({
      success: false,
      data: null,
      error: { code: 'ERR-AUTH-04', message: 'Sesi tidak valid', fields: {} },
    });

    const rawBranches = await listCabang(true);
    const branches = await Promise.all(
      rawBranches.map(async (b) => {
        try {
          const st = await cekStatus(b.id_cabang);
          return {
            id: b.id_cabang,
            kode: b.kode_cabang,
            nama: b.nama_cabang,
            kota: b.kota,
            alamat: b.alamat,
            noKontak: b.no_kontak ?? '',
            aktif: b.aktif,
            statusOperasional: st.status,
            modePemesanan: st.mode_pemesanan,
            persenDp: st.persen_dp,
            jamBukaBerikutnya: st.jam_buka_berikutnya,
            tanpaJadwal: st.tanpa_jadwal,
          };
        } catch {
          return {
            id: b.id_cabang,
            kode: b.kode_cabang,
            nama: b.nama_cabang,
            kota: b.kota,
            alamat: b.alamat,
            noKontak: b.no_kontak ?? '',
            aktif: b.aktif,
            statusOperasional: 'TUTUP' as const,
            modePemesanan: null,
            persenDp: 50,
            jamBukaBerikutnya: null,
            tanpaJadwal: true,
          };
        }
      }),
    );

    const [
      productsResult,
      compositionsResult,
      menuAddonsByProduct,
      productAddonMappings,
      addonGroups,
      ratingsByProduct,
    ] = await Promise.all([
      pool.request().query(`
        SELECT p.id_produk, p.nama_paket, p.jenis_paket, p.deskripsi, p.isi_paket,
               p.harga_per_porsi, p.aktif,
               CASE WHEN p.foto_path IS NULL THEN NULL ELSE CONCAT('/media/produk/', p.id_produk, '?v=', LOWER(CONVERT(VARCHAR(32), HASHBYTES('MD5', p.foto_path), 2))) END AS foto_url
        FROM dbo.produk p
        ${isStaff ? '' : 'WHERE p.aktif = 1'}
        ORDER BY p.nama_paket, p.id_produk
      `),
      pool.request().query(`
        SELECT kp.id_produk, kp.id_item, kp.jumlah_per_porsi
        FROM dbo.komposisi_paket kp
        JOIN dbo.produk p ON p.id_produk = kp.id_produk
        WHERE kp.aktif = 1 ${isStaff ? '' : 'AND p.aktif = 1'}
      `),
      getBootstrapMenuAddons(isStaff),
      isStaff ? getProductAddonMappings() : Promise.resolve(new Map()),
      isStaff ? listAddonGroups() : Promise.resolve([]),
      getRatingSummariesByProduct(),
    ]);

    const compositions = new Map<number, Array<{ itemId: number; jumlahPerPorsi: number }>>();
    for (const row of compositionsResult.recordset) {
      const current = compositions.get(row.id_produk) ?? [];
      current.push({ itemId: row.id_item, jumlahPerPorsi: Number(row.jumlah_per_porsi) });
      compositions.set(row.id_produk, current);
    }

    const products = productsResult.recordset.map((row) => {
      const ratingSummary = ratingsByProduct.get(row.id_produk);
      return {
        id: row.id_produk,
        nama: row.nama_paket,
        jenis: row.jenis_paket,
        ringkasanIsi: row.isi_paket,
        deskripsi: row.deskripsi,
        isiLengkap: String(row.isi_paket).split(/\r?\n/).filter(Boolean),
        hargaPerPorsi: Number(row.harga_per_porsi),
        fotoUrl: row.foto_url,
        aktif: Boolean(row.aktif),
        komposisi: compositions.get(row.id_produk) ?? [],
        grupAddOn: menuAddonsByProduct.get(row.id_produk) ?? [],
        rataRating: ratingSummary?.rataRating ?? null,
        jumlahUlasan: ratingSummary?.jumlahUlasan ?? 0,
        ...(isStaff ? { produkGrupAddOn: productAddonMappings.get(row.id_produk) ?? [] } : {}),
      };
    });

    const targetBranchForInventory = adminBranchId ?? 1;
    const [inventoryResult, branchStockResult] = isStaff
      ? await Promise.all([
          pool.request()
            .input('cabangId', sql.Int, targetBranchForInventory)
            .query(`
              SELECT i.id_item, i.nama_item, i.tipe, i.satuan,
                     COALESCE(sc.stok_saat_ini, 0) AS stok_saat_ini,
                     sc.batas_minimum,
                     CASE WHEN EXISTS (SELECT 1 FROM dbo.komposisi_paket k WHERE k.id_item = i.id_item)
                            OR EXISTS (SELECT 1 FROM dbo.komposisi_addon ka WHERE ka.id_item = i.id_item)
                            OR EXISTS (SELECT 1 FROM dbo.mutasi_stok m WHERE m.id_item = i.id_item)
                          THEN 1 ELSE 0 END AS sudah_digunakan
              FROM dbo.item_inventaris i
              LEFT JOIN dbo.stok_cabang sc ON sc.id_item = i.id_item AND sc.id_cabang = @cabangId
              WHERE i.aktif = 1
              ORDER BY i.nama_item, i.id_item
            `),
          isAdmin
            ? Promise.resolve({ recordset: [] as Array<{ id_item: number; id_cabang: number; stok_saat_ini: number; batas_minimum: number | null }> })
            : pool.request().query(`
                SELECT sc.id_item, sc.id_cabang, sc.stok_saat_ini, sc.batas_minimum
                FROM dbo.stok_cabang sc
                JOIN dbo.cabang c ON c.id_cabang = sc.id_cabang AND c.aktif = 1
              `),
        ])
      : [{ recordset: [] }, { recordset: [] }];

    const branchStocksByItem = new Map<number, Array<{ idCabang: number; stok: number; batasMinimum: number | null }>>();
    for (const row of branchStockResult.recordset) {
      const list = branchStocksByItem.get(row.id_item) ?? [];
      list.push({
        idCabang: Number(row.id_cabang),
        stok: Number(row.stok_saat_ini),
        batasMinimum: row.batas_minimum === null ? null : Number(row.batas_minimum),
      });
      branchStocksByItem.set(row.id_item, list);
    }

    const inventory = inventoryResult.recordset.map((row) => ({
      id: row.id_item,
      nama: row.nama_item,
      tipe: row.tipe === 'BAHAN_BAKU' ? 'Bahan Baku' : row.tipe === 'KEMASAN' ? 'Kemasan' : 'Alat',
      satuan: row.satuan,
      stok: Number(row.stok_saat_ini),
      batasMinimum: row.batas_minimum === null ? null : Number(row.batas_minimum),
      sudahDigunakan: Boolean(row.sudah_digunakan),
      stokCabang: isAdmin
        ? [{ idCabang: targetBranchForInventory, stok: Number(row.stok_saat_ini), batasMinimum: row.batas_minimum === null ? null : Number(row.batas_minimum) }]
        : (branchStocksByItem.get(row.id_item) ?? []),
    }));

    const orderScopeWhere = isAdmin ? 'p.id_cabang = @cabangId' : (isStaff ? '1 = 1' : 'p.id_pelanggan = @userId');
    const [orderResult, detailResult, detailAddonResult, historyResult] = await Promise.all([
      pool.request()
        .input('userId', sql.Int, user.id)
        .input('cabangId', sql.Int, adminBranchId ?? 0)
        .query(`
          SELECT p.id_pesanan, p.kode_pesanan, p.id_cabang, c.kode_cabang, c.nama_cabang, c.kota, c.alamat AS alamat_cabang, c.no_kontak AS kontak_cabang,
                 p.nama_pelanggan, p.no_kontak,
                 p.id_pelanggan, p.kanal, p.metode_pengambilan, p.alamat_pengiriman,
                 p.tanggal_acara, p.waktu_acara, p.catatan,
                 p.status_pesanan, p.status_pembayaran, p.total_harga, p.dibuat_pada,
                 p.alasan_pembatalan, n.nomor_nota, n.nominal_dp, n.sisa_pembayaran
          FROM dbo.pesanan p
          JOIN dbo.cabang c ON c.id_cabang = p.id_cabang
          LEFT JOIN dbo.nota_digital n ON n.id_pesanan = p.id_pesanan
          WHERE ${orderScopeWhere}
          ORDER BY p.dibuat_pada DESC, p.id_pesanan DESC
        `),
      pool.request()
        .input('userId', sql.Int, user.id)
        .input('cabangId', sql.Int, adminBranchId ?? 0)
        .query(`
          SELECT d.id_detail, d.id_pesanan, d.id_produk, pr.nama_paket, pr.jenis_paket,
                 d.jumlah_porsi, d.harga_satuan, d.subtotal
          FROM dbo.detail_pesanan d
          JOIN dbo.pesanan p ON p.id_pesanan = d.id_pesanan
          JOIN dbo.produk pr ON pr.id_produk = d.id_produk
          WHERE ${orderScopeWhere}
          ORDER BY d.id_detail
        `),
      pool.request()
        .input('userId', sql.Int, user.id)
        .input('cabangId', sql.Int, adminBranchId ?? 0)
        .query(`
          SELECT dpa.id_detail, dpa.id_opsi, dpa.nama_opsi, dpa.harga_tambahan
          FROM dbo.detail_pesanan_addon dpa
          JOIN dbo.detail_pesanan d ON d.id_detail = dpa.id_detail
          JOIN dbo.pesanan p ON p.id_pesanan = d.id_pesanan
          WHERE ${orderScopeWhere}
          ORDER BY dpa.id_detail_addon
        `),
      pool.request()
        .input('userId', sql.Int, user.id)
        .input('cabangId', sql.Int, adminBranchId ?? 0)
        .query(`
          SELECT h.id_pesanan, h.status, h.waktu
          FROM dbo.riwayat_status_pesanan h
          JOIN dbo.pesanan p ON p.id_pesanan = h.id_pesanan
          WHERE ${orderScopeWhere}
          ORDER BY h.waktu, h.id_riwayat
        `),
    ]);

    type DetailRow = (typeof detailResult.recordset)[number];
    type DetailAddonRow = (typeof detailAddonResult.recordset)[number];
    type HistoryRow = (typeof historyResult.recordset)[number];

    const addonsByDetail = new Map<number, DetailAddonRow[]>();
    for (const row of detailAddonResult.recordset) {
      const current = addonsByDetail.get(row.id_detail) ?? [];
      current.push(row);
      addonsByDetail.set(row.id_detail, current);
    }

    const detailsByOrder = new Map<number, DetailRow[]>();
    for (const row of detailResult.recordset) {
      const current = detailsByOrder.get(row.id_pesanan) ?? [];
      current.push(row);
      detailsByOrder.set(row.id_pesanan, current);
    }

    const historyByOrder = new Map<number, HistoryRow[]>();
    for (const row of historyResult.recordset) {
      const current = historyByOrder.get(row.id_pesanan) ?? [];
      current.push(row);
      historyByOrder.set(row.id_pesanan, current);
    }

    const orders = orderResult.recordset.map((row) => ({
      id: row.id_pesanan,
      kodePesanan: row.kode_pesanan,
      idCabang: Number(row.id_cabang),
      kodeCabang: row.kode_cabang,
      namaCabang: row.nama_cabang,
      alamatCabang: row.alamat_cabang,
      kontakCabang: row.kontak_cabang ?? '',
      nomorNota: row.nomor_nota ?? '',
      pelangganId: row.id_pelanggan,
      namaPelanggan: row.nama_pelanggan,
      noKontak: row.no_kontak,
      kanal: row.kanal === 'ONLINE' ? 'Online' : 'Datang Langsung',
      metodePengambilan: row.metode_pengambilan === 'DELIVERY' ? 'Delivery' : 'Ambil Sendiri',
      alamatPengiriman: row.alamat_pengiriman ?? '',
      tanggalAcara: mapDate(row.tanggal_acara),
      waktuAcara: dayjs.utc(row.waktu_acara).format('HH:mm'),
      catatan: row.catatan ?? '',
      items: (detailsByOrder.get(row.id_pesanan) ?? []).map((detail) => ({
        idDetail: detail.id_detail,
        produkId: detail.id_produk,
        namaProduk: detail.nama_paket,
        jenisPaket: detail.jenis_paket,
        hargaPerPorsi: Number(detail.harga_satuan),
        jumlahPorsi: detail.jumlah_porsi,
        subtotal: Number(detail.subtotal),
        addons: (addonsByDetail.get(detail.id_detail) ?? []).map((addon) => ({
          id_opsi: addon.id_opsi,
          nama_opsi: addon.nama_opsi,
          harga_tambahan: Number(addon.harga_tambahan),
        })),
      })),
      totalHarga: Number(row.total_harga),
      dpMinimumNota: Number(row.nominal_dp ?? 0),
      sisaAwalNota: Number(row.sisa_pembayaran ?? 0),
      statusPesanan: ORDER_STATUS[row.status_pesanan] ?? row.status_pesanan,
      statusPembayaran: PAYMENT_STATUS[row.status_pembayaran] ?? row.status_pembayaran,
      stokSudahDipotong: ['MULAI_DIMASAK', 'SEDANG_DIPACKING', 'SIAP_DIAMBIL', 'SELESAI'].includes(row.status_pesanan),
      dibuatPada: toWIB(row.dibuat_pada),
      selesaiPada: historyByOrder.get(row.id_pesanan)?.find((item) => item.status === 'SELESAI')
        ? toWIB(historyByOrder.get(row.id_pesanan)!.find((item) => item.status === 'SELESAI')!.waktu)
        : undefined,
      alasanPembatalan: row.alasan_pembatalan ?? undefined,
      riwayatStatus: (historyByOrder.get(row.id_pesanan) ?? []).map((item) => ({
        status: ORDER_STATUS[item.status] ?? item.status,
        waktuWib: toWIB(item.waktu),
      })),
    }));

    const paymentResult = await pool.request()
      .input('userId', sql.Int, user.id)
      .input('cabangId', sql.Int, adminBranchId ?? 0)
      .query(`
        SELECT py.id_pembayaran, py.id_pesanan, p.kode_pesanan, p.id_cabang, c.nama_cabang,
               py.jenis, py.metode, py.nominal, py.bukti_path, py.diunggah_pada, py.status,
               py.alasan_penolakan, py.diverifikasi_pada, verifier.nama_lengkap AS diverifikasi_oleh
        FROM dbo.pembayaran py
        JOIN dbo.pesanan p ON p.id_pesanan = py.id_pesanan
        JOIN dbo.cabang c ON c.id_cabang = p.id_cabang
        LEFT JOIN dbo.pengguna verifier ON verifier.id_pengguna = py.diverifikasi_oleh
        WHERE ${orderScopeWhere}
        ORDER BY py.diunggah_pada DESC, py.id_pembayaran DESC
      `);
    const payments = paymentResult.recordset.map((row) => ({
      id: row.id_pembayaran,
      pesananId: row.id_pesanan,
      kodePesanan: row.kode_pesanan,
      idCabang: Number(row.id_cabang),
      namaCabang: row.nama_cabang,
      jenis: row.jenis === 'PELUNASAN' ? 'Pelunasan' : 'DP',
      metode: PAYMENT_METHOD[row.metode] ?? row.metode,
      nominal: Number(row.nominal),
      buktiTersedia: Boolean(row.bukti_path),
      buktiNamaFile: row.bukti_path ? String(row.bukti_path).split(/[\\/]/).pop() : undefined,
      waktuUnggah: toWIB(row.diunggah_pada),
      status: PAYMENT_RECORD_STATUS[row.status] ?? row.status,
      alasanPenolakan: row.alasan_penolakan ?? undefined,
      diverifikasiPada: row.diverifikasi_pada ? toWIB(row.diverifikasi_pada) : undefined,
      diverifikasiOleh: row.diverifikasi_oleh ?? undefined,
    }));

    const usersResult = isStaff
      ? await pool.request().query(`
          SELECT p.id_pengguna, p.nama_lengkap, p.email, p.no_kontak, p.role, p.id_cabang, c.nama_cabang, p.aktif,
                 pg.kode_pegawai, pg.jabatan, pg.gaji_pokok, pg.tanggal_masuk,
                 cu.alamat AS alamat_customer, cu.catatan_pelanggan
          FROM dbo.pengguna p
          LEFT JOIN dbo.cabang c ON c.id_cabang = p.id_cabang
          LEFT JOIN dbo.pegawai pg ON pg.id_pengguna = p.id_pengguna
          LEFT JOIN dbo.customer cu ON cu.id_pengguna = p.id_pengguna
          ORDER BY p.nama_lengkap, p.id_pengguna
        `)
      : { recordset: [] };
    const users = usersResult.recordset.map((row) => ({
      id: row.id_pengguna,
      idKode: `USR-${String(row.id_pengguna).padStart(4, '0')}`,
      namaLengkap: row.nama_lengkap,
      email: row.email,
      noKontak: row.no_kontak ?? '',
      role: row.role,
      idCabang: row.id_cabang ?? null,
      namaCabang: row.nama_cabang ?? null,
      kodePegawai: row.kode_pegawai ?? null,
      jabatan: row.jabatan ?? null,
      gajiPokok: row.gaji_pokok != null ? Number(row.gaji_pokok) : null,
      tanggalMasuk: row.tanggal_masuk ? mapDate(row.tanggal_masuk) : null,
      alamatCustomer: row.alamat_customer ?? null,
      catatanPelanggan: row.catatan_pelanggan ?? null,
      aktif: Boolean(row.aktif),
    }));

    const targetOpsBranch = adminBranchId ?? 1;
    const settingsRow = await pool.request()
      .input('cabangId', sql.Int, targetOpsBranch)
      .query(`SELECT mode, persen_dp FROM dbo.pengaturan_pemesanan WHERE id = @cabangId`);
    const persenDp = Number(settingsRow.recordset[0]?.persen_dp ?? 50);

    let operationalSettings = null;
    const operationalSettingsByBranch: Record<number, {
      mode: string;
      persenDp: number;
      jadwal: Array<{ hari: string; aktif: boolean; jamBuka: string; jamTutup: string }>;
    }> = {};
    let suppliers: Awaited<ReturnType<typeof listSuppliers>> = [];
    let supplierPurchases: Awaited<ReturnType<typeof listPurchases>> = [];
    let employees: Awaited<ReturnType<typeof listPegawai>> = [];
    let payrolls: Awaited<ReturnType<typeof listPenggajian>> = [];
    if (isStaff) {
      const [allCfgRes, allScheduleRes, suppliersRes, purchasesRes, employeesRes, payrollsRes] = await Promise.all([
        isAdmin
          ? pool.request().input('cabangId', sql.Int, targetOpsBranch).query(`SELECT id, mode, persen_dp FROM dbo.pengaturan_pemesanan WHERE id = @cabangId`)
          : pool.request().query(`SELECT id, mode, persen_dp FROM dbo.pengaturan_pemesanan`),
        isAdmin
          ? pool.request().input('cabangId', sql.Int, targetOpsBranch).query(`
              SELECT id_pengaturan, hari, jam_buka, jam_tutup, aktif FROM dbo.jadwal_operasional
              WHERE id_pengaturan = @cabangId
              ORDER BY CASE hari WHEN 'Senin' THEN 1 WHEN 'Selasa' THEN 2 WHEN 'Rabu' THEN 3
                WHEN 'Kamis' THEN 4 WHEN 'Jumat' THEN 5 WHEN 'Sabtu' THEN 6 ELSE 7 END
            `)
          : pool.request().query(`
              SELECT id_pengaturan, hari, jam_buka, jam_tutup, aktif FROM dbo.jadwal_operasional
              ORDER BY id_pengaturan, CASE hari WHEN 'Senin' THEN 1 WHEN 'Selasa' THEN 2 WHEN 'Rabu' THEN 3
                WHEN 'Kamis' THEN 4 WHEN 'Jumat' THEN 5 WHEN 'Sabtu' THEN 6 ELSE 7 END
            `),
        listSuppliers(isAdmin ? { aktif: true } : undefined),
        listPurchases(user),
        listPegawai(user),
        listPenggajian(user),
      ]);
      suppliers = suppliersRes;
      supplierPurchases = purchasesRes;
      employees = employeesRes;
      payrolls = payrollsRes;
      for (const cfg of allCfgRes.recordset) {
        const branchSchedule = allScheduleRes.recordset.filter((d) => Number(d.id_pengaturan) === Number(cfg.id));
        if (branchSchedule.length === 7) {
          operationalSettingsByBranch[Number(cfg.id)] = {
            mode: cfg.mode,
            persenDp: Number(cfg.persen_dp ?? 50),
            jadwal: branchSchedule.map((day) => ({
              hari: day.hari,
              aktif: Boolean(day.aktif),
              jamBuka: day.aktif ? dayjs.utc(day.jam_buka).format('HH:mm') : '',
              jamTutup: day.aktif ? dayjs.utc(day.jam_tutup).format('HH:mm') : '',
            })),
          };
        }
      }
      operationalSettings = operationalSettingsByBranch[targetOpsBranch] ?? null;
    }

    return ok(res, {
      currentUser: {
        id: currentUser.id_pengguna,
        idKode: `USR-${String(currentUser.id_pengguna).padStart(4, '0')}`,
        namaLengkap: currentUser.nama_lengkap,
        email: currentUser.email,
        noKontak: currentUser.no_kontak ?? '',
        role: currentUser.role,
        idCabang: currentUser.id_cabang ?? null,
        namaCabang: currentUser.nama_cabang ?? null,
        aktif: Boolean(currentUser.aktif),
      },
      branches,
      users,
      products,
      addonGroups,
      inventory,
      orders,
      payments,
      persenDp,
      operationalSettings,
      operationalSettingsByBranch,
      suppliers,
      supplierPurchases,
      employees,
      payrolls,
    });
  } catch (error) {
    next(error);
  }
};
