/* =====================================================================
   MIGRASI AMAN DATABASE VPS -> SKEMA TERBARU (SKENARIO B)
   Tujuan : Memperbarui EfdiKitchenDB yang sudah berisi data asli di VPS
            ke skema terbaru TANPA menghapus data lama.
   Catatan DBeaver (Mac/Windows):
     - Jalankan dengan tombol "Execute SQL Script" (ikon kertas + play / Option+X),
       BUKAN "Execute SQL Statement" (Cmd+Enter).
     - Semua query yang menyentuh kolom/tabel baru dibungkus EXEC(...) agar
       SQL Server tidak error "Invalid column name" saat compile batch.
   ===================================================================== */

USE [EfdiKitchenDB];
GO
SET NOCOUNT ON;
SET XACT_ABORT ON;
GO

BEGIN TRY
    BEGIN TRANSACTION;

    /* -----------------------------------------------------------------
       1. TABEL CABANG & DATA AWAL 2 CABANG
       ----------------------------------------------------------------- */
    IF OBJECT_ID(N'dbo.cabang', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.cabang (
            id_cabang    INT IDENTITY(1,1) NOT NULL,
            kode_cabang  NVARCHAR(20)      NOT NULL,
            nama_cabang  NVARCHAR(100)     NOT NULL,
            kota         NVARCHAR(50)      NOT NULL CONSTRAINT DF_cabang_kota DEFAULT N'Solo',
            alamat       NVARCHAR(255)     NOT NULL,
            no_kontak    NVARCHAR(20)      NULL,
            aktif        BIT               NOT NULL CONSTRAINT DF_cabang_aktif DEFAULT 1,
            dibuat_pada  DATETIME2(0)      NOT NULL CONSTRAINT DF_cabang_dibuat DEFAULT SYSUTCDATETIME(),
            diubah_pada  DATETIME2(0)      NOT NULL CONSTRAINT DF_cabang_diubah DEFAULT SYSUTCDATETIME(),
            CONSTRAINT PK_cabang PRIMARY KEY CLUSTERED (id_cabang),
            CONSTRAINT UQ_cabang_kode UNIQUE (kode_cabang),
            CONSTRAINT UQ_cabang_nama UNIQUE (nama_cabang),
            CONSTRAINT CK_cabang_nama CHECK (LEN(LTRIM(RTRIM(nama_cabang))) >= 3)
        );
    END;

    EXEC(N'
        IF NOT EXISTS (SELECT 1 FROM dbo.cabang WHERE id_cabang = 1)
        BEGIN
            SET IDENTITY_INSERT dbo.cabang ON;
            INSERT INTO dbo.cabang (id_cabang, kode_cabang, nama_cabang, kota, alamat, no_kontak, aktif)
            VALUES (1, N''EFD-PST'', N''Efdi Kitchen Pusat'', N''Solo'', N''Jl. Slamet Riyadi No. 100, Solo'', N''081200000001'', 1);
            SET IDENTITY_INSERT dbo.cabang OFF;
        END;

        IF NOT EXISTS (SELECT 1 FROM dbo.cabang WHERE id_cabang = 2)
        BEGIN
            SET IDENTITY_INSERT dbo.cabang ON;
            INSERT INTO dbo.cabang (id_cabang, kode_cabang, nama_cabang, kota, alamat, no_kontak, aktif)
            VALUES (2, N''EFD-CB1'', N''Efdi Kitchen Cabang 1'', N''Solo'', N''Jl. Adi Sucipto No. 45, Solo'', N''081200000002'', 1);
            SET IDENTITY_INSERT dbo.cabang OFF;
        END;
    ');

    /* -----------------------------------------------------------------
       2. UPDATE TABEL PENGGUNA (id_cabang & role Pegawai)
       ----------------------------------------------------------------- */
    IF COL_LENGTH(N'dbo.pengguna', N'id_cabang') IS NULL
    BEGIN
        ALTER TABLE dbo.pengguna ADD id_cabang INT NULL;
    END;

    EXEC(N'
        UPDATE dbo.pengguna
        SET id_cabang = 1
        WHERE role IN (N''Admin'', N''Pegawai'') AND id_cabang IS NULL;

        UPDATE dbo.pengguna
        SET id_cabang = NULL
        WHERE role IN (N''Owner'', N''Customer'') AND id_cabang IS NOT NULL;

        IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N''CK_pengguna_role'' AND parent_object_id = OBJECT_ID(N''dbo.pengguna''))
            ALTER TABLE dbo.pengguna DROP CONSTRAINT CK_pengguna_role;
        ALTER TABLE dbo.pengguna ADD CONSTRAINT CK_pengguna_role
            CHECK (role IN (N''Owner'', N''Admin'', N''Pegawai'', N''Customer''));

        IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N''CK_pengguna_role_cabang'' AND parent_object_id = OBJECT_ID(N''dbo.pengguna''))
            ALTER TABLE dbo.pengguna DROP CONSTRAINT CK_pengguna_role_cabang;
        ALTER TABLE dbo.pengguna ADD CONSTRAINT CK_pengguna_role_cabang CHECK (
            (role IN (N''Admin'', N''Pegawai'') AND id_cabang IS NOT NULL)
            OR (role IN (N''Owner'', N''Customer'') AND id_cabang IS NULL)
        );

        IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N''FK_pengguna_cabang'')
            ALTER TABLE dbo.pengguna ADD CONSTRAINT FK_pengguna_cabang
                FOREIGN KEY (id_cabang) REFERENCES dbo.cabang(id_cabang) ON DELETE NO ACTION;
    ');

    /* -----------------------------------------------------------------
       3. SUBTYPE PEGAWAI, CUSTOMER, & TABEL PENGGAJIAN
       ----------------------------------------------------------------- */
    IF OBJECT_ID(N'dbo.pegawai', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.pegawai (
            id_pengguna    INT            NOT NULL,
            kode_pegawai   NVARCHAR(20)   NOT NULL,
            jabatan        NVARCHAR(50)   NOT NULL,
            gaji_pokok     DECIMAL(14,2)  NOT NULL CONSTRAINT DF_pegawai_gaji DEFAULT 0,
            tanggal_masuk  DATE           NOT NULL CONSTRAINT DF_pegawai_tgl_masuk DEFAULT CAST(SYSUTCDATETIME() AS DATE),
            no_rekening    NVARCHAR(50)   NULL,
            dibuat_pada    DATETIME2(0)   NOT NULL CONSTRAINT DF_pegawai_dibuat DEFAULT SYSUTCDATETIME(),
            diubah_pada    DATETIME2(0)   NOT NULL CONSTRAINT DF_pegawai_diubah DEFAULT SYSUTCDATETIME(),
            CONSTRAINT PK_pegawai PRIMARY KEY CLUSTERED (id_pengguna),
            CONSTRAINT UQ_pegawai_kode UNIQUE (kode_pegawai),
            CONSTRAINT CK_pegawai_gaji CHECK (gaji_pokok >= 0),
            CONSTRAINT FK_pegawai_pengguna FOREIGN KEY (id_pengguna) REFERENCES dbo.pengguna(id_pengguna) ON DELETE NO ACTION
        );
    END;

    EXEC(N'
        INSERT INTO dbo.pegawai (id_pengguna, kode_pegawai, jabatan, gaji_pokok)
        SELECT
            u.id_pengguna,
            N''PGW-'' + RIGHT(N''0000'' + CAST(u.id_pengguna AS NVARCHAR(10)), 4),
            CASE WHEN u.role = N''Owner'' THEN N''Owner''
                 WHEN u.role = N''Admin'' THEN N''Admin''
                 ELSE N''Koki'' END,
            CASE WHEN u.role = N''Owner'' THEN 0.00
                 WHEN u.role = N''Admin'' THEN 4500000.00
                 ELSE 3800000.00 END
        FROM dbo.pengguna u
        WHERE u.role IN (N''Owner'', N''Admin'', N''Pegawai'')
          AND NOT EXISTS (SELECT 1 FROM dbo.pegawai p WHERE p.id_pengguna = u.id_pengguna);
    ');

    IF OBJECT_ID(N'dbo.customer', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.customer (
            id_pengguna       INT           NOT NULL,
            alamat            NVARCHAR(255) NULL,
            catatan_pelanggan NVARCHAR(255) NULL,
            dibuat_pada       DATETIME2(0)  NOT NULL CONSTRAINT DF_customer_dibuat DEFAULT SYSUTCDATETIME(),
            diubah_pada       DATETIME2(0)  NOT NULL CONSTRAINT DF_customer_diubah DEFAULT SYSUTCDATETIME(),
            CONSTRAINT PK_customer PRIMARY KEY CLUSTERED (id_pengguna),
            CONSTRAINT FK_customer_pengguna FOREIGN KEY (id_pengguna) REFERENCES dbo.pengguna(id_pengguna) ON DELETE NO ACTION
        );
    END;

    EXEC(N'
        INSERT INTO dbo.customer (id_pengguna)
        SELECT u.id_pengguna
        FROM dbo.pengguna u
        WHERE u.role = N''Customer''
          AND NOT EXISTS (SELECT 1 FROM dbo.customer c WHERE c.id_pengguna = u.id_pengguna);
    ');

    IF OBJECT_ID(N'dbo.penggajian', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.penggajian (
            id_penggajian  INT IDENTITY(1,1) NOT NULL,
            nomor_slip     NVARCHAR(25)      NOT NULL,
            id_pegawai     INT               NOT NULL,
            id_cabang      INT               NULL,
            periode        CHAR(7)           NOT NULL,
            gaji_pokok     DECIMAL(14,2)     NOT NULL,
            tunjangan      DECIMAL(14,2)     NOT NULL CONSTRAINT DF_penggajian_tunjangan DEFAULT 0,
            potongan       DECIMAL(14,2)     NOT NULL CONSTRAINT DF_penggajian_potongan  DEFAULT 0,
            total_gaji     DECIMAL(14,2)     NOT NULL,
            metode_bayar   NVARCHAR(15)      NOT NULL CONSTRAINT DF_penggajian_metode    DEFAULT N'TRANSFER',
            status         NVARCHAR(20)      NOT NULL CONSTRAINT DF_penggajian_status    DEFAULT N'BELUM_DIBAYAR',
            catatan        NVARCHAR(255)     NULL,
            dicatat_oleh   INT               NOT NULL,
            dibayar_pada   DATETIME2(0)      NULL,
            dibuat_pada    DATETIME2(0)      NOT NULL CONSTRAINT DF_penggajian_dibuat DEFAULT SYSUTCDATETIME(),
            diubah_pada    DATETIME2(0)      NOT NULL CONSTRAINT DF_penggajian_diubah DEFAULT SYSUTCDATETIME(),
            CONSTRAINT PK_penggajian PRIMARY KEY CLUSTERED (id_penggajian),
            CONSTRAINT UQ_penggajian_nomor UNIQUE (nomor_slip),
            CONSTRAINT UQ_penggajian_pegawai_periode UNIQUE (id_pegawai, periode),
            CONSTRAINT CK_penggajian_periode CHECK (periode LIKE '[0-9][0-9][0-9][0-9]-[0-1][0-9]'),
            CONSTRAINT CK_penggajian_nilai CHECK (gaji_pokok >= 0 AND tunjangan >= 0 AND potongan >= 0 AND total_gaji >= 0),
            CONSTRAINT CK_penggajian_metode CHECK (metode_bayar IN (N'TRANSFER', N'TUNAI')),
            CONSTRAINT CK_penggajian_status CHECK (status IN (N'BELUM_DIBAYAR', N'DIBAYAR')),
            CONSTRAINT FK_penggajian_pegawai  FOREIGN KEY (id_pegawai)   REFERENCES dbo.pegawai(id_pengguna)  ON DELETE NO ACTION,
            CONSTRAINT FK_penggajian_cabang   FOREIGN KEY (id_cabang)    REFERENCES dbo.cabang(id_cabang)     ON DELETE NO ACTION,
            CONSTRAINT FK_penggajian_pencatat FOREIGN KEY (dicatat_oleh) REFERENCES dbo.pengguna(id_pengguna) ON DELETE NO ACTION
        );
    END;

    /* -----------------------------------------------------------------
       4. ITEM INVENTARIS (TIPE ALAT) & STOK CABANG
       ----------------------------------------------------------------- */
    IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_item_tipe' AND parent_object_id = OBJECT_ID(N'dbo.item_inventaris'))
        ALTER TABLE dbo.item_inventaris DROP CONSTRAINT CK_item_tipe;
    ALTER TABLE dbo.item_inventaris ADD CONSTRAINT CK_item_tipe
        CHECK (tipe IN (N'BAHAN_BAKU', N'KEMASAN', N'ALAT'));

    IF OBJECT_ID(N'dbo.stok_cabang', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.stok_cabang (
            id_cabang      INT           NOT NULL,
            id_item        INT           NOT NULL,
            stok_saat_ini  DECIMAL(12,3) NOT NULL CONSTRAINT DF_stok_cabang_stok DEFAULT 0,
            batas_minimum  DECIMAL(12,3) NULL,
            diubah_pada    DATETIME2(0)  NOT NULL CONSTRAINT DF_stok_cabang_diubah DEFAULT SYSUTCDATETIME(),
            CONSTRAINT PK_stok_cabang PRIMARY KEY CLUSTERED (id_cabang, id_item),
            CONSTRAINT FK_stok_cabang_cabang FOREIGN KEY (id_cabang) REFERENCES dbo.cabang(id_cabang) ON DELETE NO ACTION,
            CONSTRAINT FK_stok_cabang_item   FOREIGN KEY (id_item)   REFERENCES dbo.item_inventaris(id_item) ON DELETE NO ACTION,
            CONSTRAINT CK_stok_cabang_nilai  CHECK (stok_saat_ini >= 0 AND (batas_minimum IS NULL OR batas_minimum >= 0))
        );
    END;

    EXEC(N'
        INSERT INTO dbo.stok_cabang (id_cabang, id_item, stok_saat_ini, batas_minimum, diubah_pada)
        SELECT 1, i.id_item, i.stok_saat_ini, i.batas_minimum, i.diubah_pada
        FROM dbo.item_inventaris i
        WHERE NOT EXISTS (SELECT 1 FROM dbo.stok_cabang sc WHERE sc.id_cabang = 1 AND sc.id_item = i.id_item);

        INSERT INTO dbo.stok_cabang (id_cabang, id_item, stok_saat_ini, batas_minimum)
        SELECT 2, i.id_item, 0, i.batas_minimum
        FROM dbo.item_inventaris i
        WHERE NOT EXISTS (SELECT 1 FROM dbo.stok_cabang sc WHERE sc.id_cabang = 2 AND sc.id_item = i.id_item);
    ');

    /* -----------------------------------------------------------------
       5. SUPPLIER & PEMBELIAN SUPPLIER
       ----------------------------------------------------------------- */
    IF OBJECT_ID(N'dbo.supplier', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.supplier (
            id_supplier   INT IDENTITY(1,1) NOT NULL,
            kode_supplier NVARCHAR(20)      NOT NULL,
            nama_supplier NVARCHAR(100)     NOT NULL,
            nama_kontak   NVARCHAR(100)     NULL,
            no_kontak     NVARCHAR(20)      NULL,
            alamat        NVARCHAR(255)     NULL,
            catatan       NVARCHAR(255)     NULL,
            aktif         BIT               NOT NULL CONSTRAINT DF_supplier_aktif DEFAULT 1,
            dibuat_pada   DATETIME2(0)      NOT NULL CONSTRAINT DF_supplier_dibuat DEFAULT SYSUTCDATETIME(),
            diubah_pada   DATETIME2(0)      NOT NULL CONSTRAINT DF_supplier_diubah DEFAULT SYSUTCDATETIME(),
            CONSTRAINT PK_supplier PRIMARY KEY CLUSTERED (id_supplier),
            CONSTRAINT UQ_supplier_kode UNIQUE (kode_supplier),
            CONSTRAINT UQ_supplier_nama UNIQUE (nama_supplier),
            CONSTRAINT CK_supplier_nama CHECK (LEN(LTRIM(RTRIM(nama_supplier))) >= 2)
        );
    END;

    IF OBJECT_ID(N'dbo.pembelian_supplier', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.pembelian_supplier (
            id_pembelian     INT IDENTITY(1,1) NOT NULL,
            nomor_pembelian  NVARCHAR(25)      NOT NULL,
            id_cabang        INT               NOT NULL,
            id_supplier      INT               NOT NULL,
            tanggal_beli     DATE              NOT NULL,
            total_biaya      DECIMAL(14,2)     NOT NULL,
            catatan          NVARCHAR(255)     NULL,
            dicatat_oleh     INT               NOT NULL,
            dibuat_pada      DATETIME2(0)      NOT NULL CONSTRAINT DF_pembelian_dibuat DEFAULT SYSUTCDATETIME(),
            CONSTRAINT PK_pembelian_supplier PRIMARY KEY CLUSTERED (id_pembelian),
            CONSTRAINT UQ_pembelian_nomor UNIQUE (nomor_pembelian),
            CONSTRAINT CK_pembelian_total CHECK (total_biaya >= 0),
            CONSTRAINT FK_pembelian_cabang   FOREIGN KEY (id_cabang)    REFERENCES dbo.cabang(id_cabang)     ON DELETE NO ACTION,
            CONSTRAINT FK_pembelian_supplier FOREIGN KEY (id_supplier)  REFERENCES dbo.supplier(id_supplier) ON DELETE NO ACTION,
            CONSTRAINT FK_pembelian_pengguna FOREIGN KEY (dicatat_oleh) REFERENCES dbo.pengguna(id_pengguna) ON DELETE NO ACTION
        );
    END;

    IF OBJECT_ID(N'dbo.detail_pembelian_supplier', N'U') IS NULL
    BEGIN
        CREATE TABLE dbo.detail_pembelian_supplier (
            id_detail_beli  INT IDENTITY(1,1) NOT NULL,
            id_pembelian    INT               NOT NULL,
            id_item         INT               NOT NULL,
            jumlah          DECIMAL(12,3)     NOT NULL,
            harga_satuan    DECIMAL(12,2)     NOT NULL,
            subtotal        DECIMAL(14,2)     NOT NULL,
            CONSTRAINT PK_detail_pembelian_supplier PRIMARY KEY CLUSTERED (id_detail_beli),
            CONSTRAINT UQ_detail_beli_item UNIQUE (id_pembelian, id_item),
            CONSTRAINT CK_detail_beli_jumlah CHECK (jumlah > 0),
            CONSTRAINT CK_detail_beli_harga  CHECK (harga_satuan >= 0),
            CONSTRAINT CK_detail_beli_sub    CHECK (subtotal >= 0),
            CONSTRAINT FK_detail_beli_header FOREIGN KEY (id_pembelian) REFERENCES dbo.pembelian_supplier(id_pembelian) ON DELETE NO ACTION,
            CONSTRAINT FK_detail_beli_item   FOREIGN KEY (id_item)      REFERENCES dbo.item_inventaris(id_item)         ON DELETE NO ACTION
        );
    END;

    /* -----------------------------------------------------------------
       6. UPDATE TABEL PESANAN & RIWAYAT STATUS (CABANG & DELIVERY)
       ----------------------------------------------------------------- */
    IF COL_LENGTH(N'dbo.pesanan', N'id_cabang') IS NULL
    BEGIN
        ALTER TABLE dbo.pesanan ADD id_cabang INT NULL;
        EXEC(N'UPDATE dbo.pesanan SET id_cabang = 1 WHERE id_cabang IS NULL;');
        ALTER TABLE dbo.pesanan ALTER COLUMN id_cabang INT NOT NULL;
    END;

    IF COL_LENGTH(N'dbo.pesanan', N'metode_pengambilan') IS NULL
    BEGIN
        ALTER TABLE dbo.pesanan ADD metode_pengambilan NVARCHAR(20) NOT NULL
            CONSTRAINT DF_pesanan_metode DEFAULT N'AMBIL_SENDIRI';
    END;

    IF COL_LENGTH(N'dbo.pesanan', N'alamat_pengiriman') IS NULL
    BEGIN
        ALTER TABLE dbo.pesanan ADD alamat_pengiriman NVARCHAR(255) NULL;
    END;

    EXEC(N'
        IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N''FK_pesanan_cabang'')
            ALTER TABLE dbo.pesanan ADD CONSTRAINT FK_pesanan_cabang
                FOREIGN KEY (id_cabang) REFERENCES dbo.cabang(id_cabang) ON DELETE NO ACTION;

        IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N''CK_pesanan_metode'' AND parent_object_id = OBJECT_ID(N''dbo.pesanan''))
            ALTER TABLE dbo.pesanan ADD CONSTRAINT CK_pesanan_metode
                CHECK (metode_pengambilan IN (N''AMBIL_SENDIRI'', N''DELIVERY''));

        IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N''CK_pesanan_delivery_alamat'' AND parent_object_id = OBJECT_ID(N''dbo.pesanan''))
            ALTER TABLE dbo.pesanan ADD CONSTRAINT CK_pesanan_delivery_alamat CHECK (
                (metode_pengambilan = N''AMBIL_SENDIRI'' AND alamat_pengiriman IS NULL)
                OR (metode_pengambilan = N''DELIVERY'' AND alamat_pengiriman IS NOT NULL AND LEN(LTRIM(RTRIM(alamat_pengiriman))) >= 5)
            );

        IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N''CK_pesanan_status'' AND parent_object_id = OBJECT_ID(N''dbo.pesanan''))
            ALTER TABLE dbo.pesanan DROP CONSTRAINT CK_pesanan_status;
        ALTER TABLE dbo.pesanan ADD CONSTRAINT CK_pesanan_status CHECK (status_pesanan IN
            (N''MENUNGGU_DP'', N''PESANAN_BARU'', N''MULAI_DIMASAK'', N''SEDANG_DIPACKING'', N''SIAP_DIAMBIL'', N''SEDANG_DIKIRIM'', N''SELESAI'', N''DIBATALKAN''));

        IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N''CK_riwayat_status'' AND parent_object_id = OBJECT_ID(N''dbo.riwayat_status_pesanan''))
            ALTER TABLE dbo.riwayat_status_pesanan DROP CONSTRAINT CK_riwayat_status;
        ALTER TABLE dbo.riwayat_status_pesanan ADD CONSTRAINT CK_riwayat_status CHECK (status IN
            (N''MENUNGGU_DP'', N''PESANAN_BARU'', N''MULAI_DIMASAK'', N''SEDANG_DIPACKING'', N''SIAP_DIAMBIL'', N''SEDANG_DIKIRIM'', N''SELESAI'', N''DIBATALKAN''));
    ');

    /* -----------------------------------------------------------------
       7. UPDATE TABEL MUTASI_STOK (id_cabang & id_pembelian)
       ----------------------------------------------------------------- */
    IF COL_LENGTH(N'dbo.mutasi_stok', N'id_cabang') IS NULL
    BEGIN
        ALTER TABLE dbo.mutasi_stok ADD id_cabang INT NULL;
        EXEC(N'UPDATE dbo.mutasi_stok SET id_cabang = 1 WHERE id_cabang IS NULL;');
        ALTER TABLE dbo.mutasi_stok ALTER COLUMN id_cabang INT NOT NULL;
    END;

    IF COL_LENGTH(N'dbo.mutasi_stok', N'id_pembelian') IS NULL
    BEGIN
        ALTER TABLE dbo.mutasi_stok ADD id_pembelian INT NULL;
    END;

    EXEC(N'
        IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N''FK_mutasi_cabang'')
            ALTER TABLE dbo.mutasi_stok ADD CONSTRAINT FK_mutasi_cabang
                FOREIGN KEY (id_cabang) REFERENCES dbo.cabang(id_cabang) ON DELETE NO ACTION;

        IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N''FK_mutasi_pembelian'')
            ALTER TABLE dbo.mutasi_stok ADD CONSTRAINT FK_mutasi_pembelian
                FOREIGN KEY (id_pembelian) REFERENCES dbo.pembelian_supplier(id_pembelian) ON DELETE NO ACTION;
    ');

    /* -----------------------------------------------------------------
       8. UPDATE PENGATURAN_PEMESANAN & JADWAL_OPERASIONAL PER CABANG
       ----------------------------------------------------------------- */
    IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_pengaturan_singleton' AND parent_object_id = OBJECT_ID(N'dbo.pengaturan_pemesanan'))
        ALTER TABLE dbo.pengaturan_pemesanan DROP CONSTRAINT CK_pengaturan_singleton;

    IF EXISTS (
        SELECT 1 FROM sys.columns c
        JOIN sys.types t ON t.user_type_id = c.user_type_id
        WHERE c.object_id = OBJECT_ID(N'dbo.pengaturan_pemesanan') AND c.name = N'id' AND t.name = N'tinyint'
    )
    BEGIN
        IF EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N'FK_jadwal_pengaturan')
            ALTER TABLE dbo.jadwal_operasional DROP CONSTRAINT FK_jadwal_pengaturan;
        IF EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = N'PK_jadwal_operasional')
            ALTER TABLE dbo.jadwal_operasional DROP CONSTRAINT PK_jadwal_operasional;
        IF EXISTS (SELECT 1 FROM sys.default_constraints WHERE name = N'DF_jadwal_pengaturan')
            ALTER TABLE dbo.jadwal_operasional DROP CONSTRAINT DF_jadwal_pengaturan;
        IF EXISTS (SELECT 1 FROM sys.key_constraints WHERE name = N'PK_pengaturan_pemesanan')
            ALTER TABLE dbo.pengaturan_pemesanan DROP CONSTRAINT PK_pengaturan_pemesanan;
        IF EXISTS (SELECT 1 FROM sys.default_constraints WHERE name = N'DF_pengaturan_id')
            ALTER TABLE dbo.pengaturan_pemesanan DROP CONSTRAINT DF_pengaturan_id;

        ALTER TABLE dbo.pengaturan_pemesanan ALTER COLUMN id INT NOT NULL;
        ALTER TABLE dbo.pengaturan_pemesanan ADD CONSTRAINT DF_pengaturan_id DEFAULT 1 FOR id;
        ALTER TABLE dbo.pengaturan_pemesanan ADD CONSTRAINT PK_pengaturan_pemesanan PRIMARY KEY CLUSTERED (id);

        ALTER TABLE dbo.jadwal_operasional ALTER COLUMN id_pengaturan INT NOT NULL;
        ALTER TABLE dbo.jadwal_operasional ADD CONSTRAINT DF_jadwal_pengaturan DEFAULT 1 FOR id_pengaturan;
        ALTER TABLE dbo.jadwal_operasional ADD CONSTRAINT PK_jadwal_operasional PRIMARY KEY CLUSTERED (id_pengaturan, hari);
        ALTER TABLE dbo.jadwal_operasional ADD CONSTRAINT FK_jadwal_pengaturan FOREIGN KEY (id_pengaturan)
            REFERENCES dbo.pengaturan_pemesanan(id) ON DELETE NO ACTION;
    END;

    EXEC(N'
        IF NOT EXISTS (SELECT 1 FROM sys.foreign_keys WHERE name = N''FK_pengaturan_cabang'')
            ALTER TABLE dbo.pengaturan_pemesanan ADD CONSTRAINT FK_pengaturan_cabang
                FOREIGN KEY (id) REFERENCES dbo.cabang(id_cabang) ON DELETE NO ACTION;

        IF NOT EXISTS (SELECT 1 FROM dbo.pengaturan_pemesanan WHERE id = 2)
        BEGIN
            DECLARE @AdminDefault INT = (SELECT TOP 1 id_pengguna FROM dbo.pengguna WHERE role IN (N''Owner'', N''Admin'') ORDER BY id_pengguna);
            INSERT INTO dbo.pengaturan_pemesanan (id, mode, persen_dp, diubah_oleh)
            SELECT 2, mode, persen_dp, COALESCE(@AdminDefault, diubah_oleh)
            FROM dbo.pengaturan_pemesanan WHERE id = 1;
        END;

        INSERT INTO dbo.jadwal_operasional (hari, id_pengaturan, aktif, jam_buka, jam_tutup)
        SELECT j.hari, 2, j.aktif, j.jam_buka, j.jam_tutup
        FROM dbo.jadwal_operasional j
        WHERE j.id_pengaturan = 1
          AND NOT EXISTS (SELECT 1 FROM dbo.jadwal_operasional j2 WHERE j2.id_pengaturan = 2 AND j2.hari = j.hari);
    ');

    COMMIT TRANSACTION;
    PRINT N'MIGRASI VPS BERHASIL (COMMIT). Lanjutkan dengan menjalankan db/(02)-schema.sql untuk memperbarui View, Trigger, & Stored Procedure.';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO
