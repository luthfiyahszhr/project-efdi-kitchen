import React, { useEffect, useMemo, useState } from 'react';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  AlertCircle,
  Clock,
  Eye,
  Filter,
  Globe,
  Hash,
  Layers,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  User,
} from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout';
import { Pagination } from '../../components/ui/DataDisplay';
import {
  EmptyState,
  Modal,
  SkeletonTable,
} from '../../components/ui/Feedback';
import {
  Button,
  DatePicker,
  Input,
  Select,
} from '../../components/ui/FormControls';
import { postApi, TsdEndpoints } from '../../services/api';
import type {
  AuditLogFilterPayload,
  AuditLogItem,
  Role,
} from '../../types/domain';
import { addDaysIso, getWibParts } from '../../utils/format';

const SHORT_BULAN_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const ENTITAS_OPTIONS = [
  { value: '', label: 'Semua Entitas' },
  { value: 'Pesanan', label: 'Pesanan' },
  { value: 'Pembayaran', label: 'Pembayaran' },
  { value: 'Produk', label: 'Produk' },
  { value: 'ItemInventaris', label: 'ItemInventaris' },
  { value: 'Pengguna', label: 'Pengguna' },
  { value: 'GrupAddOn', label: 'GrupAddOn' },
  { value: 'OpsiAddOn', label: 'OpsiAddOn' },
  { value: 'PengaturanPemesanan', label: 'PengaturanPemesanan' },
  { value: 'UlasanProduk', label: 'UlasanProduk' },
  { value: 'LogAktivitas', label: 'LogAktivitas' },
];

const COMMON_AKSI_SUGGESTIONS = [
  'LOGIN_SUCCESS',
  'LOGIN_FAILED',
  'LOGOUT',
  'RESET_PASSWORD',
  'PESANAN_DIBUAT',
  'STATUS_PESANAN_DIUBAH',
  'PRODUKSI_DIMULAI',
  'PESANAN_DIBATALKAN',
  'UNGGAH_BUKTI',
  'PEMBAYARAN_DITERIMA',
  'PEMBAYARAN_DITOLAK',
  'PEMBAYARAN_TUNAI_DICATAT',
  'PRODUK_TAMBAH',
  'PRODUK_UBAH',
  'PRODUK_ADDON_PASANG',
  'PRODUK_ADDON_LEPAS',
  'ITEM_INVENTARIS_DIBUAT',
  'ITEM_INVENTARIS_DIUBAH',
  'ITEM_INVENTARIS_DIAKTIFKAN',
  'ITEM_INVENTARIS_DINONAKTIFKAN',
  'STOK_DIMUTASI',
  'STOK_PENAMBAHAN',
  'STOK_PENGURANGAN_MANUAL',
  'STOK_KOREKSI',
  'BATAS_MINIMUM_DIUBAH',
  'PENGATURAN_OPERASIONAL_DIUBAH',
  'PENGGUNA_TAMBAH',
  'PENGGUNA_UBAH',
  'AKSES_AUDIT_DITOLAK',
];

const PAGE_SIZE_OPTIONS = [10, 20, 50];
const MAX_BARIS_OPTIONS = [200, 500, 1000];

function formatAuditTimestampWib(isoTimestamp: string): string {
  if (!isoTimestamp) return '—';
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return isoTimestamp;
  const wib = getWibParts(parsed);
  const pad = (n: number) => String(n).padStart(2, '0');
  const monthLabel = SHORT_BULAN_ID[wib.month - 1] ?? pad(wib.month);
  return `${pad(wib.day)} ${monthLabel} ${wib.year}, ${pad(wib.hours)}.${pad(wib.minutes)}.${pad(wib.seconds)} WIB`;
}

