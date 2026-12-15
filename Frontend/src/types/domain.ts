export type Role = 'Customer' | 'Admin' | 'Owner' | 'Pegawai';

export type JenisPaket =
  | 'Nasi Box'
  | 'Tumpeng'
  | 'Prasmanan'
  | 'Snack Box'
  | 'Makan Berat'
  | 'Snack'
  | 'Lain Lain'
  | (string & {});

export type OrderChannel = 'Online' | 'Datang Langsung';

export type DeliveryMethod = 'Ambil Sendiri' | 'Delivery';

export type OrderStatus =
  | 'Menunggu DP'
  | 'Pesanan Baru'
  | 'Mulai Dimasak'
  | 'Sedang Dipacking'
  | 'Siap Diambil'
  | 'Sedang Dikirim'
  | 'Pesanan Selesai'
  | 'Dibatalkan';

export type PaymentStatus =
  | 'Belum Bayar'
  | 'Menunggu Verifikasi'
  | 'DP Diterima'
  | 'Lunas';

export type PaymentType = 'DP' | 'Pelunasan';

export type PaymentMethod = 'QRIS' | 'Transfer Bank' | 'Tunai';

export type PaymentRecordStatus =
  | 'Menunggu Verifikasi'
  | 'Diterima'
  | 'Ditolak'
  | 'VOID';

export type InventoryType = 'Bahan Baku' | 'Kemasan' | 'Alat';

export type InventoryUnit = 'kg' | 'g' | 'liter' | 'ml' | 'pcs' | 'pack';

export type InventoryMutationType = 'Tambah' | 'Kurang' | 'Koreksi Absolut';

export type OperationalMode = 'Otomatis' | 'Dibuka Manual' | 'Ditutup Manual';

export type DayName =
  | 'Senin'
  | 'Selasa'
  | 'Rabu'
  | 'Kamis'
  | 'Jumat'
  | 'Sabtu'
  | 'Minggu';

export interface Branch {
  id: number;
  kode: string;
  nama: string;
  kota?: string;
  alamat: string;
  noKontak: string;
  aktif: boolean;
  statusOperasional?: 'BUKA' | 'TUTUP';
  modePemesanan?: string | null;
  persenDp?: number;
  jamBukaBerikutnya?: string | null;
  tanpaJadwal?: boolean;
}

export interface Supplier {
  id_supplier: number;
  kode_supplier: string;
  nama_supplier: string;
  nama_kontak: string | null;
  no_kontak: string | null;
  alamat: string | null;
  catatan: string | null;
  aktif: boolean;
  dibuat_pada: string;
  diubah_pada: string;
}

export interface SupplierPurchaseItem {
  id_detail_beli: number;
  id_item: number;
  nama_item: string;
  satuan: InventoryUnit;
  jumlah: number;
  harga_satuan: number;
  subtotal: number;
}

export interface SupplierPurchase {
  id_pembelian: number;
  nomor_pembelian: string;
  id_cabang: number;
  nama_cabang: string;
  id_supplier: number;
  kode_supplier: string;
  nama_supplier: string;
  tanggal_beli: string;
  total_biaya: number;
  catatan: string;
  nama_pencatat: string;
  dibuat_pada: string;
  items: SupplierPurchaseItem[];
}

export type JabatanPegawai = 'Admin' | 'Koki' | 'Quality Control' | 'Kurir' | 'Owner';

export const JABATAN_GAJI_STANDAR: Record<JabatanPegawai, number> = {
  Admin: 4500000,
  Koki: 3800000,
  'Quality Control': 3200000,
  Kurir: 2800000,
  Owner: 0,
};

export interface Employee {
  id_pengguna: number;
  kode_pegawai: string;
  nama_lengkap: string;
  email: string;
  no_kontak: string | null;
  role: Role;
  id_cabang: number | null;
  nama_cabang: string | null;
  jabatan: JabatanPegawai;
  gaji_pokok: number;
  tanggal_masuk: string;
  no_rekening: string | null;
  aktif: boolean;
  dibuat_pada: string;
}

export interface PayrollRecord {
  id_penggajian: number;
  nomor_slip: string;
  id_pegawai: number;
  kode_pegawai: string;
  nama_pegawai: string;
  jabatan: JabatanPegawai;
  id_cabang: number | null;
  nama_cabang: string;
  periode: string;
  gaji_pokok: number;
  tunjangan: number;
  potongan: number;
  total_gaji: number;
  metode_bayar: 'TRANSFER' | 'TUNAI';
  status: 'BELUM_DIBAYAR' | 'DIBAYAR';
  catatan: string;
  nama_pencatat: string;
  dibayar_pada: string | null;
  dibuat_pada: string;
}

export interface UserAccount {
  id: number;
  idKode: string;
  namaLengkap: string;
  username?: string;
  email: string;
  noKontak?: string;
  password?: string;
  role: Role;
  idCabang?: number | null;
  namaCabang?: string | null;
  kodePegawai?: string | null;
  jabatan?: string | null;
  gajiPokok?: number | null;
  tanggalMasuk?: string | null;
  alamatCustomer?: string | null;
  catatanPelanggan?: string | null;
  aktif: boolean;
  mustChangePassword?: boolean;
}

