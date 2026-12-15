import { z } from 'zod';

const decimal = (maxDecimals: number, maxValue?: number) => {
  const schema = z.string().regex(
    new RegExp(`^\\d+(?:\\.\\d{1,${maxDecimals}})?$`),
    'Gunakan angka desimal yang valid',
  );
  return maxValue === undefined
    ? schema
    : schema.refine((value) => Number(value) <= maxValue, 'Nilai melebihi kapasitas kolom database');
};

export const MAX_DECIMAL_14_2 = 999999999999.99;
export const MAX_DECIMAL_12_2 = 9999999999.99;
export const MAX_DECIMAL_12_3 = 999999999.999;
export const MAX_DECIMAL_10_3 = 9999999.999;

const sqlId = z.number().int().positive().max(2147483647);

const paginationFields = {
  page: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).optional().default(1),
  page_size: z.number().int().min(1).max(100).optional().default(20),
};

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, 'Tanggal tidak valid');

const dateOrIsoString = z.string().trim().min(10).max(40).refine((value) => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  }
  return z.iso.datetime({ offset: true }).safeParse(value).success;
}, 'Format tanggal atau waktu tidak valid');

const timeString = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);

export const emptyBodySchema = z.object({}).strict();

export const catalogSearchSchema = z.object({
  kata_kunci: z.string().max(100).optional().default(''),
  jenis_paket: z.string().max(50).optional(),
  harga_min: decimal(2, MAX_DECIMAL_12_2).optional(),
  harga_max: decimal(2, MAX_DECIMAL_12_2).optional(),
}).strict().refine((value) => {
  if (value.harga_min === undefined || value.harga_max === undefined) return true;
  return Number(value.harga_min) <= Number(value.harga_max);
}, { path: ['harga_max'], message: 'Harga maksimum harus lebih besar atau sama dengan harga minimum' });

export const optionalBranchSchema = z.object({
  id_cabang: sqlId.optional(),
}).strict();

export const createOrderSchema = z.object({
  id_cabang: sqlId.optional().default(1),
  nama_pelanggan: z.string().trim().min(2).max(100),
  no_kontak: z.string().regex(/^(?:08\d{8,13}|\+62[1-9]\d{7,12})$/),
  detail: z.array(z.object({
    id_produk: sqlId,
    jumlah_porsi: sqlId,
    opsi_addon_ids: z.array(sqlId).optional().default([]),
  }).strict()).min(1),
  tanggal_acara: dateString,
  waktu_acara: timeString,
  kanal: z.enum(['ONLINE', 'DATANG_LANGSUNG']),
  metode_pengambilan: z.enum(['AMBIL_SENDIRI', 'DELIVERY']).optional().default('AMBIL_SENDIRI'),
  alamat_pengiriman: z.string().trim().max(255).nullable().optional().default(null),
  catatan: z.string().max(500).nullable().optional().default(null),
}).strict().refine((value) => {
  if (value.metode_pengambilan === 'DELIVERY') {
    return Boolean(value.alamat_pengiriman && value.alamat_pengiriman.trim().length >= 5);
  }
  return true;
}, {
  path: ['alamat_pengiriman'],
  message: 'Alamat pengiriman wajib diisi minimal 5 karakter untuk metode Delivery',
});

export const paymentUploadSchema = z.object({
  jenis: z.enum(['DP', 'PELUNASAN']),
  metode: z.enum(['QRIS', 'TRANSFER']),
  nominal: decimal(2, MAX_DECIMAL_14_2).refine((value) => Number(value) > 0, 'Nominal pembayaran harus lebih dari 0'),
}).strict();

