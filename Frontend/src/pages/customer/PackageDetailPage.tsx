import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  Calculator,
  CheckCircle2,
  ChefHat,
  Layers,
  Percent,
  ShoppingBag,
} from 'lucide-react';
import { CustomerLayout } from '../../components/layout/CustomerLayout';
import { StoreStatusBanner } from '../../components/ui/Badges';
import { ProductPhoto } from '../../components/ui/DataDisplay';
import { EmptyState, SkeletonCard } from '../../components/ui/Feedback';
import { BackButton, Button } from '../../components/ui/FormControls';
import { ProductReviewsSection } from '../../components/ui/ProductReviewsSection';
import { SplitWordsHeading } from '../../components/ui/SmoothScrollAndMotion';
import { useApp } from '../../context/AppContext';
import type { MenuAddonGroup } from '../../types/domain';
import { formatRupiah } from '../../utils/format';

function computeDefaultAddonIds(groups?: MenuAddonGroup[]): number[] {
  if (!groups || groups.length === 0) return [];
  const defaults: number[] = [];
  for (const group of groups) {
    const flagged = group.opsi.filter((o) => o.is_default);
    const maxSlice = group.maks_pilih ?? undefined;
    if (flagged.length > 0) {
      defaults.push(...flagged.slice(0, maxSlice).map((o) => o.id_opsi));
    } else if (group.min_pilih > 0 && group.opsi.length > 0) {
      defaults.push(...group.opsi.slice(0, group.min_pilih).map((o) => o.id_opsi));
    }
  }
  return defaults;
}

