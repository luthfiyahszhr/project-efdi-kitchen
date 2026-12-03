import swaggerJsdoc from 'swagger-jsdoc';
import { z } from 'zod';
import * as validators from '../validators/tsd.validator';
import { loginSchema, registerSchema } from '../validators/auth.validator';

const sessionSecurity = [{ sessionCookie: [], csrfToken: [] }];
const envelope = { $ref: '#/components/schemas/ApiEnvelope' };

function operation(
  tag: string,
  summary: string,
  example: Record<string, unknown> = {},
  status = 200,
  contentType = 'application/json',
  pathParam?: string,
) {
  const isMultipart = contentType === 'multipart/form-data';
  return {
    tags: [tag],
    summary,
    security: sessionSecurity,
    ...(pathParam ? {
      parameters: [{
        in: 'path',
        name: pathParam,
        required: true,
        schema: { type: 'integer', minimum: 1 },
      }],
    } : {}),
    requestBody: {
      required: true,
      content: {
        [contentType]: {
          schema: isMultipart
            ? {
              type: 'object',
              properties: {
                data: { type: 'string', description: 'JSON string untuk metadata request.' },
                foto: { type: 'string', format: 'binary' },
                jenis: { type: 'string', enum: ['DP', 'PELUNASAN'] },
                metode: { type: 'string', enum: ['QRIS', 'TRANSFER'] },
                nominal: { type: 'string' },
                file_bukti: { type: 'string', format: 'binary' },
              },
              required: example.data === undefined
                ? ['jenis', 'metode', 'nominal', 'file_bukti']
                : ['data'],
            }
            : { type: 'object', additionalProperties: true },
          example,
        },
      },
    },
    responses: {
      [status]: {
        description: 'Berhasil.',
        content: { 'application/json': { schema: envelope } },
      },
      401: { description: 'Sesi tidak valid atau kedaluwarsa.', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } },
      403: { description: 'Akses atau status operasional ditolak.', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } },
      404: { description: 'Data tidak ditemukan.', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } },
      409: { description: 'Konflik status/data.', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } },
      422: { description: 'Validasi request gagal.', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } },
      429: { description: 'Rate limit terlampaui.', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } },
      500: { description: 'Kesalahan penyimpanan atau dokumen.', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } },
      503: { description: 'Layanan sementara tidak tersedia.', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorEnvelope' } } } },
    },
  };
}

