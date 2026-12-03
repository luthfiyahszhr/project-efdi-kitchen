import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  ArrowDown,
  ChefHat,
  Clock,
  Filter,
  Receipt,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { CustomerLayout } from '../../components/layout/CustomerLayout';
import { StoreStatusBanner } from '../../components/ui/Badges';
import { PackageCard, Pagination } from '../../components/ui/DataDisplay';
import { EmptyState, SkeletonCard } from '../../components/ui/Feedback';
import { Button } from '../../components/ui/FormControls';
import { SplitWordsHeading } from '../../components/ui/SmoothScrollAndMotion';
import { useApp } from '../../context/AppContext';
import type { JenisPaket, Product } from '../../types/domain';
import { formatRupiah } from '../../utils/format';

gsap.registerPlugin(ScrollTrigger);

type PriceRange = 'semua' | 'dibawah-25' | '25-35' | 'diatas-35';

const PAGE_SIZE_OPTIONS = [5, 10, 20];

const PRICE_OPTIONS: { value: PriceRange; label: string }[] = [
  { value: 'semua', label: 'Semua Harga' },
  { value: 'dibawah-25', label: 'Di bawah Rp25.000' },
  { value: '25-35', label: 'Rp25.000 – Rp35.000' },
  { value: 'diatas-35', label: 'Di atas Rp35.000' },
];

