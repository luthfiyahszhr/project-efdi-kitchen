import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Download,
  Eye,
  PlusCircle,
} from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout';
import {
  OrderStatusBadge,
  PaymentStatusBadge,
} from '../../components/ui/Badges';
import { OrderTimeline, Pagination } from '../../components/ui/DataDisplay';
import { EmptyState, Modal } from '../../components/ui/Feedback';
import {
  Button,
  DatePicker,
  Select,
  Textarea,
} from '../../components/ui/FormControls';
import { type StockShortage, useApp } from '../../context/AppContext';
import type { Order, OrderStatus } from '../../types/domain';
import {
  formatRupiah,
  formatStockNumber,
  formatTanggalIndonesia,
  formatWaktuWib,
  getTodayWibDate,
} from '../../utils/format';

function getNextOrderStage(order: Order): OrderStatus | undefined {
  if (order.statusPesanan === 'Pesanan Baru') return 'Mulai Dimasak';
  if (order.statusPesanan === 'Mulai Dimasak') return 'Sedang Dipacking';
  if (order.statusPesanan === 'Sedang Dipacking') {
    return order.metodePengambilan === 'Delivery' ? 'Sedang Dikirim' : 'Siap Diambil';
  }
  if (order.statusPesanan === 'Siap Diambil' || order.statusPesanan === 'Sedang Dikirim') {
    return 'Pesanan Selesai';
  }
  return undefined;
}