const options: swaggerJsdoc.OAS3Options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'EFDI Kitchen API',
      description: 'Kontrak API Efdi Kitchen sesuai TSD v2.0 Final. Endpoint bisnis memakai POST, PUT, PATCH, DELETE, dan GET katalog dan sesi cookie dengan perlindungan CSRF.',
      version: '2.0.0',
    },
    servers: [{ url: '/', description: 'Server EFDI Kitchen' }],
    tags: [
      { name: 'Sesi', description: 'Bootstrap sesi dan token CSRF.' },
      { name: 'Katalog' },
      { name: 'Operasional' },
      { name: 'Pesanan' },
      { name: 'Auth' },
      { name: 'Admin - Produk' },
      { name: 'Admin - Pembayaran' },
      { name: 'Admin - Pesanan' },
      { name: 'Admin - Inventaris' },
      { name: 'Admin - Operasional' },
      { name: 'Admin - Laporan' },
      { name: 'Admin - Customer' },
      { name: 'Admin - Add-On' },
      { name: 'Admin - Audit' },
    ],
    components: {
      securitySchemes: {
        sessionCookie: {
          type: 'apiKey',
          in: 'cookie',
          name: 'efdi_session',
          description: 'Ambil cookie sesi dan token CSRF dari GET /csrf.',
        },
        csrfToken: {
          type: 'apiKey',
          in: 'header',
          name: 'X-CSRF-Token',
        },
      },
      schemas: {
        ApiEnvelope: {
          type: 'object',
          required: ['success', 'data', 'error'],
          properties: {
            success: { type: 'boolean', example: true },
            data: { nullable: true, description: 'Data hasil operasi.' },
            error: { nullable: true, description: 'Detail error, termasuk code, message, dan fields.' },
          },
        },
        ErrorEnvelope: {
          type: 'object',
          properties: {
            success: { type: 'boolean', example: false },
            data: { nullable: true, example: null },
            error: {
              type: 'object',
              properties: {
                code: { type: 'string', example: 'ERR-VAL-06' },
                message: { type: 'string', example: 'Periksa kembali data yang Anda isi' },
                fields: { type: 'object', additionalProperties: { type: 'string' } },
              },
            },
          },
        },
      },
    },
    paths: {
      '/csrf': {
        get: {
          tags: ['Sesi'],
          summary: 'Buat sesi anonim dan ambil token CSRF',
          security: [],
          responses: {
            200: {
              description: 'Cookie efdi_session dan token CSRF diterbitkan.',
              headers: { 'X-CSRF-Token': { schema: { type: 'string' } } },
            },
            503: { description: 'Penyimpanan sesi tidak tersedia.' },
          },
        },
      },
      '/health': {
        get: {
          tags: ['Sesi'],
          summary: 'Periksa koneksi backend dan basis data',
          security: [],
          responses: { 200: { description: 'Backend dan SQL Server terhubung.' } },
        },
      },
      '/media/produk/{id_produk}': {
        get: {
          tags: ['Katalog'],
          summary: 'Ambil foto produk aktif',
          security: [],
          parameters: [{
            in: 'path',
            name: 'id_produk',
            required: true,
            schema: { type: 'integer', minimum: 1 },
          }],
          responses: { 200: { description: 'Konten gambar produk.' }, 404: { description: 'Produk tidak ditemukan.' } },
        },
      },
      '/api/katalog/cari': {
        post: operation('Katalog', 'Cari katalog produk', {
          kata_kunci: 'Nasi',
          harga_min: '0',
          harga_max: '50000',
        }),
      },
      '/api/katalog/{id_produk}/detail': {
        post: operation('Katalog', 'Lihat detail produk', {}, 200, 'application/json', 'id_produk'),
      },
      '/api/operasional/status': {
        post: operation('Operasional', 'Lihat status operasional'),
      },
      '/api/pesanan': {
        post: operation('Pesanan', 'Buat pesanan', {
          nama_pelanggan: 'Sari',
          no_kontak: '081234567890',
          detail: [{ id_produk: 1, jumlah_porsi: 10, opsi_addon_ids: [1] }],
          tanggal_acara: '2026-11-25',
          waktu_acara: '10:00',
          kanal: 'ONLINE',
        }, 201),
      },
      '/api/pesanan/{id_pesanan}/pembayaran': {
        post: operation('Pesanan', 'Unggah bukti pembayaran', {
          jenis: 'DP',
          metode: 'TRANSFER',
          nominal: '125000.00',
        }, 201, 'multipart/form-data', 'id_pesanan'),
      },
      '/api/pesanan/status': {
        post: operation('Pesanan', 'Pantau status pesanan', {
          kode_pesanan: 'EFD-A7B9C2',
          no_kontak: '081234567890',
        }),
      },
      '/api/pesanan/nota/unduh': {
        post: operation('Pesanan', 'Unduh nota digital', {
          kode_pesanan: 'EFD-A7B9C2',
          no_kontak: '081234567890',
        }),
      },
      '/api/pesanan/{id_pesanan}/batal': {
        post: operation('Pesanan', 'Batalkan pesanan Customer', {}, 200, 'application/json', 'id_pesanan'),
      },
      '/api/auth/login': {
        post: operation('Auth', 'Login terpadu', { kredensial: 'sari@example.test', password: 'ContohSandi123' }),
      },
      '/api/auth/logout': {
        post: operation('Auth', 'Logout', {}),
      },
      '/api/auth/register': {
        post: operation('Auth', 'Registrasi Customer', {
          nama_lengkap: 'Sari',
          email: 'sari@example.test',
          password: 'ContohSandi123',
          konfirmasi_password: 'ContohSandi123',
          captcha_token: 'token-dari-google-recaptcha',
          asal: 'KATALOG',
        }, 201),
      },
      '/api/admin/produk': {
        post: operation('Admin - Produk', 'Buat produk dan komposisi', {
          data: JSON.stringify({
            nama_paket: 'Paket A',
            jenis_paket: 'Nasi Box',
            deskripsi: 'Nasi dan lauk',
            isi_paket: 'Nasi, ayam, sayur',
            harga_per_porsi: '25000.00',
            aktif: true,
            komposisi: [{ id_item: 1, jumlah_per_porsi: '0.150' }],
            grup_addon: [{ id_grup_addon: 1, urutan: 0 }],
          }),
        }, 201, 'multipart/form-data'),
      },
      '/api/admin/produk/{id_produk}': {
        put: operation('Admin - Produk', 'Perbarui seluruh data produk', {
          data: JSON.stringify({
            nama_paket: 'Paket A',
            jenis_paket: 'Nasi Box',
            deskripsi: 'Nasi dan lauk',
            isi_paket: 'Nasi, ayam, sayur',
            harga_per_porsi: '25000.00',
            aktif: true,
            komposisi: [{ id_item: 1, jumlah_per_porsi: '0.150' }],
            grup_addon: [{ id_grup_addon: 1, urutan: 0 }],
          }),
        }, 200, 'multipart/form-data', 'id_produk'),
      },
      '/api/admin/produk/{id_produk}/aktif': {
        patch: operation('Admin - Produk', 'Ubah status aktif produk', { aktif: false }, 200, 'application/json', 'id_produk'),
      },
      '/api/admin/pembayaran/cari': {
        post: operation('Admin - Pembayaran', 'Cari pembayaran', {
          status: 'MENUNGGU_VERIFIKASI',
          page: 1,
          page_size: 20,
        }),
      },
      '/api/admin/pembayaran/{id_pembayaran}/bukti': {
        post: operation('Admin - Pembayaran', 'Pratinjau bukti pembayaran', {}, 200, 'application/json', 'id_pembayaran'),
      },
      '/api/admin/pembayaran/{id_pembayaran}/verifikasi': {
        post: operation('Admin - Pembayaran', 'Verifikasi pembayaran', { keputusan: 'DITERIMA' }, 200, 'application/json', 'id_pembayaran'),
      },
      '/api/admin/pesanan/{id_pesanan}/pembayaran/tunai': {
        post: operation('Admin - Pembayaran', 'Catat pembayaran tunai', { jenis: 'DP', nominal: '125000.00' }, 201, 'application/json', 'id_pesanan'),
      },
      '/api/admin/pesanan/cari': {
        post: operation('Admin - Pesanan', 'Cari daftar pesanan', {
          tanggal_acara: '2026-11-25',
          page: 1,
          page_size: 20,
        }),
      },
      '/api/admin/pesanan/{id_pesanan}/status': {
        patch: operation('Admin - Pesanan', 'Ubah status pesanan', { status_baru: 'MULAI_DIMASAK' }, 200, 'application/json', 'id_pesanan'),
      },
      '/api/admin/kebutuhan/hitung': {
        post: operation('Admin - Inventaris', 'Hitung kebutuhan produksi', { tanggal: '2026-11-25' }),
      },
      '/api/admin/kebutuhan/input-stok': {
        post: operation('Admin - Inventaris', 'Buka input stok'),
      },
      '/api/admin/stok/cari': {
        post: operation('Admin - Inventaris', 'Cari stok inventaris', {
          page: 1,
          page_size: 20,
        }),
      },
      '/api/admin/item': {
        post: operation('Admin - Inventaris', 'Buat item inventaris', {
          nama_item: 'Beras',
          tipe: 'BAHAN_BAKU',
          satuan: 'kg',
          stok_awal: '1.000',
          batas_minimum: null,
        }, 201),
      },
      '/api/admin/stok/{id_item}/mutasi': {
        post: operation('Admin - Inventaris', 'Catat mutasi stok', {
          jenis_koreksi: 'TAMBAH',
          jumlah: '2.000',
          keterangan: 'Pembelian bahan',
        }, 200, 'application/json', 'id_item'),
      },
      '/api/admin/stok/{id_item}/batas-minimum': {
        patch: operation('Admin - Inventaris', 'Ubah batas minimum stok', { batas_minimum: null }, 200, 'application/json', 'id_item'),
      },
      '/api/admin/operasional': {
        put: operation('Admin - Operasional', 'Simpan jadwal operasional', {
          mode_pemesanan: 'OTOMATIS',
          persen_dp: 50,
          jadwal: [
            { hari: 'Senin', aktif: true, jam_buka: '08:00', jam_tutup: '17:00' },
            { hari: 'Selasa', aktif: true, jam_buka: '08:00', jam_tutup: '17:00' },
            { hari: 'Rabu', aktif: true, jam_buka: '08:00', jam_tutup: '17:00' },
            { hari: 'Kamis', aktif: true, jam_buka: '08:00', jam_tutup: '17:00' },
            { hari: 'Jumat', aktif: true, jam_buka: '08:00', jam_tutup: '17:00' },
            { hari: 'Sabtu', aktif: true, jam_buka: '08:00', jam_tutup: '17:00' },
            { hari: 'Minggu', aktif: false, jam_buka: null, jam_tutup: null },
          ],
        }),
      },
      '/api/admin/operasional/detail': {
        post: operation('Admin - Operasional', 'Baca jadwal operasional'),
      },
      '/api/admin/laporan/rekap': {
        post: operation('Admin - Laporan', 'Lihat rekap transaksi', { periode: 'HARIAN', tanggal: '2026-11-20' }),
      },
      '/api/admin/customer/cari': {
        post: operation('Admin - Customer', 'Cari akun Customer', {
          kata_kunci: 'Sari',
          page: 1,
          page_size: 20,
        }),
      },
      '/api/admin/customer/{id_pengguna}/reset-password': {
        post: operation('Admin - Customer', 'Reset password Customer', {
          email_customer: 'sari@example.test',
          konfirmasi: true,
        }, 200, 'application/json', 'id_pengguna'),
      },
    },
  },
  apis: [],
};

