/* =====================================================================
   EfdiKitchenDB - Schema Database Efdi Kitchen (Versi Rekap Stok Manual)
   Sumber   : TSD v2.0 Final + Update Add-On, Audit Log, & Mutasi Manual
   Platform : Microsoft SQL Server 2022
   Catatan  :
   - Penamaan tabel mengikuti standar snake_case (+ dbo.ApiSession) agar
     selaras dengan Backend Express/Node.js.
   - Waktu disimpan UTC (SYSUTCDATETIME), konversi WIB di aplikasi.
   - Seluruh mutasi stok dicatat manual oleh Admin/Owner (rekap harian,
     restock, pengurangan manual, dan stock opname) melalui sp_catat_mutasi_stok.
   ===================================================================== */

IF DB_ID(N'EfdiKitchenDB') IS NULL
    CREATE DATABASE EfdiKitchenDB;
GO
USE EfdiKitchenDB;
GO
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

/* =====================================================================
   1. TABEL INTI
   ===================================================================== */

-- 1.1 pengguna
IF OBJECT_ID(N'dbo.pengguna', N'U') IS NULL
BEGIN
CREATE TABLE dbo.pengguna (
    id_pengguna     INT IDENTITY(1,1)  NOT NULL,
    nama_lengkap    NVARCHAR(100)      NOT NULL,
    email           NVARCHAR(150)      NOT NULL,
    no_kontak       NVARCHAR(20)       NULL,
    password_hash   NVARCHAR(255)      NOT NULL,
    role            NVARCHAR(20)       NOT NULL,
    aktif           BIT                NOT NULL CONSTRAINT DF_pengguna_aktif DEFAULT 1,
    jumlah_gagal    INT                NOT NULL CONSTRAINT DF_pengguna_gagal DEFAULT 0,
    terkunci_sampai DATETIME2(0)       NULL,
    terakhir_login  DATETIME2(0)       NULL,
    dibuat_pada     DATETIME2(0)       NOT NULL CONSTRAINT DF_pengguna_dibuat DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_pengguna PRIMARY KEY CLUSTERED (id_pengguna),
    CONSTRAINT UQ_pengguna_email UNIQUE (email),
    CONSTRAINT CK_pengguna_nama CHECK (LEN(nama_lengkap) >= 2),
    CONSTRAINT CK_pengguna_email CHECK (email LIKE '_%@_%._%'),
    CONSTRAINT CK_pengguna_role CHECK (role IN ('Owner','Admin','Customer')),
    CONSTRAINT CK_pengguna_gagal CHECK (jumlah_gagal >= 0)
);
END;
GO
IF COL_LENGTH(N'dbo.pengguna', N'no_kontak') IS NULL
    ALTER TABLE dbo.pengguna ADD no_kontak NVARCHAR(20) NULL;
GO
IF EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_pengguna_username' AND object_id = OBJECT_ID(N'dbo.pengguna'))
    DROP INDEX UX_pengguna_username ON dbo.pengguna;
GO
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_pengguna_username' AND parent_object_id = OBJECT_ID(N'dbo.pengguna'))
    ALTER TABLE dbo.pengguna DROP CONSTRAINT CK_pengguna_username;
GO
IF COL_LENGTH(N'dbo.pengguna', N'username') IS NOT NULL
    ALTER TABLE dbo.pengguna DROP COLUMN username;
GO

-- 1.2 produk
IF OBJECT_ID(N'dbo.produk', N'U') IS NULL
BEGIN
CREATE TABLE dbo.produk (
    id_produk       INT IDENTITY(1,1)  NOT NULL,
    nama_paket      NVARCHAR(100)      NOT NULL,
    jenis_paket     NVARCHAR(50)       NOT NULL,
    deskripsi       NVARCHAR(1000)     NOT NULL,
    isi_paket       NVARCHAR(1000)     NOT NULL,
    harga_per_porsi DECIMAL(12,2)      NOT NULL,
    foto_path       NVARCHAR(255)      NULL,
    aktif           BIT                NOT NULL CONSTRAINT DF_produk_aktif DEFAULT 1,
    dibuat_pada     DATETIME2(0)       NOT NULL CONSTRAINT DF_produk_dibuat DEFAULT SYSUTCDATETIME(),
    diubah_pada     DATETIME2(0)       NOT NULL CONSTRAINT DF_produk_diubah DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_produk PRIMARY KEY CLUSTERED (id_produk),
    CONSTRAINT UQ_produk_nama UNIQUE (nama_paket),
    CONSTRAINT CK_produk_harga CHECK (harga_per_porsi > 0)
);
END;
GO

-- 1.3 item_inventaris
IF OBJECT_ID(N'dbo.item_inventaris', N'U') IS NULL
BEGIN
CREATE TABLE dbo.item_inventaris (
    id_item         INT IDENTITY(1,1)  NOT NULL,
    nama_item       NVARCHAR(100)      NOT NULL,
    tipe            NVARCHAR(20)       NOT NULL,
    satuan          NVARCHAR(10)       NOT NULL,
    stok_saat_ini   DECIMAL(12,3)      NOT NULL CONSTRAINT DF_item_stok DEFAULT 0,
    batas_minimum   DECIMAL(12,3)      NULL,
    aktif           BIT                NOT NULL CONSTRAINT DF_item_aktif DEFAULT 1,
    diubah_pada     DATETIME2(0)       NOT NULL CONSTRAINT DF_item_diubah DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_item_inventaris PRIMARY KEY CLUSTERED (id_item),
    CONSTRAINT UQ_item_nama UNIQUE (nama_item),
    CONSTRAINT CK_item_tipe CHECK (tipe IN ('BAHAN_BAKU','KEMASAN')),
    CONSTRAINT CK_item_satuan CHECK (satuan IN ('kg','g','liter','ml','pcs','pack')),
    CONSTRAINT CK_item_stok CHECK (stok_saat_ini >= 0 AND (batas_minimum IS NULL OR batas_minimum >= 0))
);
END;
GO

-- 1.4 komposisi_paket (referensi resep & kalkulasi estimasi kebutuhan)
IF OBJECT_ID(N'dbo.komposisi_paket', N'U') IS NULL
BEGIN
CREATE TABLE dbo.komposisi_paket (
    id_komposisi     INT IDENTITY(1,1) NOT NULL,
    id_produk        INT               NOT NULL,
    id_item          INT               NOT NULL,
    jumlah_per_porsi DECIMAL(10,3)     NOT NULL,
    aktif            BIT               NOT NULL CONSTRAINT DF_komposisi_paket_aktif DEFAULT 1,
    CONSTRAINT PK_komposisi_paket PRIMARY KEY CLUSTERED (id_komposisi),
    CONSTRAINT UQ_komposisi UNIQUE (id_produk, id_item),
    CONSTRAINT CK_komposisi_jumlah CHECK (jumlah_per_porsi > 0),
    CONSTRAINT FK_komposisi_produk FOREIGN KEY (id_produk) REFERENCES dbo.produk(id_produk) ON DELETE NO ACTION,
    CONSTRAINT FK_komposisi_item   FOREIGN KEY (id_item)   REFERENCES dbo.item_inventaris(id_item) ON DELETE NO ACTION
);
END;
GO
IF COL_LENGTH(N'dbo.komposisi_paket', N'aktif') IS NULL
    ALTER TABLE dbo.komposisi_paket ADD aktif BIT NOT NULL
        CONSTRAINT DF_komposisi_paket_aktif DEFAULT 1;
GO

-- 1.5 pesanan
IF OBJECT_ID(N'dbo.pesanan', N'U') IS NULL
BEGIN
CREATE TABLE dbo.pesanan (
    id_pesanan         INT IDENTITY(1,1) NOT NULL,
    kode_pesanan       NVARCHAR(10)      NOT NULL,   -- EFD- + 6 alfanumerik
    nama_pelanggan     NVARCHAR(100)     NOT NULL,
    no_kontak          NVARCHAR(20)      NOT NULL,   -- 10-15 digit, 08 atau +62
    id_pelanggan       INT               NULL,
    dibuat_oleh_admin  INT               NULL,
    tanggal_acara      DATE              NOT NULL,
    waktu_acara        TIME(0)           NOT NULL,
    catatan            NVARCHAR(500)     NULL,
    kanal              NVARCHAR(20)      NOT NULL,
    status_pesanan     NVARCHAR(20)      NOT NULL CONSTRAINT DF_pesanan_status DEFAULT 'MENUNGGU_DP',
    status_pembayaran  NVARCHAR(25)      NOT NULL CONSTRAINT DF_pesanan_bayar  DEFAULT 'BELUM_BAYAR',
    total_harga        DECIMAL(14,2)     NOT NULL,
    dibuat_pada        DATETIME2(0)      NOT NULL CONSTRAINT DF_pesanan_dibuat DEFAULT SYSUTCDATETIME(),
    alasan_pembatalan  NVARCHAR(255)     NULL,
    CONSTRAINT PK_pesanan PRIMARY KEY CLUSTERED (id_pesanan),
    CONSTRAINT UQ_pesanan_kode UNIQUE (kode_pesanan),
    CONSTRAINT CK_pesanan_nama CHECK (LEN(nama_pelanggan) >= 2),
    CONSTRAINT CK_pesanan_kanal CHECK (kanal IN ('ONLINE','DATANG_LANGSUNG')),
    CONSTRAINT CK_pesanan_status CHECK (status_pesanan IN
        ('MENUNGGU_DP','PESANAN_BARU','MULAI_DIMASAK','SEDANG_DIPACKING','SIAP_DIAMBIL','SELESAI','DIBATALKAN')),
    CONSTRAINT CK_pesanan_bayar CHECK (status_pembayaran IN
        ('BELUM_BAYAR','MENUNGGU_VERIFIKASI','DP_DITERIMA','LUNAS')),
    CONSTRAINT CK_pesanan_total CHECK (total_harga > 0),
    CONSTRAINT CK_pesanan_kode CHECK (kode_pesanan LIKE 'EFD-[A-Za-z0-9][A-Za-z0-9][A-Za-z0-9][A-Za-z0-9][A-Za-z0-9][A-Za-z0-9]'),
    CONSTRAINT CK_pesanan_kontak CHECK (
        (no_kontak LIKE '08%' AND no_kontak NOT LIKE '%[^0-9]%' AND LEN(no_kontak) BETWEEN 10 AND 15)
        OR (no_kontak LIKE '+62%' AND SUBSTRING(no_kontak, 2, LEN(no_kontak)) NOT LIKE '%[^0-9]%'
            AND (LEN(no_kontak) - 1) BETWEEN 10 AND 15 AND SUBSTRING(no_kontak, 4, 1) <> '0')),
    CONSTRAINT CK_pesanan_alasan CHECK (alasan_pembatalan IS NULL OR status_pesanan = 'DIBATALKAN'),
    CONSTRAINT CK_pesanan_selesai_lunas CHECK (status_pesanan <> 'SELESAI' OR status_pembayaran = 'LUNAS'),
    CONSTRAINT CK_pesanan_kanal_pelaku CHECK (
        (kanal = 'ONLINE'          AND id_pelanggan IS NOT NULL AND dibuat_oleh_admin IS NULL) OR
        (kanal = 'DATANG_LANGSUNG' AND id_pelanggan IS NULL     AND dibuat_oleh_admin IS NOT NULL)),
    CONSTRAINT FK_pesanan_pelanggan FOREIGN KEY (id_pelanggan)      REFERENCES dbo.pengguna(id_pengguna) ON DELETE NO ACTION,
    CONSTRAINT FK_pesanan_admin     FOREIGN KEY (dibuat_oleh_admin) REFERENCES dbo.pengguna(id_pengguna) ON DELETE NO ACTION
);
END;
GO