export const CatalogPage: React.FC = () => {
  const {
    authReady,
    products,
    persenDp,
    effectiveStoreStatus,
    currentUser,
    orderDraft,
    setOrderDraft,
  } = useApp();
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [selectedJenis, setSelectedJenis] = useState<'Semua' | JenisPaket>('Semua');
  const [priceRange, setPriceRange] = useState<PriceRange>('semua');
  const [pageSize, setPageSize] = useState<number>(10);
  const [page, setPage] = useState(1);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const catalogSectionRef = useRef<HTMLElement | null>(null);
  const ledgerRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);

  const activeProducts = useMemo(
    () => products.filter((p) => p.aktif),
    [products]
  );

  const jenisOptions = useMemo<('Semua' | JenisPaket)[]>(() => {
    const unique = Array.from(new Set(activeProducts.map((p) => p.jenis)));
    if (unique.length === 0) {
      return ['Semua', 'Makan Berat', 'Snack', 'Lain Lain'];
    }
    return ['Semua', ...unique];
  }, [activeProducts]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { Semua: activeProducts.length };
    for (const jenis of jenisOptions) {
      if (jenis !== 'Semua') {
        counts[jenis] = activeProducts.filter((p) => p.jenis === jenis).length;
      }
    }
    return counts;
  }, [activeProducts, jenisOptions]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeProducts.filter((p) => {
      if (q) {
        const hay = `${p.nama} ${p.jenis} ${p.ringkasanIsi} ${p.deskripsi} ${p.isiLengkap.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (selectedJenis !== 'Semua' && p.jenis !== selectedJenis) {
        return false;
      }
      if (priceRange === 'dibawah-25' && p.hargaPerPorsi >= 25000) return false;
      if (
        priceRange === '25-35' &&
        (p.hargaPerPorsi < 25000 || p.hargaPerPorsi > 35000)
      ) {
        return false;
      }
      if (priceRange === 'diatas-35' && p.hargaPerPorsi <= 35000) return false;
      return true;
    });
  }, [activeProducts, priceRange, search, selectedJenis]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / pageSize));
  const safePage = Math.min(page, totalPages);

  const paginatedProducts = useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredProducts.slice(start, start + pageSize);
  }, [filteredProducts, pageSize, safePage]);

  const rangeStart = filteredProducts.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, filteredProducts.length);

  const lowestPrice = useMemo(() => {
    if (activeProducts.length === 0) return null;
    return Math.min(...activeProducts.map((p) => p.hargaPerPorsi));
  }, [activeProducts]);

  const hasActiveFilters =
    search.trim() !== '' || selectedJenis !== 'Semua' || priceRange !== 'semua';

  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    if (prefersReducedMotion) return;

    const ctx = gsap.context(() => {
      if (ledgerRef.current) {
        const ledgerItems =
          ledgerRef.current.querySelectorAll<HTMLElement>('[data-ledger-item]');
        if (ledgerItems.length > 0) {
          gsap.fromTo(
            ledgerItems,
            { y: 22, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              duration: 0.6,
              stagger: 0.09,
              ease: 'power3.out',
              scrollTrigger: {
                trigger: ledgerRef.current,
                start: 'top 88%',
                toggleActions: 'play none none none',
              },
            }
          );
        }
      }

      if (gridRef.current) {
        const cards =
          gridRef.current.querySelectorAll<HTMLElement>('[data-catalog-card]');
        if (cards.length > 0) {
          gsap.fromTo(
            cards,
            { y: 32, opacity: 0 },
            {
              y: 0,
              opacity: 1,
              duration: 0.62,
              stagger: 0.075,
              ease: 'power3.out',
              scrollTrigger: {
                trigger: gridRef.current,
                start: 'top 86%',
                toggleActions: 'play none none none',
              },
            }
          );
        }
      }
    });

    const rafId = window.requestAnimationFrame(() => {
      ScrollTrigger.refresh();
    });

    return () => {
      window.cancelAnimationFrame(rafId);
      ctx.revert();
    };
  }, [paginatedProducts.length, pageSize, safePage, selectedJenis, priceRange, search]);

  const resetFilters = () => {
    setSearch('');
    setSelectedJenis('Semua');
    setPriceRange('semua');
    setPage(1);
  };

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    catalogSectionRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  };

  const handlePageSizeChange = (nextSize: number) => {
    setPageSize(nextSize);
    setPage(1);
  };

  const handleOrderClick = (product: Product) => {
    if (!effectiveStoreStatus.isOpen) return;
    const defaultAddonIds =
      product.grupAddOn?.flatMap((group) => {
        const def = group.opsi.filter((o) => o.is_default);
        const maxSlice = group.maks_pilih ?? undefined;
        if (def.length > 0) return def.slice(0, maxSlice).map((o) => o.id_opsi);
        if (group.min_pilih > 0) return group.opsi.slice(0, group.min_pilih).map((o) => o.id_opsi);
        return [];
      }) ?? [];

    const existingItems = orderDraft?.items ?? [];
    const alreadyExists = existingItems.some((item) => item.produkId === product.id);
    const nextItems = alreadyExists
      ? existingItems
      : [
          ...existingItems,
          { produkId: product.id, jumlahPorsi: 20, opsiAddonIds: defaultAddonIds },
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

  return (
    <CustomerLayout>
      {/* Editorial Hero Section */}
      <section className="bg-leaf-motif border-b border-[#DFDBD0]">
        <div className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:py-14">
          <div className="space-y-5 lg:col-span-6">
            <div className="inline-flex flex-wrap items-center gap-2 border-l-2 border-[#205236] pl-3 text-xs font-semibold tracking-wide text-[#525E54]">
              <span className="uppercase tracking-[0.12em] text-[#205236]">
                Katering Masakan Rumahan Indonesia
              </span>
              {lowestPrice !== null && (
                <>
                  <span className="text-[#C7C1B2]" aria-hidden="true">•</span>
                  <span className="text-[#1D2820] tabular-nums">
                    Mulai {formatRupiah(lowestPrice)}/porsi
                  </span>
                </>
              )}
            </div>

            <SplitWordsHeading
              as="h1"
              immediate
              text="Sajian katering rumahan yang tertata untuk setiap acara Anda"
              accentWords={['rumahan', 'acara']}
              className="font-brand text-3xl font-bold leading-[1.15] text-[#1D2820] sm:text-4xl lg:text-[42px]"
            />

            <p className="max-w-xl text-[15px] leading-relaxed text-[#525E54]">
              Efdi Kitchen menyiapkan nasi box, tumpeng, prasmanan, dan snack box
              dengan komposisi lauk yang jelas, jadwal pengambilan terukur dalam
              WIB, serta nota digital otomatis untuk memantau tahapan dapur.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="#katalog-paket"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-[10px] bg-[#205236] px-5 text-sm font-semibold text-white shadow-2xs transition-all duration-150 hover:bg-[#173D28] active:scale-[0.99]"
              >
                Telusuri Menu Paket
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </a>
              <Button
                variant="outline"
                onClick={() => navigate('/cek-pesanan')}
              >
                Lacak Kode Pesanan
              </Button>
            </div>

            {/* Editorial Specification Ledger */}
            <dl className="grid grid-cols-3 divide-x divide-[#DFDBD0] rounded-xl border border-[#DFDBD0] bg-white/90 py-3.5 max-w-lg">
              <div className="px-3.5 first:pl-4">
                <dt className="text-[11px] font-medium text-[#525E54]">
                  Batas Pemesanan
                </dt>
                <dd className="mt-0.5 text-sm font-bold text-[#1D2820]">
                  Min. H+1 WIB
                </dd>
              </div>
              <div className="px-3.5">
                <dt className="text-[11px] font-medium text-[#525E54]">
                  Ketentuan DP
                </dt>
                <dd className="mt-0.5 text-sm font-bold text-[#1D2820] tabular-nums">
                  Minimum {persenDp}%
                </dd>
              </div>
              <div className="px-3.5">
                <dt className="text-[11px] font-medium text-[#525E54]">
                  Katalog Aktif
                </dt>
                <dd className="mt-0.5 text-sm font-bold text-[#205236] tabular-nums">
                  {activeProducts.length} Menu
                </dd>
              </div>
            </dl>
          </div>

          <div className="lg:col-span-6">
            <figure className="card-editorial overflow-hidden p-2.5">
              <div className="overflow-hidden rounded-xl border border-[#DFDBD0]">
                <img
                  src="/images/hero-nasi-box.jpg"
                  alt="Sajian nasi box katering masakan Indonesia Efdi Kitchen"
                  fetchPriority="high"
                  decoding="async"
                  className="aspect-[16/10] w-full object-cover"
                />
              </div>
              <figcaption className="flex items-center justify-between px-2 pt-2.5 pb-1 text-xs text-[#525E54]">
                <span className="font-semibold text-[#1D2820]">
                  Penyajian Nasi Box &amp; Prasmanan Efdi Kitchen
                </span>
                <span className="tabular-nums">Dikemas rapi sesuai porsi</span>
              </figcaption>
            </figure>
          </div>
        </div>
      </section>

      {/* Operational Status Banner & Service Standards Ledger */}
      <section className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 space-y-5">
        <StoreStatusBanner status={effectiveStoreStatus} />

        <div
          ref={ledgerRef}
          className="grid grid-cols-1 divide-y divide-[#DFDBD0] rounded-2xl border border-[#DFDBD0] bg-[#F4F2EC]/80 sm:grid-cols-3 sm:divide-x sm:divide-y-0"
        >
          <div
            data-ledger-item
            className="flex items-start gap-3.5 p-4 sm:p-5"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#D4DFD2] bg-[#EBF3EA] text-[#205236]">
              <ChefHat className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] font-semibold text-[#205236]">
                  01
                </span>
                <h2 className="text-sm font-bold text-[#1D2820]">
                  Dimasak Segar Sesuai Jadwal
                </h2>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#525E54]">
                Pesanan diproses setelah pembayaran diverifikasi agar bahan baku
                dan kemasan disiapkan tepat waktu.
              </p>
            </div>
          </div>

          <div
            data-ledger-item
            className="flex items-start gap-3.5 p-4 sm:p-5"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#D4DFD2] bg-[#EBF3EA] text-[#205236]">
              <Clock className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] font-semibold text-[#205236]">
                  02
                </span>
                <h2 className="text-sm font-bold text-[#1D2820]">
                  Jadwal Pengambilan Jelas (WIB)
                </h2>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#525E54]">
                Tanggal dan jam acara tercatat presisi untuk memastikan hidangan
                siap diambil sesuai waktu acara.
              </p>
            </div>
          </div>

          <div
            data-ledger-item
            className="flex items-start gap-3.5 p-4 sm:p-5"
          >
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#D4DFD2] bg-[#EBF3EA] text-[#205236]">
              <Receipt className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] font-semibold text-[#205236]">
                  03
                </span>
                <h2 className="text-sm font-bold text-[#1D2820]">
                  Nota Digital &amp; Pantau Tahapan
                </h2>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[#525E54]">
                Nota digital terbit otomatis disertai kode pesanan untuk memantau
                status dapur hingga Siap Diambil.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Catalog Section */}
      <section
        ref={catalogSectionRef}
        id="katalog-paket"
        className="mx-auto max-w-6xl scroll-mt-20 px-4 py-10 sm:px-6"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#205236]">
              Pilihan Sajian Efdi Kitchen
            </p>
            <SplitWordsHeading
              as="h2"
              text="Daftar Menu & Paket Katering"
              accentWords={['Menu', 'Katering']}
              className="font-brand mt-1 text-2xl font-bold text-[#1D2820] sm:text-3xl"
            />
            <p className="mt-1 text-sm text-[#525E54] tabular-nums">
              {filteredProducts.length > 0 ? (
                <>
                  Menampilkan{' '}
                  <strong className="font-semibold text-[#1D2820]">
                    {rangeStart}–{rangeEnd}
                  </strong>{' '}
                  dari{' '}
                  <strong className="font-semibold text-[#1D2820]">
                    {filteredProducts.length}
                  </strong>{' '}
                  menu
                  {hasActiveFilters ? ` (total ${activeProducts.length} menu aktif)` : ''}
                </>
              ) : (
                <>0 dari {activeProducts.length} menu aktif sesuai filter</>
              )}
            </p>
          </div>

          {hasActiveFilters && (
            <Button variant="ghost" size="sm" onClick={resetFilters}>
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Atur Ulang Filter
            </Button>
          )}
        </div>

        {/* Clean Unified Search & Filter Bar */}
        <div className="card-editorial mt-5 flex flex-col gap-3.5 p-4">
          <div className="flex items-center gap-2.5">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#525E54]"
                aria-hidden="true"
              />
              <label htmlFor="catalog-search" className="sr-only">
                Cari paket katering
              </label>
              <input
                id="catalog-search"
                type="search"
                maxLength={100}
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Cari nama paket atau lauk (misal: ayam bakar, rendang, tumpeng)..."
                className="min-h-[44px] w-full rounded-[10px] border border-[#CFC9BC] bg-[#FBF9F5] pl-10 pr-4 text-sm text-[#1D2820] placeholder:text-[#788279] transition-all duration-150 focus:border-[#205236] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#205236]/15"
              />
            </div>

            {/* Mobile Filter Trigger */}
            <button
              type="button"
              onClick={() => setMobileFilterOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-[10px] border border-[#C6D9C3] bg-[#EBF3EA] px-4 text-sm font-semibold text-[#205236] transition-colors hover:bg-[#DFECE0] md:hidden cursor-pointer"
            >
              <Filter className="h-4 w-4" aria-hidden="true" />
              Filter
            </button>
          </div>

          {/* Desktop/Tablet Filters */}
          <div className="hidden flex-wrap items-center justify-between gap-3 border-t border-[#EAE6DC] pt-3 md:flex">
            <div
              className="flex flex-wrap items-center gap-1.5"
              role="group"
              aria-label="Filter jenis paket"
            >
              <span className="mr-1 text-xs font-semibold text-[#525E54]">
                Jenis:
              </span>
              {jenisOptions.map((jenis) => {
                const active = selectedJenis === jenis;
                const count = categoryCounts[jenis] ?? 0;
                return (
                  <button
                    key={jenis}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setSelectedJenis(jenis);
                      setPage(1);
                    }}
                    className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition-colors duration-150 cursor-pointer ${
                      active
                        ? 'bg-[#205236] text-white shadow-2xs'
                        : 'border border-[#DFDBD0] bg-[#FBF9F5] text-[#1D2820] hover:border-[#C6D9C3] hover:bg-[#EBF3EA] hover:text-[#205236]'
                    }`}
                  >
                    <span>{jenis}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-white text-[#525E54]'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="filter-harga-desktop"
                className="text-xs font-semibold text-[#525E54]"
              >
                Harga:
              </label>
              <select
                id="filter-harga-desktop"
                value={priceRange}
                onChange={(e) => {
                  setPriceRange(e.target.value as PriceRange);
                  setPage(1);
                }}
                className="min-h-[36px] rounded-[10px] border border-[#CFC9BC] bg-[#FBF9F5] px-3 text-xs font-semibold text-[#1D2820] transition-colors focus:border-[#205236] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#205236]/15 cursor-pointer"
              >
                {PRICE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Product Grid + Pagination */}
        <div className="mt-6 space-y-8">
          {!authReady && activeProducts.length === 0 ? (
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              <SkeletonCard />
              <SkeletonCard />
              <SkeletonCard />
            </div>
          ) : filteredProducts.length === 0 ? (
            <EmptyState
              title="Produk tidak ditemukan"
              description="Tidak ada paket aktif yang cocok dengan kata kunci atau filter yang dipilih."
              action={
                <Button variant="secondary" onClick={resetFilters}>
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Atur Ulang Filter
                </Button>
              }
            />
          ) : (
            <>
              <div
                ref={gridRef}
                className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3"
              >
                {paginatedProducts.map((product, index) => (
                  <PackageCard
                    key={product.id}
                    product={product}
                    index={index}
                    storeOpen={effectiveStoreStatus.isOpen}
                    onViewDetail={(p) => navigate(`/paket/${p.id}`)}
                    onOrder={handleOrderClick}
                  />
                ))}
              </div>

              <Pagination
                page={safePage}
                totalPages={totalPages}
                totalItems={filteredProducts.length}
                pageSize={pageSize}
                itemLabel="menu"
                pageSizeOptions={PAGE_SIZE_OPTIONS}
                alwaysShow
                onPageChange={handlePageChange}
                onPageSizeChange={handlePageSizeChange}
              />
            </>
          )}
        </div>
      </section>

      {/* Mobile Filter Bottom Sheet */}
      {mobileFilterOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-[#141E17]/40 backdrop-blur-[2px] md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Filter Katalog"
          data-lenis-prevent
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileFilterOpen(false);
          }}
        >
          <div className="animate-sheet-in w-full rounded-t-2xl bg-white p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-[#EAE6DC] pb-3">
              <h3 className="font-brand text-base font-bold text-[#1D2820]">
                Filter Paket Katering
              </h3>
              <button
                type="button"
                aria-label="Tutup filter"
                onClick={() => setMobileFilterOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#525E54] hover:bg-[#F4F2EC]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-4 space-y-5">
              <div>
                <p className="text-sm font-semibold text-[#1D2820]">
                  Jenis Paket
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {jenisOptions.map((jenis) => {
                    const active = selectedJenis === jenis;
                    return (
                      <button
                        key={jenis}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setSelectedJenis(jenis);
                          setPage(1);
                        }}
                        className={`min-h-[40px] rounded-full px-4 text-xs font-semibold tabular-nums transition-colors ${
                          active
                            ? 'bg-[#205236] text-white'
                            : 'border border-[#DFDBD0] bg-[#FBF9F5] text-[#1D2820]'
                        }`}
                      >
                        {jenis} ({categoryCounts[jenis] ?? 0})
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-sm font-semibold text-[#1D2820]">
                  Rentang Harga per Porsi
                </p>
                <div className="mt-2 grid grid-cols-1 gap-2">
                  {PRICE_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={priceRange === opt.value}
                      onClick={() => {
                        setPriceRange(opt.value);
                        setPage(1);
                      }}
                      className={`flex min-h-[42px] items-center justify-between rounded-xl border px-3.5 text-sm font-medium transition-colors ${
                        priceRange === opt.value
                          ? 'border-[#205236] bg-[#EBF3EA] text-[#205236]'
                          : 'border-[#DFDBD0] bg-white text-[#1D2820]'
                      }`}
                    >
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-3">
              <Button
                variant="outline"
                onClick={() => {
                  resetFilters();
                  setMobileFilterOpen(false);
                }}
              >
                Atur Ulang
              </Button>
              <Button
                variant="primary"
                onClick={() => setMobileFilterOpen(false)}
              >
                Terapkan Filter
              </Button>
            </div>
          </div>
        </div>
      )}
    </CustomerLayout>
  );
};
