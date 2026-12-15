import React from 'react';
import { Download, Printer } from 'lucide-react';
import type { Order } from '../../types/domain';
import {
  formatRupiah,
  formatTanggalIndonesia,
  formatWaktuWib,
} from '../../utils/format';
import { useApp } from '../../context/AppContext';
import { Button } from './FormControls';
import { Modal } from './Feedback';

export const NotaModal: React.FC<{
  open: boolean;
  onClose: () => void;
  order: Order | null;
  paidAmount: number;
}> = ({ open, onClose, order, paidAmount }) => {
  const { downloadNota } = useApp();
  if (!order) return null;
  const remaining = Math.max(0, order.totalHarga - paidAmount);
  const dpPercentSnapshot =
    order.totalHarga > 0
      ? Math.round((order.dpMinimumNota / order.totalHarga) * 100)
      : null;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Nota Digital — ${order.nomorNota}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5 rounded-xl border border-[#DFDBD0] bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#EFECE4] pb-4">
          <div>
            <p className="font-brand text-xl font-bold text-[#205236]">
              Efdi Kitchen
            </p>
            <p className="text-xs text-[#525E54]">
              Nota Digital Pemesanan Katering
            </p>
            {order.namaCabang && (
              <p className="mt-1 text-xs font-semibold text-[#205236]">
                {order.namaCabang}
                {order.alamatCabang ? ` — ${order.alamatCabang}` : ''}
              </p>
            )}
          </div>
          <div className="text-left sm:text-right">
            <p className="code-reference text-sm font-bold text-[#1D2820]">
              {order.nomorNota}
            </p>
            <p className="text-xs text-[#525E54]">
              Kode Pesanan:{' '}
              <span className="code-reference font-semibold text-[#205236]">
                {order.kodePesanan}
              </span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <div className="space-y-1">
            <p className="text-xs text-[#525E54]">Pemesan</p>
            <p className="font-semibold text-[#1D2820]">{order.namaPelanggan}</p>
            <p className="text-xs text-[#525E54] tabular-nums">
              {order.noKontak} • {order.kanal}
            </p>
            <p className="text-xs font-medium text-[#205236]">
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
          <div className="space-y-1">
            <p className="text-xs text-[#525E54]">Jadwal Acara / Pengambilan</p>
            <p className="font-semibold text-[#1D2820]">
              {formatTanggalIndonesia(order.tanggalAcara, true)}
            </p>
            <p className="text-xs text-[#525E54] tabular-nums">
              Pukul {formatWaktuWib(order.waktuAcara)}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-[#DFDBD0]">
          <table className="w-full text-sm">
            <thead className="bg-[#EBF3EA] text-[#1D2820]">
              <tr>
                <th className="px-3 py-2 text-left font-semibold">Paket</th>
                <th className="px-3 py-2 text-right font-semibold">Porsi</th>
                <th className="px-3 py-2 text-right font-semibold">Harga</th>
                <th className="px-3 py-2 text-right font-semibold">Subtotal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFECE4]">
              {order.items.map((item, i) => (
                <tr key={item.idDetail ?? i}>
                  <td className="px-3 py-2.5">
                    <p className="font-medium text-[#1D2820]">{item.namaProduk}</p>
                    {item.addons && item.addons.length > 0 && (
                      <p className="mt-0.5 text-xs text-[#525E54] tabular-price">
                        Add-on:{' '}
                        {item.addons
                          .map((a) =>
                            a.harga_tambahan > 0
                              ? `${a.nama_opsi} (+${formatRupiah(a.harga_tambahan)})`
                              : a.nama_opsi
                          )
                          .join(', ')}
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {item.jumlahPorsi}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-price">
                    {formatRupiah(item.hargaPerPorsi)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-price">
                    {formatRupiah(item.subtotal)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="space-y-2 rounded-xl bg-[#F4F2EC] p-4 text-sm">
          <div className="flex justify-between">
            <span className="text-[#525E54]">Total Tagihan</span>
            <span className="font-bold text-[#1D2820] tabular-price">
              {formatRupiah(order.totalHarga)}
            </span>
          </div>
          <div className="flex justify-between text-xs text-[#525E54] tabular-price">
            <span>
              Nominal DP Minimum pada Nota
              {dpPercentSnapshot !== null ? ` (${dpPercentSnapshot}%)` : ''}
            </span>
            <span className="font-semibold text-[#1D2820]">
              {formatRupiah(order.dpMinimumNota)}
            </span>
          </div>
          <div className="flex justify-between text-xs text-[#525E54] tabular-price">
            <span>Sisa sesuai Nota Awal</span>
            <span>{formatRupiah(order.sisaAwalNota)}</span>
          </div>
          <div className="my-2 border-t border-[#DFDBD0]" />
          <div className="flex justify-between">
            <span className="text-[#525E54]">Pembayaran Sudah Diterima</span>
            <span className="font-semibold text-[#137333] tabular-price">
              {formatRupiah(paidAmount)}
            </span>
          </div>
          <div className="flex justify-between text-base font-bold text-[#205236] tabular-price">
            <span>Sisa Pembayaran Saat Ini</span>
            <span>{formatRupiah(remaining)}</span>
          </div>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap justify-end gap-3 no-print">
        <Button variant="outline" onClick={() => window.print()}>
          <Printer className="h-4 w-4" aria-hidden="true" />
          Cetak
        </Button>
        <Button
          variant="primary"
          onClick={() => void downloadNota(order)}
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          Unduh Nota (.pdf)
        </Button>
      </div>
    </Modal>
  );
};
