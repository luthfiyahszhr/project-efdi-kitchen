import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  Eye,
  Info,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout';
import { PaymentRecordBadge } from '../../components/ui/Badges';
import { Pagination } from '../../components/ui/DataDisplay';
import { EmptyState, Modal } from '../../components/ui/Feedback';
import {
  Button,
  Input,
  Select,
  Textarea,
} from '../../components/ui/FormControls';
import { useApp } from '../../context/AppContext';
import type { PaymentRecord, PaymentRecordStatus, PaymentType } from '../../types/domain';
import { formatRupiah, formatTanggalWaktuWib } from '../../utils/format';

export const AdminPaymentsPage: React.FC = () => {
  const {
    currentUser,
    branches,
    payments,
    orders,
    getVerifiedPaidAmount,
    getRemainingBalance,
    verifyPayment,
    recordCashPayment,
    fetchPaymentProof,
  } = useApp();

  const isOwner = currentUser?.role === 'Owner';
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [tab, setTab] = useState<'Menunggu Verifikasi' | 'Semua'>(
    'Menunggu Verifikasi'
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const detailPanelRef = useRef<HTMLDivElement | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [proofUrls, setProofUrls] = useState<Record<number, string>>({});
  const [proofErrors, setProofErrors] = useState<Record<number, string>>({});

  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [isRecordingCash, setIsRecordingCash] = useState(false);

  // Walk-in cash form state
  const walkInOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.kanal === 'Datang Langsung' &&
          o.statusPesanan !== 'Dibatalkan' &&
          o.statusPembayaran !== 'Lunas'
      ),
    [orders]
  );
  const [cashOrderId, setCashOrderId] = useState<number>(() => walkInOrders[0]?.id ?? 0);
  const [cashJenis, setCashJenis] = useState<PaymentType>('DP');
  const [cashNominal, setCashNominal] = useState('');
  const [cashError, setCashError] = useState('');

  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      if (isOwner && branchFilter !== 'ALL' && p.idCabang !== Number(branchFilter)) {
        return false;
      }
      if (tab === 'Menunggu Verifikasi' && p.status !== 'Menunggu Verifikasi') {
        return false;
      }
      return true;
    });
  }, [payments, tab, isOwner, branchFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredPayments.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedPayments = useMemo(
    () =>
      filteredPayments.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredPayments, safePage, pageSize]
  );

  const selectedPayment: PaymentRecord | undefined = useMemo(
    () =>
      filteredPayments.find((p) => p.id === selectedId) ??
      paginatedPayments[0] ??
      filteredPayments[0],
    [filteredPayments, paginatedPayments, selectedId]
  );

  const selectedOrder = selectedPayment
    ? orders.find((o) => o.id === selectedPayment.pesananId)
    : undefined;
  const selectedProofUrl = selectedPayment
    ? proofUrls[selectedPayment.id]
    : undefined;
  const selectedProofError = selectedPayment
    ? proofErrors[selectedPayment.id]
    : undefined;

  useEffect(() => {
    if (!selectedPayment?.buktiTersedia || proofUrls[selectedPayment.id]) return;
    let active = true;
    void fetchPaymentProof(selectedPayment.id)
      .then((url) => {
        if (active) setProofUrls((current) => ({ ...current, [selectedPayment.id]: url }));
      })
      .catch((error: unknown) => {
        if (active) {
          setProofErrors((current) => ({
            ...current,
            [selectedPayment.id]: error instanceof Error ? error.message : 'Bukti tidak dapat dimuat.',
          }));
        }
      });
    return () => {
      active = false;
    };
  }, [fetchPaymentProof, proofUrls, selectedPayment]);

  const selectedCashOrder = walkInOrders.find((o) => o.id === Number(cashOrderId));

  const handleApprove = async () => {
    if (!selectedPayment || isVerifying) return;
    setIsVerifying(true);
    try {
      const result = await verifyPayment({ paymentId: selectedPayment.id, approved: true });
      if (!result.ok) setRejectError(result.error || 'Gagal menerima pembayaran.');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleReject = async () => {
    if (!selectedPayment || isVerifying) return;
    const trimmed = rejectReason.trim();
    if (!trimmed) {
      setRejectError('Alasan penolakan wajib diisi.');
      return;
    }
    if (trimmed.length > 255) {
      setRejectError('Alasan penolakan maksimal 255 karakter.');
      return;
    }
    setIsVerifying(true);
    try {
      const res = await verifyPayment({
        paymentId: selectedPayment.id,
        approved: false,
        alasanPenolakan: trimmed,
      });
      if (!res.ok) {
        setRejectError(res.error || 'Gagal menolak pembayaran.');
        return;
      }
      setRejectOpen(false);
      setRejectReason('');
      setRejectError('');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleCashSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isRecordingCash) return;
    setCashError('');
    if (!selectedCashOrder) {
      setCashError('Pilih pesanan Datang Langsung terlebih dahulu.');
      return;
    }
    const nominal = Number(cashNominal);
    setIsRecordingCash(true);
    try {
      const res = await recordCashPayment({
        orderId: selectedCashOrder.id,
        jenis: cashJenis,
        nominal,
      });
      if (!res.ok) {
        setCashError(res.error || 'Gagal mencatat pembayaran tunai.');
        return;
      }
      setCashNominal('');
    } finally {
      setIsRecordingCash(false);
    }
  };

  const statusBadgeCount = (st: PaymentRecordStatus) =>
    payments.filter((p) => p.status === st).length;

  return (
    <AdminLayout
      title="Verifikasi Pembayaran"
      subtitle="Verifikasi pembayaran customer."
    >
      {/* Manual Matching Banner */}
      <div className="flex items-start gap-3 rounded-2xl border border-[#C5DEC1] bg-[#EEF5EC] p-4 text-sm text-[#243128]">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-[#245C3D]" aria-hidden="true" />
        <div>
          <p className="font-bold text-[#245C3D]">
            Prosedur Verifikasi Manual Efdi Kitchen
          </p>
          <p className="mt-0.5 text-xs text-[#45544A]">
            Pengelola mencocokkan gambar bukti pembayaran dengan dana yang benar-benar
            masuk ke rekening/QRIS secara manual sebelum menekan{' '}
            <strong>Terima Pembayaran</strong>. Penerimaan DP memindahkan pesanan
            menjadi <strong>Pesanan Baru</strong>; penerimaan pelunasan membuat
            status pembayaran menjadi <strong>Lunas</strong> tanpa mengubah tahap
            produksi.
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={tab === 'Menunggu Verifikasi'}
          onClick={() => {
            setTab('Menunggu Verifikasi');
            setPage(1);
          }}
          className={`min-h-[40px] rounded-full px-4 text-xs font-semibold cursor-pointer ${
            tab === 'Menunggu Verifikasi'
              ? 'bg-[#245C3D] text-white'
              : 'bg-white border border-[#DCE5DA] text-[#243128]'
          }`}
        >
          Menunggu Verifikasi ({statusBadgeCount('Menunggu Verifikasi')})
        </button>
        <button
          type="button"
          aria-pressed={tab === 'Semua'}
          onClick={() => {
            setTab('Semua');
            setPage(1);
          }}
          className={`min-h-[40px] rounded-full px-4 text-xs font-semibold cursor-pointer ${
            tab === 'Semua'
              ? 'bg-[#245C3D] text-white'
              : 'bg-white border border-[#DCE5DA] text-[#243128]'
          }`}
        >
          Semua Riwayat ({payments.length})
        </button>
        </div>
        {isOwner && branches.length > 0 && (
          <select
            aria-label="Filter cabang pembayaran"
            value={branchFilter}
            onChange={(e) => {
              setBranchFilter(e.target.value);
              setPage(1);
            }}
            className="min-h-[40px] rounded-[10px] border border-[#CFC9BC] bg-[#FBF9F5] px-3 text-xs font-semibold text-[#1D2820] focus:border-[#205236] focus:bg-white focus:outline-none cursor-pointer"
          >
            <option value="ALL">Semua Cabang</option>
            {branches.map((b) => (
              <option key={b.id} value={String(b.id)}>
                {b.nama}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Full-Width List & Full-Width Detail Inspection Panel */}
      {filteredPayments.length === 0 ? (
        <EmptyState
          title="Tidak ada pembayaran pada daftar ini"
          description="Seluruh bukti pembayaran yang masuk sudah diperiksa."
        />
      ) : (
        <div className="space-y-6">
          <div className="space-y-4">
            <section className="overflow-hidden rounded-2xl border border-[#DCE5DA] bg-white">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-sm">
                  <thead className="bg-[#EEF5EC] text-xs font-semibold text-[#243128]">
                    <tr>
                      <th className="px-4 py-3 text-left">Kode Pesanan</th>
                      <th className="px-4 py-3 text-left">Pelanggan</th>
                      <th className="px-4 py-3 text-left">Jenis &amp; Metode</th>
                      <th className="px-4 py-3 text-right">Nominal</th>
                      <th className="px-4 py-3 text-left">Waktu Unggah</th>
                      <th className="px-4 py-3 text-left">Status</th>
                      <th className="px-4 py-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2EC]">
                    {paginatedPayments.map((p) => {
                      const active = selectedPayment?.id === p.id;
                      const ord = orders.find((o) => o.id === p.pesananId);
                      return (
                        <tr
                          key={p.id}
                          className={
                            active
                              ? 'bg-[#EEF5EC]/80'
                              : 'hover:bg-[#F5F7F4]/70'
                          }
                        >
                          <td className="px-4 py-3 font-mono text-xs font-bold text-[#245C3D] whitespace-nowrap">
                            {p.kodePesanan}
                            {ord?.nomorNota && (
                              <p className="mt-0.5 font-sans text-xs font-normal text-[#55645A]">
                                {ord.nomorNota}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-[#243128]">
                              {ord?.namaPelanggan ?? '-'}
                            </p>
                            {ord?.noKontak && (
                              <p className="text-xs text-[#55645A]">
                                {ord.noKontak} • {ord.kanal}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 text-xs whitespace-nowrap">
                            <p className="font-semibold text-[#243128]">
                              {p.jenis}
                            </p>
                            <p className="text-[#55645A]">{p.metode}</p>
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold text-[#243128] whitespace-nowrap">
                            {formatRupiah(p.nominal)}
                          </td>
                          <td className="px-4 py-3 text-xs text-[#55645A] whitespace-nowrap">
                            <p className="font-medium text-[#243128]">
                              {formatTanggalWaktuWib(p.waktuUnggah)}
                            </p>
                            {p.diverifikasiOleh && (
                              <p className="text-[#55645A]">
                                Oleh: {p.diverifikasiOleh}
                              </p>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <PaymentRecordBadge status={p.status} />
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <Button
                              variant={active ? 'secondary' : 'outline'}
                              size="sm"
                              onClick={() => {
                                setSelectedId(p.id);
                                window.setTimeout(() => {
                                  detailPanelRef.current?.scrollIntoView({
                                    behavior: 'smooth',
                                    block: 'nearest',
                                  });
                                }, 50);
                              }}
                            >
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              {active ? 'Diperiksa' : 'Periksa'}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <Pagination
              page={safePage}
              totalPages={totalPages}
              totalItems={filteredPayments.length}
              pageSize={pageSize}
              itemLabel="pembayaran"
              pageSizeOptions={[5, 10, 20]}
              alwaysShow
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
            />
          </div>

          {/* Full-Width Detail Inspection Panel */}
          <div ref={detailPanelRef}>
            {selectedPayment && selectedOrder && (
              <section className="rounded-2xl border border-[#DCE5DA] bg-white p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EEF2EC] pb-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#55645A]">
                        Panel Pemeriksaan Pembayaran
                      </span>
                      <span className="rounded-md bg-[#EEF5EC] px-2 py-0.5 font-mono text-xs font-bold text-[#245C3D]">
                        {selectedPayment.kodePesanan}
                      </span>
                      <span className="text-xs text-[#55645A]">
                        ({selectedOrder.nomorNota})
                      </span>
                    </div>
                    <p className="mt-1 text-base font-bold text-[#243128]">
                      {selectedOrder.namaPelanggan}{' '}
                      <span className="text-sm font-normal text-[#55645A]">
                        ({selectedOrder.noKontak} • {selectedOrder.kanal})
                      </span>
                    </p>
                  </div>
                  <PaymentRecordBadge status={selectedPayment.status} />
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
                  {/* Left: Proof Preview */}
                  <div className="lg:col-span-5">
                    {selectedProofUrl ? (
                      <div className="relative overflow-hidden rounded-xl border border-[#DCE5DA] bg-[#F5F7F4] p-2">
                        <img
                          src={selectedProofUrl}
                          alt={`Bukti pembayaran ${selectedPayment.kodePesanan}`}
                          className="mx-auto max-h-72 w-full rounded-lg object-contain"
                        />
                        <button
                          type="button"
                          onClick={() => setZoomOpen(true)}
                          className="absolute bottom-3.5 right-3.5 inline-flex items-center gap-1.5 rounded-lg bg-white/95 px-3 py-1.5 text-xs font-semibold text-[#243128] shadow-xs hover:bg-white cursor-pointer"
                        >
                          <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                          Perbesar Bukti
                        </button>
                      </div>
                    ) : selectedPayment.buktiTersedia ? (
                      <div className="flex min-h-[180px] items-center justify-center rounded-xl border border-[#DCE5DA] bg-[#F5F7F4] p-5 text-center text-xs text-[#55645A]">
                        {selectedProofError || 'Memuat bukti pembayaran...'}
                      </div>
                    ) : (
                      <div className="flex min-h-[180px] items-center justify-center rounded-xl border border-[#DCE5DA] bg-[#F5F7F4] p-5 text-center text-xs text-[#55645A]">
                        Pembayaran Tunai (Datang Langsung) tanpa unggahan bukti
                        gambar.
                      </div>
                    )}
                  </div>

                  {/* Right: Payment & Order Breakdown */}
                  <div className="lg:col-span-7 space-y-4">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      <div className="rounded-xl border border-[#EEF2EC] bg-[#FAFBF9] p-3">
                        <p className="text-xs text-[#55645A]">
                          Jenis &amp; Metode
                        </p>
                        <p className="mt-0.5 text-sm font-bold text-[#243128]">
                          {selectedPayment.jenis} • {selectedPayment.metode}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#EEF2EC] bg-[#FAFBF9] p-3">
                        <p className="text-xs text-[#55645A]">Waktu Unggah</p>
                        <p className="mt-0.5 text-xs font-semibold text-[#243128]">
                          {formatTanggalWaktuWib(selectedPayment.waktuUnggah)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#EEF2EC] bg-[#FAFBF9] p-3">
                        <p className="text-xs text-[#55645A]">
                          Nominal Unggahan Ini
                        </p>
                        <p className="mt-0.5 font-mono text-sm font-bold text-[#245C3D]">
                          {formatRupiah(selectedPayment.nominal)}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2 rounded-xl bg-[#F5F7F4] p-4 text-xs">
                      <div className="flex justify-between">
                        <span className="text-[#55645A]">
                          Nominal Unggahan Ini
                        </span>
                        <span className="font-mono font-bold text-[#243128]">
                          {formatRupiah(selectedPayment.nominal)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#55645A]">
                          Total Tagihan Pesanan
                        </span>
                        <span className="font-mono font-semibold text-[#243128]">
                          {formatRupiah(selectedOrder.totalHarga)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#525E54]">Nominal DP Minimum Nota</span>
                        <span className="code-reference font-semibold text-[#1D2820]">
                          {formatRupiah(selectedOrder.dpMinimumNota)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#55645A]">Sudah Diterima</span>
                        <span className="font-mono font-semibold text-[#137333]">
                          {formatRupiah(getVerifiedPaidAmount(selectedOrder.id))}
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-[#DCE5DA] pt-2 text-sm font-bold text-[#245C3D]">
                        <span>Sisa Pembayaran Saat Ini</span>
                        <span className="font-mono">
                          {formatRupiah(getRemainingBalance(selectedOrder))}
                        </span>
                      </div>
                    </div>

                    {selectedPayment.alasanPenolakan && (
                      <div className="rounded-xl border border-[#FECDCA] bg-[#FEF3F2] p-3.5 text-xs text-[#B42318]">
                        <strong>Alasan Penolakan:</strong>{' '}
                        {selectedPayment.alasanPenolakan}
                      </div>
                    )}

                    {selectedPayment.status === 'Menunggu Verifikasi' && (
                      <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                        <Button
                          variant="danger"
                          disabled={isVerifying}
                          onClick={() => {
                            setRejectReason('');
                            setRejectError('');
                            setRejectOpen(true);
                          }}
                        >
                          <XCircle className="h-4 w-4" aria-hidden="true" />
                          Tolak Pembayaran
                        </Button>
                        <Button
                          variant="primary"
                          loading={isVerifying}
                          disabled={isVerifying}
                          onClick={handleApprove}
                        >
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                          Terima Pembayaran
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      {/* Cash Recording ONLY for Datang Langsung */}
      <section className="rounded-2xl border border-[#DCE5DA] bg-white p-5 sm:p-6">
        <div className="flex items-center gap-2 border-b border-[#EEF2EC] pb-3">
          <Banknote className="h-5 w-5 text-[#245C3D]" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold text-[#243128]">
              Pencatatan Pembayaran Tunai (Khusus Kanal Datang Langsung)
            </h2>
            <p className="text-xs text-[#55645A]">
              Tanpa unggah bukti. Hanya berlaku untuk pesanan Datang Langsung
              yang belum lunas dan belum dibatalkan.
            </p>
          </div>
        </div>

        {walkInOrders.length === 0 ? (
          <p className="mt-4 text-sm text-[#55645A]">
            Tidak ada pesanan Datang Langsung yang memiliki sisa tagihan saat ini.
          </p>
        ) : (
          <form
            onSubmit={handleCashSubmit}
            className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-12 sm:items-end"
          >
            <div className="sm:col-span-12 lg:col-span-5">
              <Select
                id="cash-order"
                label="Pesanan Datang Langsung"
                value={cashOrderId}
                onChange={(e) => {
                  const nextId = Number(e.target.value);
                  setCashOrderId(nextId);
                  const ord = walkInOrders.find((o) => o.id === nextId);
                  if (ord) {
                    const nextJenis: PaymentType =
                      ord.statusPembayaran === 'DP Diterima' ? 'Pelunasan' : 'DP';
                    setCashJenis(nextJenis);
                    setCashNominal(
                      nextJenis === 'Pelunasan'
                        ? String(getRemainingBalance(ord))
                        : String(ord.dpMinimumNota)
                    );
                  }
                }}
              >
                {walkInOrders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.kodePesanan} — {o.namaPelanggan} (Sisa{' '}
                    {formatRupiah(getRemainingBalance(o))})
                  </option>
                ))}
              </Select>
            </div>
            <div className="sm:col-span-4 lg:col-span-2">
              <Select
                id="cash-jenis"
                label="Jenis"
                value={cashJenis}
                onChange={(e) => {
                  const nextJenis = e.target.value as PaymentType;
                  setCashJenis(nextJenis);
                  if (selectedCashOrder) {
                    setCashNominal(
                      nextJenis === 'Pelunasan'
                        ? String(getRemainingBalance(selectedCashOrder))
                        : String(selectedCashOrder.dpMinimumNota)
                    );
                  }
                }}
              >
                <option value="DP">DP</option>
                <option value="Pelunasan">Pelunasan</option>
              </Select>
            </div>
            <div className="sm:col-span-5 lg:col-span-3">
              <Input
                id="cash-nominal"
                label="Nominal (Rp)"
                type="number"
                required
                value={cashNominal}
                onChange={(e) => setCashNominal(e.target.value)}
                placeholder="Nominal"
              />
            </div>
            <div className="sm:col-span-3 lg:col-span-2">
              <Button
                type="submit"
                variant="secondary"
                loading={isRecordingCash}
                disabled={isRecordingCash}
                className="w-full"
              >
                Catat Tunai
              </Button>
            </div>
            {selectedCashOrder && (
              <div className="sm:col-span-12 flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[#55645A]">Isi cepat nominal:</span>
                <button
                  type="button"
                  onClick={() => {
                    setCashJenis('DP');
                    setCashNominal(String(selectedCashOrder.dpMinimumNota));
                  }}
                  className="rounded-lg border border-[#CBD6C8] bg-[#F5F7F4] px-2.5 py-1 font-semibold text-[#245C3D] hover:bg-[#EEF5EC] cursor-pointer"
                >
                  DP Minimum ({formatRupiah(selectedCashOrder.dpMinimumNota)})
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCashNominal(String(getRemainingBalance(selectedCashOrder)))
                  }
                  className="rounded-lg border border-[#CBD6C8] bg-[#F5F7F4] px-2.5 py-1 font-semibold text-[#245C3D] hover:bg-[#EEF5EC] cursor-pointer"
                >
                  Penuh / Sisa Tagihan ({formatRupiah(getRemainingBalance(selectedCashOrder))})
                </button>
              </div>
            )}
            {cashError && (
              <p
                role="alert"
                className="sm:col-span-12 text-xs font-medium text-[#B42318]"
              >
                {cashError}
              </p>
            )}
          </form>
        )}
      </section>

      {/* Zoom Proof Modal */}
      <Modal
        open={zoomOpen && Boolean(selectedProofUrl)}
        onClose={() => setZoomOpen(false)}
        title={`Bukti Pembayaran ${selectedPayment?.kodePesanan ?? ''}`}
        maxWidthClass="max-w-2xl"
      >
        {selectedProofUrl && (
          <img
            src={selectedProofUrl}
            alt="Bukti pembayaran diperbesar"
            className="mx-auto max-h-[75vh] w-full rounded-xl bg-[#F5F7F4] object-contain"
          />
        )}
      </Modal>

      {/* Reject Modal */}
      <Modal
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        title="Tolak Bukti Pembayaran"
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <Textarea
            id="reject-reason"
            label="Alasan Penolakan (Wajib, maks. 255 karakter)"
            required
            rows={3}
            maxLength={255}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            helper={`${rejectReason.length}/255 karakter`}
            error={rejectError}
          />
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setRejectOpen(false)}>
              Batal
            </Button>
            <Button variant="danger" onClick={handleReject}>
              Tolak Pembayaran
            </Button>
          </div>
        </div>
      </Modal>
    </AdminLayout>
  );
};
