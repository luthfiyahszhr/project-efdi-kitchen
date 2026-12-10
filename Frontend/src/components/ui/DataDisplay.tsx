import React, { useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Image as ImageIcon,
  RefreshCw,
  ShoppingBag,
  Star,
  Trash2,
  UploadCloud,
  UtensilsCrossed,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import type { Order, OrderStatus, Product } from '../../types/domain';
import { formatRupiah, formatTanggalWaktuWib } from '../../utils/format';
import { Button } from './FormControls';
import { Modal } from './Feedback';

export const FoodPlaceholder: React.FC<{
  label?: string;
  className?: string;
}> = ({ label = 'Foto paket katering', className = '' }) => (
  <div
    className={`flex flex-col items-center justify-center bg-[#EBF3EA] text-[#205236] ${className}`}
  >
    <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white/85 shadow-2xs">
      <UtensilsCrossed className="h-6 w-6" aria-hidden="true" />
    </div>
    <span className="mt-2 px-3 text-center text-xs font-medium text-[#525E54]">
      {label}
    </span>
  </div>
);

export const ProductPhoto: React.FC<{
  src?: string;
  alt: string;
  className?: string;
}> = ({ src, alt, className = '' }) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const failed = Boolean(src && failedSrc === src);

  if (!src || failed) {
    return <FoodPlaceholder label={alt} className={className} />;
  }

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailedSrc(src)}
      className={`object-cover ${className}`}
    />
  );
};