export interface ProductComposition {
  itemId: number;
  jumlahPerPorsi: number;
}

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

export interface ProductAddonMapping {
  id_grup_addon: number;
  nama_grup: string;
  urutan: number;
  aktif: boolean;
}

export interface AdminAddonOptionComposition {
  id_item: number;
  nama_item: string;
  satuan: InventoryUnit;
  jumlah_per_porsi: string;
}

export interface AdminAddonOption {
  id_opsi: number;
  id_grup_addon: number;
  nama_opsi: string;
  harga_tambahan: string;
  is_default: boolean;
  urutan: number;
  aktif: boolean;
  komposisi: AdminAddonOptionComposition[];
}

export interface AdminAddonGroup {
  id_grup_addon: number;
  nama_grup: string;
  min_pilih: number;
  maks_pilih: number | null;
  aktif: boolean;
  opsi: AdminAddonOption[];
}

export interface Product {
  id: number;
  nama: string;
  jenis: JenisPaket;
  ringkasanIsi: string;
  deskripsi: string;
  isiLengkap: string[];
  hargaPerPorsi: number;
  fotoUrl: string;
  aktif: boolean;
  komposisi: ProductComposition[];
  grupAddOn?: MenuAddonGroup[];
  produkGrupAddOn?: ProductAddonMapping[];
  rataRating?: number | null;
  jumlahUlasan?: number;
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

export interface ProductReviewsResponse {
  id_produk: number;
  rata_rating: number | null;
  jumlah_ulasan: number;
  distribusi: Record<'1' | '2' | '3' | '4' | '5', number>;
  ulasan: ProductReviewItem[];
  eligible_orders: EligibleReviewOrder[];
}

export interface InventoryItem {
  id: number;
  nama: string;
  tipe: InventoryType;
  satuan: InventoryUnit;
  stok: number;
  batasMinimum: number | null;
  sudahDigunakan: boolean;
  aktif?: boolean;
  stokCabang?: Array<{ idCabang: number; stok: number; batasMinimum: number | null }>;
}

export interface OrderItemAddonSnapshot {
  id_opsi: number;
  nama_opsi: string;
  harga_tambahan: number;
}

export interface OrderItem {
  idDetail?: number;
  produkId: number;
  namaProduk: string;
  jenisPaket: JenisPaket;
  hargaPerPorsi: number;
  jumlahPorsi: number;
  subtotal: number;
  addons?: OrderItemAddonSnapshot[];
}

export interface OrderHistoryEntry {
  status: OrderStatus;
  waktuWib: string;
  keterangan?: string;
}

export interface Order {
  id: number;
  kodePesanan: string;
  idCabang?: number;
  kodeCabang?: string;
  namaCabang?: string;
  alamatCabang?: string;
  kontakCabang?: string;
  nomorNota: string;
  pelangganId: number | null;
  namaPelanggan: string;
  noKontak: string;
  kanal: OrderChannel;
  metodePengambilan?: DeliveryMethod;
  alamatPengiriman?: string;
  tanggalAcara: string; // YYYY-MM-DD
  waktuAcara: string; // HH:mm
  catatan: string;
  items: OrderItem[];
  totalHarga: number;
  dpMinimumNota: number;
  sisaAwalNota: number;
  statusPesanan: OrderStatus;
  statusPembayaran: PaymentStatus;
  stokSudahDipotong: boolean;
  dibuatPada: string; // ISO string
  selesaiPada?: string; // ISO string
  alasanPembatalan?: string;
  riwayatStatus: OrderHistoryEntry[];
}

export interface PaymentRecord {
  id: number;
  pesananId: number;
  kodePesanan: string;
  idCabang?: number;
  namaCabang?: string;
  jenis: PaymentType;
  metode: PaymentMethod;
  nominal: number;
  buktiUrl?: string;
  buktiTersedia?: boolean;
  buktiNamaFile?: string;
  waktuUnggah: string; // ISO string
  status: PaymentRecordStatus;
  alasanPenolakan?: string;
  diverifikasiPada?: string; // ISO string
  diverifikasiOleh?: string;
}

export interface DaySchedule {
  hari: DayName;
  aktif: boolean;
  jamBuka: string; // HH:mm
  jamTutup: string; // HH:mm
}

export interface OperationalSettings {
  mode: OperationalMode;
  persenDp?: number;
  jadwal: DaySchedule[];
}

export interface EffectiveStoreStatus {
  isOpen: boolean;
  mode: OperationalMode;
  reasonText: string;
  nextOpenText: string | null;
}

export interface ToastItem {
  id: string;
  type: 'success' | 'warning' | 'error' | 'info';
  title: string;
  message?: string;
}

export interface AuditLogFilterPayload {
  aksi: string | null;
  entitas: string | null;
  dari: string | null;
  sampai: string | null;
  max_baris: number;
}

export interface AuditLogItem {
  id_log: number;
  waktu: string;
  id_pengguna: number | null;
  nama_pengguna: string | null;
  role_pengguna: Role | null;
  aksi: string;
  entitas: string;
  id_entitas: string | null;
  data_lama: string | null;
  data_baru: string | null;
  alamat_ip: string | null;
}
