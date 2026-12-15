type ApiEnvelope<T> = {
  success: boolean;
  data: T;
  error: { code?: string; message?: string; fields?: Record<string, string> } | null;
};

const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/$/, '');
const API_ORIGIN = API_BASE.replace(/\/api$/, '');
let csrfToken: string | null = null;
let csrfRequest: Promise<void> | null = null;

export function clearCsrfToken(): void {
  csrfToken = null;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly fields?: Record<string, string>;

  constructor(
    message: string,
    status: number,
    code?: string,
    fields?: Record<string, string>
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

function csrfUrl(): string {
  return `${API_ORIGIN}/csrf`;
}

export function resolveMediaUrl(path: string | null | undefined): string {
  if (!path) return '';
  if (/^(?:https?:|data:|blob:)/i.test(path)) return path;
  return `${API_ORIGIN}${path.startsWith('/') ? path : `/${path}`}`;
}

async function ensureCsrfToken(): Promise<void> {
  if (csrfToken) return;
  if (!csrfRequest) {
    csrfRequest = (async () => {
      const response = await fetch(csrfUrl(), {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!response.ok) {
        throw new ApiError('Tidak dapat memulai sesi aman dengan server.', response.status);
      }

      const payload = (await response.json()) as ApiEnvelope<{ csrf_token: string }>;
      if (!payload.success || !payload.data?.csrf_token) {
        throw new Error(payload.error?.message || 'Server tidak memberikan token keamanan.');
      }
      csrfToken = payload.data.csrf_token;
    })().finally(() => {
      csrfRequest = null;
    });
  }
  await csrfRequest;
}

async function requestApi<TResponse>(
  method: 'POST' | 'PUT' | 'PATCH',
  path: string,
  body?: unknown | FormData
): Promise<TResponse> {
  const isFormData = body instanceof FormData;
  const requestBody = isFormData ? body : JSON.stringify(body ?? {});

  for (let attempt = 0; attempt < 2; attempt += 1) {
    await ensureCsrfToken();

    const headers: Record<string, string> = { 'X-CSRF-Token': csrfToken! };
    if (!isFormData) headers['Content-Type'] = 'application/json';

    const response = await fetch(`${API_BASE}${path}`, {
      method,
      credentials: 'include',
      headers,
      body: requestBody,
    });

    const responseToken = response.headers.get('X-CSRF-Token');
    if (responseToken) csrfToken = responseToken;

    let payload: ApiEnvelope<TResponse>;
    try {
      payload = (await response.json()) as ApiEnvelope<TResponse>;
    } catch {
      throw new ApiError(`Server mengembalikan respons tidak valid (${response.status}).`, response.status);
    }

    const csrfRejected = response.status === 403
      && payload.error?.message === 'Token CSRF tidak valid';
    const sessionMissingOnPublicRoute =
      response.status === 401
      && payload.error?.code === 'ERR-AUTH-04'
      && (
        path === TsdEndpoints.auth.login
        || path === TsdEndpoints.auth.requestRegisterOtp
        || path === TsdEndpoints.auth.register
        || path === TsdEndpoints.auth.requestForgotPasswordOtp
        || path === TsdEndpoints.auth.resetForgotPassword
        || path === TsdEndpoints.katalog.cari
        || path.endsWith('/ulasan')
        || path === TsdEndpoints.operasional.status
        || path === TsdEndpoints.operasional.cabang
        || path === TsdEndpoints.pesanan.status
        || path === TsdEndpoints.pesanan.unduhNota
      );

    if ((csrfRejected || sessionMissingOnPublicRoute) && attempt === 0) {
      csrfToken = null;
      continue;
    }

    if (!response.ok || !payload.success) {
      if (response.status === 401 || csrfRejected) csrfToken = null;
      throw new ApiError(
        payload.error?.message || 'Permintaan ke server gagal.',
        response.status,
        payload.error?.code,
        payload.error?.fields
      );
    }
    if (path === TsdEndpoints.auth.logout) {
      csrfToken = null;
    }
    return payload.data;
  }

  throw new Error('Permintaan gagal setelah memperbarui token keamanan.');
}

export function postApi<TResponse, TBody = Record<string, unknown>>(
  path: string,
  body?: TBody
): Promise<TResponse> {
  return requestApi<TResponse>('POST', path, body);
}

export function mutateApi<TResponse, TBody = Record<string, unknown>>(
  method: 'POST' | 'PUT' | 'PATCH',
  path: string,
  body?: TBody | FormData
): Promise<TResponse> {
  return requestApi<TResponse>(method, path, body);
}

export const TsdEndpoints = {
  auth: {
    me: '/auth/me',
    login: '/auth/login',
    requestRegisterOtp: '/auth/register/request-otp',
    register: '/auth/register',
    requestForgotPasswordOtp: '/auth/forgot-password/request-otp',
    resetForgotPassword: '/auth/forgot-password/reset',
    logout: '/auth/logout',
  },
  katalog: {
    cari: '/katalog/cari',
    detail: (idProduk: number) => `/katalog/${idProduk}/detail`,
    ulasan: (idProduk: number) => `/katalog/${idProduk}/ulasan`,
    buatUlasan: (idProduk: number) => `/katalog/${idProduk}/ulasan/buat`,
  },
  operasional: {
    status: '/operasional/status',
    cabang: '/operasional/cabang',
  },
  pesanan: {
    buat: '/pesanan',
    unggahBukti: (idPesanan: number) => `/pesanan/${idPesanan}/pembayaran`,
    status: '/pesanan/status',
    unduhNota: '/pesanan/nota/unduh',
    batal: (idPesanan: number) => `/pesanan/${idPesanan}/batal`,
    ubahJadwal: (idPesanan: number) => `/pesanan/${idPesanan}/jadwal`,
  },
  admin: {
    cariPesanan: '/admin/pesanan/cari',
    detailPesanan: (idPesanan: number) => `/admin/pesanan/${idPesanan}/detail`,
    ubahStatusPesanan: (idPesanan: number) => `/admin/pesanan/${idPesanan}/status`,
    cariPembayaran: '/admin/pembayaran/cari',
    buktiPembayaran: (idPembayaran: number) => `/admin/pembayaran/${idPembayaran}/bukti`,
    verifikasiPembayaran: (idPembayaran: number) =>
      `/admin/pembayaran/${idPembayaran}/verifikasi`,
    catatTunai: (idPesanan: number) => `/admin/pesanan/${idPesanan}/pembayaran/tunai`,
    buatProduk: '/admin/produk',
    ubahProduk: (idProduk: number) => `/admin/produk/${idProduk}`,
    aktifProduk: (idProduk: number) => `/admin/produk/${idProduk}/aktif`,
    produkGrupAddon: (idProduk: number) => `/admin/produk/${idProduk}/grup-addon`,
    cariGrupAddon: '/admin/grup-addon/cari',
    buatGrupAddon: '/admin/grup-addon',
    ubahGrupAddon: (idGrupAddon: number) => `/admin/grup-addon/${idGrupAddon}`,
    cariOpsiAddon: '/admin/opsi-addon/cari',
    buatOpsiAddon: '/admin/opsi-addon',
    ubahOpsiAddon: (idOpsi: number) => `/admin/opsi-addon/${idOpsi}`,
    hitungKebutuhan: '/admin/kebutuhan/hitung',
    bukaInputStok: '/admin/kebutuhan/input-stok',
    cariStok: '/admin/stok/cari',
    buatItem: '/admin/item',
    ubahItem: (idItem: number) => `/admin/item/${idItem}`,
    aktifItem: (idItem: number) => `/admin/item/${idItem}/aktif`,
    mutasiStok: (idItem: number) => `/admin/stok/${idItem}/mutasi`,
    batasMinimum: (idItem: number) => `/admin/stok/${idItem}/batas-minimum`,
    detailOperasional: '/admin/operasional/detail',
    simpanOperasional: '/admin/operasional',
    rekapLaporan: '/admin/laporan/rekap',
    auditLog: '/admin/audit-log',
    balasUlasan: (idUlasan: number) => `/admin/ulasan/${idUlasan}/balas`,
    moderasiUlasan: (idUlasan: number) => `/admin/ulasan/${idUlasan}/visibilitas`,
    cariCustomer: '/admin/customer/cari',
    resetPasswordCustomer: (idPengguna: number) =>
      `/admin/customer/${idPengguna}/reset-password`,
    cariSupplier: '/admin/supplier/cari',
    buatSupplier: '/admin/supplier',
    ubahSupplier: (idSupplier: number) => `/admin/supplier/${idSupplier}`,
    aktifSupplier: (idSupplier: number) => `/admin/supplier/${idSupplier}/aktif`,
    cariPembelianSupplier: '/admin/pembelian-supplier/cari',
    buatPembelianSupplier: '/admin/pembelian-supplier',
    cariPegawai: '/admin/pegawai/cari',
    buatPegawai: '/admin/pegawai',
    ubahPegawai: (idPengguna: number) => `/admin/pegawai/${idPengguna}`,
    cariPenggajian: '/admin/penggajian/cari',
    buatPenggajian: '/admin/penggajian',
    bayarPenggajian: (idPenggajian: number) => `/admin/penggajian/${idPenggajian}/bayar`,
  },
} as const;