export const AdminOrdersPage: React.FC = () => {
  const {
    currentUser,
    branches,
    orders,
    payments,
    getVerifiedPaidAmount,
    getRemainingBalance,
    fetchAdminOrderDetail,
    advanceOrderStatus,
    cancelOrderByAdmin,
    downloadNota,
  } = useApp();
  const navigate = useNavigate();

  const isOwner = currentUser?.role === 'Owner';
  const todayIso = getTodayWibDate();
  const [dateFilter, setDateFilter] = useState(todayIso);
  const [showAllDates, setShowAllDates] = useState(false);
  const [branchFilter, setBranchFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'Semua' | OrderStatus>(
    'Semua'
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(5);

  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const [shortages, setShortages] = useState<StockShortage[]>([]);
  const [statusError, setStatusError] = useState('');

  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelError, setCancelError] = useState('');

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (isOwner && branchFilter !== 'ALL' && o.idCabang !== Number(branchFilter)) {
        return false;
      }
      if (!showAllDates && dateFilter && o.tanggalAcara !== dateFilter) {
        return false;
      }
      if (statusFilter !== 'Semua' && o.statusPesanan !== statusFilter) {
        return false;
      }
      return true;
    });
  }, [orders, isOwner, branchFilter, showAllDates, dateFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedOrders = useMemo(
    () =>
      filteredOrders.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredOrders, safePage, pageSize]
  );

  const selectedOrder: Order | undefined = useMemo(
    () => orders.find((o) => o.id === selectedOrderId),
    [orders, selectedOrderId]
  );

  const openDetail = (order: Order) => {
    setSelectedOrderId(order.id);
    setShortages([]);
    setStatusError('');
    void fetchAdminOrderDetail(order.id);
  };

  const handleAdvance = async (orderId: number) => {
    setShortages([]);
    setStatusError('');
    const res = await advanceOrderStatus(orderId);
    if (!res.ok) {
      setStatusError(res.error || 'Gagal memperbarui status.');
      if (res.shortages) setShortages(res.shortages);
    }
  };

  const getCancellationImpacts = (order: Order) => {
    const pendingPayCount = payments.filter(
      (p) => p.pesananId === order.id && p.status === 'Menunggu Verifikasi'
    ).length;
    const verifiedPaid = getVerifiedPaidAmount(order.id);
    const willRestock =
      order.stokSudahDipotong &&
      (order.statusPesanan === 'Mulai Dimasak' ||
        order.statusPesanan === 'Sedang Dipacking' ||
        order.statusPesanan === 'Siap Diambil' ||
        order.statusPesanan === 'Sedang Dikirim');

    return { pendingPayCount, verifiedPaid, willRestock };
  };

  const handleConfirmCancel = async () => {
    if (!selectedOrder) return;
    if (!cancelReason.trim()) {
      setCancelError('Alasan pembatalan wajib diisi.');
      return;
    }
    const res = await cancelOrderByAdmin(selectedOrder.id, cancelReason);
    if (!res.ok) {
      setCancelError(res.error || 'Gagal membatalkan pesanan.');
      return;
    }
    setCancelOpen(false);
    setCancelReason('');
    setCancelError('');
  };

  return (
    <AdminLayout
      title="Daftar Pesanan &amp; Proses Produksi"
      subtitle="Kelola tahapan pesanan satu tahap demi satu tahap sesuai status pembayaran dan stok."
      actions={
        <Button
          variant="primary"
          size="sm"
          onClick={() => navigate('/pesan?kanal=datang-langsung')}
        >
          <PlusCircle className="h-4 w-4" aria-hidden="true" />
          Buat Pesanan Pelanggan Datang
        </Button>
      }
    >
      {/* Filters */}
      <section className="rounded-2xl border border-[#DCE5DA] bg-white p-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12 sm:items-end">
          <div className="sm:col-span-4">
            <DatePicker
              id="filter-tanggal-pesanan"
              label="Tanggal Acara"
              value={dateFilter}
              disabled={showAllDates}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="sm:col-span-4">
            <Select
              id="filter-status-pesanan"
              label="Status Pesanan"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'Semua' | OrderStatus);
                setPage(1);
              }}
            >
              <option value="Semua">Semua Status</option>
              <option value="Menunggu DP">Menunggu DP</option>
              <option value="Pesanan Baru">Pesanan Baru</option>
              <option value="Mulai Dimasak">Mulai Dimasak</option>
              <option value="Sedang Dipacking">Sedang Dipacking</option>
              <option value="Siap Diambil">Siap Diambil</option>
              <option value="Sedang Dikirim">Sedang Dikirim</option>
              <option value="Pesanan Selesai">Pesanan Selesai</option>
              <option value="Dibatalkan">Dibatalkan</option>
            </Select>
          </div>
          <div className="sm:col-span-4 flex flex-wrap items-center gap-3 pb-1">
            <label className="inline-flex items-center gap-2 text-sm font-medium text-[#243128] cursor-pointer">
              <input
                type="checkbox"
                checked={showAllDates}
                onChange={(e) => {
                  setShowAllDates(e.target.checked);
                  setPage(1);
                }}
                className="h-4 w-4 accent-[#245C3D]"
              />
              <span>Tampilkan semua tanggal</span>
            </label>
            {isOwner && branches.length > 0 && (
              <Select
                id="filter-cabang-pesanan"
                label="Cabang"
                value={branchFilter}
                onChange={(e) => {
                  setBranchFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="ALL">Semua Cabang</option>
                {branches.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.nama}
                  </option>
                ))}
              </Select>
            )}
          </div>
        </div>
      </section>

      {/* Orders Table / Mobile List */}
      {filteredOrders.length === 0 ? (
        <EmptyState
          title="Tidak ada pesanan pada filter ini"
          description="Coba ubah tanggal acara atau tampilkan seluruh tanggal untuk melihat pesanan lain."
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setShowAllDates(true);
                setStatusFilter('Semua');
                setPage(1);
              }}
            >
              Tampilkan Semua Pesanan
            </Button>
          }
        />
      ) : (
        <div className="space-y-4">
          <section className="overflow-hidden rounded-2xl border border-[#DCE5DA] bg-white">
            {/* Mobile Card List (md:hidden) */}
            <div className="divide-y divide-[#EEF2EC] md:hidden">
              {paginatedOrders.map((o) => {
                const totalPorsi = o.items.reduce(
                  (s, it) => s + it.jumlahPorsi,
                  0
                );
                const pendingPel = payments.some(
                  (p) =>
                    p.pesananId === o.id &&
                    p.jenis === 'Pelunasan' &&
                    p.status === 'Menunggu Verifikasi'
                );
                return (
                  <div key={o.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="code-reference text-sm font-bold text-[#205236]">
                          {o.kodePesanan}
                        </p>
                        {o.namaCabang && (
                          <p className="text-[11px] font-semibold text-[#245C3D]">
                            {o.namaCabang}
                          </p>
                        )}
                        <p className="text-sm font-semibold text-[#1D2820]">
                          {o.namaPelanggan}{' '}
                          <span className="font-normal text-xs text-[#525E54] tabular-nums">
                            ({o.noKontak})
                          </span>
                        </p>
                        {o.metodePengambilan === 'Delivery' && (
                          <p className="text-[11px] font-medium text-[#0369A1]">
                            Delivery: {o.alamatPengiriman || '-'}
                          </p>
                        )}
                      </div>
                      <span className="rounded-full bg-[#F4F2EC] px-2.5 py-0.5 text-xs font-semibold text-[#1D2820]">
                        {o.kanal}
                      </span>
                    </div>

                    <p className="text-xs text-[#1D2820] tabular-nums">
                      <strong>{totalPorsi} porsi:</strong>{' '}
                      {o.items.map((it) => it.namaProduk).join(', ')}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#525E54] tabular-nums">
                      <span>
                        Acara: <strong className="text-[#1D2820]">{formatTanggalIndonesia(o.tanggalAcara)}</strong> •{' '}
                        {formatWaktuWib(o.waktuAcara)}
                      </span>
                      <span className="font-bold text-[#1D2820] tabular-price">
                        {formatRupiah(o.totalHarga)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap gap-1.5">
                        <OrderStatusBadge status={o.statusPesanan} />
                        <PaymentStatusBadge
                          status={o.statusPembayaran}
                          hasPendingPelunasan={pendingPel}
                        />
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openDetail(o)}
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Detail
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (hidden md:block) */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[880px] text-sm">
                <thead className="bg-[#EEF5EC] text-xs font-semibold text-[#243128]">
                  <tr>
                    <th className="px-4 py-3 text-left">Kode</th>
                    <th className="px-4 py-3 text-left">Pelanggan</th>
                    <th className="px-4 py-3 text-left">Paket</th>
                    <th className="px-4 py-3 text-right">Porsi</th>
                    <th className="px-4 py-3 text-left">Tanggal / Waktu Acara</th>
                    <th className="px-4 py-3 text-left">Kanal</th>
                    <th className="px-4 py-3 text-left">Status Pesanan</th>
                    <th className="px-4 py-3 text-left">Pembayaran</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2EC]">
                  {paginatedOrders.map((o) => {
                    const totalPorsi = o.items.reduce(
                      (s, it) => s + it.jumlahPorsi,
                      0
                    );
                    const pendingPel = payments.some(
                      (p) =>
                        p.pesananId === o.id &&
                        p.jenis === 'Pelunasan' &&
                        p.status === 'Menunggu Verifikasi'
                    );
                    return (
                      <tr key={o.id} className="hover:bg-[#FBF9F5]">
                        <td className="code-reference px-4 py-3 text-xs font-bold text-[#205236] whitespace-nowrap">
                          {o.kodePesanan}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#1D2820]">
                            {o.namaPelanggan}
                          </p>
                          <p className="text-xs text-[#525E54] tabular-nums">{o.noKontak}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-[#1D2820]">
                          {o.items.map((it) => it.namaProduk).join(', ')}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold whitespace-nowrap tabular-nums">
                          {totalPorsi}
                        </td>
                        <td className="px-4 py-3 text-xs whitespace-nowrap tabular-nums">
                          <p className="font-medium text-[#1D2820]">
                            {formatTanggalIndonesia(o.tanggalAcara)}
                          </p>
                          <p className="text-[#525E54]">
                            {formatWaktuWib(o.waktuAcara)}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-[#243128] whitespace-nowrap">
                          {o.kanal}
                        </td>
                        <td className="px-4 py-3">
                          <OrderStatusBadge status={o.statusPesanan} />
                        </td>
                        <td className="px-4 py-3">
                          <PaymentStatusBadge
                            status={o.statusPembayaran}
                            hasPendingPelunasan={pendingPel}
                          />
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => openDetail(o)}
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            Detail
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
            totalItems={filteredOrders.length}
            pageSize={pageSize}
            itemLabel="pesanan"
            pageSizeOptions={[5, 10, 20]}
            alwaysShow
            onPageChange={setPage}
            onPageSizeChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
          />
        </div>
      )}

      {/* Order Detail Modal / Drawer */}
      <Modal
        open={Boolean(selectedOrder)}
        onClose={() => setSelectedOrderId(null)}
        title={
          selectedOrder
            ? `Detail Pesanan ${selectedOrder.kodePesanan}`
            : 'Detail Pesanan'
        }
        maxWidthClass="max-w-2xl"
      >
        {selectedOrder && (() => {
          const paid = getVerifiedPaidAmount(selectedOrder.id);
          const remaining = getRemainingBalance(selectedOrder);
          const nextStage = getNextOrderStage(selectedOrder);
          const canCancel =
            selectedOrder.statusPesanan !== 'Pesanan Selesai' &&
            selectedOrder.statusPesanan !== 'Dibatalkan';
          const pendingPel = payments.some(
            (p) =>
              p.pesananId === selectedOrder.id &&
              p.jenis === 'Pelunasan' &&
              p.status === 'Menunggu Verifikasi'
          );

          return (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F4F2EC] p-4">
                <div>
                  <p className="text-xs text-[#525E54]">
                    <span className="code-reference font-semibold text-[#1D2820]">
                      {selectedOrder.nomorNota}
                    </span>{' '}
                    • {selectedOrder.kanal}
                  </p>
                  <p className="text-base font-bold text-[#1D2820] tabular-nums">
                    {selectedOrder.namaPelanggan} ({selectedOrder.noKontak})
                  </p>
                  <p className="text-xs text-[#525E54] tabular-nums">
                    Acara: {formatTanggalIndonesia(selectedOrder.tanggalAcara, true)} •{' '}
                    {formatWaktuWib(selectedOrder.waktuAcara)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <OrderStatusBadge status={selectedOrder.statusPesanan} />
                  <PaymentStatusBadge
                    status={selectedOrder.statusPembayaran}
                    hasPendingPelunasan={pendingPel}
                  />
                </div>
              </div>

              {statusError && (
                <div
                  role="alert"
                  className="rounded-xl border border-[#FECDCA] bg-[#FEF3F2] p-4 text-sm text-[#B42318] space-y-3"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle
                      className="mt-0.5 h-5 w-5 shrink-0"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="font-bold">{statusError}</p>
                      {shortages.length > 0 && (
                        <p className="mt-0.5 text-xs text-[#7A271A]">
                          Status pesanan tetap dipertahankan. Rincian kekurangan
                          stok:
                        </p>
                      )}
                    </div>
                  </div>

                  {shortages.length > 0 && (
                    <div className="space-y-2">
                      <ul className="space-y-1 rounded-lg bg-white p-3 text-xs text-[#243128]">
                        {shortages.map((s) => (
                          <li
                            key={s.itemId}
                            className="flex justify-between gap-2"
                          >
                            <span className="font-semibold">{s.nama}</span>
                            <span>
                              Butuh {formatStockNumber(s.dibutuhkan)} {s.satuan},
                              tersedia {formatStockNumber(s.tersedia)} {s.satuan}{' '}
                              <strong className="text-[#B42318]">
                                (Kurang {formatStockNumber(s.kekurangan)}{' '}
                                {s.satuan})
                              </strong>
                            </span>
                          </li>
                        ))}
                      </ul>
                      <Link
                        to="/admin/stok"
                        className="inline-flex items-center gap-1 text-xs font-bold text-[#245C3D] hover:underline"
                      >
                        Buka Kelola Stok untuk menambah stok →
                      </Link>
                    </div>
                  )}
                </div>
              )}

              <div className="rounded-xl border border-[#DFDBD0] p-4 space-y-2.5 text-sm">
                {selectedOrder.items.map((it, idx) => (
                  <div key={it.idDetail ?? idx} className="space-y-1">
                    <div className="flex justify-between gap-2">
                      <span className="font-medium text-[#1D2820] tabular-nums">
                        {it.namaProduk} ({it.jumlahPorsi} porsi ×{' '}
                        {formatRupiah(it.hargaPerPorsi)})
                      </span>
                      <span className="font-semibold text-[#1D2820] tabular-price shrink-0">
                        {formatRupiah(it.subtotal)}
                      </span>
                    </div>
                    {it.addons && it.addons.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {it.addons.map((addon) => (
                          <span
                            key={addon.id_opsi}
                            className="inline-flex items-center gap-1 rounded-md border border-[#DFDBD0] bg-[#FBF9F5] px-2 py-0.5 text-[11px] font-medium text-[#525E54] tabular-price"
                          >
                            <span>{addon.nama_opsi}</span>
                            {addon.harga_tambahan > 0 && (
                              <span className="font-semibold text-[#205236]">
                                +{formatRupiah(addon.harga_tambahan)}
                              </span>
                            )}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
                <div className="border-t border-[#EFECE4] pt-2.5 flex justify-between font-bold text-[#1D2820] tabular-price">
                  <span>Total Tagihan</span>
                  <span>{formatRupiah(selectedOrder.totalHarga)}</span>
                </div>
                <div className="flex justify-between text-xs text-[#525E54] tabular-price">
                  <span>Nominal DP Minimum Nota</span>
                  <span className="font-semibold text-[#1D2820]">
                    {formatRupiah(selectedOrder.dpMinimumNota)}
                  </span>
                </div>
                <div className="flex justify-between text-xs text-[#525E54] tabular-price">
                  <span>Sudah Diterima</span>
                  <span className="font-semibold text-[#137333]">
                    {formatRupiah(paid)}
                  </span>
                </div>
                <div className="flex justify-between text-xs font-bold text-[#205236] tabular-price">
                  <span>Sisa Pembayaran Saat Ini</span>
                  <span>{formatRupiah(remaining)}</span>
                </div>
              </div>

              <div>
                <h3 className="mb-3 text-sm font-bold text-[#243128]">
                  Riwayat Tahapan
                </h3>
                <OrderTimeline order={selectedOrder} />
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#EEF2EC] pt-4">
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void downloadNota(selectedOrder)}
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Unduh Nota
                  </Button>
                  {canCancel && (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => {
                        setCancelReason('');
                        setCancelError('');
                        setCancelOpen(true);
                      }}
                    >
                      <Ban className="h-4 w-4" aria-hidden="true" />
                      Batalkan Pesanan
                    </Button>
                  )}
                </div>

                {nextStage ? (
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => handleAdvance(selectedOrder.id)}
                  >
                    Lanjut ke: {nextStage}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Button>
                ) : selectedOrder.statusPesanan === 'Menunggu DP' ? (
                  <Link
                    to="/admin/pembayaran"
                    className="text-xs font-semibold text-[#245C3D] hover:underline"
                  >
                    Verifikasi DP di menu Pembayaran →
                  </Link>
                ) : null}
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Cancel Modal with Explicit Conditional Impacts */}
      <Modal
        open={cancelOpen && Boolean(selectedOrder)}
        onClose={() => setCancelOpen(false)}
        title="Konfirmasi Pembatalan Pesanan"
        maxWidthClass="max-w-lg"
      >
        {selectedOrder && (() => {
          const impact = getCancellationImpacts(selectedOrder);
          return (
            <div className="space-y-4">
              <div className="rounded-xl border border-[#F3D88C] bg-[#FEF7E0] p-4 text-xs text-[#243128] space-y-1.5">
                <p className="font-bold text-[#855800]">
                  Dampak Pembatalan untuk Kondisi Pesanan Ini:
                </p>
                <ul className="list-disc pl-4 space-y-1">
                  <li>
                    {impact.willRestock
                      ? 'Stok bahan dan kemasan akan dikembalikan karena pesanan sudah memasuki tahap produksi.'
                      : 'Tidak ada pengembalian stok karena pesanan belum memasuki tahap produksi.'}
                  </li>
                  <li>
                    {impact.pendingPayCount > 0
                      ? `${impact.pendingPayCount} unggahan pembayaran yang masih menunggu verifikasi akan diubah menjadi VOID.`
                      : 'Tidak ada pembayaran menunggu verifikasi yang perlu di-VOID.'}
                  </li>
                  <li>
                    Pembayaran yang sudah diterima ({formatRupiah(impact.verifiedPaid)}) tetap tercatat sebagai penerimaan historis; tidak ada refund otomatis oleh sistem.
                  </li>
                </ul>
              </div>

              <Textarea
                id="cancel-alasan"
                label="Alasan Pembatalan"
                required
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Tuliskan alasan pembatalan pesanan..."
                error={cancelError}
              />

              <div className="flex justify-end gap-3">
                <Button variant="outline" onClick={() => setCancelOpen(false)}>
                  Kembali
                </Button>
                <Button variant="danger" onClick={handleConfirmCancel}>
                  Konfirmasi Pembatalan
                </Button>
              </div>
            </div>
          );
        })()}
      </Modal>
    </AdminLayout>
  );
};