function getActionBadgeStyle(aksi: string): string {
  const upper = aksi.toUpperCase();
  if (
    upper.includes('DITOLAK') ||
    upper.includes('GAGAL') ||
    upper.includes('FAILED') ||
    upper.includes('BATAL') ||
    upper.includes('HAPUS') ||
    upper.includes('DELETE') ||
    upper.includes('VOID') ||
    upper.includes('LOCK')
  ) {
    return 'border-[#FECDCA] bg-[#FDECEC] text-[#B42318]';
  }
  if (upper === 'LOGOUT') {
    return 'border-[#DFDBD0] bg-[#F4F2EC] text-[#525E54]';
  }
  if (
    upper.includes('UBAH') ||
    upper.includes('KOREKSI') ||
    upper.includes('NONAKTIF') ||
    upper.includes('LEPAS') ||
    upper.includes('RESET') ||
    upper.includes('KURANG') ||
    upper.includes('MUTASI') ||
    upper.includes('BATAS_MINIMUM')
  ) {
    return 'border-[#F3D88C] bg-[#FEF7E0] text-[#855800]';
  }
  if (
    upper.includes('LOGIN') ||
    upper.includes('SUCCESS') ||
    upper.includes('TAMBAH') ||
    upper.includes('BUAT') ||
    upper.includes('TERIMA') ||
    upper.includes('SETUJU') ||
    upper.includes('PASANG') ||
    upper.includes('AKTIF') ||
    upper.includes('MULAI') ||
    upper.includes('SELESAI') ||
    upper.includes('BUKA') ||
    upper.includes('LIHAT') ||
    upper.includes('UNGGAH') ||
    upper.includes('DICATAT')
  ) {
    return 'border-[#C6D9C3] bg-[#EBF3EA] text-[#205236]';
  }
  return 'border-[#DFDBD0] bg-[#F4F2EC] text-[#525E54]';
}

function getRoleBadgeStyle(role: Role): string {
  if (role === 'Owner') {
    return 'border-[#C6D9C3] bg-[#EBF3EA] text-[#205236]';
  }
  if (role === 'Admin') {
    return 'border-[#F3D88C] bg-[#FEF7E0] text-[#855800]';
  }
  return 'border-[#DFDBD0] bg-[#F4F2EC] text-[#525E54]';
}

function formatJsonPayload(raw: string | null): string | null {
  if (raw === null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return JSON.stringify(parsed, null, 2);
  } catch {
    return trimmed;
  }
}

interface FilterFormState {
  aksi: string;
  entitas: string;
  dari: string;
  sampai: string;
  maxBaris: number;
}

const DEFAULT_FILTERS: FilterFormState = {
  aksi: '',
  entitas: '',
  dari: '',
  sampai: '',
  maxBaris: 200,
};