export const PackageCard: React.FC<{
  product: Product;
  storeOpen: boolean;
  index?: number;
  onViewDetail: (product: Product) => void;
  onOrder: (product: Product) => void;
}> = ({ product, storeOpen, index = 0, onViewDetail, onOrder }) => {
  const highlights = product.isiLengkap.slice(0, 3);
  const extraCount = Math.max(0, product.isiLengkap.length - highlights.length);
  const addonGroupCount = product.grupAddOn?.length ?? 0;

  return (
    <div data-catalog-card className="h-full">
      <motion.article
        initial={{ opacity: 0, y: 18 }}
        animate={{ opacity: 1, y: 0 }}
        whileHover={{ y: -5 }}
        transition={{
          duration: 0.38,
          delay: Math.min(index * 0.04, 0.2),
          ease: [0.22, 1, 0.36, 1],
        }}
        className="card-editorial group flex h-full flex-col overflow-hidden rounded-2xl transition-colors duration-200 hover:border-[#205236]/45"
      >
        {/* Food Photography Header */}
        <div
          onClick={() => onViewDetail(product)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onViewDetail(product);
            }
          }}
          className="relative aspect-[4/3] w-full overflow-hidden border-b border-[#E6E2D8] bg-[#EFECE4] cursor-pointer"
        >
          <ProductPhoto
            src={product.fotoUrl}
            alt={product.nama}
            className="h-full w-full transition-transform duration-500 ease-out group-hover:scale-[1.035]"
          />

          <div className="absolute left-3 right-3 top-3 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[#DFDBD0] bg-[#FBF9F5]/95 px-2.5 py-1 text-[11.5px] font-semibold leading-none tracking-[0.01em] text-[#1D2820] shadow-2xs backdrop-blur-xs">
              <span className="h-1.5 w-1.5 rounded-full bg-[#205236]" aria-hidden="true" />
              {product.jenis}
            </span>
            {product.isiLengkap.length > 0 && (
              <span className="rounded-md bg-[#1D2820]/75 px-2 py-1 text-[11px] font-medium leading-none text-[#FBF9F5] tabular-nums backdrop-blur-xs">
                {product.isiLengkap.length} komponen
              </span>
            )}
          </div>
        </div>

        {/* Editorial Menu Body */}
        <div className="flex flex-1 flex-col p-5">
          <div className="flex items-start justify-between gap-2">
            <h3
              onClick={() => onViewDetail(product)}
              className="font-brand text-[1.2rem] font-semibold leading-[1.28] tracking-[-0.02em] text-[#1D2820] transition-colors group-hover:text-[#205236] cursor-pointer"
            >
              {product.nama}
            </h3>
            <button
              type="button"
              onClick={() => onViewDetail(product)}
              aria-label={`Lihat rincian ${product.nama}`}
              className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#525E54] transition-colors group-hover:bg-[#F4F2EC] group-hover:text-[#205236] cursor-pointer"
            >
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <p className="mt-1.5 line-clamp-2 text-[13.5px] leading-[1.6] text-[#525E54]">
            {product.ringkasanIsi}
          </p>

          {/* Clean Menu Composition Line */}
          {highlights.length > 0 && (
            <div className="mt-3.5 border-t border-[#EFECE4] pt-2.5 text-xs leading-relaxed text-[#525E54]">
              <span className="font-semibold text-[#1D2820]">Komposisi: </span>
              {highlights.join(' · ')}
              {extraCount > 0 && (
                <span className="ml-1 font-semibold text-[#205236] tabular-nums">
                  +{extraCount} lainnya
                </span>
              )}
            </div>
          )}

          {addonGroupCount > 0 && (
            <div className="mt-2.5">
              <span className="inline-flex items-center gap-1 rounded-md border border-[#C6D9C3] bg-[#EBF3EA]/75 px-2 py-0.5 text-[11px] font-semibold text-[#205236] tabular-nums">
                {addonGroupCount} grup pilihan add-on tersedia
              </span>
            </div>
          )}

          {(product.jumlahUlasan ?? 0) > 0 && product.rataRating !== null && product.rataRating !== undefined && (
            <div className="mt-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D2820] tabular-nums">
              <Star className="h-3.5 w-3.5 fill-[#D99B26] text-[#D99B26]" aria-hidden="true" />
              <span>{product.rataRating.toFixed(1)}</span>
              <span className="font-normal text-[#525E54]">
                ({product.jumlahUlasan} ulasan)
              </span>
            </div>
          )}

          {/* Price & Actions */}
          <div className="mt-auto pt-4">
            <div className="flex items-baseline justify-between gap-2 border-t border-[#E6E2D8] pt-3.5">
              <span className="text-xs font-medium text-[#525E54]">
                Harga dasar / porsi
              </span>
              <span className="text-[1.15rem] font-bold tracking-[-0.015em] text-[#205236] tabular-price">
                {formatRupiah(product.hargaPerPorsi)}
              </span>
            </div>

            <div className="mt-3.5 grid grid-cols-2 gap-2.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onViewDetail(product)}
                className="w-full"
              >
                Lihat Detail
              </Button>
              <Button
                variant="primary"
                size="sm"
                disabled={!storeOpen}
                title={
                  storeOpen
                    ? `Pesan ${product.nama}`
                    : 'Pemesanan sedang ditutup'
                }
                onClick={() => onOrder(product)}
                className="w-full"
              >
                <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                Pesan
              </Button>
            </div>
          </div>
        </div>
      </motion.article>
    </div>
  );
};

const PRODUCTION_STEPS: OrderStatus[] = [
  'Menunggu DP',
  'Pesanan Baru',
  'Mulai Dimasak',
  'Sedang Dipacking',
  'Siap Diambil',
  'Pesanan Selesai',
];

