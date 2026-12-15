np# Database EfdiKitchenDB (SQL Server)

Skrip ini berisi inisialisasi skema dan data *seed* untuk sistem manajemen pemesanan dan produksi **EFDI Kitchen**.

## Cara Menjalankan di SSMS
Jalankan berurutan menggunakan **SQL Server Management Studio (SSMS)**. `01-create-database-and-user.sql` membuat database; skema baru juga dapat membuatnya jika belum ada.

## Ringkasan Data Seed
* **Total Tabel (21):** 20 tabel bisnis (termasuk `cabang` dan `stok_cabang`) dan `ApiSession` untuk sesi API.
* **Cabang & Akun Admin:** 2 lokasi (`Efdi Kitchen Pusat` & `Efdi Kitchen Cabang 1`), masing-masing dipegang 1 Admin (`admin1@efdikitchen.local` untuk Pusat dan `admin2@efdikitchen.local` untuk Cabang 1), plus 1 Owner (`owner@efdikitchen.local`).
* **Data Transaksi (18 pesanan):** tiga contoh pesanan online, 14 transaksi historis datang langsung, dan satu pesanan contoh yang dibatalkan; tersedia 18 nota dan 32 pembayaran.
* **Katalog & Inventaris:** 34 produk (global), 22 item inventaris (44 baris stok per cabang di `stok_cabang`), tiga grup add-on, dan 19 opsi add-on.

## Catatan untuk Tim Backend
* **Password Placeholder:** Nilai kolom `password_hash` pada tabel `Pengguna` (`owner@efdikitchen.local`, `admin1@efdikitchen.local`, `admin2@efdikitchen.local`, `budi.santoso@gmail.com`, dan `siti.aminah@gmail.com`) masih berupa string *placeholder*. Silakan timpa dengan hash `bcrypt` asli setelah modul autentikasi/register selesai dibuat.
* **Identity Insert:** Blok `SET IDENTITY_INSERT ... ON/OFF` menjaga ID relasi antar tabel tetap konsisten; marker seed membuat eksekusi ulang setelah sukses tidak memasukkan data lagi.

## Cara Menjalankan di SSMS
Jalankan file `.sql` di folder ini secara berurutan melalui **SQL Server Management Studio (SSMS)** dengan menekan **Execute** (`F5`) pada masing-masing file:
1. `00-setup-mixed-mode.sql` — Mengaktifkan autentikasi *Mixed Mode* (SQL Server & Windows Authentication) jika belum aktif.
2. `01-create-database-and-user.sql` — Membuat database `EfdiKitchenDB` beserta *login/user* aplikasi.
3. `02-schema.sql` — Membuat tabel, indeks, fungsi, *view*, dan *trigger* sesuai skema terbaru.
4. `03-seed.sql` — Mengisi data awal (*seed*) dan transaksi contoh/historis.

Skema terbaru sudah membuat tabel `ApiSession`, mengizinkan `batas_minimum` bernilai `NULL`, dan menambahkan `aktif` ke `produk_grup_addon`, `komposisi_paket`, serta `komposisi_addon` untuk mempertahankan relasi yang dinonaktifkan. Kolom ditambahkan secara aditif pada tabel lama tanpa menghapus data; file migrasi `04` dan `05` tidak diperlukan. Pastikan menjalankan skema sebelum seed.

> **Penting:** skrip skema membuat tabel jika belum ada dan hanya menambahkan kolom kompatibilitas yang diperlukan. Jangan menghapus database berisi data tanpa cadangan.

Seed memakai marker audit dan transaksi; setelah satu eksekusi berhasil, eksekusi ulang tidak menambahkan duplikat. Gunakan seed pertama kali hanya pada database kosong, bukan untuk memperbarui database operasional.

Backend juga memerlukan `GOOGLE_RECAPTCHA_SECRET` di file `.env` untuk mengaktifkan registrasi. Gunakan secret Google reCAPTCHA milik aplikasi; jangan commit file `.env`.