// Generate request contracts from the same validators used by routes.
const definition = options.definition as any;
const schemas = definition.components.schemas;
for (const [name, schema] of Object.entries({ ...validators, loginSchema, registerSchema })) {
  if (schema instanceof z.ZodType) {
    schemas[name] = z.toJSONSchema(schema, { target: 'openapi-3.0', io: 'input' });
  }
}

const addonGroupExample = { nama_grup: 'Pilihan Kemasan', min_pilih: 1, maks_pilih: 1, aktif: true };
const addonOptionExample = {
  id_grup_addon: 1, nama_opsi: 'Box', harga_tambahan: '1000.00',
  is_default: true, urutan: 0, aktif: true,
  komposisi: [{ id_item: 1, jumlah_per_porsi: '1.000' }],
};
Object.assign(definition.paths, {
  '/api/app/bootstrap': { post: operation('Sesi', 'Bootstrap pengguna, katalog add-on, snapshot pesanan dan persenDp') },
  '/api/auth/me': { post: operation('Auth', 'Profil pengguna berbasis email') },
  '/api/katalog/{id_produk}': {
    get: {
      tags: ['Katalog'], summary: 'Detail produk aktif beserta grupAddOn', security: [],
      parameters: [{ in: 'path', name: 'id_produk', required: true, schema: { type: 'integer', minimum: 1 } }],
      responses: { 200: { description: 'Produk beserta grupAddOn.', content: { 'application/json': { schema: envelope } } } },
    },
    post: operation('Katalog', 'Alias detail produk beserta grupAddOn', {}, 200, 'application/json', 'id_produk'),
  },
  '/api/admin/grup-addon/cari': { post: operation('Admin - Add-On', 'Daftar grup add-on dan opsi beserta resep', { kata_kunci: '', aktif: true }) },
  '/api/admin/grup-addon': { post: operation('Admin - Add-On', 'Tambah grup add-on', addonGroupExample, 201) },
  '/api/admin/grup-addon/{id_grup_addon}': { put: operation('Admin - Add-On', 'Ubah grup add-on; aktif=false untuk nonaktif', addonGroupExample, 200, 'application/json', 'id_grup_addon') },
  '/api/admin/opsi-addon/cari': { post: operation('Admin - Add-On', 'Daftar opsi add-on beserta resep', { id_grup_addon: 1 }) },
  '/api/admin/opsi-addon': { post: operation('Admin - Add-On', 'Tambah opsi dan resep dalam satu transaksi', addonOptionExample, 201) },
  '/api/admin/opsi-addon/{id_opsi}': { put: operation('Admin - Add-On', 'Ganti opsi beserta seluruh resep; aktif=false untuk nonaktif', addonOptionExample, 200, 'application/json', 'id_opsi') },
  '/api/admin/produk/{id_produk}/grup-addon': {
    post: operation('Admin - Add-On', 'Pasang grup atau ubah urutan', { id_grup_addon: 1, urutan: 0 }, 200, 'application/json', 'id_produk'),
    delete: operation('Admin - Add-On', 'Lepas grup dari produk', { id_grup_addon: 1 }, 200, 'application/json', 'id_produk'),
  },
  '/api/admin/pesanan/{id_pesanan}/detail': { post: operation('Admin - Pesanan', 'Detail pesanan termasuk snapshot addons dan DP', {}, 200, 'application/json', 'id_pesanan') },
  '/api/admin/item/{id_item}': {
    put: operation('Admin - Inventaris', 'Ubah item; satuan terkunci jika pernah digunakan', { nama_item: 'Beras', tipe: 'BAHAN_BAKU', satuan: 'kg', aktif: true }, 200, 'application/json', 'id_item'),
    delete: operation('Admin - Inventaris', 'Hapus item yang belum digunakan', {}, 200, 'application/json', 'id_item'),
  },
  '/api/admin/audit-log': { post: operation('Admin - Audit', 'Owner: baca audit melalui SP, waktu respons WIB', {
    aksi: null, entitas: null, dari: '2026-12-01', sampai: '2026-12-04', max_baris: 200,
  }) },
});