export const OrderTimeline: React.FC<{ order: Order }> = ({ order }) => {
  const isCancelled = order.statusPesanan === 'Dibatalkan';
  const currentIdx = PRODUCTION_STEPS.indexOf(order.statusPesanan);

  const reachedSet = new Set(order.riwayatStatus.map((h) => h.status));
  const cancelEntry = order.riwayatStatus.find((h) => h.status === 'Dibatalkan');

  return (
    <div className="space-y-4">
      {isCancelled && (
        <div
          role="status"
          className="flex items-start gap-3 rounded-xl border border-[#FECDCA] bg-[#FEF3F2] p-4"
        >
          <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#B42318]" aria-hidden="true" />
          <div>
            <p className="text-sm font-bold text-[#B42318]">
              Pesanan Dibatalkan
            </p>
            {order.alasanPembatalan && (
              <p className="mt-1 text-sm text-[#7A271A]">
                Alasan: {order.alasanPembatalan}
              </p>
            )}
            {cancelEntry && (
              <p className="mt-1 text-xs text-[#7A271A]">
                Waktu pembatalan: {formatTanggalWaktuWib(cancelEntry.waktuWib)}
              </p>
            )}
          </div>
        </div>
      )}

      <ol className="relative space-y-4 border-l-2 border-[#DFDBD0] pl-5 ml-2.5">
        {PRODUCTION_STEPS.map((step, index) => {
          const historyMatch = [...order.riwayatStatus]
            .reverse()
            .find((h) => h.status === step);
          const isReached = isCancelled
            ? reachedSet.has(step)
            : index <= currentIdx;
          const isActive = !isCancelled && index === currentIdx;

          return (
            <li key={step} className="relative">
              <span
                className={`absolute -left-[29px] top-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 ${
                  isActive
                    ? 'border-[#205236] bg-[#205236] text-white ring-4 ring-[#EBF3EA]'
                    : isReached
                    ? 'border-[#205236] bg-[#EBF3EA] text-[#205236]'
                    : 'border-[#CFC9BC] bg-white text-[#8D968E]'
                }`}
              >
                {isReached ? (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Clock className="h-3 w-3" aria-hidden="true" />
                )}
              </span>

              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p
                  className={`text-sm font-semibold ${
                    isActive
                      ? 'text-[#205236]'
                      : isReached
                      ? 'text-[#1D2820]'
                      : 'text-[#525E54]'
                  }`}
                >
                  {step}
                  {isActive && (
                    <span className="ml-2 rounded-full bg-[#EBF3EA] px-2 py-0.5 text-xs font-semibold text-[#205236]">
                      Tahap Aktif
                    </span>
                  )}
                </p>
                {historyMatch && (
                  <span className="text-xs text-[#525E54] tabular-nums">
                    {formatTanggalWaktuWib(historyMatch.waktuWib)}
                  </span>
                )}
              </div>
              {historyMatch?.keterangan && (
                <p className="mt-0.5 text-xs text-[#525E54]">
                  {historyMatch.keterangan}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
};

interface UploadAreaProps {
  id: string;
  label: string;
  maxSizeMb: number;
  valueUrl?: string;
  fileName?: string;
  error?: string;
  disabled?: boolean;
  onFileSelected: (dataUrl: string, fileName: string) => void;
  onClear: () => void;
  onError: (msg: string) => void;
}

export const UploadArea: React.FC<UploadAreaProps> = ({
  id,
  label,
  maxSizeMb,
  valueUrl,
  fileName,
  error,
  disabled,
  onFileSelected,
  onClear,
  onError,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    const allowed = ['image/jpeg', 'image/jpg', 'image/png'];
    if (!allowed.includes(file.type.toLowerCase())) {
      onError('Format file harus JPG, JPEG, atau PNG.');
      return;
    }
    if (file.size > maxSizeMb * 1024 * 1024) {
      onError(`Ukuran file maksimal ${maxSizeMb} MB.`);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onFileSelected(reader.result, file.name);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-semibold text-[#1D2820]">
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept=".jpg,.jpeg,.png,image/jpeg,image/png"
        disabled={disabled}
        onChange={(e) => {
          handleFile(e.target.files?.[0]);
          e.target.value = '';
        }}
        className="sr-only"
      />

      {!valueUrl ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
            error
              ? 'border-[#B42318] bg-[#FEF3F2]'
              : 'border-[#CFC9BC] bg-[#F4F2EC]/70 hover:border-[#205236] hover:bg-[#EBF3EA]/60'
          }`}
        >
          <UploadCloud className="h-8 w-8 text-[#205236]" aria-hidden="true" />
          <span className="mt-2 text-sm font-semibold text-[#1D2820]">
            Pilih file gambar untuk diunggah
          </span>
          <span className="mt-1 text-xs text-[#525E54]">
            Format JPG, JPEG, atau PNG • Maksimal {maxSizeMb} MB
          </span>
        </button>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[#DFDBD0] bg-white">
          <div className="relative bg-[#F4F2EC]">
            <img
              src={valueUrl}
              alt={fileName || 'Pratinjau gambar'}
              className="mx-auto max-h-64 w-full object-contain"
            />
            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-lg bg-white/95 px-3 py-1.5 text-xs font-semibold text-[#1D2820] shadow-sm hover:bg-white cursor-pointer"
            >
              <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
              Perbesar
            </button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EFECE4] px-4 py-3">
            <div className="flex items-center gap-2 min-w-0">
              <ImageIcon className="h-4 w-4 shrink-0 text-[#205236]" aria-hidden="true" />
              <span className="truncate text-xs font-medium text-[#1D2820]">
                {fileName || 'Gambar terpilih'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={() => inputRef.current?.click()}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Ganti
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={disabled}
                onClick={onClear}
                className="text-[#B42318] hover:bg-[#FEF3F2]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Hapus
              </Button>
            </div>
          </div>
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs font-medium text-[#B42318]">
          {error}
        </p>
      )}

      <Modal
        open={zoomOpen}
        onClose={() => setZoomOpen(false)}
        title={fileName || 'Pratinjau Gambar'}
        maxWidthClass="max-w-2xl"
      >
        {valueUrl && (
          <img
            src={valueUrl}
            alt={fileName || 'Pratinjau penuh'}
            className="mx-auto max-h-[70vh] w-full rounded-lg object-contain bg-[#F4F2EC]"
          />
        )}
      </Modal>
    </div>
  );
};

function buildPaginationItems(
  current: number,
  total: number
): Array<number | 'ellipsis-start' | 'ellipsis-end'> {
  if (total <= 7) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }
  const items: Array<number | 'ellipsis-start' | 'ellipsis-end'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) {
    items.push('ellipsis-start');
  }
  for (let p = start; p <= end; p += 1) {
    items.push(p);
  }
  if (end < total - 1) {
    items.push('ellipsis-end');
  }
  items.push(total);
  return items;
}

export const Pagination: React.FC<{
  page: number;
  totalPages: number;
  totalItems?: number;
  pageSize?: number;
  itemLabel?: string;
  pageSizeOptions?: number[];
  alwaysShow?: boolean;
  hideSummary?: boolean;
  onPageChange: (next: number) => void;
  onPageSizeChange?: (nextSize: number) => void;
}> = ({
  page,
  totalPages,
  totalItems,
  pageSize,
  itemLabel = 'paket',
  pageSizeOptions,
  alwaysShow = false,
  hideSummary = false,
  onPageChange,
  onPageSizeChange,
}) => {
  const safeTotalPages = Math.max(1, totalPages);
  if (!alwaysShow && safeTotalPages <= 1) return null;
  if (totalItems === 0) return null;

  const startItem =
    totalItems !== undefined && pageSize !== undefined
      ? (page - 1) * pageSize + 1
      : undefined;
  const endItem =
    totalItems !== undefined && pageSize !== undefined
      ? Math.min(page * pageSize, totalItems)
      : undefined;

  const pageItems = buildPaginationItems(page, safeTotalPages);
  const showSizeSelector = Boolean(
    pageSize !== undefined &&
    pageSizeOptions &&
    pageSizeOptions.length > 1 &&
    onPageSizeChange
  );
  const showLeftSection = !hideSummary || showSizeSelector;

  return (
    <nav
      aria-label={`Navigasi halaman ${itemLabel}`}
      className={`flex flex-col items-stretch gap-3.5 rounded-2xl border border-[#DFDBD0] bg-white px-4 py-3.5 shadow-2xs sm:px-5 lg:flex-row lg:items-center ${
        showLeftSection ? 'justify-between' : 'justify-center'
      }`}
    >
      {showLeftSection && (
      <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between lg:justify-start lg:gap-4">
        {!hideSummary && (
        <p className="text-xs leading-relaxed text-[#525E54] tabular-nums">
          {startItem !== undefined &&
          endItem !== undefined &&
          totalItems !== undefined ? (
            <>
              Menampilkan{' '}
              <strong className="font-semibold text-[#1D2820]">
                {startItem}–{endItem}
              </strong>{' '}
              dari{' '}
              <strong className="font-semibold text-[#1D2820]">
                {totalItems}
              </strong>{' '}
              {itemLabel}
            </>
          ) : (
            <>
              Halaman <strong className="font-semibold text-[#1D2820]">{page}</strong> dari{' '}
              <strong className="font-semibold text-[#1D2820]">{safeTotalPages}</strong>
            </>
          )}
        </p>
        )}

        {showSizeSelector && pageSize !== undefined && pageSizeOptions && onPageSizeChange && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[#525E54]">Tampilkan:</span>
              {pageSizeOptions.length <= 4 ? (
                <div
                  role="group"
                  aria-label={`Pilihan jumlah ${itemLabel} per halaman`}
                  className="inline-flex items-center rounded-xl border border-[#DFDBD0] bg-[#F4F2EC] p-0.5"
                >
                  {pageSizeOptions.map((opt) => {
                    const active = pageSize === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onPageSizeChange(opt)}
                        className={`rounded-[9px] px-2.5 py-1.5 text-xs font-semibold tabular-nums transition-all cursor-pointer ${
                          active
                            ? 'bg-[#205236] text-white shadow-2xs'
                            : 'text-[#525E54] hover:text-[#1D2820]'
                        }`}
                      >
                        {opt} {itemLabel}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <select
                  aria-label={`Jumlah ${itemLabel} per halaman`}
                  value={pageSize}
                  onChange={(e) => onPageSizeChange(Number(e.target.value))}
                  className="h-8 rounded-lg border border-[#CFC9BC] bg-[#FBF9F5] px-2.5 text-xs font-semibold text-[#1D2820] tabular-nums focus:border-[#205236] focus:outline-none cursor-pointer"
                >
                  {pageSizeOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt} {itemLabel}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
      </div>
      )}

      <div className={`flex flex-wrap items-center justify-center gap-1.5 ${showLeftSection ? 'sm:justify-end' : ''}`}>
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Halaman sebelumnya"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span className="hidden sm:inline">Sebelumnya</span>
        </Button>

        {pageItems.map((item) => {
          if (item === 'ellipsis-start' || item === 'ellipsis-end') {
            return (
              <span
                key={item}
                aria-hidden="true"
                className="inline-flex h-9 min-w-[28px] items-center justify-center text-xs font-bold text-[#525E54]"
              >
                …
              </span>
            );
          }
          const isCurrent = item === page;
          return (
            <button
              key={item}
              type="button"
              aria-current={isCurrent ? 'page' : undefined}
              aria-label={`Halaman ${item}`}
              onClick={() => onPageChange(item)}
              className={`inline-flex h-9 min-w-[36px] items-center justify-center rounded-[10px] px-2.5 text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                isCurrent
                  ? 'bg-[#205236] text-white shadow-2xs'
                  : 'border border-[#DFDBD0] bg-[#FBF9F5] text-[#1D2820] hover:border-[#205236] hover:bg-[#EBF3EA]'
              }`}
            >
              {item}
            </button>
          );
        })}

        <Button
          variant="outline"
          size="sm"
          disabled={page >= safeTotalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Halaman berikutnya"
        >
          <span className="hidden sm:inline">Berikutnya</span>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
};