-- 1.6 detail_pesanan
IF OBJECT_ID(N'dbo.detail_pesanan', N'U') IS NULL
BEGIN
CREATE TABLE dbo.detail_pesanan (
    id_detail     INT IDENTITY(1,1) NOT NULL,
    id_pesanan    INT               NOT NULL,
    id_produk     INT               NOT NULL,
    jumlah_porsi  INT               NOT NULL,
    harga_satuan  DECIMAL(12,2)     NOT NULL,   -- snapshot harga per porsi (termasuk add-on bila ada)
    subtotal      DECIMAL(14,2)     NOT NULL,   -- jumlah_porsi x harga_satuan
    CONSTRAINT PK_detail_pesanan PRIMARY KEY CLUSTERED (id_detail),
    CONSTRAINT CK_detail_porsi CHECK (jumlah_porsi >= 1),
    CONSTRAINT CK_detail_harga CHECK (harga_satuan > 0),
    CONSTRAINT CK_detail_subtotal CHECK (subtotal = CAST(jumlah_porsi AS DECIMAL(14,2)) * harga_satuan),
    CONSTRAINT FK_detail_pesanan FOREIGN KEY (id_pesanan) REFERENCES dbo.pesanan(id_pesanan) ON DELETE NO ACTION,
    CONSTRAINT FK_detail_produk  FOREIGN KEY (id_produk)  REFERENCES dbo.produk(id_produk)   ON DELETE NO ACTION
);
END;
GO

-- 1.7 nota_digital (snapshot, immutable)
IF OBJECT_ID(N'dbo.nota_digital', N'U') IS NULL
BEGIN
CREATE TABLE dbo.nota_digital (
    id_nota          INT IDENTITY(1,1) NOT NULL,
    nomor_nota       NVARCHAR(20)      NOT NULL,   -- NOTA-YYYYMMDD-NNNN
    id_pesanan       INT               NOT NULL,
    total_tagihan    DECIMAL(14,2)     NOT NULL,
    nominal_dp       DECIMAL(14,2)     NOT NULL,   -- CEILING(persen_dp% x total)
    sisa_pembayaran  DECIMAL(14,2)     NOT NULL,   -- total - dp (snapshot)
    diterbitkan_pada DATETIME2(0)      NOT NULL CONSTRAINT DF_nota_terbit DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_nota_digital PRIMARY KEY CLUSTERED (id_nota),
    CONSTRAINT UQ_nota_nomor   UNIQUE (nomor_nota),
    CONSTRAINT UQ_nota_pesanan UNIQUE (id_pesanan),
    CONSTRAINT CK_nota_total CHECK (total_tagihan >= 1),
    CONSTRAINT CK_nota_dp CHECK (nominal_dp > 0 AND nominal_dp <= total_tagihan),
    CONSTRAINT CK_nota_sisa CHECK (sisa_pembayaran = total_tagihan - nominal_dp),
    CONSTRAINT CK_nota_nomor CHECK (nomor_nota LIKE 'NOTA-[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9]'),
    CONSTRAINT FK_nota_pesanan FOREIGN KEY (id_pesanan) REFERENCES dbo.pesanan(id_pesanan) ON DELETE NO ACTION
);
END;
GO

-- 1.8 pembayaran
IF OBJECT_ID(N'dbo.pembayaran', N'U') IS NULL
BEGIN
CREATE TABLE dbo.pembayaran (
    id_pembayaran             INT IDENTITY(1,1) NOT NULL,
    id_pesanan                INT               NOT NULL,
    jenis                     NVARCHAR(15)      NOT NULL,
    metode                    NVARCHAR(15)      NOT NULL,
    nominal                   DECIMAL(14,2)     NOT NULL,
    bukti_path                NVARCHAR(255)     NULL,       -- kosong untuk tunai
    status                    NVARCHAR(25)      NOT NULL CONSTRAINT DF_bayar_status DEFAULT 'MENUNGGU_VERIFIKASI',
    status_sebelum_verifikasi NVARCHAR(25)      NOT NULL,   -- status_pembayaran pesanan sebelum unggah/tunai
    diunggah_pada             DATETIME2(0)      NOT NULL CONSTRAINT DF_bayar_unggah DEFAULT SYSUTCDATETIME(),
    dicatat_oleh              INT               NULL,       -- Admin pencatat tunai
    diverifikasi_oleh         INT               NULL,
    diverifikasi_pada         DATETIME2(0)      NULL,
    di_void_pada              DATETIME2(0)      NULL,
    di_void_oleh              INT               NULL,       -- null jika otomatis sistem
    alasan_penolakan          NVARCHAR(255)     NULL,
    CONSTRAINT PK_pembayaran PRIMARY KEY CLUSTERED (id_pembayaran),
    CONSTRAINT CK_pembayaran_jenis   CHECK (jenis IN ('DP','PELUNASAN')),
    CONSTRAINT CK_pembayaran_metode  CHECK (metode IN ('QRIS','TRANSFER','TUNAI')),
    CONSTRAINT CK_pembayaran_nominal CHECK (nominal > 0),
    CONSTRAINT CK_pembayaran_status  CHECK (status IN ('MENUNGGU_VERIFIKASI','DITERIMA','DITOLAK','VOID')),
    CONSTRAINT CK_pembayaran_sebelum CHECK (status_sebelum_verifikasi IN
        ('BELUM_BAYAR','MENUNGGU_VERIFIKASI','DP_DITERIMA','LUNAS')),
    CONSTRAINT CK_pembayaran_tolak CHECK (
        (status = 'DITOLAK' AND alasan_penolakan IS NOT NULL AND LEN(alasan_penolakan) BETWEEN 1 AND 255)
        OR (status <> 'DITOLAK' AND alasan_penolakan IS NULL)),
    CONSTRAINT CK_pembayaran_tunai CHECK (
        (metode = 'TUNAI' AND bukti_path IS NULL AND dicatat_oleh IS NOT NULL)
        OR (metode <> 'TUNAI' AND bukti_path IS NOT NULL)),
    CONSTRAINT CK_pembayaran_void CHECK (
        (status = 'VOID' AND di_void_pada IS NOT NULL) OR (status <> 'VOID' AND di_void_pada IS NULL)),
    CONSTRAINT FK_bayar_pesanan  FOREIGN KEY (id_pesanan)        REFERENCES dbo.pesanan(id_pesanan)   ON DELETE NO ACTION,
    CONSTRAINT FK_bayar_dicatat  FOREIGN KEY (dicatat_oleh)      REFERENCES dbo.pengguna(id_pengguna) ON DELETE NO ACTION,
    CONSTRAINT FK_bayar_verif    FOREIGN KEY (diverifikasi_oleh) REFERENCES dbo.pengguna(id_pengguna) ON DELETE NO ACTION,
    CONSTRAINT FK_bayar_void     FOREIGN KEY (di_void_oleh)      REFERENCES dbo.pengguna(id_pengguna) ON DELETE NO ACTION
);
END;
GO

-- 1.9 riwayat_status_pesanan
IF OBJECT_ID(N'dbo.riwayat_status_pesanan', N'U') IS NULL
BEGIN
CREATE TABLE dbo.riwayat_status_pesanan (
    id_riwayat   INT IDENTITY(1,1) NOT NULL,
    id_pesanan   INT               NOT NULL,
    status       NVARCHAR(20)      NOT NULL,
    id_pengguna  INT               NULL,       -- null = perubahan otomatis sistem
    waktu        DATETIME2(0)      NOT NULL CONSTRAINT DF_riwayat_waktu DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_riwayat_status PRIMARY KEY CLUSTERED (id_riwayat),
    CONSTRAINT CK_riwayat_status CHECK (status IN
        ('MENUNGGU_DP','PESANAN_BARU','MULAI_DIMASAK','SEDANG_DIPACKING','SIAP_DIAMBIL','SELESAI','DIBATALKAN')),
    CONSTRAINT FK_riwayat_pesanan  FOREIGN KEY (id_pesanan)  REFERENCES dbo.pesanan(id_pesanan)   ON DELETE NO ACTION,
    CONSTRAINT FK_riwayat_pengguna FOREIGN KEY (id_pengguna) REFERENCES dbo.pengguna(id_pengguna) ON DELETE NO ACTION
);
END;
GO

-- 1.10 mutasi_stok (100% diinput manual oleh Admin / Owner untuk rekap harian, restock, & opname)
IF OBJECT_ID(N'dbo.mutasi_stok', N'U') IS NULL
BEGIN
CREATE TABLE dbo.mutasi_stok (
    id_mutasi     INT IDENTITY(1,1) NOT NULL,
    id_item       INT               NOT NULL,
    jenis         NVARCHAR(30)      NOT NULL,
    jumlah        DECIMAL(12,3)     NOT NULL,   -- selisih perubahan, selalu positif
    stok_sebelum  DECIMAL(12,3)     NOT NULL,
    stok_sesudah  DECIMAL(12,3)     NOT NULL,
    keterangan    NVARCHAR(255)     NOT NULL,   -- wajib diisi sebagai catatan pembukuan/rekap
    id_pengguna   INT               NOT NULL,   -- wajib terisi (Admin atau Owner)
    waktu         DATETIME2(0)      NOT NULL CONSTRAINT DF_mutasi_waktu DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_mutasi_stok PRIMARY KEY CLUSTERED (id_mutasi),
    CONSTRAINT CK_mutasi_jenis CHECK (jenis IN
        ('PENAMBAHAN','PENGURANGAN_HARIAN','PENGURANGAN_MANUAL','KOREKSI')),
    CONSTRAINT CK_mutasi_jumlah CHECK (jumlah > 0),
    CONSTRAINT CK_mutasi_stok CHECK (stok_sebelum >= 0 AND stok_sesudah >= 0),
    CONSTRAINT CK_mutasi_ket CHECK (LEN(LTRIM(RTRIM(keterangan))) > 0),
    CONSTRAINT FK_mutasi_item     FOREIGN KEY (id_item)     REFERENCES dbo.item_inventaris(id_item) ON DELETE NO ACTION,
    CONSTRAINT FK_mutasi_pengguna FOREIGN KEY (id_pengguna) REFERENCES dbo.pengguna(id_pengguna)    ON DELETE NO ACTION
);
END;
GO