export const orderLookupSchema = z.object({
  kode_pesanan: z.string().regex(/^EFD-[A-Z0-9]{6}$/).optional(),
  no_kontak: z.string().regex(/^(?:08\d{8,13}|\+62[1-9]\d{7,12})$/).optional(),
  id_pesanan: sqlId.optional(),
}).strict().refine((value) => {
  const customerMode = value.kode_pesanan !== undefined && value.no_kontak !== undefined && value.id_pesanan === undefined;
  const staffMode = value.id_pesanan !== undefined && value.kode_pesanan === undefined && value.no_kontak === undefined;
  return customerMode || staffMode;
}, { message: 'Gunakan kode_pesanan dan no_kontak untuk Customer atau id_pesanan untuk Admin/Owner' });

export const cancelOrderSchema = z.object({
  alasan_pembatalan: z.string().trim().max(255).optional(),
}).strict();

export const updateOrderScheduleSchema = z.object({
  tanggal_acara: dateString,
  waktu_acara: timeString.optional(),
}).strict();

export const productFormSchema = z.object({
  nama_paket: z.string().trim().min(1).max(100),
  jenis_paket: z.string().trim().min(1).max(50),
  deskripsi: z.string().max(1000),
  isi_paket: z.string().max(1000),
  harga_per_porsi: decimal(2, MAX_DECIMAL_12_2).refine((value) => Number(value) > 0),
  aktif: z.boolean(),
  komposisi: z.array(z.object({
    id_item: sqlId,
    jumlah_per_porsi: decimal(3, MAX_DECIMAL_10_3).refine((value) => Number(value) > 0),
  }).strict()),
  grup_addon: z.array(z.object({
    id_grup_addon: sqlId,
    urutan: z.number().int().min(0).max(255).optional().default(0),
  }).strict()).optional(),
}).strict()
  .refine((value) => !value.aktif || value.komposisi.length > 0, {
    path: ['komposisi'],
    message: 'Produk aktif harus memiliki komposisi',
  })
  .refine((value) => new Set(value.komposisi.map((k) => k.id_item)).size === value.komposisi.length, {
    path: ['komposisi'],
    message: 'Item inventaris pada komposisi paket tidak boleh duplikat',
  })
  .refine((value) => !value.grup_addon || new Set(value.grup_addon.map((g) => g.id_grup_addon)).size === value.grup_addon.length, {
    path: ['grup_addon'],
    message: 'Grup add-on pada produk tidak boleh duplikat',
  });

export const activeProductSchema = z.object({ aktif: z.boolean() }).strict();

export const addonGroupSearchSchema = z.object({
  kata_kunci: z.string().max(100).optional().default(''),
  aktif: z.boolean().optional(),
}).strict();

export const addonGroupFormSchema = z.object({
  nama_grup: z.string().trim().min(1).max(100),
  min_pilih: z.number().int().min(0).max(255).optional().default(0),
  maks_pilih: z.number().int().min(0).max(255).nullable().optional().default(null),
  aktif: z.boolean().optional().default(true),
}).strict().refine((value) => value.maks_pilih === null || value.maks_pilih >= value.min_pilih, {
  path: ['maks_pilih'],
  message: 'maks_pilih harus lebih besar atau sama dengan min_pilih',
});

export const addonOptionSearchSchema = z.object({
  id_grup_addon: sqlId.optional(),
  kata_kunci: z.string().max(100).optional().default(''),
  aktif: z.boolean().optional(),
}).strict();

export const addonOptionFormSchema = z.object({
  id_grup_addon: sqlId,
  nama_opsi: z.string().trim().min(1).max(100),
  harga_tambahan: decimal(2, MAX_DECIMAL_12_2).optional().default('0.00'),
  is_default: z.boolean().optional().default(false),
  urutan: z.number().int().min(0).max(255).optional().default(0),
  aktif: z.boolean().optional().default(true),
  komposisi: z.array(z.object({
    id_item: sqlId,
    jumlah_per_porsi: decimal(3, MAX_DECIMAL_10_3).refine((value) => Number(value) > 0),
  }).strict()).optional().default([]),
}).strict().refine((value) => new Set(value.komposisi.map((k) => k.id_item)).size === value.komposisi.length, {
  path: ['komposisi'],
  message: 'Item inventaris pada komposisi add-on tidak boleh duplikat',
});

