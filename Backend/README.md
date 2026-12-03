# EFDI Kitchen Backend

Backend TypeScript untuk API Efdi Kitchen yang mengikuti kontrak endpoint TSD v2.0 Final.

## Menyiapkan lingkungan

1. Salin `.env.example` menjadi `.env`, lalu isi konfigurasi SQL Server lokal. Jangan commit `.env`.
2. Daftarkan aplikasi pada Google reCAPTCHA dan isi `GOOGLE_RECAPTCHA_SECRET`. Registrasi Customer akan gagal tertutup bila secret belum dikonfigurasi.
3. Jalankan skrip database sesuai urutan pada [`db/README.md`](../db/README.md). Skema terbaru sudah mencakup tabel sesi API dan kolom batas minimum inventaris yang nullable; tidak ada lagi migrasi `04` atau `05`.
4. Instal dependensi dengan `npm install`, lalu jalankan `npm run dev`.

## Menguji API

- Swagger UI tersedia pada `http://localhost:3000/api-docs`.
- Ambil sesi anonim dan token CSRF melalui `GET http://localhost:3000/csrf`. Respons menerbitkan cookie `efdi_session` dan token `X-CSRF-Token`.
- Sertakan cookie tersebut dan header `X-CSRF-Token` pada request API. Swagger UI dari origin backend dapat memakai cookie browser; salin token CSRF dari respons bootstrap bila diminta.
- API bisnis menggunakan prefix `/api`; semua endpoint baca bisnis memakai `POST`. `GET /health`, `GET /csrf`, dan foto produk di `/media/produk/{id_produk}` tetap menjadi utilitas/protokol browser, bukan endpoint data API bisnis.
- Bukti pembayaran disimpan privat dan hanya dapat dipratinjau oleh Admin/Owner melalui endpoint TSD; folder upload tidak diekspos sebagai direktori statis.

Jalankan `npm run typecheck` atau `npm run build` untuk memeriksa sumber TypeScript.

## Sinkronisasi skema add-on, DP, dan audit

Sumber kontrak SQL adalah `db/(02)-schema.sql` dan `db/(03)-seed.sql`. Pengguna hanya login dengan email (maksimal 150 karakter); body login tetap menerima `kredensial` maupun `email`.

- Konteks aktor/IP selalu ditimpa pada transaksi, termasuk `NULL` untuk guest/script. Perubahan produk, pengguna, grup/opsi add-on dan pemetaan produk dicatat trigger; aksi autentikasi dan operasional tetap dicatat aplikasi.
- `grup_addon` pada form produk bersifat opsional. Tidak mengirim field mempertahankan pemetaan; array kosong menonaktifkan seluruh pemetaan secara soft-delete. Semua opsi beserta resep disimpan secara atomik.
- `detail[].opsi_addon_ids` opsional. Grup wajib otomatis memakai opsi default aktif yang memenuhi batas pilihan. Produk sama dengan opsi berbeda menjadi baris terpisah. Respons katalog memiliki `grupAddOn`; rincian pesanan dan PDF menyertakan snapshot `addons`.
- Penghapusan katalog/inventaris dan pelepasan relasi memakai soft-delete: kolom `aktif` pada produk, item, grup/opsi, pemetaan, dan komposisi. `POST /api/admin/stok/cari` default hanya menampilkan item aktif; kirim `aktif: false` untuk menemukan item yang dapat dipulihkan melalui `PATCH /api/admin/item/:id_item/aktif`.
- `persen_dp` pada PUT operasional opsional (1?100); jika tidak dikirim, nilai tersimpan dipertahankan. DP dibulatkan ke atas dalam Rupiah utuh. Pembayaran pesanan lama mengikuti `nota_digital.nominal_dp`.
- Kebutuhan produksi menjumlahkan resep paket dan resep add-on pada snapshot pesanan. Pemotongan stok mengunci pesanan/item dan menolak pemotongan ulang; error `ERR-STK-01` memuat daftar kekurangan dalam pesan dan `error.fields` per ID item.
- Pembatalan dan verifikasi pembayaran menggunakan stored procedure SQL. Audit Owner menggunakan `sp_lihat_audit_log`, tanpa SELECT langsung tabel log. Waktu database UTC dan timestamp respons WIB.

Endpoint tambahan (semua admin memerlukan sesi Admin/Owner; audit hanya Owner):