-- 1.11 pengaturan_pemesanan (singleton; dilengkapi persen_dp dari Patch v2)
IF OBJECT_ID(N'dbo.pengaturan_pemesanan', N'U') IS NULL
BEGIN
CREATE TABLE dbo.pengaturan_pemesanan (
    id           TINYINT      NOT NULL CONSTRAINT DF_pengaturan_id DEFAULT 1,
    mode         NVARCHAR(20) NOT NULL CONSTRAINT DF_pengaturan_mode DEFAULT 'OTOMATIS',
    persen_dp    TINYINT      NOT NULL CONSTRAINT DF_pengaturan_dp DEFAULT 50,
    diubah_oleh  INT          NOT NULL,
    diubah_pada  DATETIME2(0) NOT NULL CONSTRAINT DF_pengaturan_diubah DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_pengaturan_pemesanan PRIMARY KEY CLUSTERED (id),
    CONSTRAINT CK_pengaturan_singleton CHECK (id = 1),
    CONSTRAINT CK_pengaturan_mode CHECK (mode IN ('OTOMATIS','DIBUKA_MANUAL','DITUTUP_MANUAL')),
    CONSTRAINT CK_pengaturan_dp CHECK (persen_dp BETWEEN 1 AND 100),
    CONSTRAINT FK_pengaturan_pengguna FOREIGN KEY (diubah_oleh) REFERENCES dbo.pengguna(id_pengguna) ON DELETE NO ACTION
);
END;
GO
IF COL_LENGTH(N'dbo.pengaturan_pemesanan', N'persen_dp') IS NULL
BEGIN
    ALTER TABLE dbo.pengaturan_pemesanan ADD persen_dp TINYINT NOT NULL
        CONSTRAINT DF_pengaturan_dp DEFAULT 50
        CONSTRAINT CK_pengaturan_dp CHECK (persen_dp BETWEEN 1 AND 100);
END;
GO

-- 1.12 jadwal_operasional (satu baris per hari; relasi N:1 ke pengaturan_pemesanan)
IF OBJECT_ID(N'dbo.jadwal_operasional', N'U') IS NULL
BEGIN
CREATE TABLE dbo.jadwal_operasional (
    hari           NVARCHAR(10) NOT NULL,
    id_pengaturan  TINYINT      NOT NULL CONSTRAINT DF_jadwal_pengaturan DEFAULT 1,
    aktif          BIT          NOT NULL CONSTRAINT DF_jadwal_aktif DEFAULT 1,   -- 0 = libur
    jam_buka       TIME(0)      NULL,     -- WIB; null pada hari nonaktif
    jam_tutup      TIME(0)      NULL,
    CONSTRAINT PK_jadwal_operasional PRIMARY KEY CLUSTERED (hari),
    CONSTRAINT CK_jadwal_hari CHECK (hari IN ('Senin','Selasa','Rabu','Kamis','Jumat','Sabtu','Minggu')),
    CONSTRAINT CK_jadwal_jam CHECK (
        (aktif = 1 AND jam_buka IS NOT NULL AND jam_tutup IS NOT NULL AND jam_buka < jam_tutup)
        OR (aktif = 0 AND jam_buka IS NULL AND jam_tutup IS NULL)),
    CONSTRAINT FK_jadwal_pengaturan FOREIGN KEY (id_pengaturan)
        REFERENCES dbo.pengaturan_pemesanan(id) ON DELETE NO ACTION
);
END;
GO

-- 1.13 log_aktivitas (append-only)
IF OBJECT_ID(N'dbo.log_aktivitas', N'U') IS NULL
BEGIN
CREATE TABLE dbo.log_aktivitas (
    id_log       BIGINT IDENTITY(1,1) NOT NULL,
    id_pengguna  INT                  NULL,   -- null: sistem / Guest / login gagal tak dikenal
    aksi         NVARCHAR(50)         NOT NULL,
    entitas      NVARCHAR(50)         NULL,
    id_entitas   NVARCHAR(50)         NULL,
    data_lama    NVARCHAR(MAX)        NULL,
    data_baru    NVARCHAR(MAX)        NULL,
    alamat_ip    NVARCHAR(45)         NOT NULL,
    waktu        DATETIME2(0)         NOT NULL CONSTRAINT DF_log_waktu DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_log_aktivitas PRIMARY KEY CLUSTERED (id_log),
    CONSTRAINT CK_log_json_lama CHECK (data_lama IS NULL OR ISJSON(data_lama) = 1),
    CONSTRAINT CK_log_json_baru CHECK (data_baru IS NULL OR ISJSON(data_baru) = 1),
    CONSTRAINT FK_log_pengguna FOREIGN KEY (id_pengguna) REFERENCES dbo.pengguna(id_pengguna) ON DELETE NO ACTION
);
END;
GO

-- 1.14 ApiSession (sesi API & proteksi CSRF Backend Express)
IF OBJECT_ID(N'dbo.ApiSession', N'U') IS NULL
BEGIN
CREATE TABLE dbo.ApiSession (
    session_id_hash VARBINARY(32) NOT NULL,
    csrf_token_hash VARBINARY(32) NOT NULL,
    id_pengguna     INT           NULL,
    created_at      DATETIME2(0)  NOT NULL CONSTRAINT DF_ApiSession_created_at DEFAULT SYSUTCDATETIME(),
    last_activity   DATETIME2(0)  NOT NULL CONSTRAINT DF_ApiSession_last_activity DEFAULT SYSUTCDATETIME(),
    expires_at      DATETIME2(0)  NOT NULL,
    CONSTRAINT PK_ApiSession PRIMARY KEY CLUSTERED (session_id_hash),
    CONSTRAINT FK_ApiSession_pengguna FOREIGN KEY (id_pengguna) REFERENCES dbo.pengguna(id_pengguna) ON DELETE NO ACTION
);
END;
GO

-- 1.15 email_otp (verifikasi OTP email untuk registrasi Gmail & reset password)
IF OBJECT_ID(N'dbo.email_otp', N'U') IS NULL
BEGIN
CREATE TABLE dbo.email_otp (
    id_otp           INT IDENTITY(1,1) NOT NULL,
    email            NVARCHAR(150)     NOT NULL,
    tujuan           NVARCHAR(30)      NOT NULL,
    otp_hash         VARBINARY(32)     NOT NULL,
    jumlah_coba      INT               NOT NULL CONSTRAINT DF_email_otp_coba DEFAULT 0,
    kedaluwarsa_pada DATETIME2(0)      NOT NULL,
    dipakai_pada     DATETIME2(0)      NULL,
    dibuat_pada      DATETIME2(0)      NOT NULL CONSTRAINT DF_email_otp_dibuat DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_email_otp PRIMARY KEY CLUSTERED (id_otp),
    CONSTRAINT CK_email_otp_tujuan CHECK (tujuan IN ('REGISTER', 'RESET_PASSWORD')),
    CONSTRAINT CK_email_otp_coba CHECK (jumlah_coba >= 0)
);
CREATE INDEX IX_email_otp_lookup ON dbo.email_otp (email, tujuan, dibuat_pada DESC);
END;
GO

-- 1.16 ulasan_produk (ulasan terverifikasi per menu & balasan pengelola)
IF OBJECT_ID(N'dbo.ulasan_produk', N'U') IS NULL
BEGIN
CREATE TABLE dbo.ulasan_produk (
    id_ulasan     INT IDENTITY(1,1) NOT NULL,
    id_produk     INT               NOT NULL,
    id_pesanan    INT               NOT NULL,
    id_pengguna   INT               NOT NULL,
    rating        TINYINT           NOT NULL,
    komentar      NVARCHAR(1000)    NOT NULL,
    balasan_admin NVARCHAR(1000)    NULL,
    dibalas_oleh  INT               NULL,
    dibalas_pada  DATETIME2(0)      NULL,
    tampil        BIT               NOT NULL CONSTRAINT DF_ulasan_tampil DEFAULT 1,
    dibuat_pada   DATETIME2(0)      NOT NULL CONSTRAINT DF_ulasan_dibuat DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_ulasan_produk PRIMARY KEY CLUSTERED (id_ulasan),
    CONSTRAINT UQ_ulasan_pesanan_produk UNIQUE (id_pesanan, id_produk),
    CONSTRAINT CK_ulasan_rating CHECK (rating BETWEEN 1 AND 5),
    CONSTRAINT CK_ulasan_komentar CHECK (LEN(LTRIM(RTRIM(komentar))) >= 3),
    CONSTRAINT FK_ulasan_produk FOREIGN KEY (id_produk) REFERENCES dbo.produk(id_produk) ON DELETE NO ACTION,
    CONSTRAINT FK_ulasan_pesanan FOREIGN KEY (id_pesanan) REFERENCES dbo.pesanan(id_pesanan) ON DELETE NO ACTION,
    CONSTRAINT FK_ulasan_pengguna FOREIGN KEY (id_pengguna) REFERENCES dbo.pengguna(id_pengguna) ON DELETE NO ACTION,
    CONSTRAINT FK_ulasan_pembalas FOREIGN KEY (dibalas_oleh) REFERENCES dbo.pengguna(id_pengguna) ON DELETE NO ACTION
);
CREATE INDEX IX_ulasan_produk_list ON dbo.ulasan_produk (id_produk, tampil, dibuat_pada DESC);
END;
GO

/* =====================================================================
   2. TABEL ADD-ON (Update Fitur Custom Menu & Resep Add-On)
   ===================================================================== */

-- 2.1 grup_addon
IF OBJECT_ID(N'dbo.grup_addon', N'U') IS NULL
BEGIN
CREATE TABLE dbo.grup_addon (
    id_grup_addon INT IDENTITY(1,1) NOT NULL,
    nama_grup     NVARCHAR(100)     NOT NULL,
    min_pilih     TINYINT           NOT NULL CONSTRAINT DF_grup_addon_min DEFAULT 0,
    maks_pilih    TINYINT           NULL,     -- NULL = tidak dibatasi
    aktif         BIT               NOT NULL CONSTRAINT DF_grup_addon_aktif DEFAULT 1,
    CONSTRAINT PK_grup_addon PRIMARY KEY CLUSTERED (id_grup_addon),
    CONSTRAINT UQ_grup_addon_nama UNIQUE (nama_grup),
    CONSTRAINT CK_grup_addon_pilih CHECK (min_pilih >= 0 AND (maks_pilih IS NULL OR maks_pilih >= min_pilih))
);
END;
GO

-- 2.2 opsi_addon
IF OBJECT_ID(N'dbo.opsi_addon', N'U') IS NULL
BEGIN
CREATE TABLE dbo.opsi_addon (
    id_opsi        INT IDENTITY(1,1) NOT NULL,
    id_grup_addon  INT               NOT NULL,
    nama_opsi      NVARCHAR(100)     NOT NULL,
    harga_tambahan DECIMAL(12,2)     NOT NULL CONSTRAINT DF_opsi_addon_harga DEFAULT 0,
    is_default     BIT               NOT NULL CONSTRAINT DF_opsi_addon_default DEFAULT 0,
    urutan         TINYINT           NOT NULL CONSTRAINT DF_opsi_addon_urutan DEFAULT 0,
    aktif          BIT               NOT NULL CONSTRAINT DF_opsi_addon_aktif DEFAULT 1,
    CONSTRAINT PK_opsi_addon PRIMARY KEY CLUSTERED (id_opsi),
    CONSTRAINT FK_opsi_addon_grup FOREIGN KEY (id_grup_addon) REFERENCES dbo.grup_addon(id_grup_addon) ON DELETE NO ACTION,
    CONSTRAINT UQ_opsi_addon_grup_nama UNIQUE (id_grup_addon, nama_opsi),
    CONSTRAINT CK_opsi_addon_harga CHECK (harga_tambahan >= 0)
);
END;
GO
IF COL_LENGTH(N'dbo.opsi_addon', N'is_default') IS NULL
    ALTER TABLE dbo.opsi_addon ADD is_default BIT NOT NULL CONSTRAINT DF_opsi_addon_default DEFAULT 0;