export const AdminAuditLogPage: React.FC = () => {
  const [formState, setFormState] = useState<FilterFormState>(DEFAULT_FILTERS);
  const [appliedFilters, setAppliedFilters] =
    useState<FilterFormState>(DEFAULT_FILTERS);
  const [pageSize, setPageSize] = useState<number>(20);
  const [page, setPage] = useState<number>(1);

  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [refreshNonce, setRefreshNonce] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [validationError, setValidationError] = useState<string>('');
  const [selectedLog, setSelectedLog] = useState<AuditLogItem | null>(null);

  useEffect(() => {
    let cancelled = false;
    const payload: AuditLogFilterPayload = {
      aksi: appliedFilters.aksi.trim() ? appliedFilters.aksi.trim() : null,
      entitas: appliedFilters.entitas.trim()
        ? appliedFilters.entitas.trim()
        : null,
      dari: appliedFilters.dari ? appliedFilters.dari : null,
      // Backend menggunakan rentang eksklusif [dari, sampai), sehingga +1 hari agar seluruh hari "Sampai Tanggal" tercakup.
      sampai: appliedFilters.sampai
        ? addDaysIso(appliedFilters.sampai, 1)
        : null,
      max_baris: appliedFilters.maxBaris,
    };

    void postApi<AuditLogItem[], AuditLogFilterPayload>(
      TsdEndpoints.admin.auditLog,
      payload
    )
      .then((data) => {
        if (cancelled) return;
        setLogs(Array.isArray(data) ? data : []);
        setErrorMsg('');
        window.requestAnimationFrame(() => {
          ScrollTrigger.refresh();
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setErrorMsg(
          error instanceof Error
            ? error.message
            : 'Gagal memuat data audit log aktivitas dari server.'
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [appliedFilters, refreshNonce]);

  const handleRefresh = () => {
    setIsLoading(true);
    setErrorMsg('');
    setRefreshNonce((prev) => prev + 1);
  };

  const totalPages = Math.max(1, Math.ceil(logs.length / pageSize));
  const safePage = Math.min(page, totalPages);

  const paginatedLogs = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return logs.slice(start, start + pageSize);
  }, [logs, pageSize, safePage]);

  const handleApplyFilter = (e: React.FormEvent) => {
    e.preventDefault();
    setValidationError('');

    if (formState.dari && formState.sampai && formState.sampai < formState.dari) {
      setValidationError(
        'Tanggal akhir harus sama dengan atau setelah tanggal mulai.'
      );
      return;
    }

    setPage(1);
    setIsLoading(true);
    setErrorMsg('');
    setAppliedFilters({ ...formState });
  };

  const handleReset = () => {
    setValidationError('');
    setFormState(DEFAULT_FILTERS);
    setPageSize(20);
    setPage(1);
    setIsLoading(true);
    setErrorMsg('');
    setAppliedFilters({ ...DEFAULT_FILTERS });
  };

  const hasActiveFilters = Boolean(
    appliedFilters.aksi.trim() ||
      appliedFilters.entitas.trim() ||
      appliedFilters.dari ||
      appliedFilters.sampai ||
      appliedFilters.maxBaris !== 200
  );

  const formattedOldData = selectedLog
    ? formatJsonPayload(selectedLog.data_lama)
    : null;
  const formattedNewData = selectedLog
    ? formatJsonPayload(selectedLog.data_baru)
    : null;

  return (
    <AdminLayout
      title="Audit Log Aktivitas"
      subtitle="Catatan append-only untuk autentikasi, transaksi pesanan, pembayaran, serta perubahan katalog dan stok."
    >
      {/* Editorial Owner Integrity Header */}
      <section className="rounded-2xl border border-[#DCE5DA] bg-white p-5 sm:p-6 shadow-2xs">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <p className="eyebrow-label inline-flex items-center gap-1.5 text-[#245C3D]">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              PANEL INTEGRITAS OWNER
            </p>
            <h2 className="font-brand text-2xl font-bold tracking-tight text-[#1D2820] sm:text-[28px]">
              Audit Log Aktivitas
            </h2>
            <p className="max-w-2xl text-sm leading-relaxed text-[#525E54]">
              Catatan append-only untuk autentikasi, transaksi pesanan, pembayaran,
              serta perubahan katalog dan stok.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#C6D9C3] bg-[#EBF3EA] px-4 py-2 text-xs font-semibold text-[#205236] tabular-nums">
              <span
                className="h-2 w-2 rounded-full bg-[#205236]"
                aria-hidden="true"
              />
              Total tercatat: <strong className="font-bold">{logs.length}</strong> log
            </span>
            <Button
              variant="outline"
              size="sm"
              loading={isLoading}
              disabled={isLoading}
              onClick={handleRefresh}
              aria-label="Muat ulang audit log"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Segarkan
            </Button>
          </div>
        </div>
      </section>

      {/* Structured Filter Card */}
      <section className="rounded-2xl border border-[#DCE5DA] bg-white p-5 sm:p-6 shadow-2xs">
        <form onSubmit={handleApplyFilter} noValidate className="space-y-4">
          <div className="flex items-center gap-2 border-b border-[#EFECE4] pb-3">
            <Filter className="h-4 w-4 text-[#245C3D]" aria-hidden="true" />
            <h3 className="text-sm font-bold text-[#1D2820]">
              Filter Pencarian Log
            </h3>
          </div>

          {validationError && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-xl border border-[#FECDCA] bg-[#FDECEC] p-3.5 text-xs font-semibold text-[#B42318]"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{validationError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-12">
            <div className="lg:col-span-3">
              <Input
                id="audit-filter-aksi"
                label="Aksi"
                list="audit-aksi-suggestions"
                maxLength={50}
                value={formState.aksi}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, aksi: e.target.value }))
                }
                placeholder="Contoh: LOGIN_SUCCESS, PRODUKSI_DIMULAI"
                helper="Cocokkan nama aksi secara persis atau pilih saran"
              />
              <datalist id="audit-aksi-suggestions">
                {COMMON_AKSI_SUGGESTIONS.map((aksiOpt) => (
                  <option key={aksiOpt} value={aksiOpt} />
                ))}
              </datalist>
            </div>

            <div className="lg:col-span-2">
              <Select
                id="audit-filter-entitas"
                label="Entitas"
                value={formState.entitas}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, entitas: e.target.value }))
                }
              >
                {ENTITAS_OPTIONS.map((opt) => (
                  <option key={opt.value || 'all'} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </Select>
            </div>

            <div className="lg:col-span-2">
              <DatePicker
                id="audit-filter-dari"
                label="Dari Tanggal"
                value={formState.dari}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, dari: e.target.value }))
                }
                helper="Mulai 00:00 WIB"
              />
            </div>

            <div className="lg:col-span-2">
              <DatePicker
                id="audit-filter-sampai"
                label="Sampai Tanggal"
                value={formState.sampai}
                min={formState.dari || undefined}
                onChange={(e) =>
                  setFormState((prev) => ({ ...prev, sampai: e.target.value }))
                }
                helper="Inklusif s.d. akhir hari WIB"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 sm:col-span-2 lg:col-span-3">
              <Select
                id="audit-page-size"
                label="Baris / Halaman"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
              >
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>
                    {size} baris
                  </option>
                ))}
              </Select>

              <Select
                id="audit-max-baris"
                label="Batas Ambil"
                value={formState.maxBaris}
                onChange={(e) =>
                  setFormState((prev) => ({
                    ...prev,
                    maxBaris: Number(e.target.value),
                  }))
                }
              >
                {MAX_BARIS_OPTIONS.map((limit) => (
                  <option key={limit} value={limit}>
                    {limit} log
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EFECE4] pt-4">
            <p className="text-xs text-[#525E54]">
              Diurutkan dari aktivitas terbaru (zona waktu <strong>WIB</strong>).
              Batas pengambilan maksimal 1.000 baris per permintaan.
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isLoading}
                onClick={handleReset}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Reset
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={isLoading}
                disabled={isLoading}
                className="bg-[#245C3D] hover:bg-[#1C4930]"
              >
                <Filter className="h-3.5 w-3.5" aria-hidden="true" />
                Terapkan Filter
              </Button>
            </div>
          </div>
        </form>
      </section>

      {/* Error Banner */}
      {errorMsg && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#FECDCA] bg-[#FDECEC] p-4 text-sm text-[#B42318]"
        >
          <div className="flex items-start gap-3">
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0"
              aria-hidden="true"
            />
            <div>
              <p className="font-bold">Gagal Memuat Audit Log</p>
              <p className="mt-0.5 text-xs text-[#7A271A]">{errorMsg}</p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Coba Lagi
          </Button>
        </div>
      )}

      {/* Audit Log Table / Loading / Empty */}
      {isLoading ? (
        <SkeletonTable rows={6} />
      ) : !errorMsg && logs.length === 0 ? (
        <EmptyState
          title="Tidak ada catatan audit log ditemukan"
          description={
            hasActiveFilters
              ? 'Tidak ada aktivitas yang cocok dengan kombinasi filter aksi, entitas, atau rentang tanggal yang dipilih.'
              : 'Belum ada aktivitas yang tercatat pada log sistem saat ini.'
          }
          action={
            hasActiveFilters ? (
              <Button variant="secondary" size="sm" onClick={handleReset}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Atur Ulang Filter
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-4">
          <section className="overflow-hidden rounded-2xl border border-[#DCE5DA] bg-white shadow-2xs">
            {/* Mobile Card List */}
            <div className="divide-y divide-[#EFECE4] md:hidden">
              {paginatedLogs.map((log) => (
                <div key={log.id_log} className="space-y-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="code-reference text-xs font-bold text-[#205236]">
                          #{log.id_log}
                        </span>
                        <span className="text-xs text-[#525E54] tabular-nums">
                          {formatAuditTimestampWib(log.waktu)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-[#1D2820]">
                          {log.id_pengguna !== null
                            ? log.nama_pengguna || `Pengguna #${log.id_pengguna}`
                            : 'Sistem / Tamu'}
                        </span>
                        {log.role_pengguna && (
                          <span
                            className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-semibold leading-none ${getRoleBadgeStyle(
                              log.role_pengguna
                            )}`}
                          >
                            {log.role_pengguna}
                          </span>
                        )}
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedLog(log)}
                    >
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      Detail
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none tracking-[0.01em] ${getActionBadgeStyle(
                        log.aksi
                      )}`}
                    >
                      {log.aksi}
                    </span>
                    <span className="text-xs text-[#525E54]">
                      <strong className="font-medium text-[#1D2820]">
                        {log.entitas}
                      </strong>{' '}
                      •{' '}
                      <span className="code-reference">
                        {log.id_entitas ?? '—'}
                      </span>
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Structured Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[880px] text-sm">
                <thead className="border-b border-[#DCE5DA] bg-[#F5F7F4] text-[11px] font-semibold uppercase tracking-wider text-[#525E54]">
                  <tr>
                    <th className="px-4 py-3.5 text-left">ID</th>
                    <th className="px-4 py-3.5 text-left">Waktu (WIB)</th>
                    <th className="px-4 py-3.5 text-left">Pengguna</th>
                    <th className="px-4 py-3.5 text-left">Aksi</th>
                    <th className="px-4 py-3.5 text-left">Entitas</th>
                    <th className="px-4 py-3.5 text-left">ID Entitas</th>
                    <th className="px-4 py-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EFECE4]">
                  {paginatedLogs.map((log) => (
                    <tr
                      key={log.id_log}
                      className="transition-colors hover:bg-[#FBF9F5]"
                    >
                      <td className="code-reference whitespace-nowrap px-4 py-3.5 text-xs font-bold text-[#205236]">
                        #{log.id_log}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs font-medium text-[#1D2820] tabular-nums">
                        {formatAuditTimestampWib(log.waktu)}
                      </td>
                      <td className="px-4 py-3.5">
                        {log.id_pengguna !== null ? (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-semibold text-[#1D2820]">
                              {log.nama_pengguna || `Pengguna #${log.id_pengguna}`}
                            </span>
                            {log.role_pengguna && (
                              <span
                                className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-semibold leading-none ${getRoleBadgeStyle(
                                  log.role_pengguna
                                )}`}
                              >
                                {log.role_pengguna}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-xs font-medium text-[#525E54]">
                            Sistem / Tamu
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none tracking-[0.01em] ${getActionBadgeStyle(
                            log.aksi
                          )}`}
                        >
                          {log.aksi}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-xs font-medium text-[#1D2820]">
                        {log.entitas}
                      </td>
                      <td className="code-reference whitespace-nowrap px-4 py-3.5 text-xs text-[#525E54]">
                        {log.id_entitas ?? '—'}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedLog(log)}
                        >
                          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          Detail
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <Pagination
            page={safePage}
            totalPages={totalPages}
            totalItems={logs.length}
            pageSize={pageSize}
            itemLabel="log"
            pageSizeOptions={PAGE_SIZE_OPTIONS}
            alwaysShow
            onPageChange={(nextPage) => {
              setPage(nextPage);
              window.requestAnimationFrame(() => ScrollTrigger.refresh());
            }}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
              window.requestAnimationFrame(() => ScrollTrigger.refresh());
            }}
          />
        </div>
      )}

      {/* Detail Modal */}
      <Modal
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={
          selectedLog
            ? `Detail Audit Log #${selectedLog.id_log}`
            : 'Detail Audit Log'
        }
        maxWidthClass="max-w-3xl"
      >
        {selectedLog && (
          <div className="space-y-5">
            {/* Metadata Grid */}
            <dl className="grid grid-cols-1 gap-3 rounded-xl border border-[#DCE5DA] bg-[#F5F7F4] p-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1">
                <dt className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#525E54]">
                  <Hash className="h-3.5 w-3.5 text-[#205236]" aria-hidden="true" />
                  ID Log
                </dt>
                <dd className="code-reference text-sm font-bold text-[#1D2820]">
                  #{selectedLog.id_log}
                </dd>
              </div>

              <div className="space-y-1">
                <dt className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#525E54]">
                  <Clock className="h-3.5 w-3.5 text-[#205236]" aria-hidden="true" />
                  Waktu (WIB)
                </dt>
                <dd className="text-xs font-semibold text-[#1D2820] tabular-nums">
                  {formatAuditTimestampWib(selectedLog.waktu)}
                </dd>
              </div>

              <div className="space-y-1">
                <dt className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#525E54]">
                  <User className="h-3.5 w-3.5 text-[#205236]" aria-hidden="true" />
                  Pengguna &amp; Role
                </dt>
                <dd className="flex flex-wrap items-center gap-1.5 text-xs">
                  {selectedLog.id_pengguna !== null ? (
                    <>
                      <span className="font-semibold text-[#1D2820]">
                        {selectedLog.nama_pengguna ||
                          `Pengguna #${selectedLog.id_pengguna}`}
                      </span>
                      {selectedLog.role_pengguna && (
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10.5px] font-semibold leading-none ${getRoleBadgeStyle(
                            selectedLog.role_pengguna
                          )}`}
                        >
                          {selectedLog.role_pengguna}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-[#525E54]">Sistem / Tamu</span>
                  )}
                </dd>
              </div>

              <div className="space-y-1">
                <dt className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#525E54]">
                  <ShieldCheck
                    className="h-3.5 w-3.5 text-[#205236]"
                    aria-hidden="true"
                  />
                  Aksi
                </dt>
                <dd>
                  <span
                    className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold leading-none ${getActionBadgeStyle(
                      selectedLog.aksi
                    )}`}
                  >
                    {selectedLog.aksi}
                  </span>
                </dd>
              </div>

              <div className="space-y-1">
                <dt className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#525E54]">
                  <Layers
                    className="h-3.5 w-3.5 text-[#205236]"
                    aria-hidden="true"
                  />
                  Entitas &amp; ID Entitas
                </dt>
                <dd className="text-xs font-semibold text-[#1D2820]">
                  {selectedLog.entitas}{' '}
                  <span className="code-reference font-normal text-[#525E54]">
                    ({selectedLog.id_entitas ? `#${selectedLog.id_entitas}` : '—'})
                  </span>
                </dd>
              </div>

              <div className="space-y-1">
                <dt className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#525E54]">
                  <Globe className="h-3.5 w-3.5 text-[#205236]" aria-hidden="true" />
                  Alamat IP
                </dt>
                <dd className="code-reference text-xs font-semibold text-[#1D2820]">
                  {selectedLog.alamat_ip || '—'}
                </dd>
              </div>
            </dl>

            {/* Side-by-Side JSON Comparison */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="flex flex-col overflow-hidden rounded-xl border border-[#DCE5DA] bg-white">
                <div className="flex items-center justify-between border-b border-[#EFECE4] bg-[#F5F7F4] px-3.5 py-2.5">
                  <span className="text-xs font-bold text-[#1D2820]">
                    Data Lama
                  </span>
                  <span className="rounded-md bg-[#F4F2EC] px-2 py-0.5 text-[10.5px] font-semibold text-[#525E54]">
                    Sebelum
                  </span>
                </div>
                <div className="flex-1 bg-[#FBF9F5] p-3.5">
                  {formattedOldData ? (
                    <pre className="max-h-72 overflow-auto font-mono text-xs leading-relaxed text-[#1D2820] whitespace-pre-wrap break-words">
                      {formattedOldData}
                    </pre>
                  ) : (
                    <p className="py-6 text-center text-xs text-[#525E54]">
                      Tidak ada data
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-col overflow-hidden rounded-xl border border-[#C6D9C3] bg-white">
                <div className="flex items-center justify-between border-b border-[#DCE5DA] bg-[#EBF3EA] px-3.5 py-2.5">
                  <span className="text-xs font-bold text-[#205236]">
                    Data Baru
                  </span>
                  <span className="rounded-md bg-white/80 px-2 py-0.5 text-[10.5px] font-semibold text-[#205236]">
                    Sesudah
                  </span>
                </div>
                <div className="flex-1 bg-[#FBF9F5] p-3.5">
                  {formattedNewData ? (
                    <pre className="max-h-72 overflow-auto font-mono text-xs leading-relaxed text-[#1D2820] whitespace-pre-wrap break-words">
                      {formattedNewData}
                    </pre>
                  ) : (
                    <p className="py-6 text-center text-xs text-[#525E54]">
                      Tidak ada data
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end border-t border-[#EFECE4] pt-4">
              <Button variant="outline" onClick={() => setSelectedLog(null)}>
                Tutup
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </AdminLayout>
  );
};