export const productAddonAttachSchema = z.object({
  id_grup_addon: sqlId,
  urutan: z.number().int().min(0).max(255).optional().default(0),
}).strict();

export const productAddonDetachSchema = z.object({
  id_grup_addon: sqlId,
}).strict();

export const paymentSearchSchema = z.object({
  id_cabang: sqlId.optional(),
  status: z.enum(['MENUNGGU_VERIFIKASI', 'DITERIMA', 'DITOLAK', 'VOID']).optional().default('MENUNGGU_VERIFIKASI'),
  id_pesanan: sqlId.optional(),
  ...paginationFields,
}).strict();

export const paymentVerifySchema = z.object({
  keputusan: z.enum(['DITERIMA', 'DITOLAK']),
  alasan_penolakan: z.string().trim().min(1).max(255).optional(),
}).strict().refine((value) => value.keputusan !== 'DITOLAK' || Boolean(value.alasan_penolakan), {
  path: ['alasan_penolakan'],
  message: 'Alasan penolakan wajib diisi',
});

export const cashPaymentSchema = z.object({
  jenis: z.enum(['DP', 'PELUNASAN']),
  nominal: decimal(2, MAX_DECIMAL_14_2).refine((value) => Number(value) > 0, 'Nominal pembayaran harus lebih dari 0'),
}).strict();

export const orderSearchSchema = z.object({
  id_cabang: sqlId.optional(),
  tanggal_acara: dateString.optional(),
  status_pesanan: z.enum(['MENUNGGU_DP', 'PESANAN_BARU', 'MULAI_DIMASAK', 'SEDANG_DIPACKING', 'SIAP_DIAMBIL', 'SELESAI', 'DIBATALKAN']).optional(),
  ...paginationFields,
}).strict();

export const orderStatusSchema = z.object({
  status_baru: z.enum(['MULAI_DIMASAK', 'SEDANG_DIPACKING', 'SIAP_DIAMBIL', 'SEDANG_DIKIRIM', 'SELESAI', 'DIBATALKAN']),
  alasan_pembatalan: z.string().trim().min(1).max(255).optional(),
}).strict().refine((value) => value.status_baru !== 'DIBATALKAN' || Boolean(value.alasan_pembatalan), {
  path: ['alasan_pembatalan'],
  message: 'Alasan pembatalan wajib diisi',
});

export const needsSchema = z.object({
  id_cabang: sqlId.optional(),
  tanggal: dateString.optional(),
}).strict();

export const inventorySearchSchema = z.object({
  id_cabang: sqlId.optional(),
  kata_kunci: z.string().max(100).optional().default(''),
  aktif: z.boolean().optional().default(true),
  ...paginationFields,
}).strict();

export const inventoryCreateSchema = z.object({
  id_cabang: sqlId.optional(),
  nama_item: z.string().trim().min(1).max(100),
  tipe: z.enum(['BAHAN_BAKU', 'KEMASAN', 'ALAT']),
  satuan: z.enum(['kg', 'g', 'liter', 'ml', 'pcs', 'pack']),
  stok_awal: decimal(3, MAX_DECIMAL_12_3),
  batas_minimum: decimal(3, MAX_DECIMAL_12_3).nullable().optional().default(null),
}).strict();

export const inventoryUpdateSchema = z.object({
  nama_item: z.string().trim().min(1).max(100),
  tipe: z.enum(['BAHAN_BAKU', 'KEMASAN', 'ALAT']),
  satuan: z.enum(['kg', 'g', 'liter', 'ml', 'pcs', 'pack']),
  batas_minimum: decimal(3, MAX_DECIMAL_12_3).nullable().optional().default(null),
  aktif: z.boolean().optional().default(true),
}).strict();