GO

-- 2.3 produk_grup_addon
IF OBJECT_ID(N'dbo.produk_grup_addon', N'U') IS NULL
BEGIN
CREATE TABLE dbo.produk_grup_addon (
    id_produk     INT     NOT NULL,
    id_grup_addon INT     NOT NULL,
    urutan        TINYINT NOT NULL CONSTRAINT DF_produk_grup_addon_urutan DEFAULT 0,
    aktif         BIT     NOT NULL CONSTRAINT DF_produk_grup_addon_aktif DEFAULT 1,
    CONSTRAINT PK_produk_grup_addon PRIMARY KEY CLUSTERED (id_produk, id_grup_addon),
    CONSTRAINT FK_pga_produk FOREIGN KEY (id_produk)     REFERENCES dbo.produk(id_produk)         ON DELETE NO ACTION,
    CONSTRAINT FK_pga_grup   FOREIGN KEY (id_grup_addon) REFERENCES dbo.grup_addon(id_grup_addon) ON DELETE NO ACTION
);
END;
GO
IF COL_LENGTH(N'dbo.produk_grup_addon', N'aktif') IS NULL
    ALTER TABLE dbo.produk_grup_addon ADD aktif BIT NOT NULL
        CONSTRAINT DF_produk_grup_addon_aktif DEFAULT 1;
GO

-- 2.4 komposisi_addon
IF OBJECT_ID(N'dbo.komposisi_addon', N'U') IS NULL
BEGIN
CREATE TABLE dbo.komposisi_addon (
    id_komposisi_addon INT IDENTITY(1,1) NOT NULL,
    id_opsi            INT               NOT NULL,
    id_item            INT               NOT NULL,
    jumlah_per_porsi   DECIMAL(10,3)     NOT NULL,
    aktif              BIT               NOT NULL CONSTRAINT DF_komposisi_addon_aktif DEFAULT 1,
    CONSTRAINT PK_komposisi_addon PRIMARY KEY CLUSTERED (id_komposisi_addon),
    CONSTRAINT FK_komposisi_addon_opsi FOREIGN KEY (id_opsi) REFERENCES dbo.opsi_addon(id_opsi)      ON DELETE NO ACTION,
    CONSTRAINT FK_komposisi_addon_item FOREIGN KEY (id_item) REFERENCES dbo.item_inventaris(id_item) ON DELETE NO ACTION,
    CONSTRAINT UQ_komposisi_addon_opsi_item UNIQUE (id_opsi, id_item),
    CONSTRAINT CK_komposisi_addon_jumlah CHECK (jumlah_per_porsi > 0)
);
END;
GO
IF COL_LENGTH(N'dbo.komposisi_addon', N'aktif') IS NULL
    ALTER TABLE dbo.komposisi_addon ADD aktif BIT NOT NULL
        CONSTRAINT DF_komposisi_addon_aktif DEFAULT 1;
GO

-- 2.5 detail_pesanan_addon
IF OBJECT_ID(N'dbo.detail_pesanan_addon', N'U') IS NULL
BEGIN
CREATE TABLE dbo.detail_pesanan_addon (
    id_detail_addon INT IDENTITY(1,1) NOT NULL,
    id_detail       INT               NOT NULL,
    id_opsi         INT               NOT NULL,
    nama_opsi       NVARCHAR(100)     NOT NULL,  -- snapshot nama opsi saat pesan
    harga_tambahan  DECIMAL(12,2)     NOT NULL,  -- snapshot harga tambahan per porsi
    CONSTRAINT PK_detail_pesanan_addon PRIMARY KEY CLUSTERED (id_detail_addon),
    CONSTRAINT FK_dpa_detail FOREIGN KEY (id_detail) REFERENCES dbo.detail_pesanan(id_detail) ON DELETE NO ACTION,
    CONSTRAINT FK_dpa_opsi   FOREIGN KEY (id_opsi)   REFERENCES dbo.opsi_addon(id_opsi)       ON DELETE NO ACTION,
    CONSTRAINT UQ_dpa_detail_opsi UNIQUE (id_detail, id_opsi),
    CONSTRAINT CK_dpa_harga CHECK (harga_tambahan >= 0)
);
END;
GO

/* =====================================================================
   3. INDEKS
   ===================================================================== */
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_pembayaran_pending' AND object_id = OBJECT_ID(N'dbo.pembayaran'))
    CREATE UNIQUE INDEX UX_pembayaran_pending
    ON dbo.pembayaran(id_pesanan, jenis) WHERE status = 'MENUNGGU_VERIFIKASI';
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_pembayaran_verif' AND object_id = OBJECT_ID(N'dbo.pembayaran'))
    CREATE INDEX IX_pembayaran_verif
    ON dbo.pembayaran(diverifikasi_pada) WHERE status = 'DITERIMA';
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_pesanan_tanggal_status' AND object_id = OBJECT_ID(N'dbo.pesanan'))
    CREATE INDEX IX_pesanan_tanggal_status    ON dbo.pesanan(tanggal_acara, status_pesanan);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_pesanan_pelanggan' AND object_id = OBJECT_ID(N'dbo.pesanan'))
    CREATE INDEX IX_pesanan_pelanggan         ON dbo.pesanan(id_pelanggan);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_pesanan_dibuat' AND object_id = OBJECT_ID(N'dbo.pesanan'))
    CREATE INDEX IX_pesanan_dibuat            ON dbo.pesanan(dibuat_pada);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_detail_pesanan' AND object_id = OBJECT_ID(N'dbo.detail_pesanan'))
    CREATE INDEX IX_detail_pesanan            ON dbo.detail_pesanan(id_pesanan);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_detail_produk' AND object_id = OBJECT_ID(N'dbo.detail_pesanan'))
    CREATE INDEX IX_detail_produk             ON dbo.detail_pesanan(id_produk);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_komposisi_item' AND object_id = OBJECT_ID(N'dbo.komposisi_paket'))
    CREATE INDEX IX_komposisi_item            ON dbo.komposisi_paket(id_item);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_pembayaran_pesanan_status' AND object_id = OBJECT_ID(N'dbo.pembayaran'))
    CREATE INDEX IX_pembayaran_pesanan_status ON dbo.pembayaran(id_pesanan, status);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_riwayat_pesanan_waktu' AND object_id = OBJECT_ID(N'dbo.riwayat_status_pesanan'))
    CREATE INDEX IX_riwayat_pesanan_waktu     ON dbo.riwayat_status_pesanan(id_pesanan, waktu);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_mutasi_item_waktu' AND object_id = OBJECT_ID(N'dbo.mutasi_stok'))
    CREATE INDEX IX_mutasi_item_waktu         ON dbo.mutasi_stok(id_item, waktu);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_log_entitas_waktu' AND object_id = OBJECT_ID(N'dbo.log_aktivitas'))
    CREATE INDEX IX_log_entitas_waktu         ON dbo.log_aktivitas(entitas, id_entitas, waktu);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_log_aksi_waktu' AND object_id = OBJECT_ID(N'dbo.log_aktivitas'))
    CREATE INDEX IX_log_aksi_waktu            ON dbo.log_aktivitas(aksi, waktu);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_log_pengguna_waktu' AND object_id = OBJECT_ID(N'dbo.log_aktivitas'))
    CREATE INDEX IX_log_pengguna_waktu        ON dbo.log_aktivitas(id_pengguna, waktu);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_produk_aktif' AND object_id = OBJECT_ID(N'dbo.produk'))
    CREATE INDEX IX_produk_aktif              ON dbo.produk(aktif, jenis_paket);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_ApiSession_expires_at' AND object_id = OBJECT_ID(N'dbo.ApiSession'))
    CREATE INDEX IX_ApiSession_expires_at     ON dbo.ApiSession(expires_at);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_dpa_detail' AND object_id = OBJECT_ID(N'dbo.detail_pesanan_addon'))
    CREATE INDEX IX_dpa_detail                ON dbo.detail_pesanan_addon(id_detail);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_pga_grup' AND object_id = OBJECT_ID(N'dbo.produk_grup_addon'))
    CREATE INDEX IX_pga_grup                  ON dbo.produk_grup_addon(id_grup_addon);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_komposisi_addon_item' AND object_id = OBJECT_ID(N'dbo.komposisi_addon'))
    CREATE INDEX IX_komposisi_addon_item      ON dbo.komposisi_addon(id_item);
GO

/* =====================================================================
   4. FUNGSI
   ===================================================================== */
CREATE OR ALTER FUNCTION dbo.fn_hitung_dp (@total DECIMAL(14,2))
RETURNS DECIMAL(14,2)
AS
BEGIN
    DECLARE @persen TINYINT = 50;
    SELECT @persen = persen_dp FROM dbo.pengaturan_pemesanan WHERE id = 1;
    RETURN CASE WHEN @total > 0 THEN CEILING(@total * (@persen / 100.0)) ELSE NULL END;
END;
GO

CREATE OR ALTER FUNCTION dbo.fn_sisa_berjalan (@id_pesanan INT)
RETURNS DECIMAL(14,2)
AS
BEGIN
    DECLARE @sisa DECIMAL(14,2);
    SELECT @sisa = p.total_harga - ISNULL((
        SELECT SUM(b.nominal) FROM dbo.pembayaran b
        WHERE b.id_pesanan = p.id_pesanan AND b.status = 'DITERIMA'
    ), 0)
    FROM dbo.pesanan p
    WHERE p.id_pesanan = @id_pesanan;
    RETURN @sisa;
END;
GO

CREATE OR ALTER FUNCTION dbo.fn_transisi_status_valid (@lama NVARCHAR(20), @baru NVARCHAR(20), @bayar NVARCHAR(25))
RETURNS BIT
AS
BEGIN
    DECLARE @ok BIT = 0;
    IF @baru = 'DIBATALKAN' AND @lama NOT IN ('SELESAI','DIBATALKAN') SET @ok = 1;
    ELSE IF (@lama = 'MENUNGGU_DP'      AND @baru = 'PESANAN_BARU')      SET @ok = 1;
    ELSE IF (@lama = 'PESANAN_BARU'     AND @baru = 'MULAI_DIMASAK'      AND @bayar IN ('DP_DITERIMA','LUNAS')) SET @ok = 1;
    ELSE IF (@lama = 'MULAI_DIMASAK'    AND @baru = 'SEDANG_DIPACKING')  SET @ok = 1;
    ELSE IF (@lama = 'SEDANG_DIPACKING' AND @baru = 'SIAP_DIAMBIL')      SET @ok = 1;
    ELSE IF (@lama = 'SIAP_DIAMBIL'     AND @baru = 'SELESAI'            AND @bayar = 'LUNAS') SET @ok = 1;
    RETURN @ok;
