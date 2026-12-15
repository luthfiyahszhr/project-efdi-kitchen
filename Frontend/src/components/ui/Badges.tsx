import React from 'react';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  ChefHat,
  Clock,
  PackageCheck,
  PackageOpen,
  Receipt,
  Store,
  Truck,
  XCircle,
} from 'lucide-react';
import type {
  EffectiveStoreStatus,
  OrderStatus,
  PaymentRecordStatus,
  PaymentStatus,
} from '../../types/domain';

export const OrderStatusBadge: React.FC<{ status: OrderStatus }> = ({ status }) => {
  const styles: Record<
    OrderStatus,
    { bg: string; text: string; border: string; icon: React.ReactNode }
  > = {
    'Menunggu DP': {
      bg: 'bg-[#FEF7E0]',
      text: 'text-[#855800]',
      border: 'border-[#F3D88C]',
      icon: <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
    'Pesanan Baru': {
      bg: 'bg-[#EFF6FF]',
      text: 'text-[#1E40AF]',
      border: 'border-[#BFDBFE]',
      icon: <Receipt className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
    'Mulai Dimasak': {
      bg: 'bg-[#FFF3E6]',
      text: 'text-[#9A3412]',
      border: 'border-[#FED7AA]',
      icon: <ChefHat className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
    'Sedang Dipacking': {
      bg: 'bg-[#EBF3EA]',
      text: 'text-[#205236]',
      border: 'border-[#C6D9C3]',
      icon: <PackageOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
    'Siap Diambil': {
      bg: 'bg-[#E6F4EA]',
      text: 'text-[#137333]',
      border: 'border-[#A8DAB5]',
      icon: <PackageCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
    'Sedang Dikirim': {
      bg: 'bg-[#E0F2FE]',
      text: 'text-[#0369A1]',
      border: 'border-[#BAE6FD]',
      icon: <Truck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
    'Pesanan Selesai': {
      bg: 'bg-[#205236]',
      text: 'text-white',
      border: 'border-[#205236]',
      icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
    Dibatalkan: {
      bg: 'bg-[#FEF3F2]',
      text: 'text-[#B42318]',
      border: 'border-[#FECDCA]',
      icon: <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
  };

  const s = styles[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold leading-none tracking-[0.01em] whitespace-nowrap ${s.bg} ${s.text} ${s.border}`}
    >
      {s.icon}
      <span>{status}</span>
    </span>
  );
};

export const PaymentStatusBadge: React.FC<{
  status: PaymentStatus;
  hasPendingPelunasan?: boolean;
}> = ({ status, hasPendingPelunasan }) => {
  const styles: Record<
    PaymentStatus,
    { bg: string; text: string; border: string; icon: React.ReactNode }
  > = {
    'Belum Bayar': {
      bg: 'bg-[#FEF3F2]',
      text: 'text-[#B42318]',
      border: 'border-[#FECDCA]',
      icon: <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
    'Menunggu Verifikasi': {
      bg: 'bg-[#FEF7E0]',
      text: 'text-[#855800]',
      border: 'border-[#F3D88C]',
      icon: <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
    'DP Diterima': {
      bg: 'bg-[#EBF3EA]',
      text: 'text-[#205236]',
      border: 'border-[#C6D9C3]',
      icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
    Lunas: {
      bg: 'bg-[#E6F4EA]',
      text: 'text-[#137333]',
      border: 'border-[#A8DAB5]',
      icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
  };

  const s = styles[status];
  return (
    <div className="inline-flex flex-col items-start gap-1">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold leading-none tracking-[0.01em] whitespace-nowrap ${s.bg} ${s.text} ${s.border}`}
      >
        {s.icon}
        <span>{status}</span>
      </span>
      {hasPendingPelunasan && status === 'DP Diterima' && (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-[#855800]">
          <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
          Bukti pelunasan menunggu verifikasi
        </span>
      )}
    </div>
  );
};

export const PaymentRecordBadge: React.FC<{ status: PaymentRecordStatus }> = ({
  status,
}) => {
  const map: Record<
    PaymentRecordStatus,
    { cls: string; icon: React.ReactNode }
  > = {
    'Menunggu Verifikasi': {
      cls: 'bg-[#FEF7E0] text-[#855800] border-[#F3D88C]',
      icon: <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
    Diterima: {
      cls: 'bg-[#E6F4EA] text-[#137333] border-[#A8DAB5]',
      icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
    Ditolak: {
      cls: 'bg-[#FEF3F2] text-[#B42318] border-[#FECDCA]',
      icon: <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
    VOID: {
      cls: 'bg-neutral-100 text-neutral-600 border-neutral-300',
      icon: <Ban className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
    },
  };
  const cfg = map[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold leading-none tracking-[0.01em] whitespace-nowrap ${cfg.cls}`}
    >
      {cfg.icon}
      <span>{status}</span>
    </span>
  );
};

export const StoreStatusBanner: React.FC<{
  status: EffectiveStoreStatus;
  compact?: boolean;
  showMode?: boolean;
}> = ({ status, compact = false, showMode = true }) => {
  if (status.isOpen) {
    return (
      <div
        role="status"
        className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C6D9C3] bg-[#EBF3EA] ${
          compact ? 'px-4 py-2.5' : 'px-5 py-3.5'
        } text-[#1D2820]`}
      >
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#205236] text-white">
            <Store className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#205236] px-2.5 py-0.5 text-xs font-semibold text-white">
                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                Pemesanan Buka
              </span>
              {showMode && (
                <span className="text-xs font-medium text-[#525E54]">
                  Mode: {status.mode}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-sm text-[#1D2820]">{status.reasonText}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F3D88C] bg-[#FEF7E0] ${
        compact ? 'px-4 py-2.5' : 'px-5 py-4'
      } text-[#1D2820]`}
    >
      <div className="flex items-start gap-3">
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#D99B26] text-white">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-[#9A6700] px-2.5 py-0.5 text-xs font-semibold text-white">
              <Clock className="h-3 w-3" aria-hidden="true" />
              Pemesanan Tutup
            </span>
            {showMode && (
              <span className="text-xs font-medium text-[#724E00]">
                Mode: {status.mode}
              </span>
            )}
          </div>
          {status.nextOpenText ? (
            <p className="mt-1 text-sm text-[#1D2820]">
              {status.reasonText} Jadwal buka berikutnya:{' '}
              <strong className="font-semibold">{status.nextOpenText}</strong>.
            </p>
          ) : (
            <p className="mt-1 text-sm text-[#1D2820]">
              Pemesanan sedang ditutup. Silakan hubungi pengelola untuk informasi
              lebih lanjut.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