export const inventoryMutationSchema = z.object({
  id_cabang: sqlId.optional(),
  jenis_koreksi: z.enum(['TAMBAH', 'KURANG', 'KOREKSI_ABSOLUT']),
  jumlah: decimal(3, MAX_DECIMAL_12_3),
  keterangan: z.string().trim().min(1).max(255).optional(),
}).strict().refine((value) => value.jenis_koreksi !== 'KOREKSI_ABSOLUT' || Boolean(value.keterangan), {
  path: ['keterangan'],
  message: 'Keterangan wajib untuk koreksi absolut',
});

export const minimumStockSchema = z.object({
  id_cabang: sqlId.optional(),
  batas_minimum: decimal(3, MAX_DECIMAL_12_3).nullable(),
}).strict();

export const operationalSettingsSchema = z.object({
  id_cabang: sqlId.optional(),
  mode_pemesanan: z.enum(['OTOMATIS', 'DIBUKA_MANUAL', 'DITUTUP_MANUAL']),
  persen_dp: z.number().int().min(1).max(100).optional(),
  jadwal: z.array(z.object({
    hari: z.enum(['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu']),
    aktif: z.boolean(),
    jam_buka: timeString.nullable(),
    jam_tutup: timeString.nullable(),
  }).strict()).length(7),
}).strict().refine((value) => new Set(value.jadwal.map((row) => row.hari)).size === 7 &&
  value.jadwal.every((row) => row.aktif
    ? row.jam_buka !== null && row.jam_tutup !== null && row.jam_buka < row.jam_tutup
    : row.jam_buka === null && row.jam_tutup === null), {
  message: 'Jadwal wajib memuat tujuh hari unik dan jam buka lebih awal dari jam tutup',
});

export const reportSchema = z.object({
  id_cabang: sqlId.optional(),
  periode: z.enum(['HARIAN', 'BULANAN']),
  tanggal: dateString.optional(),
  bulan: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
}).strict().refine((value) => value.periode === 'HARIAN'
  ? value.tanggal !== undefined && value.bulan === undefined
  : value.bulan !== undefined && value.tanggal === undefined, {
  path: ['tanggal'],
  message: 'Pilih tanggal untuk HARIAN atau bulan untuk BULANAN',
});

export const customerSearchSchema = z.object({
  kata_kunci: z.string().max(150).optional().default(''),
  ...paginationFields,
}).strict();

export const resetCustomerPasswordSchema = z.object({
  email_customer: z.string().trim().email().max(150),
  konfirmasi: z.literal(true),
}).strict();

export const auditLogSearchSchema = z.object({
  aksi: z.string().trim().min(1).max(50).nullable().optional().default(null),
  entitas: z.string().trim().min(1).max(50).nullable().optional().default(null),
  dari: dateOrIsoString.nullable().optional().default(null),
  sampai: dateOrIsoString.nullable().optional().default(null),
  max_baris: z.number().int().min(1).max(1000).optional().default(200),
}).strict().refine((value) => {
  if (!value.dari || !value.sampai) return true;
  const time = (v: string) => Date.parse(v.length === 10 ? `${v}T00:00:00+07:00` : v);
  return time(value.dari) < time(value.sampai);
}, { path: ['sampai'], message: 'sampai harus setelah dari (batas akhir eksklusif)' });

export const createReviewSchema = z.object({
  id_pesanan: sqlId,
  rating: z.number().int().min(1, 'Rating minimal 1 bintang').max(5, 'Rating maksimal 5 bintang'),
  komentar: z.string().trim().min(3, 'Ulasan minimal 3 karakter').max(1000, 'Ulasan maksimal 1000 karakter'),
}).strict();

export const replyReviewSchema = z.object({
  balasan: z.string().trim().min(2, 'Balasan minimal 2 karakter').max(1000, 'Balasan maksimal 1000 karakter'),
}).strict();

export const reviewVisibilitySchema = z.object({
  tampil: z.boolean(),
}).strict();

export const supplierSearchSchema = z.object({
  kata_kunci: z.string().max(100).optional().default(''),
  aktif: z.boolean().optional(),
}).strict();