END;
GO

/* =====================================================================
   5. VIEW
   ===================================================================== */
CREATE OR ALTER VIEW dbo.v_stok_menipis AS
SELECT
    id_item,
    nama_item,
    tipe,
    satuan,
    stok_saat_ini,
    batas_minimum,
    (batas_minimum - stok_saat_ini) AS selisih_kekurangan
FROM dbo.item_inventaris
WHERE aktif = 1
  AND batas_minimum IS NOT NULL
  AND stok_saat_ini <= batas_minimum;
GO

CREATE OR ALTER VIEW dbo.v_ringkasan_pesanan AS
SELECT
    p.id_pesanan,
    p.kode_pesanan,
    p.nama_pelanggan,
    p.no_kontak,
    p.tanggal_acara,
    p.waktu_acara,
    p.kanal,
    p.status_pesanan,
    p.status_pembayaran,
    p.total_harga,
    n.nomor_nota,
    n.nominal_dp,
    n.sisa_pembayaran,
    p.dibuat_pada
FROM dbo.pesanan p
LEFT JOIN dbo.nota_digital n ON n.id_pesanan = p.id_pesanan;
GO

-- View estimasi kebutuhan bahan/kemasan aktif (referensi rekap harian Admin/Owner)
CREATE OR ALTER VIEW dbo.v_kebutuhan_aktif AS
SELECT
    k.tanggal_acara,
    k.id_item,
    i.nama_item,
    i.satuan,
    SUM(k.jumlah) AS kebutuhan
FROM (
    SELECT p.tanggal_acara, kp.id_item, CAST(d.jumlah_porsi * kp.jumlah_per_porsi AS DECIMAL(12,3)) AS jumlah
    FROM dbo.pesanan p
    JOIN dbo.detail_pesanan d  ON d.id_pesanan = p.id_pesanan
    JOIN dbo.komposisi_paket kp ON kp.id_produk = d.id_produk AND kp.aktif = 1
    WHERE p.status_pesanan = 'PESANAN_BARU'
    UNION ALL
    SELECT p.tanggal_acara, ka.id_item, CAST(d.jumlah_porsi * ka.jumlah_per_porsi AS DECIMAL(12,3)) AS jumlah
    FROM dbo.pesanan p
    JOIN dbo.detail_pesanan d          ON d.id_pesanan = p.id_pesanan
    JOIN dbo.detail_pesanan_addon dpa  ON dpa.id_detail = d.id_detail
    JOIN dbo.komposisi_addon ka        ON ka.id_opsi = dpa.id_opsi AND ka.aktif = 1
    WHERE p.status_pesanan = 'PESANAN_BARU'
) AS k
JOIN dbo.item_inventaris i ON i.id_item = k.id_item
GROUP BY k.tanggal_acara, k.id_item, i.nama_item, i.satuan;
GO

-- View potensi kebutuhan (pesanan MENUNGGU_DP; komposisi paket + komposisi add-on)
CREATE OR ALTER VIEW dbo.v_potensi_kebutuhan AS
SELECT
    k.tanggal_acara,
    k.id_item,
    i.nama_item,
    i.satuan,
    SUM(k.jumlah) AS potensi_kebutuhan
FROM (
    SELECT p.tanggal_acara, kp.id_item, CAST(d.jumlah_porsi * kp.jumlah_per_porsi AS DECIMAL(12,3)) AS jumlah
    FROM dbo.pesanan p
    JOIN dbo.detail_pesanan d  ON d.id_pesanan = p.id_pesanan
    JOIN dbo.komposisi_paket kp ON kp.id_produk = d.id_produk AND kp.aktif = 1
    WHERE p.status_pesanan = 'MENUNGGU_DP'
    UNION ALL
    SELECT p.tanggal_acara, ka.id_item, CAST(d.jumlah_porsi * ka.jumlah_per_porsi AS DECIMAL(12,3)) AS jumlah
    FROM dbo.pesanan p
    JOIN dbo.detail_pesanan d          ON d.id_pesanan = p.id_pesanan
    JOIN dbo.detail_pesanan_addon dpa  ON dpa.id_detail = d.id_detail
    JOIN dbo.komposisi_addon ka        ON ka.id_opsi = dpa.id_opsi AND ka.aktif = 1
    WHERE p.status_pesanan = 'MENUNGGU_DP'
) AS k
JOIN dbo.item_inventaris i ON i.id_item = k.id_item
GROUP BY k.tanggal_acara, k.id_item, i.nama_item, i.satuan;
GO

-- Rekap per pesanan; tanggal WIB dihitung dari dibuat_pada (UTC). Akses: Owner.
CREATE OR ALTER VIEW dbo.v_rekap_harian AS
SELECT
    p.id_pesanan,
    p.kode_pesanan,
    p.status_pesanan,
    p.status_pembayaran,
    CAST(p.dibuat_pada AT TIME ZONE 'UTC' AT TIME ZONE 'SE Asia Standard Time' AS DATE) AS tanggal_wib,
    p.total_harga,
    ISNULL(t.total_diterima, 0) AS total_diterima,
    CASE WHEN p.status_pesanan <> 'DIBATALKAN' THEN p.total_harga - ISNULL(t.total_diterima, 0) ELSE 0 END AS piutang
FROM dbo.pesanan p
OUTER APPLY (
    SELECT SUM(b.nominal) AS total_diterima
    FROM dbo.pembayaran b
    WHERE b.id_pesanan = p.id_pesanan AND b.status = 'DITERIMA'
) t;
GO

-- View pilihan add-on per produk untuk halaman Custom Pembelian
CREATE OR ALTER VIEW dbo.v_menu_addon AS
SELECT
    p.id_produk,
    p.nama_paket,
    g.id_grup_addon,
    g.nama_grup,
    g.min_pilih,
    g.maks_pilih,
    pg.urutan AS urutan_grup,
    o.id_opsi,
    o.nama_opsi,
    o.harga_tambahan,
    o.is_default,
    o.urutan  AS urutan_opsi
FROM dbo.produk p
JOIN dbo.produk_grup_addon pg ON pg.id_produk = p.id_produk
JOIN dbo.grup_addon g         ON g.id_grup_addon = pg.id_grup_addon AND g.aktif = 1
JOIN dbo.opsi_addon o         ON o.id_grup_addon = g.id_grup_addon AND o.aktif = 1
WHERE p.aktif = 1 AND pg.aktif = 1;
GO

/* =====================================================================
   6. TRIGGER INTEGRITAS & TIMESTAMP
   ===================================================================== */

-- 6.1 nota_digital: immutable (BR-10)
CREATE OR ALTER TRIGGER dbo.trg_nota_immutable
ON dbo.nota_digital
INSTEAD OF UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;
    ;THROW 51002, 'nota_digital yang telah terbit tidak dapat diubah atau dihapus (BR-10).', 1;
END;
GO

-- 6.2 log_aktivitas: append-only (BR-47)
CREATE OR ALTER TRIGGER dbo.trg_log_append_only
ON dbo.log_aktivitas
INSTEAD OF UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;
    ;THROW 51001, 'log_aktivitas bersifat append-only: UPDATE/DELETE tidak diizinkan (BR-47).', 1;
END;
GO

-- 6.3 produk: auto-update diubah_pada (UTC)
CREATE OR ALTER TRIGGER dbo.trg_produk_diubah_pada
ON dbo.produk
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF TRIGGER_NESTLEVEL() > 1 RETURN;
    IF NOT UPDATE(diubah_pada)
    BEGIN
        UPDATE p
        SET p.diubah_pada = SYSUTCDATETIME()
        FROM dbo.produk p
        INNER JOIN inserted i ON i.id_produk = p.id_produk;
    END
END;
GO

-- 6.4 item_inventaris: auto-update diubah_pada (UTC)
CREATE OR ALTER TRIGGER dbo.trg_item_diubah_pada
ON dbo.item_inventaris
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF TRIGGER_NESTLEVEL() > 1 RETURN;
    IF NOT UPDATE(diubah_pada)
    BEGIN
        UPDATE ii
        SET ii.diubah_pada = SYSUTCDATETIME()
        FROM dbo.item_inventaris ii
        INNER JOIN inserted i ON i.id_item = ii.id_item;
    END
END;
GO

-- 6.5 produk: semua penghapusan fisik ditolak; gunakan aktif = 0 (BR-22)
CREATE OR ALTER TRIGGER dbo.trg_produk_no_delete
ON dbo.produk
INSTEAD OF DELETE
AS
BEGIN
    SET NOCOUNT ON;
    ;THROW 51003, 'Produk tidak boleh dihapus fisik; gunakan aktif = 0 (BR-22).', 1;
END;
GO

-- 6.6 item_inventaris: semua penghapusan fisik ditolak; gunakan aktif = 0 (BR-38)
CREATE OR ALTER TRIGGER dbo.trg_item_no_delete
ON dbo.item_inventaris
INSTEAD OF DELETE
AS
BEGIN
    SET NOCOUNT ON;
    ;THROW 51004, 'Item inventaris tidak boleh dihapus fisik; gunakan aktif = 0 (BR-38).', 1;
END;
GO

-- 6.7 item_inventaris: satuan tetap setelah dipakai (BR-38)
CREATE OR ALTER TRIGGER dbo.trg_item_satuan_tetap
ON dbo.item_inventaris
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF UPDATE(satuan) AND EXISTS (
        SELECT 1
        FROM inserted i
        JOIN deleted  d ON d.id_item = i.id_item
        WHERE i.satuan <> d.satuan
          AND (EXISTS (SELECT 1 FROM dbo.komposisi_paket k WHERE k.id_item = i.id_item)
               OR EXISTS (SELECT 1 FROM dbo.komposisi_addon ka WHERE ka.id_item = i.id_item)
               OR EXISTS (SELECT 1 FROM dbo.mutasi_stok m WHERE m.id_item = i.id_item))
    )
    BEGIN
        ;THROW 51005, 'Satuan item yang sudah dipakai komposisi/mutasi tidak boleh diubah (BR-38).', 1;
    END
END;
GO

/* =====================================================================
   7. TRIGGER AUDIT OTOMATIS
   Aplikasi dapat mengirim identitas pengguna & IP pada awal request:
     EXEC sys.sp_set_session_context @key = N'id_pengguna', @value = @id;
     EXEC sys.sp_set_session_context @key = N'alamat_ip',   @value = @ip;
   ===================================================================== */