| Metode | Endpoint | Fungsi |
| --- | --- | --- |
| POST | `/api/admin/grup-addon/cari` | Daftar grup dan opsi/resep |
| POST | `/api/admin/grup-addon` | Tambah grup |
| PUT | `/api/admin/grup-addon/:id_grup_addon` | Ubah/nonaktifkan grup |
| POST | `/api/admin/opsi-addon/cari` | Daftar opsi dan resep |
| POST | `/api/admin/opsi-addon` | Tambah opsi beserta resep |
| PUT | `/api/admin/opsi-addon/:id_opsi` | Ubah/nonaktifkan opsi beserta resep |
| POST | `/api/admin/produk/:id_produk/grup-addon` | Pasang grup/perbarui urutan |
| PATCH | `/api/admin/produk/:id_produk/grup-addon` | Nonaktifkan pemetaan grup, body `id_grup_addon`; dapat dipasang kembali |
| POST | `/api/admin/pesanan/:id_pesanan/detail` | Detail dan snapshot add-on |
| PUT | `/api/admin/item/:id_item` | Ubah item, tolak ubah satuan yang sudah digunakan |
| PATCH | `/api/admin/item/:id_item/aktif` | Nonaktifkan/pulihkan item, body `aktif` |
| POST | `/api/admin/audit-log` | Filter `aksi`, `entitas`, `dari`, `sampai`, `max_baris` |

Audit memakai rentang `[dari, sampai)`: tanggal tanpa jam berarti tengah malam WIB; timestamp ISO harus menyertakan `Z`/offset. `max_baris` default 200, maksimum 1000. Detail katalog tersedia melalui `POST /api/katalog/:id_produk` dan `POST /api/katalog/:id_produk/detail`.

`src/config/swagger.ts` membentuk skema request dari validator Zod agar batas panjang, kapasitas angka, dan field add-on/DP selaras. Aturan lintas field tetap ditegakkan validator dan dijelaskan dalam dokumentasi endpoint.

File implementasi yang dilengkapi:

- `src/controllers/auth.controller.ts`: INSERT/UPDATE dengan OUTPUT INTO yang kompatibel trigger SQL Server.
- `src/controllers/tsd-admin.controller.ts` dan `src/routes/admin.routes.ts`: sambungan CRUD add-on, inventaris, detail pesanan, audit Owner, DP operasional, konteks transaksi, nominal pembayaran DECIMAL(14,2), email 150.
- `src/services/addon.service.ts`: OUTPUT INTO dan urutan request serial dalam transaksi/penguncian pemetaan produk.
- `src/services/inventaris.service.ts`: kebutuhan paket + add-on, penguncian stok, detail kekurangan, pencegahan pemotongan ulang.
- `src/services/pesanan.service.ts`: validasi grup wajib tanpa opsi aktif dan penolakan DP pecahan yang tidak memenuhi constraint nota.
- `src/services/pembayaran.service.ts` dan `src/services/pembatalan.service.ts`: pemanggilan SP dan nominal pembayaran DECIMAL(14,2).
- `src/services/operasional.service.ts`: baca `persen_dp` pada status publik.
- `src/services/log.service.ts`: cegah duplikasi audit entitas yang memiliki trigger.
- `src/middlewares/errorHandler.ts` dan `src/middlewares/validate.ts`: cari custom THROW dalam precedingErrors dan batasi ID sesuai INT SQL Server.
- `src/validators/auth.validator.ts`, `src/validators/tsd.validator.ts`, `src/scripts/set-password.ts`: kontrak input, filter audit, batas ID/email, reset konteks pada script.
- `src/config/swagger.ts`, `package.json`, `tests/schema-sync.test.cjs`, dan README ini: dokumentasi serta pengujian regresi.

Controller lama yang tidak diimpor route dihapus: `inventory`, `operational`, `order`, `payment`, `product`, dan `report`. Validator lama `inventory`, `order`, dan `payment` juga dihapus; route aktif menggunakan controller TSD dan validator Zod.

Jalankan `npm run typecheck`, `npm run build`, dan `npm test`. Pengujian regresi memakai mock mssql (tanpa menulis database), sehingga integrasi trigger/SP tetap perlu dijalankan terhadap database yang sudah menerapkan skema terbaru. Jalankan seed hanya untuk menyiapkan data awal; jangan jalankan pada database operasional yang sudah berisi transaksi.
