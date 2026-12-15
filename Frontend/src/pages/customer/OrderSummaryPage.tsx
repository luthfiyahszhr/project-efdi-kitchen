import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  CheckCircle2,
  Copy,
  Download,
  Eye,
  Info,
  QrCode,
  Landmark,
  Upload,
} from 'lucide-react';
import { CustomerLayout } from '../../components/layout/CustomerLayout';
import {
  OrderStatusBadge,
  PaymentStatusBadge,
} from '../../components/ui/Badges';
import { EmptyState } from '../../components/ui/Feedback';
import { BackButton, Button } from '../../components/ui/FormControls';
import { NotaModal } from '../../components/ui/NotaDocument';
import { useApp } from '../../context/AppContext';
import {
  formatRupiah,
  formatTanggalIndonesia,
  formatWaktuWib,
} from '../../utils/format';

export const OrderSummaryPage: React.FC = () => {
  const { kode } = useParams();
  const navigate = useNavigate();
  const {
    orders,
    getVerifiedPaidAmount,
    getRemainingBalance,
    getOrderPayments,
    downloadNota,
    pushToast,
  } = useApp();

  const [notaOpen, setNotaOpen] = useState(false);

  const order = orders.find(
    (o) => o.kodePesanan.toUpperCase() === (kode ?? '').toUpperCase()
  );

  if (!order) {
    return (
      <CustomerLayout>
        <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
          <EmptyState
            title="Ringkasan pesanan tidak ditemukan"
            description="Pastikan kode pesanan benar atau periksa melalui halaman Cek Pesanan."
            action={
              <Button variant="primary" onClick={() => navigate('/cek-pesanan')}>
                Ke Halaman Cek Pesanan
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
  const dpPercentSnapshot =
    order.totalHarga > 0
      ? Math.round((order.dpMinimumNota / order.totalHarga) * 100)
      : null;

  const copyText = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      pushToast({
        type: 'success',
        title: `${label} Disalin`,
        message: `${value} siap ditempel.`,
      });
    } catch {
      pushToast({
        type: 'info',
        title: 'Salin Manual',
        message: `${label}: ${value}`,
      });
    }
  };

  const copyCode = () => copyText('Kode Pesanan', order.kodePesanan);

  return (
    <CustomerLayout>
      <div className="animate-fade-up mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
        <BackButton fallbackTo="/cek-pesanan" />
        {/* Confirmation Banner */}
        <div className="rounded-2xl border border-[#C6D9C3] bg-[#EBF3EA] p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <CheckCircle2
                className="mt-0.5 h-7 w-7 shrink-0 text-[#205236]"
                aria-hidden="true"
              />
              <div>
                <h1 className="font-brand text-2xl font-bold tracking-tight text-[#1D2820]">
                  Pesanan Berhasil Dibuat
                </h1>
                <p className="mt-1 text-sm text-[#525E54]">
                  Harap simpan kode pesanan di bawah ini untuk memantau status
                  pesanan dan mengunggah bukti pembayaran.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 rounded-xl border border-[#C6D9C3] bg-white px-4 py-3 shadow-2xs">
              <div>
                <p className="text-xs font-medium text-[#525E54]">
                  Kode Pesanan
                </p>
                <p className="code-reference text-xl font-bold text-[#205236]">
                  {order.kodePesanan}
                </p>
              </div>
              <Button variant="secondary" size="sm" onClick={copyCode}>
                <Copy className="h-4 w-4" aria-hidden="true" />
                Salin
              </Button>
            </div>
          </div>
        </div>

        {/* Nota & Detail Card */}
        <section className="card-editorial rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#EFECE4] pb-4">
            <div>
              <p className="text-xs font-semibold text-[#525E54]">Nomor Nota</p>
              <p className="code-reference text-lg font-bold text-[#1D2820]">
                {order.nomorNota}
              </p>
              <p className="mt-1 text-xs text-[#525E54] tabular-nums">
                Pemesan: <strong className="text-[#1D2820]">{order.namaPelanggan}</strong> ({order.noKontak}) • Kanal: {order.kanal}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <OrderStatusBadge status={order.statusPesanan} />
              <PaymentStatusBadge
                status={order.statusPembayaran}
                hasPendingPelunasan={hasPendingPelunasan}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 rounded-xl bg-[#F4F2EC] p-4 sm:grid-cols-3 text-sm">
            <div>
              <p className="text-xs text-[#525E54]">
                {order.metodePengambilan === 'Delivery'
                  ? 'Delivery (Gratis Ongkir) dari'
                  : 'Cabang / Lokasi Pengambilan'}
              </p>
              <p className="font-semibold text-[#1D2820]">
                {order.namaCabang || 'Efdi Kitchen'}
              </p>
              {order.alamatCabang && (
                <p className="text-xs text-[#525E54]">{order.alamatCabang}</p>
              )}
              {order.metodePengambilan === 'Delivery' && order.alamatPengiriman && (
                <p className="mt-1 text-xs font-medium text-[#205236]">
                  Tujuan: {order.alamatPengiriman}
                </p>
              )}
            </div>
            <div>
              <p className="text-xs text-[#525E54]">Tanggal Acara</p>
              <p className="font-semibold text-[#1D2820]">
                {formatTanggalIndonesia(order.tanggalAcara, true)}
              </p>
            </div>
            <div>
              <p className="text-xs text-[#525E54]">Waktu Pengambilan / Acara</p>
              <p className="font-semibold text-[#1D2820] tabular-nums">
                {formatWaktuWib(order.waktuAcara)}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#DFDBD0]">
            <table className="w-full text-sm">
              <thead className="bg-[#EBF3EA] text-[#1D2820]">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">Paket</th>
                  <th className="px-4 py-3 text-right font-semibold">Porsi</th>
                  <th className="px-4 py-3 text-right font-semibold">
                    Harga/Porsi
                  </th>
                  <th className="px-4 py-3 text-right font-semibold">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFECE4]">
                {order.items.map((item, i) => (
                  <tr key={item.idDetail ?? i}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-[#1D2820]">{item.namaProduk}</p>
                      {item.addons && item.addons.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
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
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {item.jumlahPorsi}
                    </td>
                    <td className="px-4 py-3 text-right tabular-price">
                      {formatRupiah(item.hargaPerPorsi)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-price">
                      {formatRupiah(item.subtotal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Initial Nota vs Live Balance */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-[#DFDBD0] bg-[#F4F2EC] p-4 space-y-2 text-sm">
              <p className="eyebrow-label text-[#525E54]">
                Snapshot Nota Awal
              </p>
              <div className="flex justify-between">
                <span>Total Pesanan</span>
                <span className="font-bold text-[#1D2820] tabular-price">
                  {formatRupiah(order.totalHarga)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>
                  Nominal DP Minimum
                  {dpPercentSnapshot !== null ? ` (${dpPercentSnapshot}%)` : ''}
                </span>
                <span className="font-semibold text-[#205236] tabular-price">
                  {formatRupiah(order.dpMinimumNota)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Sisa sesuai Nota Awal</span>
                <span className="font-semibold text-[#1D2820] tabular-price">
                  {formatRupiah(order.sisaAwalNota)}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-[#C6D9C3] bg-[#EBF3EA] p-4 space-y-2 text-sm">
              <p className="eyebrow-label text-[#205236]">
                Saldo Berjalan Saat Ini
              </p>
              <div className="flex justify-between">
                <span>Pembayaran Sudah Diterima</span>
                <span className="font-semibold text-[#137333] tabular-price">
                  {formatRupiah(paidAmount)}
                </span>
              </div>
              <div className="flex justify-between border-t border-[#C6D9C3] pt-2 text-base font-bold text-[#205236] tabular-price">
                <span>Sisa Pembayaran Saat Ini</span>
                <span>{formatRupiah(sisaSaatIni)}</span>
              </div>
              <p className="text-xs text-[#525E54]">
                Unggahan bukti yang masih menunggu verifikasi belum mengurangi
                saldo hingga diverifikasi pengelola.
              </p>
            </div>
          </div>
        </section>

        {/* Payment Instructions (Clear Placeholder) */}
        <section className="card-editorial rounded-2xl p-6 space-y-4">
          <h2 className="font-brand text-lg font-semibold text-[#1D2820]">
            Instruksi Pembayaran (QRIS atau Transfer Bank)
          </h2>
          <p className="text-xs leading-relaxed text-[#525E54] tabular-price">
            Lakukan pembayaran DP minimal{' '}
            <strong className="font-semibold text-[#1D2820]">
              {formatRupiah(order.dpMinimumNota)}
            </strong>{' '}
            (boleh hingga total tagihan) melalui salah satu kanal berikut, lalu
            unggah bukti pembayarannya untuk diverifikasi pengelola secara manual.
          </p>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* QRIS Placeholder */}
            <div className="rounded-xl border border-[#F3D88C] bg-[#FEF7E0]/50 p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-[#243128]">
                <QrCode className="h-4 w-4 text-[#245C3D]" aria-hidden="true" />
                QRIS Efdi Kitchen
              </div>
              <div className="mt-3 flex items-center justify-center">
                <div className="flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-lg border-2 border-dashed border-[#9A6700] bg-white p-2 text-center">
                  <QrCode className="h-10 w-10 text-[#9A6700]" aria-hidden="true" />
                  <span className="mt-1 text-xs font-bold uppercase text-[#9A6700]">
                    SIMULASI
                  </span>
                </div>
              </div>
            </div>

            {/* Bank Transfer Placeholder */}
            <div className="rounded-xl border border-[#DCE5DA] bg-[#F5F7F4] p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-bold text-[#243128]">
                  <Landmark className="h-4 w-4 text-[#245C3D]" aria-hidden="true" />
                  Transfer Bank (Rekening Placeholder)
                </div>
                <button
                  type="button"
                  onClick={() => void copyText('Nomor Rekening', '00001234567890')}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#CBD6C8] bg-white px-2.5 py-1 text-xs font-semibold text-[#245C3D] hover:bg-[#EEF5EC] cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Salin Rekening
                </button>
              </div>
              <dl className="mt-3 space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-[#55645A]">Bank</dt>
                  <dd className="font-semibold text-[#243128]">
                    Bank Contoh Nasional (Simulasi)
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#55645A]">Nomor Rekening</dt>
                  <dd className="font-mono font-bold text-[#243128]">
                    0000-1234-5678-90
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#55645A]">Atas Nama</dt>
                  <dd className="font-semibold text-[#243128]">
                    Efdi Kitchen (Contoh)
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {order.kanal === 'Datang Langsung' && (
            <div className="flex items-start gap-2.5 rounded-xl border border-[#C5DEC1] bg-[#EEF5EC] p-3.5 text-xs text-[#245C3D]">
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Pesanan dengan kanal <strong>Datang Langsung</strong> juga dapat
                dibayar secara <strong>Tunai</strong> melalui pencatatan pengelola
                dapur.
              </span>
            </div>
          )}
        </section>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-3">
          {order.statusPesanan !== 'Dibatalkan' &&
            order.statusPembayaran !== 'Lunas' && (
              <Button
                variant="primary"
                onClick={() => navigate(`/pesanan/${order.kodePesanan}/bayar`)}
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                Unggah Bukti Pembayaran
              </Button>
            )}
          <Button
            variant="secondary"
            onClick={() => void downloadNota(order)}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Unduh Nota
          </Button>
          <Button variant="outline" onClick={() => setNotaOpen(true)}>
            Pratinjau Nota
          </Button>
          <Button
            variant="outline"
            onClick={() => navigate(`/pesanan/${order.kodePesanan}`)}
          >
            <Eye className="h-4 w-4" aria-hidden="true" />
            Lihat Status Pesanan
          </Button>
        </div>
      </div>

      <NotaModal
        open={notaOpen}
        onClose={() => setNotaOpen(false)}
        order={order}
        paidAmount={paidAmount}
      />
    </CustomerLayout>
  );
};