-- 7.1 Audit produk
CREATE OR ALTER TRIGGER dbo.trg_produk_audit
ON dbo.produk
AFTER INSERT, UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @aktor INT          = TRY_CAST(SESSION_CONTEXT(N'id_pengguna') AS INT);
    DECLARE @ip    NVARCHAR(45) = COALESCE(TRY_CAST(SESSION_CONTEXT(N'alamat_ip') AS NVARCHAR(45)), N'0.0.0.0');

    INSERT INTO dbo.log_aktivitas (id_pengguna, aksi, entitas, id_entitas, data_lama, data_baru, alamat_ip)
    SELECT @aktor, N'PRODUK_TAMBAH', N'Produk', CAST(i.id_produk AS NVARCHAR(50)), NULL,
           (SELECT i.nama_paket, i.jenis_paket, i.deskripsi, i.isi_paket, i.harga_per_porsi, i.foto_path, i.aktif
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER),
           @ip
    FROM inserted i
    WHERE NOT EXISTS (SELECT 1 FROM deleted d WHERE d.id_produk = i.id_produk);

    INSERT INTO dbo.log_aktivitas (id_pengguna, aksi, entitas, id_entitas, data_lama, data_baru, alamat_ip)
    SELECT @aktor, N'PRODUK_UBAH', N'Produk', CAST(i.id_produk AS NVARCHAR(50)), od.j, nd.j, @ip
    FROM inserted i
    JOIN deleted d ON d.id_produk = i.id_produk
    CROSS APPLY (SELECT (SELECT d.nama_paket, d.jenis_paket, d.deskripsi, d.isi_paket, d.harga_per_porsi, d.foto_path, d.aktif
                         FOR JSON PATH, WITHOUT_ARRAY_WRAPPER) AS j) AS od
    CROSS APPLY (SELECT (SELECT i.nama_paket, i.jenis_paket, i.deskripsi, i.isi_paket, i.harga_per_porsi, i.foto_path, i.aktif
                         FOR JSON PATH, WITHOUT_ARRAY_WRAPPER) AS j) AS nd
    WHERE od.j <> nd.j;

    INSERT INTO dbo.log_aktivitas (id_pengguna, aksi, entitas, id_entitas, data_lama, data_baru, alamat_ip)
    SELECT @aktor, N'PRODUK_HAPUS', N'Produk', CAST(d.id_produk AS NVARCHAR(50)),
           (SELECT d.nama_paket, d.jenis_paket, d.deskripsi, d.isi_paket, d.harga_per_porsi, d.foto_path, d.aktif
            FOR JSON PATH, WITHOUT_ARRAY_WRAPPER),
           NULL, @ip
    FROM deleted d
    WHERE NOT EXISTS (SELECT 1 FROM inserted i WHERE i.id_produk = d.id_produk);
END;
GO

-- 7.2 Audit grup_addon
CREATE OR ALTER TRIGGER dbo.trg_grup_addon_audit
ON dbo.grup_addon
AFTER INSERT, UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @aktor INT          = TRY_CAST(SESSION_CONTEXT(N'id_pengguna') AS INT);
    DECLARE @ip    NVARCHAR(45) = COALESCE(TRY_CAST(SESSION_CONTEXT(N'alamat_ip') AS NVARCHAR(45)), N'0.0.0.0');

    INSERT INTO dbo.log_aktivitas (id_pengguna, aksi, entitas, id_entitas, data_lama, data_baru, alamat_ip)
    SELECT @aktor, N'GRUP_ADDON_TAMBAH', N'GrupAddOn', CAST(i.id_grup_addon AS NVARCHAR(50)), NULL,
           (SELECT i.nama_grup, i.min_pilih, i.maks_pilih, i.aktif FOR JSON PATH, WITHOUT_ARRAY_WRAPPER), @ip
    FROM inserted i
    WHERE NOT EXISTS (SELECT 1 FROM deleted d WHERE d.id_grup_addon = i.id_grup_addon);

    INSERT INTO dbo.log_aktivitas (id_pengguna, aksi, entitas, id_entitas, data_lama, data_baru, alamat_ip)
    SELECT @aktor, N'GRUP_ADDON_UBAH', N'GrupAddOn', CAST(i.id_grup_addon AS NVARCHAR(50)), od.j, nd.j, @ip
    FROM inserted i
    JOIN deleted d ON d.id_grup_addon = i.id_grup_addon
    CROSS APPLY (SELECT (SELECT d.nama_grup, d.min_pilih, d.maks_pilih, d.aktif FOR JSON PATH, WITHOUT_ARRAY_WRAPPER) AS j) AS od
    CROSS APPLY (SELECT (SELECT i.nama_grup, i.min_pilih, i.maks_pilih, i.aktif FOR JSON PATH, WITHOUT_ARRAY_WRAPPER) AS j) AS nd
    WHERE od.j <> nd.j;

    INSERT INTO dbo.log_aktivitas (id_pengguna, aksi, entitas, id_entitas, data_lama, data_baru, alamat_ip)
    SELECT @aktor, N'GRUP_ADDON_HAPUS', N'GrupAddOn', CAST(d.id_grup_addon AS NVARCHAR(50)),
           (SELECT d.nama_grup, d.min_pilih, d.maks_pilih, d.aktif FOR JSON PATH, WITHOUT_ARRAY_WRAPPER), NULL, @ip
    FROM deleted d
    WHERE NOT EXISTS (SELECT 1 FROM inserted i WHERE i.id_grup_addon = d.id_grup_addon);
END;
GO

-- 7.3 Audit opsi_addon
CREATE OR ALTER TRIGGER dbo.trg_opsi_addon_audit
ON dbo.opsi_addon
AFTER INSERT, UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @aktor INT          = TRY_CAST(SESSION_CONTEXT(N'id_pengguna') AS INT);
    DECLARE @ip    NVARCHAR(45) = COALESCE(TRY_CAST(SESSION_CONTEXT(N'alamat_ip') AS NVARCHAR(45)), N'0.0.0.0');

    INSERT INTO dbo.log_aktivitas (id_pengguna, aksi, entitas, id_entitas, data_lama, data_baru, alamat_ip)
    SELECT @aktor, N'OPSI_ADDON_TAMBAH', N'OpsiAddOn', CAST(i.id_opsi AS NVARCHAR(50)), NULL,
           (SELECT i.id_grup_addon, i.nama_opsi, i.harga_tambahan, i.is_default, i.urutan, i.aktif FOR JSON PATH, WITHOUT_ARRAY_WRAPPER), @ip
    FROM inserted i
    WHERE NOT EXISTS (SELECT 1 FROM deleted d WHERE d.id_opsi = i.id_opsi);

    INSERT INTO dbo.log_aktivitas (id_pengguna, aksi, entitas, id_entitas, data_lama, data_baru, alamat_ip)
    SELECT @aktor, N'OPSI_ADDON_UBAH', N'OpsiAddOn', CAST(i.id_opsi AS NVARCHAR(50)), od.j, nd.j, @ip
    FROM inserted i
    JOIN deleted d ON d.id_opsi = i.id_opsi
    CROSS APPLY (SELECT (SELECT d.id_grup_addon, d.nama_opsi, d.harga_tambahan, d.is_default, d.urutan, d.aktif FOR JSON PATH, WITHOUT_ARRAY_WRAPPER) AS j) AS od
    CROSS APPLY (SELECT (SELECT i.id_grup_addon, i.nama_opsi, i.harga_tambahan, i.is_default, i.urutan, i.aktif FOR JSON PATH, WITHOUT_ARRAY_WRAPPER) AS j) AS nd
    WHERE od.j <> nd.j;

    INSERT INTO dbo.log_aktivitas (id_pengguna, aksi, entitas, id_entitas, data_lama, data_baru, alamat_ip)
    SELECT @aktor, N'OPSI_ADDON_HAPUS', N'OpsiAddOn', CAST(d.id_opsi AS NVARCHAR(50)),
           (SELECT d.id_grup_addon, d.nama_opsi, d.harga_tambahan, d.is_default, d.urutan, d.aktif FOR JSON PATH, WITHOUT_ARRAY_WRAPPER), NULL, @ip
    FROM deleted d
    WHERE NOT EXISTS (SELECT 1 FROM inserted i WHERE i.id_opsi = d.id_opsi);
END;
GO

-- 7.4 Audit produk_grup_addon
CREATE OR ALTER TRIGGER dbo.trg_produk_grup_addon_audit
ON dbo.produk_grup_addon
AFTER INSERT, UPDATE, DELETE
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @aktor INT          = TRY_CAST(SESSION_CONTEXT(N'id_pengguna') AS INT);
    DECLARE @ip    NVARCHAR(45) = COALESCE(TRY_CAST(SESSION_CONTEXT(N'alamat_ip') AS NVARCHAR(45)), N'0.0.0.0');

    INSERT INTO dbo.log_aktivitas (id_pengguna, aksi, entitas, id_entitas, data_lama, data_baru, alamat_ip)
    SELECT @aktor, N'PRODUK_ADDON_PASANG', N'Produk', CAST(i.id_produk AS NVARCHAR(50)), NULL,
           (SELECT i.id_grup_addon, i.urutan, i.aktif FOR JSON PATH, WITHOUT_ARRAY_WRAPPER), @ip
    FROM inserted i
    LEFT JOIN deleted d ON d.id_produk = i.id_produk AND d.id_grup_addon = i.id_grup_addon
    WHERE d.id_produk IS NULL OR (d.aktif = 0 AND i.aktif = 1);

    INSERT INTO dbo.log_aktivitas (id_pengguna, aksi, entitas, id_entitas, data_lama, data_baru, alamat_ip)
    SELECT @aktor, N'PRODUK_ADDON_LEPAS', N'Produk', CAST(d.id_produk AS NVARCHAR(50)),
           (SELECT d.id_grup_addon, d.urutan, d.aktif FOR JSON PATH, WITHOUT_ARRAY_WRAPPER), NULL, @ip
    FROM deleted d
    LEFT JOIN inserted i ON i.id_produk = d.id_produk AND i.id_grup_addon = d.id_grup_addon
    WHERE i.id_produk IS NULL OR (d.aktif = 1 AND i.aktif = 0);
END;
GO

-- 7.5 Audit pengguna (password_hash, jumlah_gagal, dan terakhir_login tidak dicatat)
CREATE OR ALTER TRIGGER dbo.trg_pengguna_audit
ON dbo.pengguna
AFTER INSERT, UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @aktor INT          = TRY_CAST(SESSION_CONTEXT(N'id_pengguna') AS INT);
    DECLARE @ip    NVARCHAR(45) = COALESCE(TRY_CAST(SESSION_CONTEXT(N'alamat_ip') AS NVARCHAR(45)), N'0.0.0.0');

    INSERT INTO dbo.log_aktivitas (id_pengguna, aksi, entitas, id_entitas, data_lama, data_baru, alamat_ip)
    SELECT @aktor, N'PENGGUNA_TAMBAH', N'Pengguna', CAST(i.id_pengguna AS NVARCHAR(50)), NULL,
           (SELECT i.nama_lengkap, i.email, i.role, i.aktif FOR JSON PATH, WITHOUT_ARRAY_WRAPPER), @ip
    FROM inserted i
    WHERE NOT EXISTS (SELECT 1 FROM deleted d WHERE d.id_pengguna = i.id_pengguna);

    INSERT INTO dbo.log_aktivitas (id_pengguna, aksi, entitas, id_entitas, data_lama, data_baru, alamat_ip)
    SELECT @aktor, N'PENGGUNA_UBAH', N'Pengguna', CAST(i.id_pengguna AS NVARCHAR(50)), od.j, nd.j, @ip
    FROM inserted i
    JOIN deleted d ON d.id_pengguna = i.id_pengguna
    CROSS APPLY (SELECT (SELECT d.nama_lengkap, d.email, d.role, d.aktif FOR JSON PATH, WITHOUT_ARRAY_WRAPPER) AS j) AS od
    CROSS APPLY (SELECT (SELECT i.nama_lengkap, i.email, i.role, i.aktif FOR JSON PATH, WITHOUT_ARRAY_WRAPPER) AS j) AS nd
    WHERE od.j <> nd.j;
