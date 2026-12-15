import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Calendar,
  Download,
  FileText,
  Star,
  Upload,
} from 'lucide-react';
import { CustomerLayout } from '../../components/layout/CustomerLayout';
import {
  OrderStatusBadge,
  PaymentRecordBadge,
  PaymentStatusBadge,
} from '../../components/ui/Badges';
import { OrderTimeline } from '../../components/ui/DataDisplay';
import { EmptyState, Modal } from '../../components/ui/Feedback';
import { BackButton, Button, DatePicker, TimePicker } from '../../components/ui/FormControls';
import { NotaModal } from '../../components/ui/NotaDocument';
import { useApp } from '../../context/AppContext';
import {
  addDaysIso,
  formatRupiah,
  formatTanggalIndonesia,
  formatTanggalWaktuWib,
  formatWaktuWib,
  getTodayWibDate,
  isAtLeastHoursFromNowWib,
} from '../../utils/format';

export const OrderStatusPage: React.FC = () => {
  const { kode } = useParams();
  const navigate = useNavigate();
  const {
    currentUser,
    orders,
    getVerifiedPaidAmount,
    getRemainingBalance,
    getOrderPayments,
    downloadNota,
    updateOrderPickupDate,
  } = useApp();

  const [notaOpen, setNotaOpen] = useState(false);
  const [editDateOpen, setEditDateOpen] = useState(false);
  const [nextDate, setNextDate] = useState('');
  const [nextTime, setNextTime] = useState('');
  const [dateError, setDateError] = useState('');
  const [isSavingDate, setIsSavingDate] = useState(false);

  const order = orders.find(
    (o) => o.kodePesanan.toUpperCase() === (kode ?? '').toUpperCase()
  );

  if (!order) {
    return (
      <CustomerLayout>
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
          <EmptyState
            title="Pesanan tidak ditemukan atau data tidak sesuai."
            description="Periksa kembali kode pesanan Anda."
            action={
              <Button variant="primary" onClick={() => navigate('/cek-pesanan')}>
                Kembali ke Cek Pesanan
              </Button>
            }
          />
        </div>
      </CustomerLayout>
    );
  }

  const paidAmount = getVerifiedPaidAmount(order.id);
  const sisaSaatIni = getRemainingBalance(order);
  const orderPayments = getOrderPayments(order.id);
  const hasPendingPelunasan = orderPayments.some(
    (p) => p.jenis === 'Pelunasan' && p.status === 'Menunggu Verifikasi'
  );
  const hasPendingDp = orderPayments.some(
    (p) => p.jenis === 'DP' && p.status === 'Menunggu Verifikasi'
  );
  const rejectedPayments = orderPayments.filter((p) => p.status === 'Ditolak');
  const latestRejected = rejectedPayments[0];

  const canUploadPayment =
    order.statusPesanan !== 'Dibatalkan' &&
    order.statusPembayaran !== 'Lunas' &&
    !hasPendingPelunasan &&
    !(order.statusPembayaran === 'Menunggu Verifikasi' && hasPendingDp);

  const dpPercentSnapshot =
    order.totalHarga > 0
      ? Math.round((order.dpMinimumNota / order.totalHarga) * 100)
      : null;

  const tomorrowWib = addDaysIso(getTodayWibDate(), 1);
  const isBeforeProduction =
    order.statusPesanan === 'Menunggu DP' || order.statusPesanan === 'Pesanan Baru';
  const isOwnerOfOrder = currentUser?.role === 'Customer';
  const hasAtLeast24Hours = isAtLeastHoursFromNowWib(
    order.tanggalAcara,
    order.waktuAcara,
    24
  );
  const canReschedule = isOwnerOfOrder && isBeforeProduction && hasAtLeast24Hours;
  const isLockedHMinus1 = isOwnerOfOrder && isBeforeProduction && !hasAtLeast24Hours;

  const openReschedule = () => {
    setNextDate(order.tanggalAcara);
    setNextTime(order.waktuAcara);
    setDateError('');
    setEditDateOpen(true);
  };

  const handleSaveSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    setDateError('');
    const effectiveTime = nextTime || order.waktuAcara;
    if (!nextDate || !isAtLeastHoursFromNowWib(nextDate, effectiveTime, 24)) {
      setDateError('Jadwal pengambilan baru minimal 24 jam dari sekarang.');
      return;
    }
    setIsSavingDate(true);
    try {
      const res = await updateOrderPickupDate({
        orderId: order.id,
        tanggalAcara: nextDate,
        waktuAcara: nextTime || undefined,
      });
      if (!res.ok) {
        setDateError(res.error || 'Gagal mengubah tanggal pengambilan.');
        return;
      }
      setEditDateOpen(false);
    } finally {
      setIsSavingDate(false);
    }
  };

  return (
    <CustomerLayout>
      <div className="animate-fade-up mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-6">
        <BackButton fallbackTo="/cek-pesanan" />

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="eyebrow-label text-[#205236]">
              Status Pesanan &amp; Pembayaran
            </p>
            <h1 className="font-brand mt-1 text-2xl font-bold tracking-tight text-[#1D2820] sm:text-3xl">
              Pesanan <span className="code-reference">{order.kodePesanan}</span>
            </h1>
            <p className="mt-1 text-xs text-[#525E54] tabular-nums">
              Nota: <span className="code-reference font-semibold text-[#1D2820]">{order.nomorNota}</span> • Dibuat{' '}
              {formatTanggalWaktuWib(order.dibuatPada)}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {canUploadPayment && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => navigate(`/pesanan/${order.kodePesanan}/bayar`)}
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                {paidAmount > 0 ? 'Unggah Pelunasan' : 'Unggah Bukti DP'}
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void downloadNota(order)}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Unduh Nota
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setNotaOpen(true)}
            >
              <FileText className="h-4 w-4" aria-hidden="true" />
              Lihat Nota
            </Button>
          </div>
        </div>

        {/* Rejected Payment Alert */}
        {latestRejected && order.statusPembayaran !== 'Lunas' && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#FECDCA] bg-[#FEF3F2] p-4"
          >
            <div className="flex items-start gap-3">
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-[#B42318]"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-bold text-[#B42318]">
                  Bukti Pembayaran {latestRejected.jenis} Ditolak
                </p>
                <p className="mt-0.5 text-sm text-[#7A271A]">
                  Alasan: {latestRejected.alasanPenolakan || 'Tidak sesuai.'}
                </p>
              </div>
            </div>
            {canUploadPayment && (
              <Button
                variant="danger"
                size="sm"
                onClick={() => navigate(`/pesanan/${order.kodePesanan}/bayar`)}
              >
                Unggah Ulang Bukti
              </Button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Production Timeline */}
          <div className="lg:col-span-7 space-y-6">
            <section className="card-editorial rounded-2xl p-6">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE4] pb-4">
                <div>
                  <h2 className="font-brand text-lg font-semibold text-[#1D2820]">
                    Proses Pesanan
                  </h2>
                  <p className="text-xs text-[#525E54]">
                    Tahapan produksi terpisah dari status verifikasi pembayaran.
                  </p>
                </div>
                <OrderStatusBadge status={order.statusPesanan} />
              </div>

              <OrderTimeline order={order} />
            </section>

            {/* Payment History */}
            <section className="card-editorial rounded-2xl p-6">
              <h2 className="font-brand text-lg font-semibold text-[#1D2820]">
                Riwayat Pembayaran
              </h2>
              {orderPayments.length === 0 ? (
                <p className="mt-3 text-sm text-[#525E54]">
                  Belum ada bukti pembayaran yang diunggah.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {orderPayments.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#DFDBD0] bg-[#F4F2EC] p-4"
                    >
                      <div>
                        <p className="text-sm font-bold text-[#1D2820]">
                          {p.jenis} • {p.metode}
                        </p>
                        <p className="text-xs text-[#525E54] tabular-nums">
                          Diunggah: {formatTanggalWaktuWib(p.waktuUnggah)}
                        </p>
                        {p.alasanPenolakan && (
                          <p className="mt-1 text-xs font-medium text-[#B42318]">
                            Alasan ditolak: {p.alasanPenolakan}
                          </p>
                        )}
                      </div>
                      <div className="text-right space-y-1">
                        <p className="text-sm font-bold text-[#1D2820] tabular-price">
                          {formatRupiah(p.nominal)}
                        </p>
                        <PaymentRecordBadge status={p.status} />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Right: Summary & Payment Status */}
          <div className="lg:col-span-5 space-y-6">
            <section className="card-editorial rounded-2xl p-6 space-y-4">
              <h2 className="font-brand text-lg font-semibold text-[#1D2820]">
                Status Pembayaran &amp; Saldo
              </h2>
              <PaymentStatusBadge
                status={order.statusPembayaran}
                hasPendingPelunasan={hasPendingPelunasan}
              />

              <div className="space-y-2 rounded-xl bg-[#F4F2EC] p-4 text-sm">
                <div className="flex justify-between">
                  <span className="text-[#525E54]">Total Tagihan</span>
                  <span className="font-bold text-[#1D2820] tabular-price">
                    {formatRupiah(order.totalHarga)}
                  </span>
                </div>
                <div className="flex justify-between text-xs text-[#525E54] tabular-price">
                  <span>
                    Nominal DP Minimum
                    {dpPercentSnapshot !== null ? ` (${dpPercentSnapshot}%)` : ''}
                  </span>
                  <span className="font-semibold text-[#1D2820]">
                    {formatRupiah(order.dpMinimumNota)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#525E54]">Sudah Diterima</span>
                  <span className="font-semibold text-[#137333] tabular-price">
                    {formatRupiah(paidAmount)}
                  </span>
                </div>
                <div className="flex justify-between border-t border-[#DFDBD0] pt-2 font-bold text-[#205236] tabular-price">
                  <span>Sisa Pembayaran Saat Ini</span>
                  <span>{formatRupiah(sisaSaatIni)}</span>
                </div>
              </div>
            </section>

            <section className="card-editorial rounded-2xl p-6 space-y-3 text-sm">
              <h2 className="font-brand text-lg font-semibold text-[#1D2820]">
                Ringkasan Pesanan
              </h2>
              <div>
                <p className="text-xs text-[#525E54]">Pemesan</p>
                <p className="font-semibold text-[#1D2820] tabular-nums">
                  {order.namaPelanggan} ({order.noKontak})
                </p>
                <p className="mt-1 text-xs font-medium text-[#205236]">
                  {order.metodePengambilan === 'Delivery'
                    ? 'Delivery (Gratis Ongkir)'
                    : 'Ambil Sendiri di Cabang'}
                </p>
                {order.metodePengambilan === 'Delivery' && order.alamatPengiriman && (
                  <p className="text-xs text-[#525E54]">
                    Alamat Kirim: {order.alamatPengiriman}
                  </p>
                )}
              </div>
              <div>
                <p className="text-xs text-[#525E54]">Jadwal Acara / Pengambilan</p>
                <p className="font-semibold text-[#1D2820] tabular-nums">
                  {formatTanggalIndonesia(order.tanggalAcara, true)} •{' '}
                  {formatWaktuWib(order.waktuAcara)}
                </p>
                {canReschedule && (
                  <div className="mt-2">
                    <Button variant="outline" size="sm" onClick={openReschedule}>
                      <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                      Ubah Tanggal Pengambilan
                    </Button>
                  </div>
                )}
                {isLockedHMinus1 && (
                  <p className="mt-1.5 text-[11px] font-medium text-[#9A6700]">
                    Jadwal pengambilan kurang dari 24 jam sudah terkunci dan tidak dapat diubah.
                  </p>
                )}
              </div>
              <div className="border-t border-[#EFECE4] pt-3 space-y-3">
                {order.items.map((item, idx) => (
                  <div key={item.idDetail ?? idx} className="space-y-1">
                    <div className="flex justify-between gap-2">
                      <span className="font-medium text-[#1D2820] tabular-nums">
                        {item.namaProduk} ({item.jumlahPorsi} porsi)
                      </span>
                      <span className="font-semibold text-[#1D2820] tabular-price shrink-0">
                        {formatRupiah(item.subtotal)}
                      </span>
                    </div>
                    {item.addons && item.addons.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {item.addons.map((addon) => (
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
                    {order.statusPesanan === 'Pesanan Selesai' &&
                      currentUser?.role === 'Customer' && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => navigate(`/paket/${item.produkId}#ulasan`)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#C6D9C3] bg-[#EBF3EA] px-2.5 py-1 text-xs font-semibold text-[#205236] transition-colors hover:bg-[#DFECE0] cursor-pointer"
                          >
                            <Star className="h-3.5 w-3.5 fill-[#D99B26] text-[#D99B26]" aria-hidden="true" />
                            Beri Ulasan Menu Ini
                          </button>
                        </div>
                      )}
                  </div>
                ))}
              </div>
              {order.catatan && (
                <div className="border-t border-[#EFECE4] pt-3">
                  <p className="text-xs text-[#525E54]">Catatan</p>
                  <p className="mt-0.5 text-xs text-[#1D2820]">{order.catatan}</p>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>

      <NotaModal
        open={notaOpen}
        onClose={() => setNotaOpen(false)}
        order={order}
        paidAmount={paidAmount}
      />

      <Modal
        open={editDateOpen}
        onClose={() => setEditDateOpen(false)}
        title="Ubah Tanggal Pengambilan Pesanan"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSaveSchedule} className="space-y-4">
          <p className="text-xs text-[#525E54]">
            Pilih tanggal dan waktu pengambilan baru untuk pesanan{' '}
            <strong className="text-[#1D2820]">{order.kodePesanan}</strong>.
          </p>
          {dateError && (
            <div
              role="alert"
              className="rounded-xl border border-[#FECDCA] bg-[#FEF3F2] p-3 text-xs font-medium text-[#B42318]"
            >
              {dateError}
            </div>
          )}
          <DatePicker
            id="ubah-tanggal-acara"
            label="Tanggal Pengambilan Baru"
            min={tomorrowWib}
            value={nextDate}
            onChange={(e) => setNextDate(e.target.value)}
            required
          />
          <TimePicker
            id="ubah-waktu-acara"
            label="Waktu Pengambilan (WIB)"
            value={nextTime}
            onChange={(e) => setNextTime(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setEditDateOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              loading={isSavingDate}
            >
              Simpan Perubahan
            </Button>
          </div>
        </form>
      </Modal>
    </CustomerLayout>
  );
};
