/* eslint-disable react-refresh/only-export-components */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  AdminAddonGroup,
  Branch,
  DeliveryMethod,
  EffectiveStoreStatus,
  Employee,
  InventoryItem,
  InventoryMutationType,
  InventoryType,
  InventoryUnit,
  JabatanPegawai,
  MenuAddonGroup,
  OperationalSettings,
  Order,
  OrderChannel,
  OrderStatus,
  PaymentMethod,
  PaymentRecord,
  PaymentType,
  PayrollRecord,
  Product,
  ProductComposition,
  Supplier,
  SupplierPurchase,
  ToastItem,
  UserAccount,
} from '../types/domain';
import { ApiError, clearCsrfToken, mutateApi, postApi, resolveMediaUrl, TsdEndpoints } from '../services/api';

const DEFAULT_OPERATIONAL_SETTINGS: OperationalSettings = {
  mode: 'Otomatis',
  persenDp: 50,
  jadwal: [
    { hari: 'Senin', aktif: true, jamBuka: '08:00', jamTutup: '20:00' },
    { hari: 'Selasa', aktif: true, jamBuka: '08:00', jamTutup: '20:00' },
    { hari: 'Rabu', aktif: true, jamBuka: '08:00', jamTutup: '20:00' },
    { hari: 'Kamis', aktif: true, jamBuka: '08:00', jamTutup: '20:00' },
    { hari: 'Jumat', aktif: true, jamBuka: '08:00', jamTutup: '20:00' },
    { hari: 'Sabtu', aktif: true, jamBuka: '08:00', jamTutup: '18:00' },
    { hari: 'Minggu', aktif: false, jamBuka: '08:00', jamTutup: '16:00' },
  ],
};

interface BackendBootstrap {
  currentUser: Omit<UserAccount, 'password'>;
  branches?: Branch[];
  users: Omit<UserAccount, 'password'>[];
  products: Product[];
  addonGroups?: AdminAddonGroup[];
  inventory: InventoryItem[];
  orders: Order[];
  payments: PaymentRecord[];
  persenDp?: number;
  operationalSettings: {
    mode: 'OTOMATIS' | 'DIBUKA_MANUAL' | 'DITUTUP_MANUAL';
    persenDp?: number;
    jadwal: Array<{
      hari: OperationalSettings['jadwal'][number]['hari'];
      aktif: boolean;
      jamBuka: string;
      jamTutup: string;
    }>;
  } | null;
  operationalSettingsByBranch?: Record<number, {
    mode: 'OTOMATIS' | 'DIBUKA_MANUAL' | 'DITUTUP_MANUAL';
    persenDp?: number;
    jadwal: Array<{
      hari: OperationalSettings['jadwal'][number]['hari'];
      aktif: boolean;
      jamBuka: string;
      jamTutup: string;
    }>;
  }>;
  suppliers?: Supplier[];
  supplierPurchases?: SupplierPurchase[];
  employees?: Employee[];
  payrolls?: PayrollRecord[];
}

interface BackendProduct {
  id_produk: number;
  nama_paket: string;
  jenis_paket: Product['jenis'];
  deskripsi: string;
  isi_paket: string;
  harga_per_porsi: string | number;
  foto_url: string | null;
  aktif?: boolean;
  grupAddOn?: MenuAddonGroup[];
  rata_rating?: number | null;
  jumlah_ulasan?: number;
}

interface BackendOperationalStatus {
  status: 'BUKA' | 'TUTUP';
  persen_dp?: number;
  mode_pemesanan: 'OTOMATIS' | 'DIBUKA_MANUAL' | 'DITUTUP_MANUAL' | null;
  jam_buka_berikutnya: string | null;
  tanpa_jadwal: boolean;
}

function mapOperationalMode(mode: string | null | undefined): OperationalSettings['mode'] {
  if (mode === 'DIBUKA_MANUAL') return 'Dibuka Manual';
  if (mode === 'DITUTUP_MANUAL') return 'Ditutup Manual';
  return 'Otomatis';
}

function mapOperationalStatus(status: BackendOperationalStatus): EffectiveStoreStatus {
  const isOpen = status.status === 'BUKA';
  return {
    isOpen,
    mode: mapOperationalMode(status.mode_pemesanan),
    reasonText: isOpen
      ? 'Pemesanan sedang dibuka.'
      : status.tanpa_jadwal
        ? 'Pemesanan sedang ditutup.'
        : 'Pemesanan sedang di luar jam operasional.',
    nextOpenText: status.jam_buka_berikutnya,
  };
}

function mapBackendProduct(row: BackendProduct): Product {
  return {
    id: row.id_produk,
    nama: row.nama_paket,
    jenis: row.jenis_paket,
    ringkasanIsi: row.isi_paket,
    deskripsi: row.deskripsi,
    isiLengkap: row.isi_paket.split(/\r?\n/).filter(Boolean),
    hargaPerPorsi: Number(row.harga_per_porsi),
    fotoUrl: resolveMediaUrl(row.foto_url),
    aktif: row.aktif ?? true,
    komposisi: [],
    grupAddOn: row.grupAddOn ?? [],
    rataRating: row.rata_rating ?? null,
    jumlahUlasan: row.jumlah_ulasan ?? 0,
  };
}

function dataUrlToFile(dataUrl: string, filename: string): File {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) throw new Error('File harus berupa gambar JPG atau PNG.');
  const header = dataUrl.slice(0, commaIdx);
  const mimeMatch = header.match(/^data:(image\/(?:jpeg|png));base64$/);
  if (!mimeMatch) throw new Error('File harus berupa gambar JPG atau PNG.');
  const binary = atob(dataUrl.slice(commaIdx + 1));
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const extension = mimeMatch[1] === 'image/png' ? '.png' : '.jpg';
  const name = filename.replace(/\.[^.]+$/, '');
  return new File([bytes], `${name}${extension}`, { type: mimeMatch[1] });
}

export interface StockShortage {
  itemId: number;
  nama: string;
  satuan: InventoryUnit;
  dibutuhkan: number;
  tersedia: number;
  kekurangan: number;
}

export interface OrderDraft {
  items: { produkId: number; jumlahPorsi: number; opsiAddonIds?: number[] }[];
  returnToAfterAuth?: string;
}

export interface SearchedInventoryItem extends InventoryItem {
  aktif: boolean;
  info?: string | null;
}