END;
GO

/* =====================================================================
   8. STORED PROCEDURE & AKSES AUDIT LOG KHUSUS OWNER
   ===================================================================== */

-- 8.1 Pembatalan Pesanan (Customer <= 8 menit belum bayar, atau Admin/Owner; tanpa auto-restock)
CREATE OR ALTER PROCEDURE dbo.sp_batalkan_pesanan
    @id_pesanan         INT,
    @id_pengguna        INT,
    @alasan_pembatalan  NVARCHAR(255) = NULL,
    @alamat_ip          NVARCHAR(45)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @now               DATETIME2(0) = SYSUTCDATETIME();
    DECLARE @role_pengguna     NVARCHAR(20);
    DECLARE @status_lama       NVARCHAR(20);
    DECLARE @status_bayar_lama NVARCHAR(25);
    DECLARE @id_pelanggan_db   INT;
    DECLARE @dibuat_pada       DATETIME2(0);
    DECLARE @alasan_bersih     NVARCHAR(255) = NULLIF(LTRIM(RTRIM(@alasan_pembatalan)), N'');

    SELECT @role_pengguna = role
    FROM dbo.pengguna
    WHERE id_pengguna = @id_pengguna AND aktif = 1;

    IF @role_pengguna IS NULL
    BEGIN
        ;THROW 51010, 'Pengguna tidak valid atau tidak aktif (ERR-AUTH-01).', 1;
    END

    BEGIN TRAN;
    BEGIN TRY
        SELECT
            @status_lama       = status_pesanan,
            @status_bayar_lama = status_pembayaran,
            @id_pelanggan_db   = id_pelanggan,
            @dibuat_pada       = dibuat_pada
        FROM dbo.pesanan WITH (UPDLOCK, ROWLOCK)
        WHERE id_pesanan = @id_pesanan;

        IF @status_lama IS NULL
        BEGIN
            ;THROW 51011, 'Pesanan tidak ditemukan (ERR-ORD-01).', 1;
        END

        IF @status_lama IN ('DIBATALKAN', 'SELESAI')
        BEGIN
            ;THROW 51012, 'Pesanan sudah dibatalkan atau sudah selesai (ERR-ORD-02).', 1;
        END

        IF @role_pengguna = 'Customer'
        BEGIN
            IF @id_pelanggan_db IS NULL OR @id_pelanggan_db <> @id_pengguna
            BEGIN
                ;THROW 51013, 'Anda tidak memiliki akses untuk membatalkan pesanan ini (ERR-AUTH-03).', 1;
            END

            IF @status_lama NOT IN ('MENUNGGU_DP', 'PESANAN_BARU')
            BEGIN
                ;THROW 51017, 'Pesanan sudah masuk produksi dan tidak dapat dibatalkan oleh Customer. Hubungi admin.', 1;
            END

            IF DATEDIFF(SECOND, @dibuat_pada, @now) > 480
            BEGIN
                ;THROW 51014, 'Batas waktu pembatalan (8 menit) telah habis (ERR-ORD-06).', 1;
            END

            IF @status_bayar_lama <> 'BELUM_BAYAR'
               OR EXISTS (SELECT 1 FROM dbo.pembayaran WHERE id_pesanan = @id_pesanan AND status = 'MENUNGGU_VERIFIKASI')
            BEGIN
                ;THROW 51015, 'Pesanan tidak dapat dibatalkan karena sudah ada bukti pembayaran (ERR-ORD-07).', 1;
            END
        END
        ELSE IF @role_pengguna IN ('Admin', 'Owner')
        BEGIN
            IF @alasan_bersih IS NULL
            BEGIN
                ;THROW 51016, 'Alasan pembatalan wajib diisi (ERR-ORD-05).', 1;
            END

            UPDATE dbo.pembayaran
            SET status       = 'VOID',
                di_void_pada = @now,
                di_void_oleh = @id_pengguna
            WHERE id_pesanan = @id_pesanan
              AND status = 'MENUNGGU_VERIFIKASI';
        END

        UPDATE dbo.pesanan
        SET status_pesanan    = 'DIBATALKAN',
            alasan_pembatalan = @alasan_bersih
        WHERE id_pesanan = @id_pesanan;

        INSERT INTO dbo.riwayat_status_pesanan (id_pesanan, status, id_pengguna, waktu)
        VALUES (@id_pesanan, 'DIBATALKAN', @id_pengguna, @now);

        INSERT INTO dbo.log_aktivitas (id_pengguna, aksi, entitas, id_entitas, data_lama, data_baru, alamat_ip, waktu)
        VALUES (
            @id_pengguna,
            N'PESANAN_DIBATALKAN',
            N'Pesanan',
            CAST(@id_pesanan AS NVARCHAR(50)),
            CONCAT(N'{"status_pesanan":"', @status_lama, N'"}'),
            CONCAT(N'{"status_pesanan":"DIBATALKAN","alasan":"', ISNULL(STRING_ESCAPE(@alasan_bersih, 'json'), N''), N'"}'),
            @alamat_ip,
            @now
        );

        COMMIT TRAN;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRAN;
        ;THROW;
    END CATCH
END;
GO

-- 8.2 Mulai Produksi (ubah status ke MULAI_DIMASAK tanpa potong stok otomatis)
CREATE OR ALTER PROCEDURE dbo.sp_mulai_produksi
    @id_pesanan   INT,
    @id_pengguna  INT,
    @alamat_ip    NVARCHAR(45)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @now    DATETIME2(0) = SYSUTCDATETIME();
    DECLARE @role   NVARCHAR(20);
    DECLARE @status NVARCHAR(20);
    DECLARE @bayar  NVARCHAR(25);

    SELECT @role = role FROM dbo.pengguna WHERE id_pengguna = @id_pengguna AND aktif = 1;
    IF @role IS NULL OR @role NOT IN ('Admin', 'Owner')
    BEGIN
        ;THROW 51030, 'Hanya Admin atau Owner yang dapat memulai produksi.', 1;
    END

    BEGIN TRAN;
    BEGIN TRY
        SELECT @status = status_pesanan, @bayar = status_pembayaran
        FROM dbo.pesanan WITH (UPDLOCK, ROWLOCK)
        WHERE id_pesanan = @id_pesanan;

        IF @status IS NULL
        BEGIN
            ;THROW 51031, 'Pesanan tidak ditemukan.', 1;
        END

        IF @status <> 'PESANAN_BARU'
        BEGIN
            ;THROW 51032, 'Produksi hanya dapat dimulai untuk pesanan berstatus PESANAN_BARU.', 1;
        END

        IF @bayar NOT IN ('DP_DITERIMA', 'LUNAS')
        BEGIN
            ;THROW 51033, 'Produksi hanya dapat dimulai setelah DP diterima.', 1;
        END

        UPDATE dbo.pesanan SET status_pesanan = 'MULAI_DIMASAK' WHERE id_pesanan = @id_pesanan;

        INSERT INTO dbo.riwayat_status_pesanan (id_pesanan, status, id_pengguna, waktu)
        VALUES (@id_pesanan, 'MULAI_DIMASAK', @id_pengguna, @now);

        INSERT INTO dbo.log_aktivitas (id_pengguna, aksi, entitas, id_entitas, data_lama, data_baru, alamat_ip, waktu)
        VALUES (
            @id_pengguna, N'PRODUKSI_DIMULAI', N'Pesanan', CAST(@id_pesanan AS NVARCHAR(50)),
            N'{"status_pesanan":"PESANAN_BARU"}', N'{"status_pesanan":"MULAI_DIMASAK"}', @alamat_ip, @now
        );

        COMMIT TRAN;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRAN;
        ;THROW;
    END CATCH
END;
GO