const contracts: Array<[string, string, string]> = [
  ['/api/auth/login', 'post', 'loginSchema'], ['/api/auth/register', 'post', 'registerSchema'],
  ['/api/auth/logout', 'post', 'emptyBodySchema'], ['/api/auth/me', 'post', 'emptyBodySchema'],
  ['/api/app/bootstrap', 'post', 'emptyBodySchema'], ['/api/katalog/cari', 'post', 'catalogSearchSchema'],
  ['/api/katalog/{id_produk}', 'post', 'emptyBodySchema'], ['/api/katalog/{id_produk}/detail', 'post', 'emptyBodySchema'],
  ['/api/operasional/status', 'post', 'emptyBodySchema'], ['/api/pesanan', 'post', 'createOrderSchema'],
  ['/api/pesanan/status', 'post', 'orderLookupSchema'], ['/api/pesanan/nota/unduh', 'post', 'orderLookupSchema'],
  ['/api/pesanan/{id_pesanan}/batal', 'post', 'cancelOrderSchema'],
  ['/api/admin/produk/{id_produk}/aktif', 'patch', 'activeProductSchema'],
  ['/api/admin/grup-addon/cari', 'post', 'addonGroupSearchSchema'], ['/api/admin/grup-addon', 'post', 'addonGroupFormSchema'],
  ['/api/admin/grup-addon/{id_grup_addon}', 'put', 'addonGroupFormSchema'],
  ['/api/admin/opsi-addon/cari', 'post', 'addonOptionSearchSchema'], ['/api/admin/opsi-addon', 'post', 'addonOptionFormSchema'],
  ['/api/admin/opsi-addon/{id_opsi}', 'put', 'addonOptionFormSchema'],
  ['/api/admin/produk/{id_produk}/grup-addon', 'post', 'productAddonAttachSchema'],
  ['/api/admin/produk/{id_produk}/grup-addon', 'delete', 'productAddonDetachSchema'],
  ['/api/admin/pesanan/{id_pesanan}/detail', 'post', 'emptyBodySchema'],
  ['/api/admin/item', 'post', 'inventoryCreateSchema'], ['/api/admin/item/{id_item}', 'put', 'inventoryUpdateSchema'],
  ['/api/admin/item/{id_item}', 'delete', 'emptyBodySchema'], ['/api/admin/audit-log', 'post', 'auditLogSearchSchema'],
  ['/api/admin/operasional', 'put', 'operationalSettingsSchema'], ['/api/admin/operasional/detail', 'post', 'emptyBodySchema'],
  ['/api/admin/pembayaran/cari', 'post', 'paymentSearchSchema'], ['/api/admin/pembayaran/{id_pembayaran}/bukti', 'post', 'emptyBodySchema'],
  ['/api/admin/pembayaran/{id_pembayaran}/verifikasi', 'post', 'paymentVerifySchema'],
  ['/api/admin/pesanan/{id_pesanan}/pembayaran/tunai', 'post', 'cashPaymentSchema'],
  ['/api/admin/pesanan/cari', 'post', 'orderSearchSchema'], ['/api/admin/pesanan/{id_pesanan}/status', 'patch', 'orderStatusSchema'],
  ['/api/admin/kebutuhan/hitung', 'post', 'needsSchema'], ['/api/admin/kebutuhan/input-stok', 'post', 'emptyBodySchema'],
  ['/api/admin/stok/cari', 'post', 'inventorySearchSchema'], ['/api/admin/stok/{id_item}/mutasi', 'post', 'inventoryMutationSchema'],
  ['/api/admin/stok/{id_item}/batas-minimum', 'patch', 'minimumStockSchema'],
  ['/api/admin/laporan/rekap', 'post', 'reportSchema'], ['/api/admin/customer/cari', 'post', 'customerSearchSchema'],
  ['/api/admin/customer/{id_pengguna}/reset-password', 'post', 'resetCustomerPasswordSchema'],
];
for (const [path, method, name] of contracts) {
  definition.paths[path][method].requestBody.content['application/json'].schema = { $ref: `#/components/schemas/${name}` };
}
for (const path of ['/api/admin/produk', '/api/admin/produk/{id_produk}']) {
  const op = definition.paths[path][path.endsWith('}') ? 'put' : 'post'];
  op.requestBody.content['multipart/form-data'].schema.properties.data.description =
    'JSON sesuai productFormSchema. grup_addon opsional: jika tidak dikirim, pemetaan eksisting dipertahankan; [] melepas semuanya.';
}
const uploadOp = definition.paths['/api/pesanan/{id_pesanan}/pembayaran'].post;
uploadOp.requestBody.content['multipart/form-data'].schema.properties = {
  ...schemas.paymentUploadSchema.properties, file_bukti: { type: 'string', format: 'binary' },
};