export const PackageDetailPage: React.FC = () => {
  const { id } = useParams();
  const productId = Number(id);
  const navigate = useNavigate();
  const {
    authReady,
    products,
    persenDp,
    fetchProductDetail,
    effectiveStoreStatus,
    currentUser,
    orderDraft,
    setOrderDraft,
  } = useApp();

  const [simulasiPorsi, setSimulasiPorsi] = useState<string>('20');
  const [loadedProductId, setLoadedProductId] = useState<number | null>(null);
  const [customAddonMap, setCustomAddonMap] = useState<Record<number, number[]>>({});

  useEffect(() => {
    if (!Number.isInteger(productId) || productId < 1) return;
    let cancelled = false;
    void fetchProductDetail(productId).finally(() => {
      if (!cancelled) {
        setLoadedProductId(productId);
        window.requestAnimationFrame(() => {
          ScrollTrigger.refresh();
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [fetchProductDetail, productId]);

  const product = products.find((p) => p.id === productId && p.aktif);

  const defaultAddonIds = useMemo(
    () => computeDefaultAddonIds(product?.grupAddOn),
    [product]
  );

  const selectedAddonIds = useMemo(
    () => (product ? (customAddonMap[product.id] ?? defaultAddonIds) : []),
    [customAddonMap, defaultAddonIds, product]
  );

  const selectedAddonSet = useMemo(
    () => new Set(selectedAddonIds),
    [selectedAddonIds]
  );

  const addonPricePerPorsi = useMemo(() => {
    if (!product?.grupAddOn) return 0;
    let sum = 0;
    for (const group of product.grupAddOn) {
      for (const opt of group.opsi) {
        if (selectedAddonSet.has(opt.id_opsi)) {
          sum += opt.harga_tambahan;
        }
      }
    }
    return sum;
  }, [product, selectedAddonSet]);

  const toggleGroupOption = (group: MenuAddonGroup, optionId: number) => {
    if (!product) return;
    const groupOptionIds = new Set(group.opsi.map((o) => o.id_opsi));
    const currentInGroup = selectedAddonIds.filter((oid) => groupOptionIds.has(oid));
    const otherGroupIds = selectedAddonIds.filter((oid) => !groupOptionIds.has(oid));
    const isSelected = currentInGroup.includes(optionId);

    let nextInGroup = currentInGroup;
    if (group.maks_pilih === 1) {
      if (isSelected) {
        if (group.min_pilih === 0) {
          nextInGroup = [];
        }
      } else {
        nextInGroup = [optionId];
      }
    } else {
      if (isSelected) {
        if (currentInGroup.length > group.min_pilih) {
          nextInGroup = currentInGroup.filter((oid) => oid !== optionId);
        }
      } else if (group.maks_pilih === null || currentInGroup.length < group.maks_pilih) {
        nextInGroup = [...currentInGroup, optionId];
      }
    }

    setCustomAddonMap((prev) => ({
      ...prev,
      [product.id]: [...otherGroupIds, ...nextInGroup],
    }));
  };

  const parsedPorsi = Math.max(1, Math.floor(Number(simulasiPorsi) || 1));
  const hargaEfektifPerPorsi = product ? product.hargaPerPorsi + addonPricePerPorsi : 0;
  const estimasiTotal = hargaEfektifPerPorsi * parsedPorsi;
  const estimasiDp = Math.ceil(estimasiTotal * (persenDp / 100));

  const handleOrder = () => {
    if (!product || !effectiveStoreStatus.isOpen) return;
    const normalizedAddons = [...selectedAddonIds].sort((a, b) => a - b);
    const existingItems = orderDraft?.items ?? [];
    const matchIndex = existingItems.findIndex((it) => {
      if (it.produkId !== product.id) return false;
      const prevAddons = [...(it.opsiAddonIds ?? [])].sort((a, b) => a - b);
      return (
        prevAddons.length === normalizedAddons.length &&
        prevAddons.every((val, idx) => val === normalizedAddons[idx])
      );
    });

    const nextItems =
      matchIndex >= 0
        ? existingItems.map((it, idx) =>
            idx === matchIndex
              ? { ...it, jumlahPorsi: parsedPorsi, opsiAddonIds: normalizedAddons }
              : it
          )
        : [
            ...existingItems,
            {
              produkId: product.id,
              jumlahPorsi: parsedPorsi,
              opsiAddonIds: normalizedAddons,
            },
          ];

    setOrderDraft({
      items: nextItems,
      returnToAfterAuth: '/pesan',
    });
    if (!currentUser) {
      navigate('/login');
      return;
    }
    navigate('/pesan');
  };

  if ((!authReady || loadedProductId !== productId) && !product) {
    return (
      <CustomerLayout>
        <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
          <SkeletonCard />
        </div>
      </CustomerLayout>
    );
  }

  if (!product) {
    return (
      <CustomerLayout>
        <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
          <EmptyState
            title="Paket tidak ditemukan atau tidak aktif"
            description="Paket yang Anda cari tidak tersedia di katalog aktif saat ini."
            action={
              <Button variant="primary" onClick={() => navigate('/paket')}>
                Kembali ke Katalog
              </Button>
            }
          />
        </div>
      </CustomerLayout>
    );
  }


  const storeOpen = effectiveStoreStatus.isOpen;
  const normalizeText = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  const singleCompositionDuplicate =
    product.isiLengkap.length === 1 &&
    normalizeText(product.isiLengkap[0]) === normalizeText(product.deskripsi);

  return (
    <CustomerLayout>
      <div className="animate-fade-up mx-auto max-w-6xl px-4 py-8 pb-32 sm:px-6 md:pb-12">
        <BackButton fallbackTo="/paket" />

        {!storeOpen && (
          <div className="mt-5">
            <StoreStatusBanner status={effectiveStoreStatus} compact showMode={false} />
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-8">
          {/* Kolom kiri: media + komposisi + info pemesanan */}
          <div className="space-y-5 lg:col-span-5 lg:sticky lg:top-24 lg:self-start">
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border border-[#DFDBD0] bg-[#F4F2EC]">
              <ProductPhoto
                src={product.fotoUrl}
                alt={product.nama}
                className="h-full w-full"
              />
              <span className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-md border border-[#DFDBD0] bg-[#FBF9F5]/95 px-2.5 py-1 text-[11px] font-semibold uppercase leading-none tracking-wider text-[#1D2820] shadow-2xs backdrop-blur-xs">
                <span className="h-1.5 w-1.5 rounded-full bg-[#D99B26]" aria-hidden="true" />
                {product.jenis}
              </span>
            </div>

            {/* Rincian komposisi (desktop: di bawah foto; mobile: setelah judul) */}
            <div className="card-editorial hidden rounded-2xl p-5 lg:block">
              <CompositionBlock
                items={product.isiLengkap}
                compact={singleCompositionDuplicate}
              />
            </div>

            <div className="hidden grid-cols-1 gap-2.5 rounded-2xl border border-[#DFDBD0] bg-[#F4F2EC]/70 p-4 lg:grid">
              <InfoRow icon={<Percent className="h-4 w-4" aria-hidden="true" />}>
                DP minimum <strong className="tabular-nums">{persenDp}%</strong> dari total tagihan
              </InfoRow>
              <InfoRow icon={<ChefHat className="h-4 w-4" aria-hidden="true" />}>
                Dibuat fresh sesuai pesanan
              </InfoRow>
            </div>
          </div>

          {/* Kolom kanan: konten */}
          <div className="flex flex-col gap-5 lg:col-span-7">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex w-fit items-center rounded-md border border-[#C6D9C3] bg-[#EBF3EA] px-2.5 py-1 text-[11px] font-semibold uppercase leading-none tracking-wider text-[#205236]">
                  {product.jenis}
                </span>
                {storeOpen && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EBF3EA] px-2.5 py-1 text-[11px] font-semibold leading-none text-[#205236]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#205236]" aria-hidden="true" />
                    Pemesanan dibuka
                  </span>
                )}
              </div>

              <SplitWordsHeading
                as="h1"
                immediate
                text={product.nama}
                className="font-brand mt-3 text-3xl font-bold text-[#1D2820] sm:text-4xl"
              />

              <div className="mt-3 flex flex-wrap items-baseline gap-2">
                <span className="text-2xl font-bold text-[#205236] tabular-price">
                  {formatRupiah(hargaEfektifPerPorsi)}
                </span>
                <span className="text-sm text-[#525E54]">/ porsi</span>
                {addonPricePerPorsi > 0 && (
                  <span className="rounded-md bg-[#EBF3EA] px-2 py-0.5 text-xs font-semibold text-[#205236] tabular-price">
                    Dasar {formatRupiah(product.hargaPerPorsi)} + Add-On {formatRupiah(addonPricePerPorsi)}
                  </span>
                )}
              </div>

              <p className="mt-4 text-[14.5px] leading-[1.65] text-[#525E54]">
                {product.deskripsi}
              </p>
            </div>

            {/* Komposisi untuk mobile */}
            <div className="card-editorial rounded-2xl p-5 lg:hidden">
              <CompositionBlock
                items={product.isiLengkap}
                compact={singleCompositionDuplicate}
              />
            </div>

            {/* Konfigurasi Grup Add-On dari POST /api/katalog/:id_produk/detail */}
            {product.grupAddOn && product.grupAddOn.length > 0 && (
              <div className="card-editorial space-y-4 rounded-2xl p-5">
                <div className="flex items-center gap-2 border-b border-[#EFECE4] pb-3">
                  <Layers className="h-4 w-4 text-[#205236]" aria-hidden="true" />
                  <h2 className="eyebrow-label text-[#1D2820]">
                    Pilihan Kemasan &amp; Add-On
                  </h2>
                </div>

                <div className="space-y-5">
                  {product.grupAddOn.map((group) => {
                    const single = group.maks_pilih === 1;
                    const ruleLabel =
                      group.min_pilih >= 1 && single
                        ? 'Wajib pilih 1'
                        : group.min_pilih >= 1 && group.maks_pilih !== null
                          ? `Wajib pilih ${group.min_pilih}–${group.maks_pilih}`
                          : group.min_pilih >= 1
                            ? `Wajib pilih min. ${group.min_pilih}`
                            : group.maks_pilih !== null && !single
                              ? `Opsional · maks. ${group.maks_pilih}`
                              : 'Opsional';
                    const required = group.min_pilih >= 1;

                    return (
                      <div key={group.id_grup_addon} className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#1D2820]">
                            {group.nama_grup}
                          </span>
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold leading-none tabular-nums ${
                              required
                                ? 'border-[#F3D88C] bg-[#FEF7E0] text-[#855800]'
                                : 'border-[#DFDBD0] bg-[#F4F2EC] text-[#525E54]'
                            }`}
                          >
                            {ruleLabel}
                          </span>
                        </div>

                        <div
                          role={single ? 'radiogroup' : 'group'}
                          aria-label={group.nama_grup}
                          className="grid grid-cols-1 gap-2 sm:grid-cols-2"
                        >
                          {group.opsi.map((opt) => {
                            const checked = selectedAddonSet.has(opt.id_opsi);
                            return (
                              <button
                                key={opt.id_opsi}
                                type="button"
                                role={single ? 'radio' : 'checkbox'}
                                aria-checked={checked}
                                onClick={() => toggleGroupOption(group, opt.id_opsi)}
                                className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm transition-all cursor-pointer ${
                                  checked
                                    ? 'border-[#205236] bg-[#EBF3EA]/90 text-[#1D2820] shadow-2xs'
                                    : 'border-[#DFDBD0] bg-[#FBF9F5] text-[#1D2820] hover:border-[#205236]/50'
                                }`}
                              >
                                <span className="flex min-w-0 items-center gap-2.5">
                                  <span
                                    aria-hidden="true"
                                    className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center border-2 ${
                                      single ? 'rounded-full' : 'rounded-[5px]'
                                    } ${
                                      checked
                                        ? 'border-[#205236] bg-[#205236]'
                                        : 'border-[#B8B1A2] bg-white'
                                    }`}
                                  >
                                    {checked &&
                                      (single ? (
                                        <span className="h-1.5 w-1.5 rounded-full bg-white" />
                                      ) : (
                                        <CheckCircle2 className="h-3 w-3 text-white" />
                                      ))}
                                  </span>
                                  <span className="truncate font-semibold">{opt.nama_opsi}</span>
                                </span>
                                <span
                                  className={`shrink-0 whitespace-nowrap text-xs font-semibold tabular-price ${
                                    opt.harga_tambahan > 0
                                      ? 'text-[#205236]'
                                      : 'text-[#525E54]'
                                  }`}
                                >
                                  {opt.harga_tambahan > 0
                                    ? `+${formatRupiah(opt.harga_tambahan)}`
                                    : 'Termasuk'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Simulasi Porsi & Estimasi DP */}
            <div className="space-y-4 rounded-2xl border border-[#DFDBD0] bg-[#F4F2EC]/80 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#1D2820]">
                  <Calculator className="h-4 w-4 text-[#205236]" aria-hidden="true" />
                  Simulasi Porsi &amp; Estimasi DP
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[15, 25, 50, 100].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setSimulasiPorsi(String(preset))}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums transition-colors cursor-pointer ${
                        parsedPorsi === preset
                          ? 'bg-[#205236] text-white'
                          : 'border border-[#CFC9BC] bg-white text-[#1D2820] hover:bg-[#EBF3EA]'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:items-end">
                <div>
                  <label
                    htmlFor="simulasi-porsi"
                    className="block text-xs font-semibold text-[#1D2820]"
                  >
                    Jumlah Porsi Rencana
                  </label>
                  <input
                    id="simulasi-porsi"
                    type="number"
                    min={1}
                    step={1}
                    value={simulasiPorsi}
                    onChange={(e) => setSimulasiPorsi(e.target.value)}
                    className="mt-1 min-h-[44px] w-full rounded-[10px] border border-[#CFC9BC] bg-white px-3 text-sm font-semibold text-[#1D2820] tabular-nums focus:border-[#205236] focus:outline-none focus:ring-2 focus:ring-[#205236]/15"
                  />
                </div>
                <div className="grid grid-cols-2 divide-x divide-[#DFDBD0] rounded-xl border border-[#DFDBD0] bg-white">
                  <div className="px-3.5 py-2.5">
                    <p className="whitespace-nowrap text-xs text-[#525E54]">Estimasi Total</p>
                    <p className="mt-0.5 whitespace-nowrap text-sm font-bold text-[#1D2820] tabular-price">
                      {formatRupiah(estimasiTotal)}
                    </p>
                  </div>
                  <div className="px-3.5 py-2.5">
                    <p className="whitespace-nowrap text-xs font-semibold text-[#205236] tabular-nums">
                      DP Minimum ({persenDp}%)
                    </p>
                    <p className="mt-0.5 whitespace-nowrap text-sm font-bold text-[#205236] tabular-price">
                      {formatRupiah(estimasiDp)}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Info pemesanan untuk mobile */}
            <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-[#DFDBD0] bg-[#F4F2EC]/70 p-4 lg:hidden">
              <InfoRow icon={<Percent className="h-4 w-4" aria-hidden="true" />}>
                DP minimum <strong className="tabular-nums">{persenDp}%</strong> dari total tagihan
              </InfoRow>
              <InfoRow icon={<ChefHat className="h-4 w-4" aria-hidden="true" />}>
                Dibuat fresh sesuai pesanan
              </InfoRow>
            </div>

            {/* Desktop CTA */}
            <div className="hidden md:block">
              <Button
                variant="primary"
                disabled={!storeOpen}
                onClick={handleOrder}
                className="w-full"
              >
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                Pesan Paket Ini ({parsedPorsi} Porsi)
              </Button>
              {!storeOpen && (
                <p className="mt-2 text-xs font-medium text-[#855800]">
                  Tombol pesan dinonaktifkan karena pemesanan sedang tutup.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Ulasan Pelanggan Terverifikasi */}
        <ProductReviewsSection
          productId={product.id}
          productName={product.nama}
          onReviewsChanged={() => {
            void fetchProductDetail(product.id);
          }}
        />
      </div>

      {/* Mobile Sticky Bottom CTA */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#DFDBD0] bg-[#FBF9F5]/95 px-4 py-3 backdrop-blur-md md:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs text-[#525E54] tabular-nums">
              Estimasi {parsedPorsi} porsi (DP {persenDp}%)
            </p>
            <p className="truncate text-base font-bold text-[#205236] tabular-price">
              {formatRupiah(estimasiTotal)}{' '}
              <span className="text-xs font-semibold text-[#525E54] tabular-price">
                / DP {formatRupiah(estimasiDp)}
              </span>
            </p>
          </div>
          <Button
            variant="primary"
            disabled={!storeOpen}
            onClick={handleOrder}
            className="shrink-0"
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            {storeOpen ? 'Pesan Paket Ini' : 'Tutup'}
          </Button>
        </div>
      </div>
    </CustomerLayout>
  );
};

const CompositionBlock: React.FC<{ items: string[]; compact: boolean }> = ({
  items,
  compact,
}) => (
  <>
    <h2 className="eyebrow-label text-[#1D2820]">
      Rincian Komposisi Paket
      <span className="ml-1.5 tabular-nums text-[#525E54]">({items.length} komponen)</span>
    </h2>
    {compact ? (
      <p className="mt-3 flex items-start gap-2 text-sm text-[#1D2820]">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#205236]" aria-hidden="true" />
        <span>{items[0]}</span>
      </p>
    ) : (
      <ul className="mt-3 grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
        {items.map((item, idx) => (
          <li key={idx} className="flex items-start gap-2 text-sm text-[#1D2820]">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#205236]" aria-hidden="true" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
    )}
  </>
);

const InfoRow: React.FC<{ icon: React.ReactNode; children: React.ReactNode }> = ({
  icon,
  children,
}) => (
  <p className="flex items-center gap-2.5 text-[13px] text-[#525E54]">
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white text-[#205236]">
      {icon}
    </span>
    <span>{children}</span>
  </p>
);