-- 8.3 Verifikasi Pembayaran (TERIMA / TOLAK dengan aturan persen_dp + rollback status saat TOLAK)
CREATE OR ALTER PROCEDURE dbo.sp_verifikasi_pembayaran
    @id_pembayaran  INT,
    @keputusan      NVARCHAR(10),         -- 'TERIMA' atau 'TOLAK'
    @alasan         NVARCHAR(255) = NULL,
    @id_pengguna    INT,
    @alamat_ip      NVARCHAR(45)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @now             DATETIME2(0) = SYSUTCDATETIME();
    DECLARE @role            NVARCHAR(20);
    DECLARE @id_pesanan      INT;
    DECLARE @jenis           NVARCHAR(15);
    DECLARE @nominal         DECIMAL(14,2);
    DECLARE @status_bayar    NVARCHAR(25);
    DECLARE @status_sebelum  NVARCHAR(25);
    DECLARE @total           DECIMAL(14,2);
    DECLARE @status_pesanan  NVARCHAR(20);
    DECLARE @persen_dp       TINYINT = 50;
    DECLARE @total_diterima  DECIMAL(14,2);
    DECLARE @bayar_baru      NVARCHAR(25);
    DECLARE @alasan_bersih   NVARCHAR(255) = NULLIF(LTRIM(RTRIM(@alasan)), N'');

    SELECT @role = role FROM dbo.pengguna WHERE id_pengguna = @id_pengguna AND aktif = 1;
    IF @role IS NULL OR @role NOT IN ('Admin', 'Owner')
    BEGIN
        ;THROW 51040, 'Hanya Admin atau Owner yang dapat memverifikasi pembayaran.', 1;
    END

    IF @keputusan NOT IN ('TERIMA', 'TOLAK')
    BEGIN
        ;THROW 51041, 'Keputusan harus TERIMA atau TOLAK.', 1;
    END

    BEGIN TRAN;
    BEGIN TRY
        SELECT
            @id_pesanan     = p.id_pesanan,
            @jenis          = p.jenis,
            @nominal        = p.nominal,
            @status_bayar   = p.status,
            @status_sebelum = p.status_sebelum_verifikasi
        FROM dbo.pembayaran p WITH (UPDLOCK, ROWLOCK)
        WHERE p.id_pembayaran = @id_pembayaran;

        IF @id_pesanan IS NULL
        BEGIN
            ;THROW 51042, 'Pembayaran tidak ditemukan.', 1;
        END

        IF @status_bayar <> 'MENUNGGU_VERIFIKASI'
        BEGIN
            ;THROW 51043, 'Pembayaran ini sudah pernah diverifikasi.', 1;
        END

        SELECT @total = total_harga, @status_pesanan = status_pesanan
        FROM dbo.pesanan WITH (UPDLOCK, ROWLOCK)
        WHERE id_pesanan = @id_pesanan;

        IF @status_pesanan = 'DIBATALKAN'
        BEGIN
            ;THROW 51044, 'Pesanan sudah dibatalkan.', 1;
        END

        IF @keputusan = 'TOLAK'
        BEGIN
            IF @alasan_bersih IS NULL
            BEGIN
                ;THROW 51045, 'Alasan penolakan wajib diisi.', 1;
            END

            UPDATE dbo.pembayaran
            SET status            = 'DITOLAK',
                alasan_penolakan  = @alasan_bersih,
                diverifikasi_oleh = @id_pengguna,
                diverifikasi_pada = @now
            WHERE id_pembayaran = @id_pembayaran;

            -- Kembalikan status_pembayaran pesanan ke kondisi sebelum unggah bukti
            UPDATE dbo.pesanan
            SET status_pembayaran = @status_sebelum
            WHERE id_pesanan = @id_pesanan;
        END
        ELSE
        BEGIN
            IF @jenis = 'DP'
            BEGIN
                DECLARE @min_dp DECIMAL(14,2);
                SELECT @min_dp = nominal_dp FROM dbo.nota_digital WHERE id_pesanan = @id_pesanan;
                IF @min_dp IS NULL
                BEGIN
                    SELECT @persen_dp = persen_dp FROM dbo.pengaturan_pemesanan WHERE id = 1;
                    SET @min_dp = CEILING(@total * (@persen_dp / 100.0));
                END
                IF @nominal < @min_dp
                BEGIN
                    ;THROW 51046, 'Nominal DP kurang dari nominal DP minimum.', 1;
                END
            END

            UPDATE dbo.pembayaran
            SET status            = 'DITERIMA',
                diverifikasi_oleh = @id_pengguna,
                diverifikasi_pada = @now
            WHERE id_pembayaran = @id_pembayaran;

            SELECT @total_diterima = ISNULL(SUM(nominal), 0)
            FROM dbo.pembayaran
            WHERE id_pesanan = @id_pesanan AND status = 'DITERIMA';

            SET @bayar_baru = CASE WHEN @total_diterima >= @total THEN N'LUNAS' ELSE N'DP_DITERIMA' END;

            UPDATE dbo.pesanan
            SET status_pembayaran = @bayar_baru
            WHERE id_pesanan = @id_pesanan;

            IF @status_pesanan = 'MENUNGGU_DP'
            BEGIN
                UPDATE dbo.pesanan SET status_pesanan = 'PESANAN_BARU' WHERE id_pesanan = @id_pesanan;

                INSERT INTO dbo.riwayat_status_pesanan (id_pesanan, status, id_pengguna, waktu)
                VALUES (@id_pesanan, 'PESANAN_BARU', @id_pengguna, @now);
            END
        END

        INSERT INTO dbo.log_aktivitas (id_pengguna, aksi, entitas, id_entitas, data_lama, data_baru, alamat_ip, waktu)
        VALUES (
            @id_pengguna,
            CASE WHEN @keputusan = 'TERIMA' THEN N'PEMBAYARAN_DITERIMA' ELSE N'PEMBAYARAN_DITOLAK' END,
            N'Pembayaran',
            CAST(@id_pembayaran AS NVARCHAR(50)),
            NULL,
            CASE WHEN @keputusan = 'TERIMA'
                THEN CONCAT(N'{"status_pembayaran":"', @bayar_baru, N'"}')
                ELSE CONCAT(N'{"status":"DITOLAK","alasan":"', STRING_ESCAPE(@alasan_bersih, 'json'), N'"}')
            END,
            @alamat_ip,
            @now
        );

        COMMIT TRAN;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRAN;
        ;THROW;
    END CATCH
END;
GO

-- 8.4 Pencatatan Mutasi Stok / Tutupan Pembukuan Harian oleh Admin & Owner
--   - @jenis = 'PENAMBAHAN'         -> @nilai = jumlah bahan/kemasan masuk (+)
--   - @jenis = 'PENGURANGAN_HARIAN' -> @nilai = jumlah pemakaian produksi harian (-)
--   - @jenis = 'PENGURANGAN_MANUAL' -> @nilai = jumlah rusak/susut/kedaluwarsa (-)
--   - @jenis = 'KOREKSI'            -> @nilai = STOK FISIK AKHIR hasil stock opname
CREATE OR ALTER PROCEDURE dbo.sp_catat_mutasi_stok
    @id_item      INT,
    @jenis        NVARCHAR(30),
    @nilai        DECIMAL(12,3),
    @keterangan   NVARCHAR(255),
    @id_pengguna  INT,
    @alamat_ip    NVARCHAR(45)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @now          DATETIME2(0) = SYSUTCDATETIME();
    DECLARE @role         NVARCHAR(20);
    DECLARE @stok_lama    DECIMAL(12,3);
    DECLARE @stok_baru    DECIMAL(12,3);
    DECLARE @selisih      DECIMAL(12,3);
    DECLARE @ket_bersih   NVARCHAR(255) = NULLIF(LTRIM(RTRIM(@keterangan)), N'');

    SELECT @role = role FROM dbo.pengguna WHERE id_pengguna = @id_pengguna AND aktif = 1;
    IF @role IS NULL OR @role NOT IN ('Admin', 'Owner')
    BEGIN
        ;THROW 51050, 'Hanya Admin atau Owner yang dapat mencatat mutasi stok.', 1;
    END

    IF @jenis NOT IN ('PENAMBAHAN', 'PENGURANGAN_HARIAN', 'PENGURANGAN_MANUAL', 'KOREKSI')
    BEGIN
        ;THROW 51051, 'Jenis mutasi stok tidak valid.', 1;
    END

    IF @ket_bersih IS NULL
    BEGIN
        ;THROW 51052, 'Keterangan mutasi / catatan rekap harian wajib diisi.', 1;
    END

    IF (@jenis <> 'KOREKSI' AND @nilai <= 0) OR (@jenis = 'KOREKSI' AND @nilai < 0)
    BEGIN
        ;THROW 51053, 'Nilai kuantitas mutasi tidak valid.', 1;
    END

    BEGIN TRAN;
    BEGIN TRY
        SELECT @stok_lama = stok_saat_ini
        FROM dbo.item_inventaris WITH (UPDLOCK, ROWLOCK)
        WHERE id_item = @id_item AND aktif = 1;

        IF @stok_lama IS NULL
        BEGIN
            ;THROW 51054, 'Item inventaris tidak ditemukan atau sudah dinonaktifkan.', 1;
        END

        IF @jenis = 'PENAMBAHAN'
        BEGIN
            SET @selisih   = @nilai;
            SET @stok_baru = @stok_lama + @nilai;
        END
        ELSE IF @jenis IN ('PENGURANGAN_HARIAN', 'PENGURANGAN_MANUAL')
        BEGIN
            IF @stok_lama < @nilai
            BEGIN
                ;THROW 51055, 'Stok saat ini tidak mencukupi untuk dikurangi sejumlah tersebut.', 1;
            END
            SET @selisih   = @nilai;
            SET @stok_baru = @stok_lama - @nilai;
        END
        ELSE IF @jenis = 'KOREKSI'
        BEGIN
            IF @stok_lama = @nilai
            BEGIN
                ;THROW 51056, 'Stok fisik hasil koreksi sama dengan stok saat ini.', 1;
            END
            SET @selisih   = ABS(@nilai - @stok_lama);
            SET @stok_baru = @nilai;
        END

        INSERT INTO dbo.mutasi_stok (
            id_item, jenis, jumlah, stok_sebelum, stok_sesudah,
            keterangan, id_pengguna, waktu
        )
        VALUES (
            @id_item, @jenis, @selisih, @stok_lama, @stok_baru,
            @ket_bersih, @id_pengguna, @now
        );

        UPDATE dbo.item_inventaris
        SET stok_saat_ini = @stok_baru,
            diubah_pada   = @now
        WHERE id_item = @id_item;

        INSERT INTO dbo.log_aktivitas (id_pengguna, aksi, entitas, id_entitas, data_lama, data_baru, alamat_ip, waktu)
        VALUES (
            @id_pengguna,
            CONCAT(N'STOK_', @jenis),
            N'ItemInventaris',
            CAST(@id_item AS NVARCHAR(50)),
            CONCAT(N'{"stok_saat_ini":', CAST(@stok_lama AS NVARCHAR(30)), N'}'),
            CONCAT(
                N'{"stok_saat_ini":', CAST(@stok_baru AS NVARCHAR(30)),
                N',"jenis":"', @jenis,
                N'","jumlah":', CAST(@selisih AS NVARCHAR(30)),
                N',"keterangan":"', STRING_ESCAPE(@ket_bersih, 'json'), N'"}'
            ),
            @alamat_ip,
            @now
        );

        COMMIT TRAN;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK TRAN;
        ;THROW;
    END CATCH
END;
GO

-- 8.5 Akses Audit Log Khusus Owner (DENY SELECT langsung untuk efdi_app_user)
IF DATABASE_PRINCIPAL_ID(N'efdi_app_user') IS NOT NULL
    DENY SELECT ON dbo.log_aktivitas TO [efdi_app_user];
GO

CREATE OR ALTER PROCEDURE dbo.sp_lihat_audit_log
    @id_pemanggil  INT,
    @alamat_ip     NVARCHAR(45),
    @aksi          NVARCHAR(50) = NULL,
    @entitas       NVARCHAR(50) = NULL,
    @dari          DATETIME2(0) = NULL,
    @sampai        DATETIME2(0) = NULL,
    @max_baris     INT          = 200
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @role NVARCHAR(20);
    SELECT @role = role
    FROM dbo.pengguna
    WHERE id_pengguna = @id_pemanggil AND aktif = 1;

    IF @role IS NULL OR @role <> 'Owner'
    BEGIN
        INSERT INTO dbo.log_aktivitas (id_pengguna, aksi, entitas, id_entitas, data_lama, data_baru, alamat_ip)
        VALUES (@id_pemanggil, N'AKSES_AUDIT_DITOLAK', N'LogAktivitas', NULL, NULL, NULL, @alamat_ip);

        ;THROW 51020, 'Hanya Super Admin (Owner) yang dapat melihat audit log (ERR-AUTH-AUDIT).', 1;
    END

    SELECT TOP (@max_baris)
        l.id_log,
        l.waktu,
        l.id_pengguna,
        p.nama_lengkap AS nama_pengguna,
        p.role         AS role_pengguna,
        l.aksi,
        l.entitas,
        l.id_entitas,
        l.data_lama,
        l.data_baru,
        l.alamat_ip
    FROM dbo.log_aktivitas l
    LEFT JOIN dbo.pengguna p ON p.id_pengguna = l.id_pengguna
    WHERE (@aksi    IS NULL OR l.aksi    = @aksi)
      AND (@entitas IS NULL OR l.entitas = @entitas)
      AND (@dari    IS NULL OR l.waktu  >= @dari)
      AND (@sampai  IS NULL OR l.waktu  <  @sampai)
    ORDER BY l.waktu DESC, l.id_log DESC;
END;
GO

IF DATABASE_PRINCIPAL_ID(N'efdi_app_user') IS NOT NULL
    GRANT EXECUTE ON dbo.sp_lihat_audit_log TO [efdi_app_user];
GO

PRINT 'EfdiKitchenDB 02-schema.sql selesai dijalankan (19 tabel, view, fungsi, trigger, dan 5 SP siap).';
GO