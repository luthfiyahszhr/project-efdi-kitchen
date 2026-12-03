import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowLeft, Calculator, CheckCircle2, Layers, ShoppingBag } from 'lucide-react';
import { CustomerLayout } from '../../components/layout/CustomerLayout';
import { StoreStatusBanner } from '../../components/ui/Badges';
import { ProductPhoto } from '../../components/ui/DataDisplay';
import { EmptyState, SkeletonCard } from '../../components/ui/Feedback';
import { Button } from '../../components/ui/FormControls';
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

  return (
    <CustomerLayout>
      <div className="animate-fade-up mx-auto max-w-5xl px-4 py-8 pb-28 sm:px-6 md:pb-12">
        <Link
          to="/paket"
          className="inline-flex items-center gap-2 text-sm font-semibold text-[#205236] transition-colors hover:text-[#173D28] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Kembali ke Katalog
        </Link>

        <div className="mt-5">
          <StoreStatusBanner status={effectiveStoreStatus} compact />
        </div>

        <div className="mt-6 grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <div className="card-editorial overflow-hidden p-2.5">
              <div className="overflow-hidden rounded-xl border border-[#DFDBD0] bg-[#F4F2EC]">
                <ProductPhoto
                  src={product.fotoUrl}
                  alt={product.nama}
                  className="aspect-[4/3] w-full"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col lg:col-span-6">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-md border border-[#C6D9C3] bg-[#EBF3EA] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#205236]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#D99B26]" aria-hidden="true" />
              {product.jenis}
            </span>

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

            {/* Isi Paket */}
            <div className="card-editorial mt-6 rounded-2xl p-5">
              <h2 className="eyebrow-label text-[#1D2820]">
                Rincian Komposisi Paket ({product.isiLengkap.length} komponen)
              </h2>
              <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {product.isiLengkap.map((item, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2 text-sm text-[#1D2820]"
                  >
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#205236]"
                      aria-hidden="true"
                    />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Konfigurasi Grup Add-On dari POST /api/katalog/:id_produk/detail */}
            {product.grupAddOn && product.grupAddOn.length > 0 && (
              <div className="card-editorial mt-4 rounded-2xl p-5 space-y-4">
                <div className="flex items-center gap-2 border-b border-[#EFECE4] pb-3">
                  <Layers className="h-4 w-4 text-[#205236]" aria-hidden="true" />
                  <h2 className="eyebrow-label text-[#1D2820]">
                    Pilihan Kemasan &amp; Add-On
                  </h2>
                </div>

                <div className="space-y-4">
                  {product.grupAddOn.map((group) => {
                    const ruleLabel =
                      group.min_pilih >= 1 && group.maks_pilih === 1
                        ? 'Wajib pilih 1'
                        : group.min_pilih >= 1 && group.maks_pilih !== null
                          ? `Wajib pilih ${group.min_pilih}–${group.maks_pilih}`
                          : group.min_pilih >= 1
                            ? `Wajib min. ${group.min_pilih}`
                            : group.maks_pilih !== null
                              ? `Opsional • maks. ${group.maks_pilih}`
                              : 'Opsional • boleh pilih beberapa';

                    return (
                      <div key={group.id_grup_addon} className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#1D2820]">
                            {group.nama_grup}
                          </span>
                          <span className="rounded-full border border-[#DFDBD0] bg-[#F4F2EC] px-2.5 py-0.5 text-[11px] font-semibold text-[#525E54] tabular-nums">
                            {ruleLabel}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {group.opsi.map((opt) => {
                            const checked = selectedAddonSet.has(opt.id_opsi);
                            return (
                              <button
                                key={opt.id_opsi}
                                type="button"
                                aria-pressed={checked}
                                onClick={() => toggleGroupOption(group, opt.id_opsi)}
                                className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs transition-all cursor-pointer ${
                                  checked
                                    ? 'border-[#205236] bg-[#EBF3EA]/90 text-[#1D2820] shadow-2xs'
                                    : 'border-[#DFDBD0] bg-[#FBF9F5] text-[#1D2820] hover:border-[#205236]/50'
                                }`}
                              >
                                <span className="font-semibold">{opt.nama_opsi}</span>
                                <span
                                  className={`shrink-0 font-semibold tabular-price ${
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
            <div className="mt-4 rounded-2xl border border-[#DFDBD0] bg-[#F4F2EC]/80 p-5 space-y-3">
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

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12 sm:items-center">
                <div className="sm:col-span-5">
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
                    className="mt-1 min-h-[40px] w-full rounded-[10px] border border-[#CFC9BC] bg-white px-3 text-sm font-semibold text-[#1D2820] tabular-nums focus:border-[#205236] focus:outline-none focus:ring-2 focus:ring-[#205236]/15"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2 rounded-xl border border-[#DFDBD0] bg-white p-3 sm:col-span-7">
                  <div>
                    <p className="text-xs text-[#525E54]">Estimasi Total</p>
                    <p className="mt-0.5 text-sm font-bold text-[#1D2820] tabular-nums">
                      {formatRupiah(estimasiTotal)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-[#205236] tabular-nums">
                      DP Minimum ({persenDp}%)
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-[#205236] tabular-price">
                      {formatRupiah(estimasiDp)}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Desktop CTA */}
            <div className="mt-6 hidden md:block">
              <Button
                variant="primary"
                disabled={!effectiveStoreStatus.isOpen}
                onClick={handleOrder}
                className="w-full"
              >
                <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                Pesan Paket Ini ({parsedPorsi} Porsi)
              </Button>
              {!effectiveStoreStatus.isOpen && (
                <p className="mt-2 text-xs font-medium text-[#855800]">
                  Tombol pesan dinonaktifkan karena pemesanan sedang tutup.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Sticky Bottom CTA */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#DFDBD0] bg-[#FBF9F5]/95 px-4 py-3 backdrop-blur-md md:hidden">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div>
            <p className="text-xs text-[#525E54] tabular-nums">
              Estimasi {parsedPorsi} porsi (DP {persenDp}%)
            </p>
            <p className="text-base font-bold text-[#205236] tabular-price">
              {formatRupiah(estimasiTotal)}{' '}
              <span className="text-xs font-semibold text-[#525E54] tabular-price">
                / DP {formatRupiah(estimasiDp)}
              </span>
            </p>
          </div>
          <Button
            variant="primary"
            disabled={!effectiveStoreStatus.isOpen}
            onClick={handleOrder}
            className="shrink-0"
          >
            <ShoppingBag className="h-4 w-4" aria-hidden="true" />
            Pesan Paket Ini
          </Button>
        </div>
      </div>
    </CustomerLayout>
  );
};