export const supplierFormSchema = z.object({
  kode_supplier: z.string().trim().min(2).max(20),
  nama_supplier: z.string().trim().min(2).max(100),
  nama_kontak: z.string().trim().max(100).nullable().optional().default(null),
  no_kontak: z.string().trim().regex(/^(?:08\d{8,13}|\+62[1-9]\d{7,12})$/, 'Nomor kontak harus 10–15 digit (08... atau +62...)').nullable().optional().default(null),
  alamat: z.string().trim().max(255).nullable().optional().default(null),
  catatan: z.string().trim().max(255).nullable().optional().default(null),
  aktif: z.boolean().optional().default(true),
}).strict();

export const supplierActiveSchema = z.object({
  aktif: z.boolean(),
}).strict();

export const purchaseSearchSchema = z.object({
  id_cabang: sqlId.optional(),
  id_supplier: sqlId.optional(),
}).strict();

export const purchaseCreateSchema = z.object({
  id_cabang: sqlId.optional(),
  id_supplier: sqlId,
  tanggal_beli: dateString,
  catatan: z.string().trim().max(255).nullable().optional().default(null),
  items: z.array(z.object({
    id_item: sqlId,
    jumlah: decimal(3, MAX_DECIMAL_12_3).refine((v) => Number(v) > 0, 'Jumlah harus lebih dari 0'),
    harga_satuan: decimal(2, MAX_DECIMAL_12_2),
  }).strict()).min(1, 'Minimal pilih 1 item bahan/kemasan'),
}).strict();

const jabatanEnum = z.enum(['Admin', 'Koki', 'Quality Control', 'Kurir']);

export const pegawaiSearchSchema = z.object({
  id_cabang: sqlId.optional(),
}).strict();

export const pegawaiCreateSchema = z.object({
  kode_pegawai: z.string().trim().min(2).max(20),
  nama_lengkap: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(150),
  no_kontak: z.string().trim().regex(/^(?:08\d{8,13}|\+62[1-9]\d{7,12})$/).nullable().optional().default(null),
  jabatan: jabatanEnum,
  id_cabang: sqlId,
  gaji_pokok: decimal(2, MAX_DECIMAL_14_2).optional(),
  tanggal_masuk: dateString,
  no_rekening: z.string().trim().max(50).nullable().optional().default(null),
}).strict();

export const pegawaiUpdateSchema = z.object({
  nama_lengkap: z.string().trim().min(2).max(100),
  no_kontak: z.string().trim().regex(/^(?:08\d{8,13}|\+62[1-9]\d{7,12})$/).nullable().optional().default(null),
  jabatan: z.enum(['Owner', 'Admin', 'Koki', 'Quality Control', 'Kurir']),
  id_cabang: sqlId.nullable(),
  gaji_pokok: decimal(2, MAX_DECIMAL_14_2),
  tanggal_masuk: dateString,
  no_rekening: z.string().trim().max(50).nullable().optional().default(null),
  aktif: z.boolean().optional().default(true),
}).strict();

export const penggajianSearchSchema = z.object({
  id_cabang: sqlId.optional(),
  periode: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional(),
  status: z.enum(['BELUM_DIBAYAR', 'DIBAYAR']).optional(),
}).strict();

export const penggajianCreateSchema = z.object({
  id_pegawai: sqlId,
  periode: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
  gaji_pokok: decimal(2, MAX_DECIMAL_14_2).optional(),
  tunjangan: decimal(2, MAX_DECIMAL_14_2).optional(),
  potongan: decimal(2, MAX_DECIMAL_14_2).optional(),
  metode_bayar: z.enum(['TRANSFER', 'TUNAI']).optional().default('TRANSFER'),
  catatan: z.string().trim().max(255).nullable().optional().default(null),
}).strict();

export const penggajianPaySchema = z.object({
  metode_bayar: z.enum(['TRANSFER', 'TUNAI']).optional(),
}).strict();