schemas.OrderAddonSnapshot = {
  type: 'object', required: ['id_opsi', 'nama_opsi', 'harga_tambahan'],
  properties: { id_opsi: { type: 'integer' }, nama_opsi: { type: 'string' }, harga_tambahan: { type: 'string', example: '1000.00' } },
};
schemas.MenuAddonGroup = {
  type: 'object', properties: {
    id_grup_addon: { type: 'integer' }, nama_grup: { type: 'string' }, min_pilih: { type: 'integer' },
    maks_pilih: { type: 'integer', nullable: true }, urutan_grup: { type: 'integer' },
    opsi: { type: 'array', items: { type: 'object', properties: {
      id_opsi: { type: 'integer' }, nama_opsi: { type: 'string' }, harga_tambahan: { type: 'number' },
      is_default: { type: 'boolean' }, urutan_opsi: { type: 'integer' },
    } } },
  },
};
schemas.OrderLine = {
  type: 'object', properties: {
    id_detail: { type: 'integer' }, id_produk: { type: 'integer' }, nama_paket: { type: 'string' },
    jumlah_porsi: { type: 'integer' }, harga_satuan: { type: 'string' }, subtotal: { type: 'string' },
    addons: { type: 'array', items: { $ref: '#/components/schemas/OrderAddonSnapshot' } },
  },
};
schemas.ProductWithAddons = { type: 'object', properties: {
  id_produk: { type: 'integer' }, nama_paket: { type: 'string' }, harga_per_porsi: { type: 'string' },
  grupAddOn: { type: 'array', items: { $ref: '#/components/schemas/MenuAddonGroup' } },
} };
schemas.OrderWithAddons = { type: 'object', properties: {
  id_pesanan: { type: 'integer' }, kode_pesanan: { type: 'string' }, nominal_dp: { type: 'string' },
  rincian: { type: 'array', items: { $ref: '#/components/schemas/OrderLine' } },
} };
schemas.Bootstrap = { type: 'object', properties: {
  persenDp: { type: 'integer', minimum: 1, maximum: 100 },
  products: { type: 'array', items: { type: 'object', properties: {
    grupAddOn: { type: 'array', items: { $ref: '#/components/schemas/MenuAddonGroup' } },
  } } },
  orders: { type: 'array', items: { type: 'object', properties: {
    items: { type: 'array', items: { type: 'object', properties: {
      addons: { type: 'array', items: { type: 'object', properties: {
        id_opsi: { type: 'integer' }, nama_opsi: { type: 'string' }, harga_tambahan: { type: 'number' },
      } } },
    } } },
  } } },
  operationalSettings: { type: 'object', nullable: true, properties: { persenDp: { type: 'integer' } } },
} };
for (const [path, method, name, status] of [
  ['/api/pesanan', 'post', 'OrderWithAddons', 201],
  ['/api/pesanan/status', 'post', 'OrderWithAddons', 200],
  ['/api/admin/pesanan/{id_pesanan}/detail', 'post', 'OrderWithAddons', 200],
  ['/api/katalog/{id_produk}', 'get', 'ProductWithAddons', 200],
  ['/api/katalog/{id_produk}', 'post', 'ProductWithAddons', 200],
  ['/api/katalog/{id_produk}/detail', 'post', 'ProductWithAddons', 200],
  ['/api/app/bootstrap', 'post', 'Bootstrap', 200],
] as const) {
  definition.paths[path][method].responses[status].content['application/json'].schema = {
    ...schemas.ApiEnvelope, properties: { ...schemas.ApiEnvelope.properties, data: { $ref: `#/components/schemas/${name}` } },
  };
}
definition.paths['/api/pesanan'].post.description = 'Grup wajib tanpa pilihan menggunakan opsi default aktif bila memenuhi min_pilih..maks_pilih. Baris digabung hanya untuk produk dan himpunan opsi identik. Harga dan add-on disimpan sebagai snapshot; DP dibulatkan ke atas ke Rupiah utuh sesuai persen_dp.';
definition.paths['/api/admin/audit-log'].post.description = 'Khusus Owner. dari inklusif, sampai eksklusif. Tanggal YYYY-MM-DD berarti tengah malam WIB; timestamp ISO wajib menyertakan Z atau offset. Respons waktu dalam WIB. Tidak membaca log_aktivitas secara langsung.';
definition.paths['/api/admin/operasional'].put.description = 'persen_dp 1..100 opsional. Jika tidak dikirim, nilai eksisting dipertahankan (50 pada konfigurasi baru). Nota pesanan lama tetap memakai snapshot nominal_dp.';
export const swaggerSpec = swaggerJsdoc(options);