interface AppContextValue {
  // Auth & Session
  authReady: boolean;
  currentUser: UserAccount | null;
  users: UserAccount[];
  failedLoginAttempts: number;
  lockedUntil: number | null;
  isAccountLocked: boolean;
  sessionTimeoutMinutes: number;
  orderDraft: OrderDraft | null;
  setOrderDraft: (draft: OrderDraft | null) => void;
  login: (
    identifier: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string; user?: UserAccount }>;
  requestRegisterOtp: (
    email: string
  ) => Promise<{
    ok: boolean;
    error?: string;
    expiresInSeconds?: number;
    cooldownSeconds?: number;
  }>;
  registerCustomer: (data: {
    namaLengkap: string;
    email: string;
    noKontak: string;
    password: string;
    otpCode: string;
  }) => Promise<{ ok: boolean; error?: string; user?: UserAccount }>;
  requestForgotPasswordOtp: (
    email: string
  ) => Promise<{
    ok: boolean;
    error?: string;
    expiresInSeconds?: number;
    cooldownSeconds?: number;
  }>;
  resetForgotPassword: (data: {
    email: string;
    otpCode: string;
    password: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  logout: (reason?: string) => void;
  simulateSessionExpired: () => void;
  resetCustomerPassword: (
    customerId: number
  ) => Promise<{ ok: boolean; tempPassword?: string; error?: string }>;

  // Store operational status & branches
  branches: Branch[];
  persenDp: number;
  operationalSettings: OperationalSettings;
  operationalSettingsByBranch: Record<number, OperationalSettings>;
  effectiveStoreStatus: EffectiveStoreStatus;
  saveOperationalSettings: (
    settings: OperationalSettings,
    idCabang?: number
  ) => Promise<{ ok: boolean; error?: string }>;

  // Products & Add-Ons
  products: Product[];
  addonGroups: AdminAddonGroup[];
  fetchProductDetail: (productId: number) => Promise<Product | null>;
  saveProduct: (payload: {
    id?: number;
    nama: string;
    jenis: Product['jenis'];
    ringkasanIsi: string;
    deskripsi: string;
    isiLengkap: string[];
    hargaPerPorsi: number;
    fotoUrl: string;
    aktif: boolean;
    komposisi: ProductComposition[];
    grupAddon?: Array<{ id_grup_addon: number; urutan: number }>;
  }) => Promise<{ ok: boolean; error?: string }>;
  toggleProductActive: (productId: number) => Promise<{ ok: boolean; error?: string }>;
  attachProductAddonGroup: (
    productId: number,
    idGrupAddon: number,
    urutan?: number
  ) => Promise<{ ok: boolean; error?: string }>;
  detachProductAddonGroup: (
    productId: number,
    idGrupAddon: number
  ) => Promise<{ ok: boolean; error?: string }>;

  // Inventory
  inventory: InventoryItem[];
  logOpenStockInput: () => Promise<void>;
  searchInventoryItems: (params?: {
    idCabang?: number;
    kataKunci?: string;
    aktif?: boolean;
    page?: number;
    pageSize?: number;
  }) => Promise<{ items: SearchedInventoryItem[]; total: number }>;
  createInventoryItem: (payload: {
    idCabang?: number;
    nama: string;
    tipe: InventoryType;
    satuan: InventoryUnit;
    stokAwal: number;
    batasMinimum: number | null;
  }) => Promise<{ ok: boolean; error?: string; item?: InventoryItem }>;
  updateInventoryItem: (payload: {
    id: number;
    nama: string;
    tipe: InventoryType;
    satuan: InventoryUnit;
    batasMinimum: number | null;
    aktif?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  setInventoryItemActive: (
    itemId: number,
    aktif: boolean
  ) => Promise<{ ok: boolean; error?: string }>;
  mutateInventory: (payload: {
    idCabang?: number;
    itemId: number;
    jenisMutasi: InventoryMutationType;
    jumlah: number;
    batasMinimum?: number | null;
    keterangan?: string;
  }) => Promise<{ ok: boolean; error?: string }>;

  // Orders & Payments
  orders: Order[];
  payments: PaymentRecord[];
  computeOrderInventoryNeeds: (order: Order) => Map<number, number>;
  getVerifiedPaidAmount: (orderId: number) => number;
  getRemainingBalance: (order: Order) => number;
  getOrderPayments: (orderId: number) => PaymentRecord[];
  fetchPaymentProof: (paymentId: number) => Promise<string>;
  fetchAdminOrderDetail: (orderId: number) => Promise<void>;
  downloadNota: (order: Order) => Promise<void>;
  createOrder: (payload: {
    idCabang?: number;
    namaPelanggan: string;
    noKontak: string;
    kanal: OrderChannel;
    metodePengambilan?: DeliveryMethod;
    alamatPengiriman?: string;
    tanggalAcara: string;
    waktuAcara: string;
    catatan: string;
    items: { produkId: number; jumlahPorsi: number; opsiAddonIds?: number[] }[];
  }) => Promise<{ ok: boolean; error?: string; order?: Order }>;
  uploadPaymentProof: (payload: {
    orderId: number;
    jenis: PaymentType;
    metode: Exclude<PaymentMethod, 'Tunai'>;
    nominal: number;
    buktiUrl: string;
    buktiNamaFile: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  verifyPayment: (payload: {
    paymentId: number;
    approved: boolean;
    alasanPenolakan?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  recordCashPayment: (payload: {
    orderId: number;
    jenis: PaymentType;
    nominal: number;
  }) => Promise<{ ok: boolean; error?: string }>;
  advanceOrderStatus: (orderId: number) => Promise<{
    ok: boolean;
    error?: string;
    shortages?: StockShortage[];
  }>;
  cancelOrderByCustomer: (orderId: number) => Promise<{ ok: boolean; error?: string }>;
  updateOrderPickupDate: (payload: {
    orderId: number;
    tanggalAcara: string;
    waktuAcara?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  cancelOrderByAdmin: (
    orderId: number,
    alasan: string
  ) => Promise<{ ok: boolean; error?: string; summary?: string }>;

  // Supplier & Restock Purchases
  suppliers: Supplier[];
  supplierPurchases: SupplierPurchase[];
  saveSupplier: (payload: {
    id?: number;
    kodeSupplier: string;
    namaSupplier: string;
    namaKontak?: string;
    noKontak?: string;
    alamat?: string;
    catatan?: string;
    aktif?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  setSupplierActive: (idSupplier: number, aktif: boolean) => Promise<{ ok: boolean; error?: string }>;
  createSupplierPurchase: (payload: {
    idCabang?: number;
    idSupplier: number;
    tanggalBeli: string;
    catatan?: string;
    items: Array<{ idItem: number; jumlah: number; hargaSatuan: number }>;
  }) => Promise<{ ok: boolean; error?: string; nomorPembelian?: string }>;

  // Employees & Payroll
  employees: Employee[];
  payrolls: PayrollRecord[];
  saveEmployee: (payload: {
    id?: number;
    kodePegawai: string;
    namaLengkap: string;
    email: string;
    noKontak?: string;
    jabatan: JabatanPegawai;
    idCabang: number | null;
    gajiPokok: number;
    tanggalMasuk: string;
    noRekening?: string;
    aktif?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  createPayroll: (payload: {
    idPegawai: number;
    periode: string;
    gajiPokok: number;
    tunjangan: number;
    potongan: number;
    metodeBayar: 'TRANSFER' | 'TUNAI';
    catatan?: string;
  }) => Promise<{ ok: boolean; error?: string; nomorSlip?: string }>;
  markPayrollPaid: (
    idPenggajian: number,
    metodeBayar?: 'TRANSFER' | 'TUNAI'
  ) => Promise<{ ok: boolean; error?: string }>;

  // Toasts
  toasts: ToastItem[];
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

const SESSION_TIMEOUT_MS = 60 * 60 * 1000; // 60 minutes

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const [authReady, setAuthReady] = useState(false);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [failedLoginAttempts, setFailedLoginAttempts] = useState(0);
  const [lockedUntil, setLockedUntil] = useState<number | null>(null);
  const lastActivityRef = useRef<number>(0);
  const [orderDraft, setOrderDraft] = useState<OrderDraft | null>(null);

  const [branches, setBranches] = useState<Branch[]>([]);
  const [persenDp, setPersenDp] = useState<number>(50);
  const [operationalSettings, setOperationalSettings] =
    useState<OperationalSettings>(DEFAULT_OPERATIONAL_SETTINGS);
  const [operationalSettingsByBranch, setOperationalSettingsByBranch] =
    useState<Record<number, OperationalSettings>>({});
  const [storeStatus, setStoreStatus] = useState<EffectiveStoreStatus>({
    isOpen: false,
    mode: 'Otomatis',
    reasonText: 'Memuat status operasional dari server.',
    nextOpenText: null,
  });
  const [products, setProducts] = useState<Product[]>([]);
  const [addonGroups, setAddonGroups] = useState<AdminAddonGroup[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierPurchases, setSupplierPurchases] = useState<SupplierPurchase[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [payrolls, setPayrolls] = useState<PayrollRecord[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Only tick when an account lock timer is active to avoid unnecessary periodic re-renders
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  useEffect(() => {
    if (!lockedUntil || Date.now() >= lockedUntil) return;
    const timer = window.setInterval(() => setNowTick(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, [lockedUntil]);

  const applyBootstrap = useCallback((data: BackendBootstrap) => {
    setCurrentUser(data.currentUser);
    if (data.branches) {
      setBranches(data.branches);
    }
    setUsers(data.users);
    setProducts(data.products.map((product) => ({
      ...product,
      fotoUrl: resolveMediaUrl(product.fotoUrl),
      grupAddOn: product.grupAddOn ?? [],
      produkGrupAddOn: product.produkGrupAddOn ?? [],
    })));
    setAddonGroups(data.addonGroups ?? []);
    setInventory(data.inventory.map((inv) => ({ ...inv, aktif: inv.aktif ?? true })));
    setOrders(data.orders);
    setPayments(data.payments.map((payment) => ({
      ...payment,
      buktiUrl: payment.buktiUrl ? resolveMediaUrl(payment.buktiUrl) : undefined,
    })));
    setSuppliers(data.suppliers ?? []);
    setSupplierPurchases(data.supplierPurchases ?? []);
    setEmployees(data.employees ?? []);
    setPayrolls(data.payrolls ?? []);
    if (typeof data.persenDp === 'number') {
      setPersenDp(data.persenDp);
    }
    if (data.operationalSettings) {
      const nextPersenDp = data.operationalSettings.persenDp ?? data.persenDp ?? 50;
      setPersenDp(nextPersenDp);
      setOperationalSettings({
        mode: mapOperationalMode(data.operationalSettings.mode),
        persenDp: nextPersenDp,
        jadwal: data.operationalSettings.jadwal,
      });
    }
    if (data.operationalSettingsByBranch) {
      const mapped: Record<number, OperationalSettings> = {};
      for (const [k, v] of Object.entries(data.operationalSettingsByBranch)) {
        mapped[Number(k)] = {
          mode: mapOperationalMode(v.mode),
          persenDp: v.persenDp ?? 50,
          jadwal: v.jadwal,
        };
      }
      setOperationalSettingsByBranch(mapped);
    }
    lastActivityRef.current = Date.now();
    setAuthReady(true);
  }, []);
  const refreshBootstrap = useCallback(async () => {
    const data = await postApi<BackendBootstrap>('/app/bootstrap');
    applyBootstrap(data);
    return data;
  }, [applyBootstrap]);

  useEffect(() => {
    let active = true;
    const report = (toast: Omit<ToastItem, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { ...toast, id }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 4500);
    };
    const loadInitialData = async () => {
      const [sessionResult, catalogResult, statusResult, branchesResult] = await Promise.allSettled([
        postApi<BackendBootstrap['currentUser']>(TsdEndpoints.auth.me),
        postApi<{ produk: BackendProduct[] }>(TsdEndpoints.katalog.cari, { kata_kunci: '' }),
        postApi<BackendOperationalStatus>(TsdEndpoints.operasional.status),
        postApi<{
          cabang: Array<{
            id_cabang: number;
            kode_cabang: string;
            nama_cabang: string;
            alamat: string;
            no_kontak: string | null;
            aktif: boolean;
            status: 'BUKA' | 'TUTUP';
            persen_dp: number;
            mode_pemesanan: string | null;
            jam_buka_berikutnya: string | null;
            tanpa_jadwal: boolean;
          }>;
        }>(TsdEndpoints.operasional.cabang),
      ]);
      if (!active) return;

      if (branchesResult.status === 'fulfilled') {
        setBranches(
          branchesResult.value.cabang.map((b) => ({
            id: b.id_cabang,
            kode: b.kode_cabang,
            nama: b.nama_cabang,
            alamat: b.alamat,
            noKontak: b.no_kontak ?? '',
            aktif: b.aktif,
            statusOperasional: b.status,
            modePemesanan: b.mode_pemesanan,
            persenDp: b.persen_dp,
            jamBukaBerikutnya: b.jam_buka_berikutnya,
            tanpaJadwal: b.tanpa_jadwal,
          })),
        );
      }

      if (sessionResult.status === 'fulfilled') {
        try {
          await refreshBootstrap();
          if (!active) return;
        } catch (error) {
          report({
            type: 'error',
            title: 'Data aplikasi gagal dimuat',
            message: error instanceof Error ? error.message : 'Tidak dapat memuat data akun.',
          });
        }
      } else if (sessionResult.reason instanceof ApiError && sessionResult.reason.status !== 401) {
        report({
          type: 'error',
          title: 'Sesi gagal diperiksa',
          message: sessionResult.reason.message,
        });
      }

      if (catalogResult.status === 'fulfilled' && sessionResult.status !== 'fulfilled') {
        setProducts(catalogResult.value.produk.map(mapBackendProduct));
      } else if (catalogResult.status === 'rejected') {
        report({
          type: 'error',
          title: 'Katalog tidak tersedia',
          message: catalogResult.reason instanceof Error
            ? catalogResult.reason.message
            : 'Gagal memuat katalog dari server.',
        });
      }

      if (statusResult.status === 'fulfilled') {
        setStoreStatus(mapOperationalStatus(statusResult.value));
        if (typeof statusResult.value.persen_dp === 'number') {
          setPersenDp(statusResult.value.persen_dp);
        }
      } else {
        setStoreStatus({
          isOpen: false,
          mode: 'Otomatis',
          reasonText: statusResult.reason instanceof Error
            ? statusResult.reason.message
            : 'Status operasional tidak dapat dimuat.',
          nextOpenText: null,
        });
        report({
          type: 'warning',
          title: 'Pemesanan ditutup sementara',
          message: statusResult.reason instanceof Error
            ? statusResult.reason.message
            : 'Status operasional tidak dapat dimuat dari server.',
        });
      }

      setAuthReady(true);
    };

    void loadInitialData();
    return () => {
      active = false;
    };
  }, [refreshBootstrap]);

  const pushToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const logout = useCallback(
    (reason?: string) => {
      void postApi(TsdEndpoints.auth.logout)
        .catch((error: unknown) => {
          pushToast({
            type: 'error',
            title: 'Gagal mengakhiri sesi',
            message: error instanceof Error ? error.message : 'Silakan coba lagi.',
          });
        })
        .finally(() => {
          clearCsrfToken();
        });
      setCurrentUser(null);
      setUsers([]);
      setOrders([]);
      setPayments([]);
      setInventory([]);
      if (reason) {
        pushToast({
          type: 'warning',
          title: 'Sesi Berakhir',
          message: reason,
        });
      } else {
        pushToast({
          type: 'info',
          title: 'Anda telah keluar',
          message: 'Terima kasih telah menggunakan Efdi Kitchen.',
        });
      }
    },
    [pushToast]
  );

  // Track user activity via ref (zero re-renders on scroll/keydown) & enforce 60 minutes inactivity timeout
  useEffect(() => {
    if (!currentUser) return;
    lastActivityRef.current = Date.now();
    const handleActivity = () => {
      lastActivityRef.current = Date.now();
    };
    const events = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, handleActivity, { passive: true }));

    const interval = window.setInterval(() => {
      if (Date.now() - lastActivityRef.current >= SESSION_TIMEOUT_MS) {
        logout('Sesi berakhir otomatis setelah 60 menit tidak aktif. Silakan masuk kembali.');
      }
    }, 10000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, handleActivity));
      window.clearInterval(interval);
    };
  }, [currentUser, logout]);

  const simulateSessionExpired = useCallback(() => {
    if (!currentUser) return;
    logout('Sesi berakhir karena batas waktu tidak aktif 60 menit (simulasi).');
  }, [currentUser, logout]);

  const login = useCallback(
    async (identifier: string, password: string) => {
      try {
        await postApi(TsdEndpoints.auth.login, {
          kredensial: identifier.trim(),
          password,
        });
        const data = await refreshBootstrap();
        setFailedLoginAttempts(0);
        setLockedUntil(null);
        return { ok: true, user: data.currentUser };
      } catch (error) {
        const failures = failedLoginAttempts + 1;
        setFailedLoginAttempts(failures);
        if (error instanceof ApiError && error.code === 'ERR-LOCK-01') {
          setLockedUntil(Date.now() + 10 * 60 * 1000);
        }
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Alamat email atau kata sandi tidak sesuai.',
        };
      }
    },
    [failedLoginAttempts, refreshBootstrap]
  );

  const requestRegisterOtp = useCallback(async (email: string) => {
    try {
      const result = await postApi<{
        sent: boolean;
        email: string;
        expires_in_seconds: number;
        cooldown_seconds: number;
      }>(TsdEndpoints.auth.requestRegisterOtp, {
        email: email.trim().toLowerCase(),
      });
      return {
        ok: true,
        expiresInSeconds: result.expires_in_seconds,
        cooldownSeconds: result.cooldown_seconds,
      };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Gagal mengirim kode OTP ke Gmail.',
      };
    }
  }, []);

  const registerCustomer = useCallback(
    async (data: {
      namaLengkap: string;
      email: string;
      noKontak: string;
      password: string;
      otpCode: string;
    }) => {
      try {
        await postApi(TsdEndpoints.auth.register, {
          nama_lengkap: data.namaLengkap.trim(),
          email: data.email.trim().toLowerCase(),
          no_kontak: data.noKontak.trim(),
          password: data.password,
          konfirmasi_password: data.password,
          otp_code: data.otpCode.trim(),
          asal: orderDraft ? 'PESAN' : 'KATALOG',
        });
        const result = await refreshBootstrap();
        return { ok: true, user: result.currentUser };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Registrasi gagal.',
        };
      }
    },
    [orderDraft, refreshBootstrap]
  );

  const requestForgotPasswordOtp = useCallback(async (email: string) => {
    try {
      const result = await postApi<{
        sent: boolean;
        email: string;
        expires_in_seconds: number;
        cooldown_seconds: number;
      }>(TsdEndpoints.auth.requestForgotPasswordOtp, {
        email: email.trim().toLowerCase(),
      });
      return {
        ok: true,
        expiresInSeconds: result.expires_in_seconds,
        cooldownSeconds: result.cooldown_seconds,
      };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Gagal mengirim kode OTP ke Gmail.',
      };
    }
  }, []);

  const resetForgotPassword = useCallback(
    async (data: { email: string; otpCode: string; password: string }) => {
      try {
        await postApi(TsdEndpoints.auth.resetForgotPassword, {
          email: data.email.trim().toLowerCase(),
          otp_code: data.otpCode.trim(),
          password: data.password,
          konfirmasi_password: data.password,
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal mengatur ulang kata sandi.',
        };
      }
    },
    []
  );

  const resetCustomerPassword = useCallback(
    async (customerId: number) => {
      if (!currentUser || (currentUser.role !== 'Admin' && currentUser.role !== 'Owner')) {
        return { ok: false, error: 'Akses ditolak.' };
      }
      const target = users.find((u) => u.id === customerId && u.role === 'Customer');
      if (!target) {
        return { ok: false, error: 'Akun customer tidak ditemukan.' };
      }
      if (!target.aktif) {
        return { ok: false, error: 'Reset password hanya tersedia untuk Customer aktif.' };
      }
      try {
        const result = await postApi<{ password_sementara: string }>(
          TsdEndpoints.admin.resetPasswordCustomer(customerId),
          { email_customer: target.email, konfirmasi: true }
        );
        return { ok: true, tempPassword: result.password_sementara };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Reset password gagal.',
        };
      }
    },
    [currentUser, users]
  );

  const effectiveStoreStatus = storeStatus;

  const saveOperationalSettings = useCallback(
    async (settings: OperationalSettings, idCabang?: number) => {
      for (const day of settings.jadwal) {
        if (day.aktif) {
          if (!day.jamBuka || !day.jamTutup || day.jamBuka >= day.jamTutup) {
            return {
              ok: false,
              error: `Jam buka harus sebelum jam tutup pada hari ${day.hari}.`,
            };
          }
        }
      }
      try {
        const targetBranch = currentUser?.role === 'Admin'
          ? (currentUser.idCabang ?? 1)
          : (idCabang ?? 1);
        const result = await mutateApi<{
          id_cabang?: number;
          mode_pemesanan: string;
          status: string;
          persen_dp?: number;
        }>('PUT', TsdEndpoints.admin.simpanOperasional, {
          id_cabang: targetBranch,
          mode_pemesanan: settings.mode === 'Otomatis'
            ? 'OTOMATIS'
            : settings.mode === 'Dibuka Manual'
              ? 'DIBUKA_MANUAL'
              : 'DITUTUP_MANUAL',
          ...(typeof settings.persenDp === 'number' ? { persen_dp: settings.persenDp } : {}),
          jadwal: settings.jadwal.map((day) => ({
            hari: day.hari,
            aktif: day.aktif,
            jam_buka: day.aktif ? day.jamBuka : null,
            jam_tutup: day.aktif ? day.jamTutup : null,
          })),
        });
        const nextPersenDp = typeof result.persen_dp === 'number'
          ? result.persen_dp
          : (settings.persenDp ?? persenDp);
        setPersenDp(nextPersenDp);
        const updatedSetting = { ...settings, persenDp: nextPersenDp };
        setOperationalSettings(updatedSetting);
        setOperationalSettingsByBranch((prev) => ({
          ...prev,
          [targetBranch]: updatedSetting,
        }));
        const status = await postApi<BackendOperationalStatus>(TsdEndpoints.operasional.status, {
          id_cabang: targetBranch,
        });
        setStoreStatus(mapOperationalStatus(status));
        await refreshBootstrap();
        pushToast({
          type: 'success',
          title: 'Pengaturan Disimpan',
          message: 'Jadwal, mode pemesanan, dan konfigurasi DP berhasil diperbarui.',
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal menyimpan pengaturan.',
        };
      }
    },
    [currentUser, persenDp, pushToast, refreshBootstrap]
  );

  const fetchProductDetail = useCallback(async (productId: number): Promise<Product | null> => {
    try {
      const detail = await postApi<BackendProduct & { aktif?: boolean }>(
        TsdEndpoints.katalog.detail(productId)
      );
      const mapped = mapBackendProduct(detail);
      setProducts((prev) => {
        const exists = prev.some((item) => item.id === productId);
        if (!exists) return [...prev, mapped];
        return prev.map((item) =>
          item.id === productId
            ? {
                ...item,
                nama: mapped.nama,
                jenis: mapped.jenis,
                ringkasanIsi: mapped.ringkasanIsi,
                deskripsi: mapped.deskripsi,
                isiLengkap: mapped.isiLengkap,
                hargaPerPorsi: mapped.hargaPerPorsi,
                fotoUrl: detail.foto_url ? mapped.fotoUrl : item.fotoUrl,
                grupAddOn: mapped.grupAddOn,
              }
            : item
        );
      });
      return mapped;
    } catch {
      return null;
    }
  }, []);

  const saveProduct = useCallback(
    async (payload: {
      id?: number;
      nama: string;
      jenis: Product['jenis'];
      ringkasanIsi: string;
      deskripsi: string;
      isiLengkap: string[];
      hargaPerPorsi: number;
      fotoUrl: string;
      aktif: boolean;
      komposisi: ProductComposition[];
      grupAddon?: Array<{ id_grup_addon: number; urutan: number }>;
    }) => {
      const nameNorm = payload.nama.trim().toLowerCase();
      if (!nameNorm) {
        return { ok: false, error: 'Nama paket wajib diisi.' };
      }
      const duplicate = products.find(
        (p) => p.nama.toLowerCase() === nameNorm && p.id !== payload.id
      );
      if (duplicate) {
        return { ok: false, error: 'Nama paket sudah digunakan produk lain.' };
      }
      if (payload.aktif && payload.komposisi.length === 0) {
        return {
          ok: false,
          error: 'Produk aktif wajib memiliki minimal satu komposisi bahan/kemasan.',
        };
      }
      if (payload.hargaPerPorsi <= 0) {
        return { ok: false, error: 'Harga per porsi harus lebih dari Rp0.' };
      }

      try {
        const formData = new FormData();
        formData.append('data', JSON.stringify({
          nama_paket: payload.nama.trim(),
          jenis_paket: payload.jenis,
          deskripsi: payload.deskripsi,
          isi_paket: payload.isiLengkap.join('\n'),
          harga_per_porsi: String(payload.hargaPerPorsi),
          aktif: payload.aktif,
          komposisi: payload.komposisi.map((composition) => ({
            id_item: composition.itemId,
            jumlah_per_porsi: String(composition.jumlahPerPorsi),
          })),
          ...(payload.grupAddon !== undefined ? { grup_addon: payload.grupAddon } : {}),
        }));
        if (payload.fotoUrl.startsWith('data:')) {
          formData.append('foto', dataUrlToFile(payload.fotoUrl, `${payload.nama}.jpg`));
        }
        await mutateApi(
          payload.id ? 'PUT' : 'POST',
          payload.id
            ? TsdEndpoints.admin.ubahProduk(payload.id)
            : TsdEndpoints.admin.buatProduk,
          formData
        );
        await refreshBootstrap();
        pushToast({
          type: 'success',
          title: payload.id ? 'Paket Diperbarui' : 'Paket Ditambahkan',
          message: `${payload.nama.trim()} berhasil disimpan.`,
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal menyimpan produk.',
        };
      }
    },
    [products, pushToast, refreshBootstrap]
  );

  const toggleProductActive = useCallback(
    async (productId: number) => {
      const prod = products.find((p) => p.id === productId);
      if (!prod) return { ok: false, error: 'Produk tidak ditemukan.' };
      if (!prod.aktif && prod.komposisi.length === 0) {
        return {
          ok: false,
          error: 'Produk tidak dapat diaktifkan tanpa minimal satu komposisi.',
        };
      }
      const nextActive = !prod.aktif;
      try {
        await mutateApi('PATCH', TsdEndpoints.admin.aktifProduk(productId), {
          aktif: nextActive,
        });
        await refreshBootstrap();
        pushToast({
          type: 'info',
          title: nextActive ? 'Produk Diaktifkan' : 'Produk Dinonaktifkan',
          message: `${prod.nama} sekarang ${nextActive ? 'tampil di katalog' : 'disembunyikan dari katalog'}.`,
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Status produk gagal diperbarui.',
        };
      }
    },
    [products, pushToast, refreshBootstrap]
  );

  const attachProductAddonGroup = useCallback(
    async (productId: number, idGrupAddon: number, urutan = 1) => {
      try {
        await postApi(TsdEndpoints.admin.produkGrupAddon(productId), {
          id_grup_addon: idGrupAddon,
          urutan,
        });
        await refreshBootstrap();
        pushToast({
          type: 'success',
          title: 'Grup Add-On Dipasang',
          message: 'Pemetaan grup add-on pada produk berhasil disimpan.',
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal memasang grup add-on.',
        };
      }
    },
    [pushToast, refreshBootstrap]
  );

  const detachProductAddonGroup = useCallback(
    async (productId: number, idGrupAddon: number) => {
      try {
        await mutateApi('PATCH', TsdEndpoints.admin.produkGrupAddon(productId), {
          id_grup_addon: idGrupAddon,
        });
        await refreshBootstrap();
        pushToast({
          type: 'info',
          title: 'Grup Add-On Dinonaktifkan',
          message: 'Pemetaan grup add-on pada produk telah dinonaktifkan.',
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal menonaktifkan grup add-on.',
        };
      }
    },
    [pushToast, refreshBootstrap]
  );

  const logOpenStockInput = useCallback(async () => {
    try {
      await postApi(TsdEndpoints.admin.bukaInputStok);
    } catch {
      // Non-blocking audit log call before navigating to /admin/stok
    }
  }, []);

  const searchInventoryItems = useCallback(
    async (params?: {
      idCabang?: number;
      kataKunci?: string;
      aktif?: boolean;
      page?: number;
      pageSize?: number;
    }) => {
      const response = await postApi<{
        items: Array<{
          id_item: number;
          nama_item: string;
          tipe: 'BAHAN_BAKU' | 'KEMASAN' | 'ALAT';
          satuan: InventoryUnit;
          stok_saat_ini: string;
          batas_minimum: string | null;
          aktif: boolean;
          info?: string | null;
        }>;
        meta: { page: number; page_size: number; total: number };
      }>(TsdEndpoints.admin.cariStok, {
        ...(params?.idCabang ? { id_cabang: params.idCabang } : {}),
        kata_kunci: params?.kataKunci ?? '',
        aktif: params?.aktif ?? true,
        page: params?.page ?? 1,
        page_size: Math.min(100, Math.max(1, params?.pageSize ?? 100)),
      });

      const knownMap = new Map(inventory.map((inv) => [inv.id, inv]));
      const items: SearchedInventoryItem[] = response.items.map((row) => {
        const known = knownMap.get(row.id_item);
        return {
          id: row.id_item,
          nama: row.nama_item,
          tipe: row.tipe === 'BAHAN_BAKU' ? 'Bahan Baku' : row.tipe === 'KEMASAN' ? 'Kemasan' : 'Alat',
          satuan: row.satuan,
          stok: Number(row.stok_saat_ini),
          batasMinimum: row.batas_minimum === null ? null : Number(row.batas_minimum),
          sudahDigunakan: known?.sudahDigunakan ?? false,
          aktif: Boolean(row.aktif),
          info: row.info ?? null,
        };
      });

      return { items, total: response.meta.total };
    },
    [inventory]
  );

  const createInventoryItem = useCallback(
    async (payload: {
      idCabang?: number;
      nama: string;
      tipe: InventoryType;
      satuan: InventoryUnit;
      stokAwal: number;
      batasMinimum: number | null;
    }) => {
      const nameNorm = payload.nama.trim().toLowerCase();
      if (!nameNorm) return { ok: false, error: 'Nama item wajib diisi.' };
      if (inventory.some((i) => i.nama.toLowerCase() === nameNorm)) {
        return { ok: false, error: 'Nama item inventaris sudah terdaftar.' };
      }
      if (payload.stokAwal < 0) {
        return { ok: false, error: 'Stok awal tidak boleh negatif.' };
      }
      try {
        const result = await postApi<{ id_item: number; stok_saat_ini: string }>(
          TsdEndpoints.admin.buatItem,
          {
            ...(payload.idCabang ? { id_cabang: payload.idCabang } : {}),
            nama_item: payload.nama.trim(),
            tipe: payload.tipe === 'Bahan Baku' ? 'BAHAN_BAKU' : payload.tipe === 'Kemasan' ? 'KEMASAN' : 'ALAT',
            satuan: payload.satuan,
            stok_awal: payload.stokAwal.toFixed(3),
            batas_minimum: payload.batasMinimum?.toFixed(3) ?? null,
          }
        );
        await refreshBootstrap();
        const newItem = inventory.find((item) => item.id === result.id_item) ?? {
          id: result.id_item,
          nama: payload.nama.trim(),
          tipe: payload.tipe,
          satuan: payload.satuan,
          stok: Number(result.stok_saat_ini),
          batasMinimum: payload.batasMinimum,
          sudahDigunakan: false,
        };
        pushToast({
          type: 'success',
          title: 'Item Ditambahkan',
          message: `${newItem.nama} (${newItem.tipe}) berhasil ditambahkan.`,
        });
        return { ok: true, item: newItem };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal menambahkan item.',
        };
      }
    },
    [inventory, pushToast, refreshBootstrap]
  );

  const updateInventoryItem = useCallback(
    async (payload: {
      id: number;
      nama: string;
      tipe: InventoryType;
      satuan: InventoryUnit;
      batasMinimum: number | null;
      aktif?: boolean;
    }) => {
      const nameNorm = payload.nama.trim();
      if (!nameNorm) return { ok: false, error: 'Nama item wajib diisi.' };
      if (payload.batasMinimum !== null && payload.batasMinimum < 0) {
        return { ok: false, error: 'Batas minimum tidak boleh negatif.' };
      }
      try {
        await mutateApi('PUT', TsdEndpoints.admin.ubahItem(payload.id), {
          nama_item: nameNorm,
          tipe: payload.tipe === 'Bahan Baku' ? 'BAHAN_BAKU' : 'KEMASAN',
          satuan: payload.satuan,
          batas_minimum: payload.batasMinimum === null ? null : payload.batasMinimum.toFixed(3),
          aktif: payload.aktif ?? true,
        });
        await refreshBootstrap();
        pushToast({
          type: 'success',
          title: 'Item Diperbarui',
          message: `${nameNorm} berhasil diperbarui.`,
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal memperbarui detail item.',
        };
      }
    },
    [pushToast, refreshBootstrap]
  );

  const setInventoryItemActive = useCallback(
    async (itemId: number, aktif: boolean) => {
      try {
        await mutateApi('PATCH', TsdEndpoints.admin.aktifItem(itemId), { aktif });
        await refreshBootstrap();
        pushToast({
          type: aktif ? 'success' : 'info',
          title: aktif ? 'Item Dipulihkan' : 'Item Dinonaktifkan',
          message: aktif
            ? 'Item inventaris kembali aktif di daftar stok.'
            : 'Item inventaris dinonaktifkan tanpa menghapus riwayat transaksi.',
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Status item gagal diperbarui.',
        };
      }
    },
    [pushToast, refreshBootstrap]
  );

  const mutateInventory = useCallback(
    async (payload: {
      idCabang?: number;
      itemId: number;
      jenisMutasi: InventoryMutationType;
      jumlah: number;
      batasMinimum?: number | null;
      keterangan?: string;
    }) => {
      const target = inventory.find((i) => i.id === payload.itemId);
      if (!target) return { ok: false, error: 'Item stok tidak ditemukan.' };
      const targetBranchStock = payload.idCabang && target.stokCabang
        ? (target.stokCabang.find((s) => s.idCabang === payload.idCabang)?.stok ?? target.stok)
        : target.stok;
      if (Number.isNaN(payload.jumlah) || payload.jumlah < 0) {
        return { ok: false, error: 'Jumlah stok tidak boleh negatif.' };
      }
      if (
        payload.jenisMutasi !== 'Koreksi Absolut' &&
        payload.jumlah <= 0
      ) {
        return { ok: false, error: 'Jumlah perubahan harus lebih dari 0.' };
      }
      if (
        payload.jenisMutasi === 'Koreksi Absolut' &&
        (!payload.keterangan || !payload.keterangan.trim())
      ) {
        return {
          ok: false,
          error: 'Keterangan wajib diisi untuk Koreksi Absolut.',
        };
      }

      if (payload.jenisMutasi === 'Kurang') {
        if (payload.jumlah > targetBranchStock) {
          return {
            ok: false,
            error: `Pengurangan (${payload.jumlah} ${target.satuan}) melebihi stok tersedia (${targetBranchStock} ${target.satuan}).`,
          };
        }
      }

      try {
        await postApi(TsdEndpoints.admin.mutasiStok(payload.itemId), {
          ...(payload.idCabang ? { id_cabang: payload.idCabang } : {}),
          jenis_koreksi: payload.jenisMutasi === 'Tambah'
            ? 'TAMBAH'
            : payload.jenisMutasi === 'Kurang'
              ? 'KURANG'
              : 'KOREKSI_ABSOLUT',
          jumlah: payload.jumlah.toFixed(3),
          keterangan: payload.keterangan?.trim() || undefined,
        });
        if (payload.batasMinimum !== undefined) {
          await mutateApi('PATCH', TsdEndpoints.admin.batasMinimum(payload.itemId), {
            ...(payload.idCabang ? { id_cabang: payload.idCabang } : {}),
            batas_minimum: payload.batasMinimum?.toFixed(3) ?? null,
          });
        }
        await refreshBootstrap();
        pushToast({
          type: 'success',
          title: 'Stok Diperbarui',
          message: `${target.nama}: perubahan stok berhasil disimpan.`,
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal memperbarui stok.',
        };
      }
    },
    [inventory, pushToast, refreshBootstrap]
  );

  const getOrderPayments = useCallback(
    (orderId: number) => payments.filter((p) => p.pesananId === orderId),
    [payments]
  );

  const fetchPaymentProof = useCallback(async (paymentId: number) => {
    const result = await postApi<{ mime_type: string; content_base64: string }>(
      TsdEndpoints.admin.buktiPembayaran(paymentId)
    );
    return `data:${result.mime_type};base64,${result.content_base64}`;
  }, []);

  const fetchAdminOrderDetail = useCallback(async (orderId: number) => {
    try {
      const detail = await postApi<{
        id_pesanan: number;
        nomor_nota: string | null;
        nominal_dp: string | null;
        sisa_nota: string | null;
        total_harga: string;
        rincian: Array<{
          id_detail: number;
          id_produk: number;
          nama_paket: string;
          jenis_paket: Product['jenis'];
          jumlah_porsi: number;
          harga_satuan: string;
          subtotal: string;
          addons: Array<{ id_opsi: number; nama_opsi: string; harga_tambahan: string | number }>;
        }>;
      }>(TsdEndpoints.admin.detailPesanan(orderId));

      setOrders((prev) =>
        prev.map((order) => {
          if (order.id !== orderId) return order;
          return {
            ...order,
            nomorNota: detail.nomor_nota ?? order.nomorNota,
            totalHarga: Number(detail.total_harga),
            dpMinimumNota:
              detail.nominal_dp !== null ? Number(detail.nominal_dp) : order.dpMinimumNota,
            sisaAwalNota:
              detail.sisa_nota !== null ? Number(detail.sisa_nota) : order.sisaAwalNota,
            items: detail.rincian.map((row) => ({
              idDetail: row.id_detail,
              produkId: row.id_produk,
              namaProduk: row.nama_paket,
              jenisPaket: row.jenis_paket,
              hargaPerPorsi: Number(row.harga_satuan),
              jumlahPorsi: row.jumlah_porsi,
              subtotal: Number(row.subtotal),
              addons: row.addons.map((addon) => ({
                id_opsi: addon.id_opsi,
                nama_opsi: addon.nama_opsi,
                harga_tambahan: Number(addon.harga_tambahan),
              })),
            })),
          };
        })
      );
    } catch {
      // Non-blocking fallback when bootstrap already loaded order items
    }
  }, []);

  const downloadNota = useCallback(async (order: Order) => {
    try {
      const lookup = currentUser?.role === 'Customer'
        ? { kode_pesanan: order.kodePesanan, no_kontak: order.noKontak }
        : { id_pesanan: order.id };
      const result = await postApi<{
        filename: string;
        mime_type: string;
        content_base64: string;
      }>(TsdEndpoints.pesanan.unduhNota, lookup);
      const binary = atob(result.content_base64);
      const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
      const blob = new Blob([bytes], { type: result.mime_type });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = result.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (error) {
      pushToast({
        type: 'error',
        title: 'Nota gagal diunduh',
        message: error instanceof Error ? error.message : 'Server tidak dapat membuat nota.',
      });
    }
  }, [currentUser, pushToast]);

  const getVerifiedPaidAmount = useCallback(
    (orderId: number) =>
      payments
        .filter((p) => p.pesananId === orderId && p.status === 'Diterima')
        .reduce((sum, p) => sum + p.nominal, 0),
    [payments]
  );

  const getRemainingBalance = useCallback(
    (order: Order) => {
      const paid = getVerifiedPaidAmount(order.id);
      return Math.max(0, order.totalHarga - paid);
    },
    [getVerifiedPaidAmount]
  );

  const createOrder = useCallback(
    async (payload: {
      idCabang?: number;
      namaPelanggan: string;
      noKontak: string;
      kanal: OrderChannel;
      metodePengambilan?: DeliveryMethod;
      alamatPengiriman?: string;
      tanggalAcara: string;
      waktuAcara: string;
      catatan: string;
      items: { produkId: number; jumlahPorsi: number; opsiAddonIds?: number[] }[];
    }) => {
      const targetBranchId = currentUser?.role === 'Admin'
        ? (currentUser.idCabang ?? 1)
        : (payload.idCabang ?? 1);
      const targetBranch = branches.find((b) => b.id === targetBranchId);
      const isBranchOpen = targetBranch
        ? targetBranch.statusOperasional !== 'TUTUP'
        : effectiveStoreStatus.isOpen;
      if (!isBranchOpen) {
        return {
          ok: false,
          error:
            `Pemesanan di ${targetBranch?.nama ?? 'cabang ini'} sedang ditutup sehingga pesanan baru tidak dapat dibuat saat ini.`,
        };
      }
      if (payload.items.length === 0) {
        return { ok: false, error: 'Pilih minimal satu paket katering.' };
      }

      try {
        const response = await postApi<{
          id_pesanan: number;
          kode_pesanan: string;
          status_pesanan: string;
          total_tagihan: string;
          nominal_dp?: string;
          sisa_pembayaran?: string;
          persen_dp?: number;
          rincian?: Array<{
            id_detail: number;
            id_produk: number;
            nama_paket: string;
            jumlah_porsi: number;
            harga_satuan: string;
            subtotal: string;
            addons?: Array<{ id_opsi: number; nama_opsi: string; harga_tambahan: string | number }>;
          }>;
          nota: { nomor_nota: string; nominal_dp: string; sisa_pembayaran: string };
        }>(TsdEndpoints.pesanan.buat, {
          id_cabang: targetBranchId,
          nama_pelanggan: payload.namaPelanggan.trim(),
          no_kontak: payload.noKontak.trim(),
          tanggal_acara: payload.tanggalAcara,
          waktu_acara: payload.waktuAcara,
          catatan: payload.catatan.trim() || null,
          kanal: payload.kanal === 'Online' ? 'ONLINE' : 'DATANG_LANGSUNG',
          metode_pengambilan: payload.metodePengambilan === 'Delivery' ? 'DELIVERY' : 'AMBIL_SENDIRI',
          alamat_pengiriman: payload.metodePengambilan === 'Delivery' ? (payload.alamatPengiriman?.trim() || null) : null,
          detail: payload.items.map((item) => ({
            id_produk: item.produkId,
            jumlah_porsi: item.jumlahPorsi,
            opsi_addon_ids: item.opsiAddonIds ?? [],
          })),
        });
        const builtItems = response.rincian
          ? response.rincian.map((row) => {
              const product = products.find((item) => item.id === row.id_produk);
              return {
                idDetail: row.id_detail,
                produkId: row.id_produk,
                namaProduk: row.nama_paket,
                jenisPaket: product?.jenis ?? 'Makan Berat',
                hargaPerPorsi: Number(row.harga_satuan),
                jumlahPorsi: row.jumlah_porsi,
                subtotal: Number(row.subtotal),
                addons: (row.addons ?? []).map((addon) => ({
                  id_opsi: addon.id_opsi,
                  nama_opsi: addon.nama_opsi,
                  harga_tambahan: Number(addon.harga_tambahan),
                })),
              };
            })
          : payload.items.map((row) => {
              const product = products.find((item) => item.id === row.produkId);
              if (!product) throw new Error('Paket yang dipesan tidak ditemukan pada katalog.');
              return {
                produkId: product.id,
                namaProduk: product.nama,
                jenisPaket: product.jenis,
                hargaPerPorsi: product.hargaPerPorsi,
                jumlahPorsi: row.jumlahPorsi,
                subtotal: product.hargaPerPorsi * row.jumlahPorsi,
                addons: [],
              };
            });
        const totalHarga = Number(response.total_tagihan);
        const createdAt = new Date().toISOString();
        const newOrder: Order = {
          id: response.id_pesanan,
          kodePesanan: response.kode_pesanan,
          idCabang: targetBranchId,
          kodeCabang: targetBranch?.kode,
          namaCabang: targetBranch?.nama,
          alamatCabang: targetBranch?.alamat,
          kontakCabang: targetBranch?.noKontak,
          nomorNota: response.nota.nomor_nota,
          pelangganId: currentUser?.id ?? null,
          namaPelanggan: payload.namaPelanggan.trim(),
          noKontak: payload.noKontak.trim(),
          kanal: payload.kanal,
          metodePengambilan: payload.metodePengambilan ?? 'Ambil Sendiri',
          alamatPengiriman: payload.metodePengambilan === 'Delivery' ? (payload.alamatPengiriman?.trim() || '') : '',
          tanggalAcara: payload.tanggalAcara,
          waktuAcara: payload.waktuAcara,
          catatan: payload.catatan.trim(),
          items: builtItems,
          totalHarga,
          dpMinimumNota: Number(response.nota.nominal_dp),
          sisaAwalNota: Number(response.nota.sisa_pembayaran),
          statusPesanan: 'Menunggu DP',
          statusPembayaran: 'Belum Bayar',
          stokSudahDipotong: false,
          dibuatPada: createdAt,
          riwayatStatus: [{ status: 'Menunggu DP', waktuWib: createdAt }],
        };
        setOrders((prev) => [newOrder, ...prev]);
        setOrderDraft(null);
        pushToast({
          type: 'success',
          title: 'Pesanan Berhasil Dibuat',
          message: `Kode pesanan Anda: ${response.kode_pesanan}`,
        });
        void refreshBootstrap().catch((error: unknown) => {
          pushToast({
            type: 'warning',
            title: 'Pesanan tersimpan',
            message: error instanceof Error ? error.message : 'Gagal memperbarui data terbaru.',
          });
        });
        return { ok: true, order: newOrder };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal membuat pesanan.',
        };
      }
    },
    [branches, currentUser, effectiveStoreStatus.isOpen, products, pushToast, refreshBootstrap]
  );

  const uploadPaymentProof = useCallback(
    async (payload: {
      orderId: number;
      jenis: PaymentType;
      metode: Exclude<PaymentMethod, 'Tunai'>;
      nominal: number;
      buktiUrl: string;
      buktiNamaFile: string;
    }) => {
      const order = orders.find((o) => o.id === payload.orderId);
      if (!order) return { ok: false, error: 'Pesanan tidak ditemukan.' };
      if (order.statusPesanan === 'Dibatalkan') {
        return {
          ok: false,
          error: 'Pesanan yang sudah dibatalkan tidak menerima unggahan pembayaran.',
        };
      }
      if (order.statusPembayaran === 'Lunas') {
        return { ok: false, error: 'Pesanan sudah berstatus Lunas.' };
      }

      const existingPendingSameType = payments.some(
        (p) =>
          p.pesananId === order.id &&
          p.jenis === payload.jenis &&
          p.status === 'Menunggu Verifikasi'
      );
      if (existingPendingSameType) {
        return {
          ok: false,
          error: `Pembayaran ${payload.jenis} untuk pesanan ini sedang menunggu verifikasi pengelola.`,
        };
      }

      const remaining = getRemainingBalance(order);
      if (payload.jenis === 'DP') {
        if (payload.nominal < order.dpMinimumNota || payload.nominal > remaining) {
          return {
            ok: false,
            error: `Nominal DP harus antara DP minimum dan total sisa tagihan.`,
          };
        }
      } else {
        if (payload.nominal !== remaining) {
          return {
            ok: false,
            error: `Nominal pelunasan harus sama dengan sisa pembayaran saat ini.`,
          };
        }
      }

      try {
        const formData = new FormData();
        formData.append('jenis', payload.jenis === 'DP' ? 'DP' : 'PELUNASAN');
        formData.append('metode', payload.metode === 'QRIS' ? 'QRIS' : 'TRANSFER');
        formData.append('nominal', String(payload.nominal));
        formData.append('file_bukti', dataUrlToFile(payload.buktiUrl, payload.buktiNamaFile));
        const result = await mutateApi<{ id_pembayaran: number; status: string }>(
          'POST',
          TsdEndpoints.pesanan.unggahBukti(order.id),
          formData
        );
        const nowIso = new Date().toISOString();
        setPayments((prev) => [{
          id: result.id_pembayaran,
          pesananId: order.id,
          kodePesanan: order.kodePesanan,
          jenis: payload.jenis,
          metode: payload.metode,
          nominal: payload.nominal,
          buktiUrl: payload.buktiUrl,
          buktiNamaFile: payload.buktiNamaFile,
          waktuUnggah: nowIso,
          status: 'Menunggu Verifikasi',
        }, ...prev]);
        void refreshBootstrap().catch((error: unknown) => {
          pushToast({
            type: 'warning',
            title: 'Bukti tersimpan',
            message: error instanceof Error ? error.message : 'Gagal memperbarui status pembayaran.',
          });
        });
        pushToast({
          type: 'success',
          title: 'Bukti Pembayaran Terunggah',
          message: 'Pengelola akan mencocokkan bukti dengan mutasi dana secara manual.',
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal mengunggah bukti pembayaran.',
        };
      }
    },
    [getRemainingBalance, orders, payments, pushToast, refreshBootstrap]
  );

  const verifyPayment = useCallback(
    async (payload: { paymentId: number; approved: boolean; alasanPenolakan?: string }) => {
      const target = payments.find((p) => p.id === payload.paymentId);
      if (!target) return { ok: false, error: 'Data pembayaran tidak ditemukan.' };
      if (target.status !== 'Menunggu Verifikasi') {
        return { ok: false, error: 'Pembayaran ini sudah diproses.' };
      }
      if (!payload.approved) {
        const reason = (payload.alasanPenolakan ?? '').trim();
        if (!reason) {
          return { ok: false, error: 'Alasan penolakan wajib diisi.' };
        }
        if (reason.length > 255) {
          return { ok: false, error: 'Alasan penolakan maksimal 255 karakter.' };
        }
      }

      try {
        await postApi(TsdEndpoints.admin.verifikasiPembayaran(payload.paymentId), {
          keputusan: payload.approved ? 'DITERIMA' : 'DITOLAK',
          alasan_penolakan: payload.approved ? undefined : payload.alasanPenolakan?.trim(),
        });
        await refreshBootstrap();
        pushToast({
          type: payload.approved ? 'success' : 'warning',
          title: payload.approved ? 'Pembayaran Diterima' : 'Pembayaran Ditolak',
          message: `Pesanan ${target.kodePesanan} berhasil diperbarui.`,
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Verifikasi pembayaran gagal.',
        };
      }
    },
    [payments, pushToast, refreshBootstrap]
  );

  const recordCashPayment = useCallback(
    async (payload: { orderId: number; jenis: PaymentType; nominal: number }) => {
      const order = orders.find((o) => o.id === payload.orderId);
      if (!order) return { ok: false, error: 'Pesanan tidak ditemukan.' };
      if (order.kanal !== 'Datang Langsung') {
        return {
          ok: false,
          error: 'Pembayaran tunai hanya tersedia untuk pesanan kanal Datang Langsung.',
        };
      }
      if (order.statusPesanan === 'Dibatalkan') {
        return { ok: false, error: 'Pesanan yang dibatalkan tidak dapat dibayar.' };
      }

      const remaining = getRemainingBalance(order);
      if (remaining <= 0) {
        return { ok: false, error: 'Pesanan sudah lunas.' };
      }
      if (payload.jenis === 'DP') {
        if (payload.nominal < order.dpMinimumNota || payload.nominal > remaining) {
          return {
            ok: false,
            error: 'Nominal DP tunai harus antara DP minimum dan sisa tagihan.',
          };
        }
      } else if (payload.nominal !== remaining) {
        return {
          ok: false,
          error: 'Nominal pelunasan tunai harus sama dengan sisa tagihan.',
        };
      }

      try {
        await postApi(TsdEndpoints.admin.catatTunai(order.id), {
          jenis: payload.jenis === 'DP' ? 'DP' : 'PELUNASAN',
          nominal: payload.nominal.toFixed(2),
        });
        await refreshBootstrap();
        pushToast({
          type: 'success',
          title: 'Pembayaran Tunai Dicatat',
          message: `Pembayaran tunai untuk ${order.kodePesanan} berhasil tercatat.`,
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Pembayaran tunai gagal dicatat.',
        };
      }
    },
    [getRemainingBalance, orders, pushToast, refreshBootstrap]
  );

  const computeOrderInventoryNeeds = useCallback(
    (order: Order) => {
      const map = new Map<number, number>();
      const addonRecipeMap = new Map<number, Array<{ id_item: number; jumlah_per_porsi: number }>>();
      for (const group of addonGroups) {
        for (const opt of group.opsi) {
          addonRecipeMap.set(
            opt.id_opsi,
            (opt.komposisi ?? []).map((comp) => ({
              id_item: comp.id_item,
              jumlah_per_porsi: Number(comp.jumlah_per_porsi),
            }))
          );
        }
      }

      for (const line of order.items) {
        const prod = products.find((p) => p.id === line.produkId);
        if (prod) {
          for (const comp of prod.komposisi) {
            const prev = map.get(comp.itemId) ?? 0;
            map.set(
              comp.itemId,
              Number((prev + comp.jumlahPerPorsi * line.jumlahPorsi).toFixed(3))
            );
          }
        }
        if (line.addons && line.addons.length > 0) {
          for (const addon of line.addons) {
            const recipe = addonRecipeMap.get(addon.id_opsi) ?? [];
            for (const comp of recipe) {
              const prev = map.get(comp.id_item) ?? 0;
              map.set(
                comp.id_item,
                Number((prev + comp.jumlah_per_porsi * line.jumlahPorsi).toFixed(3))
              );
            }
          }
        }
      }
      return map;
    },
    [addonGroups, products]
  );

  const advanceOrderStatus = useCallback(
    async (orderId: number) => {
      const order = orders.find((o) => o.id === orderId);
      if (!order) return { ok: false, error: 'Pesanan tidak ditemukan.' };

      const flow: OrderStatus[] = [
        'Menunggu DP',
        'Pesanan Baru',
        'Mulai Dimasak',
        'Sedang Dipacking',
        order.metodePengambilan === 'Delivery' ? 'Sedang Dikirim' : 'Siap Diambil',
        'Pesanan Selesai',
      ];
      const idx = flow.indexOf(order.statusPesanan);
      if (idx === -1 || idx >= flow.length - 1) {
        return { ok: false, error: 'Pesanan sudah berada pada status akhir.' };
      }

      if (order.statusPesanan === 'Menunggu DP') {
        return {
          ok: false,
          error:
            'DP harus diterima dan diverifikasi terlebih dahulu sebelum masuk ke Pesanan Baru.',
        };
      }

      const nextStatus = flow[idx + 1];

      if (nextStatus === 'Mulai Dimasak') {
        if (
          order.statusPembayaran !== 'DP Diterima' &&
          order.statusPembayaran !== 'Lunas'
        ) {
          return {
            ok: false,
            error: 'DP harus sudah diterima sebelum produksi dimulai.',
          };
        }

        if (!order.stokSudahDipotong) {
          const needs = computeOrderInventoryNeeds(order);
          const shortages: StockShortage[] = [];
          needs.forEach((needed, itemId) => {
            const inv = inventory.find((i) => i.id === itemId);
            const available = inv ? inv.stok : 0;
            if (available < needed) {
              shortages.push({
                itemId,
                nama: inv ? inv.nama : `Item #${itemId}`,
                satuan: inv ? inv.satuan : 'pcs',
                dibutuhkan: needed,
                tersedia: available,
                kekurangan: Number((needed - available).toFixed(3)),
              });
            }
          });

          if (shortages.length > 0) {
            return {
              ok: false,
              error:
                'Stok bahan atau kemasan tidak mencukupi untuk memulai produksi.',
              shortages,
            };
          }

        }
      }

      if (nextStatus === 'Pesanan Selesai' && order.statusPembayaran !== 'Lunas') {
        return {
          ok: false,
          error: 'Pesanan Selesai hanya dapat dipilih setelah pembayaran Lunas.',
        };
      }

      const statusMap: Record<OrderStatus, string> = {
        'Menunggu DP': 'MENUNGGU_DP',
        'Pesanan Baru': 'PESANAN_BARU',
        'Mulai Dimasak': 'MULAI_DIMASAK',
        'Sedang Dipacking': 'SEDANG_DIPACKING',
        'Siap Diambil': 'SIAP_DIAMBIL',
        'Sedang Dikirim': 'SEDANG_DIKIRIM',
        'Pesanan Selesai': 'SELESAI',
        Dibatalkan: 'DIBATALKAN',
      };
      try {
        await mutateApi(
          'PATCH',
          TsdEndpoints.admin.ubahStatusPesanan(orderId),
          { status_baru: statusMap[nextStatus] }
        );
        await refreshBootstrap();
        pushToast({
          type: 'success',
          title: 'Status Pesanan Diperbarui',
          message: `${order.kodePesanan} kini berstatus ${nextStatus}.`,
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Status pesanan gagal diperbarui.',
        };
      }
    },
    [computeOrderInventoryNeeds, inventory, orders, pushToast, refreshBootstrap]
  );

  const updateOrderPickupDate = useCallback(
    async (payload: { orderId: number; tanggalAcara: string; waktuAcara?: string }) => {
      try {
        await mutateApi(
          'PATCH',
          TsdEndpoints.pesanan.ubahJadwal(payload.orderId),
          {
            tanggal_acara: payload.tanggalAcara,
            ...(payload.waktuAcara ? { waktu_acara: payload.waktuAcara } : {}),
          }
        );
        await refreshBootstrap();
        pushToast({
          type: 'success',
          title: 'Tanggal Pengambilan Diperbarui',
          message: 'Jadwal pengambilan pesanan berhasil diperbarui.',
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error:
            error instanceof Error
              ? error.message
              : 'Gagal mengubah tanggal pengambilan pesanan.',
        };
      }
    },
    [pushToast, refreshBootstrap]
  );

  const saveSupplier = useCallback(
    async (payload: {
      id?: number;
      kodeSupplier: string;
      namaSupplier: string;
      namaKontak?: string;
      noKontak?: string;
      alamat?: string;
      catatan?: string;
      aktif?: boolean;
    }) => {
      try {
        const body = {
          kode_supplier: payload.kodeSupplier.trim().toUpperCase(),
          nama_supplier: payload.namaSupplier.trim(),
          nama_kontak: payload.namaKontak?.trim() || null,
          no_kontak: payload.noKontak?.trim() || null,
          alamat: payload.alamat?.trim() || null,
          catatan: payload.catatan?.trim() || null,
          aktif: payload.aktif ?? true,
        };
        if (payload.id) {
          await mutateApi('PUT', TsdEndpoints.admin.ubahSupplier(payload.id), body);
        } else {
          await postApi(TsdEndpoints.admin.buatSupplier, body);
        }
        await refreshBootstrap();
        pushToast({
          type: 'success',
          title: payload.id ? 'Supplier Diperbarui' : 'Supplier Ditambahkan',
          message: `${body.nama_supplier} berhasil disimpan.`,
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal menyimpan supplier.',
        };
      }
    },
    [pushToast, refreshBootstrap]
  );

  const setSupplierActive = useCallback(
    async (idSupplier: number, aktif: boolean) => {
      try {
        await mutateApi('PATCH', TsdEndpoints.admin.aktifSupplier(idSupplier), { aktif });
        await refreshBootstrap();
        pushToast({
          type: 'success',
          title: aktif ? 'Supplier Diaktifkan' : 'Supplier Dinonaktifkan',
          message: 'Status supplier berhasil diperbarui.',
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal mengubah status supplier.',
        };
      }
    },
    [pushToast, refreshBootstrap]
  );

  const createSupplierPurchase = useCallback(
    async (payload: {
      idCabang?: number;
      idSupplier: number;
      tanggalBeli: string;
      catatan?: string;
      items: Array<{ idItem: number; jumlah: number; hargaSatuan: number }>;
    }) => {
      try {
        const res = await postApi<{ nomor_pembelian: string }>(
          TsdEndpoints.admin.buatPembelianSupplier,
          {
            ...(payload.idCabang ? { id_cabang: payload.idCabang } : {}),
            id_supplier: payload.idSupplier,
            tanggal_beli: payload.tanggalBeli,
            catatan: payload.catatan?.trim() || null,
            items: payload.items.map((it) => ({
              id_item: it.idItem,
              jumlah: it.jumlah.toFixed(3),
              harga_satuan: it.hargaSatuan.toFixed(2),
            })),
          }
        );
        await refreshBootstrap();
        pushToast({
          type: 'success',
          title: 'Restock Supplier Tersimpan',
          message: `Nomor pembelian ${res.nomor_pembelian} berhasil dicatat dan stok cabang telah bertambah.`,
        });
        return { ok: true, nomorPembelian: res.nomor_pembelian };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal mencatat pembelian supplier.',
        };
      }
    },
    [pushToast, refreshBootstrap]
  );

  const saveEmployee = useCallback(
    async (payload: {
      id?: number;
      kodePegawai: string;
      namaLengkap: string;
      email: string;
      noKontak?: string;
      jabatan: JabatanPegawai;
      idCabang: number | null;
      gajiPokok: number;
      tanggalMasuk: string;
      noRekening?: string;
      aktif?: boolean;
    }) => {
      try {
        if (payload.id) {
          await mutateApi('PUT', TsdEndpoints.admin.ubahPegawai(payload.id), {
            nama_lengkap: payload.namaLengkap.trim(),
            no_kontak: payload.noKontak?.trim() || null,
            jabatan: payload.jabatan,
            id_cabang: payload.idCabang,
            gaji_pokok: payload.gajiPokok.toFixed(2),
            tanggal_masuk: payload.tanggalMasuk,
            no_rekening: payload.noRekening?.trim() || null,
            aktif: payload.aktif ?? true,
          });
        } else {
          await postApi(TsdEndpoints.admin.buatPegawai, {
            kode_pegawai: payload.kodePegawai.trim().toUpperCase(),
            nama_lengkap: payload.namaLengkap.trim(),
            email: payload.email.trim().toLowerCase(),
            no_kontak: payload.noKontak?.trim() || null,
            jabatan: payload.jabatan,
            id_cabang: payload.idCabang,
            gaji_pokok: payload.gajiPokok.toFixed(2),
            tanggal_masuk: payload.tanggalMasuk,
            no_rekening: payload.noRekening?.trim() || null,
          });
        }
        await refreshBootstrap();
        pushToast({
          type: 'success',
          title: payload.id ? 'Data Pegawai Diperbarui' : 'Pegawai Ditambahkan',
          message: `${payload.namaLengkap.trim()} (${payload.jabatan}) berhasil disimpan.`,
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal menyimpan data pegawai.',
        };
      }
    },
    [pushToast, refreshBootstrap]
  );

  const createPayroll = useCallback(
    async (payload: {
      idPegawai: number;
      periode: string;
      gajiPokok: number;
      tunjangan: number;
      potongan: number;
      metodeBayar: 'TRANSFER' | 'TUNAI';
      catatan?: string;
    }) => {
      try {
        const res = await postApi<{ nomor_slip: string }>(
          TsdEndpoints.admin.buatPenggajian,
          {
            id_pegawai: payload.idPegawai,
            periode: payload.periode,
            gaji_pokok: payload.gajiPokok.toFixed(2),
            tunjangan: payload.tunjangan.toFixed(2),
            potongan: payload.potongan.toFixed(2),
            metode_bayar: payload.metodeBayar,
            catatan: payload.catatan?.trim() || null,
          }
        );
        await refreshBootstrap();
        pushToast({
          type: 'success',
          title: 'Slip Gaji Dibuat',
          message: `Slip gaji ${res.nomor_slip} berhasil dicatat.`,
        });
        return { ok: true, nomorSlip: res.nomor_slip };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal membuat slip gaji.',
        };
      }
    },
    [pushToast, refreshBootstrap]
  );

  const markPayrollPaid = useCallback(
    async (idPenggajian: number, metodeBayar?: 'TRANSFER' | 'TUNAI') => {
      try {
        await mutateApi('PATCH', TsdEndpoints.admin.bayarPenggajian(idPenggajian), {
          ...(metodeBayar ? { metode_bayar: metodeBayar } : {}),
        });
        await refreshBootstrap();
        pushToast({
          type: 'success',
          title: 'Gaji Dibayarkan',
          message: 'Status slip gaji berhasil diperbarui menjadi Dibayar.',
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Gagal memperbarui status gaji.',
        };
      }
    },
    [pushToast, refreshBootstrap]
  );

  const cancelOrderByCustomer = useCallback(
    async (orderId: number) => {
      const order = orders.find((o) => o.id === orderId);
      if (!order) return { ok: false, error: 'Pesanan tidak ditemukan.' };
      if (!currentUser || order.pelangganId !== currentUser.id) {
        return { ok: false, error: 'Anda tidak memiliki akses membatalkan pesanan ini.' };
      }
      if (order.statusPesanan !== 'Menunggu DP' || order.statusPembayaran !== 'Belum Bayar') {
        return { ok: false, error: 'Pesanan tidak memenuhi syarat pembatalan mandiri.' };
      }
      const hasUploads = payments.some((p) => p.pesananId === order.id);
      if (hasUploads) {
        return {
          ok: false,
          error: 'Pesanan yang sudah memiliki unggahan bukti tidak dapat dibatalkan mandiri.',
        };
      }
      const elapsedMs = Date.now() - new Date(order.dibuatPada).getTime();
      if (elapsedMs > 8 * 60 * 1000) {
        return {
          ok: false,
          error: 'Batas waktu 8 menit pembatalan mandiri telah berakhir.',
        };
      }

      try {
        await postApi(TsdEndpoints.pesanan.batal(orderId), {
          alasan_pembatalan: 'Dibatalkan mandiri oleh pelanggan dalam batas waktu 8 menit.',
        });
        await refreshBootstrap();
        pushToast({
          type: 'info',
          title: 'Pesanan Dibatalkan',
          message: `Pesanan ${order.kodePesanan} telah dibatalkan.`,
        });
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Pesanan tidak dapat dibatalkan.',
        };
      }
    },
    [currentUser, orders, payments, pushToast, refreshBootstrap]
  );

  const cancelOrderByAdmin = useCallback(
    async (orderId: number, alasan: string) => {
      const order = orders.find((o) => o.id === orderId);
      if (!order) return { ok: false, error: 'Pesanan tidak ditemukan.' };
      if (!alasan.trim()) return { ok: false, error: 'Alasan pembatalan wajib diisi.' };
      if (order.statusPesanan === 'Pesanan Selesai' || order.statusPesanan === 'Dibatalkan') {
        return { ok: false, error: 'Pesanan pada tahap akhir tidak dapat dibatalkan.' };
      }

      const shouldRestock =
        order.stokSudahDipotong &&
        (order.statusPesanan === 'Mulai Dimasak' ||
          order.statusPesanan === 'Sedang Dipacking' ||
          order.statusPesanan === 'Siap Diambil' ||
          order.statusPesanan === 'Sedang Dikirim');

      const summaryParts: string[] = [];
      if (shouldRestock) summaryParts.push('stok bahan/kemasan dikembalikan');
      else summaryParts.push('tidak ada pengembalian stok');
      const voidCount = payments.filter(
        (payment) => payment.pesananId === order.id && payment.status === 'Menunggu Verifikasi'
      ).length;
      if (voidCount > 0) summaryParts.push(`${voidCount} pembayaran menunggu diubah menjadi VOID`);
      summaryParts.push('pembayaran yang sudah diterima tetap tercatat');

      try {
        await mutateApi(
          'PATCH',
          TsdEndpoints.admin.ubahStatusPesanan(orderId),
          { status_baru: 'DIBATALKAN', alasan_pembatalan: alasan.trim() }
        );
        await refreshBootstrap();
        pushToast({
          type: 'warning',
          title: 'Pesanan Dibatalkan',
          message: `${order.kodePesanan} dibatalkan (${summaryParts.join(', ')}).`,
        });
        return { ok: true, summary: summaryParts.join(', ') };
      } catch (error) {
        return {
          ok: false,
          error: error instanceof Error ? error.message : 'Pembatalan pesanan gagal.',
        };
      }
    },
    [orders, payments, pushToast, refreshBootstrap]
  );

  const isAccountLocked = Boolean(lockedUntil && nowTick < lockedUntil);

  const value: AppContextValue = useMemo(
    () => ({
      authReady,
      currentUser,
      users,
      failedLoginAttempts,
      lockedUntil,
      isAccountLocked,
      sessionTimeoutMinutes: 60,
      orderDraft,
      setOrderDraft,
      login,
      requestRegisterOtp,
      registerCustomer,
      requestForgotPasswordOtp,
      resetForgotPassword,
      logout,
      simulateSessionExpired,
      resetCustomerPassword,
      persenDp,
      branches,
      operationalSettings,
      operationalSettingsByBranch,
      effectiveStoreStatus,
      saveOperationalSettings,
      products,
      addonGroups,
      fetchProductDetail,
      saveProduct,
      toggleProductActive,
      attachProductAddonGroup,
      detachProductAddonGroup,
      inventory,
      logOpenStockInput,
      searchInventoryItems,
      createInventoryItem,
      updateInventoryItem,
      setInventoryItemActive,
      mutateInventory,
      orders,
      payments,
      computeOrderInventoryNeeds,
      getVerifiedPaidAmount,
      getRemainingBalance,
      getOrderPayments,
      fetchPaymentProof,
      fetchAdminOrderDetail,
      downloadNota,
      createOrder,
      uploadPaymentProof,
      verifyPayment,
      recordCashPayment,
      advanceOrderStatus,
      cancelOrderByCustomer,
      updateOrderPickupDate,
      cancelOrderByAdmin,
      suppliers,
      supplierPurchases,
      saveSupplier,
      setSupplierActive,
      createSupplierPurchase,
      employees,
      payrolls,
      saveEmployee,
      createPayroll,
      markPayrollPaid,
      toasts,
      pushToast,
      dismissToast,
    }),
    [
      authReady,
      currentUser,
      users,
      failedLoginAttempts,
      lockedUntil,
      isAccountLocked,
      orderDraft,
      login,
      requestRegisterOtp,
      registerCustomer,
      requestForgotPasswordOtp,
      resetForgotPassword,
      logout,
      simulateSessionExpired,
      resetCustomerPassword,
      persenDp,
      branches,
      operationalSettings,
      operationalSettingsByBranch,
      effectiveStoreStatus,
      saveOperationalSettings,
      products,
      addonGroups,
      fetchProductDetail,
      saveProduct,
      toggleProductActive,
      attachProductAddonGroup,
      detachProductAddonGroup,
      inventory,
      logOpenStockInput,
      searchInventoryItems,
      createInventoryItem,
      updateInventoryItem,
      setInventoryItemActive,
      mutateInventory,
      orders,
      payments,
      computeOrderInventoryNeeds,
      getVerifiedPaidAmount,
      getRemainingBalance,
      getOrderPayments,
      fetchPaymentProof,
      fetchAdminOrderDetail,
      downloadNota,
      createOrder,
      uploadPaymentProof,
      verifyPayment,
      recordCashPayment,
      advanceOrderStatus,
      cancelOrderByCustomer,
      updateOrderPickupDate,
      cancelOrderByAdmin,
      suppliers,
      supplierPurchases,
      saveSupplier,
      setSupplierActive,
      createSupplierPurchase,
      employees,
      payrolls,
      saveEmployee,
      createPayroll,
      markPayrollPaid,
      toasts,
      pushToast,
      dismissToast,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp harus digunakan di dalam AppProvider.');
  return ctx;
}
