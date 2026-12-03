import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Clock,
  Copy,
  Info,
  Landmark,
  Trash2,
  Upload,
} from 'lucide-react';
import { CustomerLayout } from '../../components/layout/CustomerLayout';
import {
  OrderStatusBadge,
  PaymentStatusBadge,
} from '../../components/ui/Badges';
import { UploadArea } from '../../components/ui/DataDisplay';
import { ConfirmDialog, EmptyState } from '../../components/ui/Feedback';
import { Button, Input, Select } from '../../components/ui/FormControls';
import { useApp } from '../../context/AppContext';
import type { PaymentMethod, PaymentType } from '../../types/domain';
import { formatRupiah } from '../../utils/format';

export const PaymentUploadPage: React.FC = () => {
  const { kode } = useParams();
  const navigate = useNavigate();
  const {
    currentUser,
    orders,
    getVerifiedPaidAmount,
    getRemainingBalance,
    getOrderPayments,
    uploadPaymentProof,
    cancelOrderByCustomer,
    pushToast,
  } = useApp();

  const order = orders.find(
    (o) => o.kodePesanan.toUpperCase() === (kode ?? '').toUpperCase()
  );

  const paidAmount = order ? getVerifiedPaidAmount(order.id) : 0;
  const remaining = order ? getRemainingBalance(order) : 0;
  const orderPayments = order ? getOrderPayments(order.id) : [];

  const hasVerifiedDp = paidAmount > 0;
  const jenis: PaymentType = hasVerifiedDp ? 'Pelunasan' : 'DP';

  const [metode, setMetode] = useState<Exclude<PaymentMethod, 'Tunai'>>('Transfer Bank');
  const [customDpNominal, setCustomDpNominal] = useState<string | null>(null);
  const [buktiUrl, setBuktiUrl] = useState('');
  const [buktiFileName, setBuktiFileName] = useState('');
  const [fileError, setFileError] = useState('');
  const [formError, setFormError] = useState('');
  const [cancelModalOpen, setCancelModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const nominalStr =
    jenis === 'Pelunasan'
      ? String(remaining)
      : customDpNominal ?? (order ? String(order.dpMinimumNota) : '');

  // 8-minute countdown timer since order created
  const orderCreatedAt = order?.dibuatPada;
  const [secondsLeft, setSecondsLeft] = useState<number>(0);

  useEffect(() => {
    if (!orderCreatedAt) return;
    const updateTimer = () => {
      const end = new Date(orderCreatedAt).getTime() + 8 * 60 * 1000;
      setSecondsLeft(Math.max(0, Math.floor((end - Date.now()) / 1000)));
    };
    updateTimer();
    const t = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(t);
  }, [orderCreatedAt]);

  if (!order) {
    return (
      <CustomerLayout>
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
          <EmptyState
            title="Pesanan tidak ditemukan"
            description="Pastikan kode pesanan sudah benar."
            action={
              <Button variant="primary" onClick={() => navigate('/cek-pesanan')}>
                Cek Pesanan
              </Button>
            }
          />
        </div>
      </CustomerLayout>
    );
  }

  const isClosedForPayment =
    order.statusPesanan === 'Dibatalkan' || order.statusPembayaran === 'Lunas';

  const pendingSameType = orderPayments.some(
    (p) => p.jenis === jenis && p.status === 'Menunggu Verifikasi'
  );
  const hasPendingPelunasan = orderPayments.some(
    (p) => p.jenis === 'Pelunasan' && p.status === 'Menunggu Verifikasi'
  );

  const canSelfCancel =
    currentUser?.role === 'Customer' &&
    order.pelangganId === currentUser.id &&
    order.statusPesanan === 'Menunggu DP' &&
    order.statusPembayaran === 'Belum Bayar' &&
    orderPayments.length === 0 &&
    secondsLeft > 0;

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const countdownText = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const dpPercentSnapshot =
    order.totalHarga > 0
      ? Math.round((order.dpMinimumNota / order.totalHarga) * 100)
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFileError('');

    if (isClosedForPayment || pendingSameType) return;

    const nominal = Number(nominalStr);
    if (!Number.isFinite(nominal) || nominal <= 0) {
      setFormError('Masukkan nominal pembayaran yang valid.');
      return;
    }

    if (jenis === 'DP') {
      if (nominal < order.dpMinimumNota || nominal > remaining) {
        setFormError(
          `Nominal DP harus antara ${formatRupiah(order.dpMinimumNota)} hingga ${formatRupiah(remaining)}.`
        );
        return;
      }
    } else if (nominal !== remaining) {
      setFormError(
        `Nominal pelunasan harus sama dengan sisa pembayaran saat ini (${formatRupiah(remaining)}).`
      );
      return;
    }

    if (!buktiUrl) {
      setFileError('Bukti pembayaran (JPG/JPEG/PNG) wajib diunggah.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await uploadPaymentProof({
        orderId: order.id,
        jenis,
        metode,
        nominal,
        buktiUrl,
        buktiNamaFile: buktiFileName,
      });

      if (!res.ok) {
        setFormError(res.error || 'Gagal mengunggah bukti pembayaran.');
        return;
      }

      navigate(`/pesanan/${order.kodePesanan}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <CustomerLayout>
      <div className="animate-fade-up mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
        <Link
          to={`/pesanan/${order.kodePesanan}`}
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#205236] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Kembali ke Status Pesanan
        </Link>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-brand text-2xl font-bold tracking-tight text-[#1D2820] sm:text-3xl">
              Unggah Bukti Pembayaran
            </h1>
            <p className="mt-1 text-sm text-[#525E54]">
              Kode Pesanan:{' '}
              <strong className="code-reference font-semibold text-[#205236]">
                {order.kodePesanan}
              </strong>{' '}
              • <span className="code-reference">{order.nomorNota}</span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <OrderStatusBadge status={order.statusPesanan} />
            <PaymentStatusBadge
              status={order.statusPembayaran}
              hasPendingPelunasan={hasPendingPelunasan}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Billing Summary & Transfer Info */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl border border-[#DFDBD0] bg-[#F4F2EC] p-5 space-y-3 text-sm">
              <h2 className="font-brand text-lg font-semibold text-[#1D2820]">
                Ringkasan Tagihan
              </h2>
              <div className="flex justify-between">
                <span className="text-[#525E54]">Total Tagihan</span>
                <span className="font-bold text-[#1D2820] tabular-price">
                  {formatRupiah(order.totalHarga)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#525E54]">
                  DP Minimum Nota
                  {dpPercentSnapshot !== null ? ` (${dpPercentSnapshot}%)` : ''}
                </span>
                <span className="font-semibold text-[#1D2820] tabular-price">
                  {formatRupiah(order.dpMinimumNota)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#525E54]">Sudah Diterima</span>
                <span className="font-semibold text-[#137333] tabular-price">
                  {formatRupiah(paidAmount)}
                </span>
              </div>
              <div className="border-t border-[#DFDBD0] pt-3 flex justify-between text-base font-bold text-[#205236] tabular-price">
                <span>Sisa Pembayaran Saat Ini</span>
                <span>{formatRupiah(remaining)}</span>
              </div>
              <p className="text-xs text-[#525E54]">
                Status pembayaran hanya berubah setelah pengelola memeriksa dan
                menerima bukti secara manual.
              </p>
            </div>

            {/* Info Rekening & QRIS agar user tidak kehilangan nomor rekening di halaman unggah */}
            <div className="rounded-2xl border border-[#DCE5DA] bg-white p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#243128]">
                  <Landmark className="h-4 w-4 text-[#245C3D]" aria-hidden="true" />
                  Tujuan Transfer / QRIS
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText('00001234567890');
                      pushToast({
                        type: 'success',
                        title: 'Nomor Rekening Disalin',
                        message: '0000-1234-5678-90 siap ditempel.',
                      });
                    } catch {
                      pushToast({
                        type: 'info',
                        title: 'Rekening Tujuan',
                        message: '0000-1234-5678-90 a.n. Efdi Kitchen (Contoh)',
                      });
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#CBD6C8] bg-[#F5F7F4] px-2.5 py-1 font-semibold text-[#245C3D] hover:bg-[#EEF5EC] cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Salin Rekening
                </button>
              </div>
              <div className="rounded-xl bg-[#F5F7F4] p-3 space-y-1">
                <div className="flex justify-between">
                  <span className="text-[#55645A]">Bank</span>
                  <span className="font-semibold text-[#243128]">
                    Bank Contoh Nasional (Simulasi)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#55645A]">No. Rekening</span>
                  <span className="font-mono font-bold text-[#243128]">
                    0000-1234-5678-90
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#55645A]">Atas Nama</span>
                  <span className="font-semibold text-[#243128]">
                    Efdi Kitchen (Contoh)
                  </span>
                </div>
              </div>
            </div>

            {/* 8-minute self-cancel box placed cleanly below billing summary */}
            {canSelfCancel && (
              <div className="rounded-2xl border border-[#F3D88C] bg-[#FEF7E0]/70 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <Clock
                    className="mt-0.5 h-4 w-4 shrink-0 text-[#855800]"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-xs font-bold text-[#243128]">
                      Batas Pembatalan Mandiri:{' '}
                      <span className="font-mono text-sm text-[#855800]">
                        {countdownText}
                      </span>
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[#55645A]">
                      Ingin mengubah pesanan? Anda dapat membatalkan pesanan ini
                      secara mandiri dalam 8 menit sejak dibuat selama belum
                      mengunggah bukti pembayaran.
                    </p>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCancelModalOpen(true)}
                  className="w-full border-[#FECDCA] text-[#B42318] hover:bg-[#FEF3F2]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  Batalkan Pesanan
                </Button>
              </div>
            )}
          </div>

          {/* Upload Form */}
          <div className="lg:col-span-7">
            <div className="rounded-2xl border border-[#DCE5DA] bg-white p-5 sm:p-6">
              {isClosedForPayment ? (
                <div className="flex items-start gap-3 rounded-xl border border-[#C5DEC1] bg-[#EEF5EC] p-4 text-sm text-[#243128]">
                  <Info className="mt-0.5 h-5 w-5 shrink-0 text-[#245C3D]" aria-hidden="true" />
                  <div>
                    <p className="font-bold">
                      Unggah bukti pembayaran tidak tersedia
                    </p>
                    <p className="mt-1 text-xs text-[#55645A]">
                      {order.statusPesanan === 'Dibatalkan'
                        ? 'Pesanan yang telah dibatalkan tidak menerima unggahan pembayaran baru.'
                        : 'Pesanan ini sudah berstatus Lunas.'}
                    </p>
                  </div>
                </div>
              ) : pendingSameType ? (
                <div className="flex items-start gap-3 rounded-xl border border-[#F3D88C] bg-[#FEF7E0] p-4 text-sm text-[#243128]">
                  <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#855800]" aria-hidden="true" />
                  <div>
                    <p className="font-bold">
                      Pembayaran {jenis} Menunggu Verifikasi
                    </p>
                    <p className="mt-1 text-xs text-[#55645A]">
                      Bukti pembayaran {jenis} Anda sudah diterima sistem dan
                      sedang menunggu pemeriksaan pengelola. Unggahan ganda untuk
                      jenis pembayaran yang sama dicegah hingga verifikasi selesai.
                    </p>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} noValidate className="space-y-4">
                  {formError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 rounded-xl border border-[#FECDCA] bg-[#FEF3F2] p-3.5 text-sm text-[#B42318]"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{formError}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Select
                      id="pay-jenis"
                      label="Jenis Pembayaran"
                      value={jenis}
                      disabled
                      helper={
                        jenis === 'DP'
                          ? 'Pesanan belum menerima DP'
                          : 'DP telah diterima, lanjut pelunasan'
                      }
                    >
                      <option value="DP">DP (Uang Muka)</option>
                      <option value="Pelunasan">Pelunasan</option>
                    </Select>

                    <Select
                      id="pay-metode"
                      label="Metode Pembayaran"
                      value={metode}
                      onChange={(e) =>
                        setMetode(
                          e.target.value as Exclude<PaymentMethod, 'Tunai'>
                        )
                      }
                    >
                      <option value="Transfer Bank">Transfer Bank</option>
                      <option value="QRIS">QRIS</option>
                    </Select>
                  </div>

                  <Input
                    id="pay-nominal"
                    label="Nominal Pembayaran (Rp)"
                    type="number"
                    required
                    value={nominalStr}
                    readOnly={jenis === 'Pelunasan'}
                    onChange={(e) => setCustomDpNominal(e.target.value)}
                    className="tabular-price"
                    helper={
                      jenis === 'DP'
                        ? `Minimal ${formatRupiah(order.dpMinimumNota)} hingga ${formatRupiah(remaining)}`
                        : `Nominal pelunasan otomatis sesuai sisa tagihan: ${formatRupiah(remaining)}`
                    }
                  />

                  <UploadArea
                    id="pay-bukti"
                    label="Unggah Bukti Transfer / QRIS"
                    maxSizeMb={5}
                    valueUrl={buktiUrl}
                    fileName={buktiFileName}
                    error={fileError}
                    onFileSelected={(url, name) => {
                      setBuktiUrl(url);
                      setBuktiFileName(name);
                      setFileError('');
                    }}
                    onClear={() => {
                      setBuktiUrl('');
                      setBuktiFileName('');
                    }}
                    onError={(msg) => setFileError(msg)}
                  />

                  <Button
                    type="submit"
                    variant="primary"
                    loading={isSubmitting}
                    disabled={isSubmitting}
                    className="w-full"
                  >
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    Unggah Bukti
                  </Button>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={cancelModalOpen}
        onClose={() => setCancelModalOpen(false)}
        danger
        title="Batalkan Pesanan?"
        confirmLabel="Ya, Batalkan Pesanan"
        description={
          <p>
            Anda akan membatalkan pesanan{' '}
            <strong>{order.kodePesanan}</strong>. Tindakan ini tidak dapat
            dibatalkan setelah dikonfirmasi.
          </p>
        }
        onConfirm={async () => {
          setCancelModalOpen(false);
          const res = await cancelOrderByCustomer(order.id);
          if (res.ok) {
            navigate(`/pesanan/${order.kodePesanan}`);
          } else {
            pushToast({
              type: 'error',
              title: 'Pesanan tidak dapat dibatalkan',
              message: res.error,
            });
          }
        }}
      />
    </CustomerLayout>
  );
};
