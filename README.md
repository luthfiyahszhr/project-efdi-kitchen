# Efdi Kitchen (`project-efdi-kitchen`)

Sistem Informasi Berbasis Web untuk **Optimalisasi Pengelolaan Pesanan dan Kebutuhan Produksi pada Bisnis Catering (Efdi Kitchen)**.

---

## Tech Stack

### Frontend
- **Framework & Build Tool:** React 19, TypeScript, Vite 8
- **Styling & Animasi:** Tailwind CSS v4, GSAP, Motion, Lenis, Lucide React
- **Routing:** React Router DOM v7

### Backend
- **Runtime & Framework:** Node.js, Express 5, TypeScript
- **Database Driver:** `mssql` (Microsoft SQL Server)
- **Autentikasi & Keamanan:** JWT (`jsonwebtoken`), `bcryptjs`, `helmet`, `cors`, `express-rate-limit`, Google reCAPTCHA v2
- **Validasi & Dokumentasi API:** Zod, `express-validator`, Swagger (`swagger-jsdoc`, `swagger-ui-express`)
- **Utilitas:** Multer (upload file), `@aws-sdk/client-s3` (object storage), Nodemailer (email/OTP), PDFKit (nota digital PDF)

### Database & Infrastruktur
- **Database:** Microsoft SQL Server 2022 (`EfdiKitchenDB`)
- **Object Storage:** Garage v2.0.0 (S3-compatible) via Docker Compose
- **Process Manager & CI/CD:** PM2, GitHub Actions (auto-deploy via SSH ke VPS)

---

## Struktur Proyek

```text
project-efdi-kitchen/
├── Backend/                 # REST API server (Express + TypeScript)
│   └── src/
│       ├── config/          # Konfigurasi database, storage, dll.
│       ├── controllers/     # Handler request API
│       ├── middlewares/     # Auth, rate limit, validasi, error handler
│       ├── routes/          # auth, product, order, operational, admin, app
│       ├── services/        # Logika bisnis
│       └── validators/      # Skema validasi input
├── Frontend/                # Aplikasi web (React + Vite + Tailwind CSS)
│   └── src/
│       ├── components/      # Komponen UI reusable
│       ├── context/         # State global / context
│       ├── pages/           # Halaman aplikasi
│       └── services/        # Integrasi API backend
├── db/                      # Skrip inisialisasi SQL Server (00 s/d 03)
├── docker/                  # Konfigurasi Garage (garage.toml)
├── docker-compose.yml       # Container Garage S3 storage
└── .github/workflows/       # GitHub Actions CI/CD (deploy.yml)
```

---

## Fitur Utama

- **Autentikasi & Role-Based Access:** Login, registrasi (dengan Google reCAPTCHA v2 & OTP email), dan pembagian hak akses (`Owner`, `Admin`, `Customer`).
- **Katalog Produk & Add-On:** Pengelolaan menu catering, komposisi paket, grup/opsi add-on, serta ulasan produk.
- **Manajemen Pesanan & Pembayaran:** Pemesanan online, pelacakan riwayat status pesanan, pembayaran DP/pelunasan, dan pembuatan nota digital (PDF).
- **Inventaris & Kebutuhan Produksi:** Rekap kebutuhan bahan aktif/potensial, pencatatan mutasi stok manual, dan pengaturan jadwal operasional.
- **Log Aktivitas & Media Storage:** Pencatatan audit log aktivitas serta penyimpanan media melalui S3-compatible storage (Garage).

---

## Menjalankan Aplikasi Secara Lokal

Frontend menggunakan API backend sebagai sumber data; data produk, pesanan, pembayaran, stok, pengguna, dan pengaturan operasional disimpan di SQL Server.

1. **Inisialisasi Database (SQL Server):**
   Jalankan skrip SQL pada folder `db/` secara berurutan di SQL Server Management Studio (SSMS):
   - `00-setup-mixed-mode.sql`
   - `(01)-create-database-and-user.sql`
   - `(02)-schema.sql`
   - `(03)-seed.sql` (menyiapkan data awal akun operasional, produk, stok, dan jadwal)
   > Detail lengkap ada di `db/README.md`.

2. **Jalankan Object Storage (Opsional / jika menggunakan Garage lokal):**
   ```bash
   docker compose up -d
   ```

3. **Konfigurasi & Jalankan Backend:**
   - Salin `Backend/.env.example` menjadi `Backend/.env`, lalu isi koneksi SQL Server, konfigurasi S3/Garage, JWT, dan `GOOGLE_RECAPTCHA_SECRET`. Jangan commit file `.env`.
   - Instal dependensi dan jalankan server development:
     ```bash
     cd Backend
     npm install
     npm run dev
     ```
   - Status koneksi backend dan database dapat diperiksa melalui `http://localhost:3000/health`.

4. **Konfigurasi & Jalankan Frontend:**
   - Salin `Frontend/.env.example` menjadi `Frontend/.env`, lalu isi `VITE_RECAPTCHA_SITE_KEY` dengan site key reCAPTCHA v2 Checkbox yang sesuai dengan secret backend (daftarkan `localhost` sebagai domain untuk pengembangan lokal).
   - Instal dependensi dan jalankan Vite dev server:
     ```bash
     cd Frontend
     npm install
     npm run dev
     ```
   - Vite meneruskan `/api`, `/csrf`, `/health`, dan `/media` ke `VITE_BACKEND_URL` (default `http://127.0.0.1:3000`). Sesuaikan URL ini jika backend memakai port berbeda.

---

## Deployment (CI/CD)

Repository ini dilengkapi workflow GitHub Actions di `.github/workflows/deploy.yml` untuk auto-deploy ke VPS setiap kali ada `push` ke branch `main`:
- Login ke VPS melalui SSH menggunakan GitHub Secrets (`SERVER_HOST`, `SERVER_USER`, `SERVER_SSH_KEY`).
- Menarik perubahan terbaru (`git pull origin main`) di `/var/efdikitchen`.
- Menjalankan `npm install`, `npm run build`, dan `pm2 restart` untuk `Backend` (`0`) serta `Frontend` (`1`).
