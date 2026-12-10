import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  ArrowDown,
  ExternalLink,
  Filter,
  MapPin,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { CustomerLayout } from '../../components/layout/CustomerLayout';
import { StoreStatusBanner } from '../../components/ui/Badges';
import { PackageCard, Pagination } from '../../components/ui/DataDisplay';
import { EmptyState, SkeletonCard } from '../../components/ui/Feedback';
import { Button } from '../../components/ui/FormControls';
import { SplitWordsHeading, useSmoothScroll } from '../../components/ui/SmoothScrollAndMotion';
import { useApp } from '../../context/AppContext';
import type { JenisPaket, Product } from '../../types/domain';

gsap.registerPlugin(ScrollTrigger);

type PriceRange = 'semua' | 'dibawah-25' | '25-35' | 'diatas-35';
type SortOption = 'unggulan' | 'nama-asc' | 'harga-asc' | 'harga-desc';

const PAGE_SIZE = 9;

const PRICE_OPTIONS: { value: PriceRange; label: string }[] = [
  { value: 'semua', label: 'Semua Harga' },
  { value: 'dibawah-25', label: 'Di bawah Rp25.000' },
  { value: '25-35', label: 'Rp25.000 – Rp35.000' },
  { value: 'diatas-35', label: 'Di atas Rp35.000' },
];

const SORT_OPTIONS: { value: SortOption; label: string }[] = [
  { value: 'unggulan', label: 'Menu Utama Dulu' },
  { value: 'nama-asc', label: 'Nama A–Z' },
  { value: 'harga-asc', label: 'Harga Terendah' },
  { value: 'harga-desc', label: 'Harga Tertinggi' },
];

const EFDI_MAPS_SHORT_URL = 'https://maps.app.goo.gl/44ffoZccGrhJPfZ66';
const EFDI_MAPS_EMBED_URL =
  'https://www.google.com/maps?q=-7.5464949,110.7884924&hl=id&z=17&output=embed';

function getCategoryPriority(jenis: string): number {
  const norm = jenis.trim().toLowerCase();
  if (norm === 'makan berat' || norm === 'nasi box' || norm === 'tumpeng' || norm === 'prasmanan') return 0;
  if (norm === 'snack' || norm === 'snack box') return 1;
  return 2;
}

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
  const location = useLocation();
  const { scrollToElement } = useSmoothScroll();

  useEffect(() => {
    if (location.hash === '#lokasi-efdi') {
      const timer = window.setTimeout(() => {
        scrollToElement(document.getElementById('lokasi-efdi'), -72);
      }, 80);
      return () => window.clearTimeout(timer);
    }
  }, [location.hash, scrollToElement]);

  const [search, setSearch] = useState('');
  const [selectedJenis, setSelectedJenis] = useState<'Semua' | JenisPaket>('Semua');
  const [priceRange, setPriceRange] = useState<PriceRange>('semua');
  const [sortBy, setSortBy] = useState<SortOption>('unggulan');
  const [page, setPage] = useState(1);
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);

  const catalogSectionRef = useRef<HTMLElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);

  const activeProducts = useMemo(
    () => products.filter((p) => p.aktif),
    [products]
  );

  const jenisOptions = useMemo<('Semua' | JenisPaket)[]>(() => {
    const unique = Array.from(new Set(activeProducts.map((p) => p.jenis))).sort(
      (a, b) => getCategoryPriority(a) - getCategoryPriority(b) || a.localeCompare(b, 'id')
    );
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
    const matched = activeProducts.filter((p) => {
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

    return [...matched].sort((a, b) => {
      if (sortBy === 'harga-asc') {
        return a.hargaPerPorsi - b.hargaPerPorsi || a.nama.localeCompare(b.nama, 'id');
      }
      if (sortBy === 'harga-desc') {
        return b.hargaPerPorsi - a.hargaPerPorsi || a.nama.localeCompare(b.nama, 'id');
      }
      if (sortBy === 'nama-asc') {
        return a.nama.localeCompare(b.nama, 'id');
      }
      const catDiff = getCategoryPriority(a.jenis) - getCategoryPriority(b.jenis);
      if (catDiff !== 0) return catDiff;
      const photoDiff = Number(Boolean(b.fotoUrl)) - Number(Boolean(a.fotoUrl));
      if (photoDiff !== 0) return photoDiff;
      return a.nama.localeCompare(b.nama, 'id');
    });
  }, [activeProducts, priceRange, search, selectedJenis, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  const paginatedProducts = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredProducts.slice(start, start + PAGE_SIZE);
  }, [filteredProducts, safePage]);

  const hasActiveFilters =
    search.trim() !== '' ||
    selectedJenis !== 'Semua' ||
    priceRange !== 'semua' ||
    sortBy !== 'unggulan';

  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    const prefersReducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    if (prefersReducedMotion) return;

    const ctx = gsap.context(() => {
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
  }, [paginatedProducts.length, safePage, selectedJenis, priceRange, search]);

  const resetFilters = () => {
    setSearch('');
    setSelectedJenis('Semua');
    setPriceRange('semua');
    setSortBy('unggulan');
    setPage(1);
  };

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    catalogSectionRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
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
      <section className="relative overflow-hidden border-b border-[#DFDBD0] bg-[#F6F3EC]">
        <img
          src="/images/hero-bg.jpg"
          alt=""
          aria-hidden="true"
          decoding="async"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-60"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#FBF9F5]/88 via-[#FBF9F5]/72 to-[#F6F3EC]/52"
        />
        <div className="relative z-10 mx-auto grid max-w-6xl grid-cols-1 items-center gap-8 px-4 py-10 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:py-14">
          <div className="space-y-5 lg:col-span-6">
            <div className="inline-flex flex-wrap items-center gap-2 border-l-2 border-[#205236] pl-3 text-xs font-semibold tracking-wide text-[#525E54]">
              <span className="uppercase tracking-[0.12em] text-[#205236]">
                Katering Masakan Rumahan Indonesia
              </span>
            </div>

            <SplitWordsHeading
              as="h1"
              immediate
              text="Sajian katering rumahan yang tertata untuk setiap acara Anda"
              accentWords={['rumahan', 'acara']}
              className="font-brand text-3xl font-bold leading-[1.15] text-[#1D2820] sm:text-4xl lg:text-[42px]"
            />

            <p className="max-w-lg text-[15px] leading-[1.65] text-[#525E54]">
              Sedia nasi box, tumpeng, dan prasmanan. Terdapat detail menu, jadwal pasti, proses terpantau, 
              dan yang terpenting masakan dimasak segar sesuai jadwal.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <a
                href="#katalog-paket"
                onClick={(e) => {
                  e.preventDefault();
                  scrollToElement(catalogSectionRef.current, -72);
                }}
                className="group inline-flex min-h-[44px] items-center gap-2 rounded-[10px] bg-[#205236] px-5 text-sm font-semibold text-white shadow-2xs transition-all duration-150 hover:bg-[#173D28] active:scale-[0.99]"
              >
                Telusuri Menu Paket
                <ArrowDown
                  className="h-4 w-4 transition-transform duration-200 group-hover:translate-y-0.5"
                  aria-hidden="true"
                />
              </a>
              <Button
                variant="outline"
                onClick={() => navigate('/cek-pesanan')}
              >
                {currentUser?.role === 'Customer' ? 'Lihat Pesanan Saya' : 'Lacak Pesanan'}
              </Button>
            </div>

            {/* Editorial Specification Ledger */}
            <dl className="grid w-full max-w-md grid-cols-2 divide-x divide-[#DFDBD0] rounded-xl border border-[#DFDBD0] bg-white/90 py-3.5">
              <div className="px-5">
                <dt className="text-[11px] font-medium text-[#525E54]">
                  Batas Pemesanan
                </dt>
                <dd className="mt-0.5 text-sm font-bold text-[#1D2820]">
                  Minimal H-1
                </dd>
              </div>
              <div className="px-5">
                <dt className="text-[11px] font-medium text-[#525E54]">
                  Ketentuan DP
                </dt>
                <dd className="mt-0.5 text-sm font-bold text-[#1D2820] tabular-nums">
                  Minimum {persenDp}%
                </dd>
              </div>
            </dl>
          </div>

          <div className="lg:col-span-6">
            {/* Dekorasi 3 kartu foto bertumpuk (tanpa navigasi) */}
            <div
              className="group/stack relative mx-auto flex h-[330px] w-full max-w-[460px] items-center justify-center select-none sm:h-[370px] lg:ml-auto lg:mr-0"
              aria-label="Galeri sajian Efdi Kitchen"
            >
              {/* Kartu Kiri: Tumpeng */}
              <div className="absolute left-2 sm:left-3 z-0 w-[52%] aspect-[4/5] -rotate-6 origin-bottom-right overflow-hidden rounded-[24px] border-4 border-white bg-[#EBF3EA] shadow-[0_14px_30px_-10px_rgba(29,40,32,0.22)] transition-all duration-300 ease-out group-hover/stack:-translate-x-5 sm:group-hover/stack:-translate-x-7 group-hover/stack:-translate-y-1 group-hover/stack:-rotate-9 group-hover/stack:shadow-[0_18px_36px_-10px_rgba(29,40,32,0.26)] motion-reduce:transition-none motion-reduce:group-hover/stack:transform-none">
                <img
                  src="/images/tumpeng-mini.jpg"
                  alt="Sajian Tumpeng Efdi Kitchen"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#1D2820]/35 via-transparent to-transparent" />
                <span className="absolute bottom-3 left-3 rounded-full bg-white/95 px-3 py-1 text-[11px] font-semibold text-[#1D2820] shadow-xs">
                  Tumpeng
                </span>
              </div>

              {/* Kartu Kanan: Prasmanan */}
              <div className="absolute right-2 sm:right-3 z-0 w-[52%] aspect-[4/5] rotate-6 origin-bottom-left overflow-hidden rounded-[24px] border-4 border-white bg-[#F4F2EC] shadow-[0_14px_30px_-10px_rgba(29,40,32,0.22)] transition-all duration-300 ease-out group-hover/stack:translate-x-5 sm:group-hover/stack:translate-x-7 group-hover/stack:-translate-y-1 group-hover/stack:rotate-9 group-hover/stack:shadow-[0_18px_36px_-10px_rgba(29,40,32,0.26)] motion-reduce:transition-none motion-reduce:group-hover/stack:transform-none">
                <img
                  src="/images/prasmanan.jpg"
                  alt="Sajian Prasmanan Efdi Kitchen"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#1D2820]/35 via-transparent to-transparent" />
                <span className="absolute bottom-3 right-3 rounded-full bg-white/95 px-3 py-1 text-[11px] font-semibold text-[#1D2820] shadow-xs">
                  Prasmanan
                </span>
              </div>

              {/* Kartu Tengah (Utama): Nasi Box */}
              <figure className="relative z-10 w-[58%] aspect-[4/5] overflow-hidden rounded-[26px] border-4 border-white bg-white shadow-[0_20px_44px_-12px_rgba(29,40,32,0.28)] transition-all duration-300 ease-out group-hover/stack:-translate-y-1 group-hover/stack:shadow-[0_24px_48px_-12px_rgba(29,40,32,0.3)] motion-reduce:transition-none motion-reduce:group-hover/stack:transform-none">
                <img
                  src="/images/hero-nasi-box.jpg"
                  alt="Sajian nasi box katering masakan Indonesia Efdi Kitchen"
                  fetchPriority="high"
                  decoding="async"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#1D2820]/45 via-transparent to-transparent" />
                <figcaption className="absolute inset-x-3 bottom-3 rounded-2xl border border-[#DFDBD0]/80 bg-white/95 px-3.5 py-2.5 shadow-sm backdrop-blur-xs">
                  <p className="text-xs font-bold leading-snug text-[#1D2820] sm:text-[13px]">
                    Penyajian Nasi Box Efdi Kitchen
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#525E54]">
                    Dikemas rapi sesuai porsi
                  </p>
                </figcaption>
              </figure>
            </div>
          </div>
        </div>
      </section>

      {/* Operational Status Banner — hanya tampil saat pemesanan Tutup (saat Buka sudah ada di Navbar) */}
      {!effectiveStoreStatus.isOpen && (
        <section className="mx-auto max-w-6xl px-4 pt-8 sm:px-6">
          <StoreStatusBanner status={effectiveStoreStatus} showMode={false} />
        </section>
      )}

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

            <div className="flex flex-wrap items-center gap-3">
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

              <div className="flex items-center gap-2">
                <label
                  htmlFor="sort-catalog-desktop"
                  className="text-xs font-semibold text-[#525E54]"
                >
                  Urutkan:
                </label>
                <select
                  id="sort-catalog-desktop"
                  value={sortBy}
                  onChange={(e) => {
                    setSortBy(e.target.value as SortOption);
                    setPage(1);
                  }}
                  className="min-h-[36px] rounded-[10px] border border-[#CFC9BC] bg-[#FBF9F5] px-3 text-xs font-semibold text-[#1D2820] transition-colors focus:border-[#205236] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#205236]/15 cursor-pointer"
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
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
                pageSize={PAGE_SIZE}
                itemLabel="menu"
                alwaysShow
                hideSummary
                onPageChange={handlePageChange}
              />
            </>
          )}
        </div>
      </section>

      {/* Store Location & Google Maps Section */}
      <section id="lokasi-efdi" className="mx-auto max-w-6xl px-4 pb-8 pt-4 sm:px-6">
        <div className="grid grid-cols-1 items-center gap-6 border-t border-[#DFDBD0] pt-8 lg:grid-cols-12 lg:gap-10 lg:pt-10">
          <div className="space-y-4 lg:col-span-5">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#205236]">
              Lokasi Dapur
            </p>
            <h2 className="font-brand text-2xl font-bold text-[#1D2820] sm:text-3xl">
              Kunjungi Efdi Kitchen
            </h2>
            <p className="text-sm leading-relaxed text-[#525E54]">
              Apabila ingin mengunjungi dapur kami secara offline atau mengambil
              pesanan yang telah selesai diproduksi, silahkan klik navigasi dibawah.
            </p>

            <div className="flex items-start gap-2.5 rounded-xl border border-[#DFDBD0] bg-white p-3.5 text-xs text-[#525E54] shadow-2xs">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#205236]" aria-hidden="true" />
              <div>
                <p className="font-semibold text-[#1D2820]">
                  Titik Lokasi Google Maps Efdi Kitchen
                </p>
                <p className="mt-0.5 tabular-nums">
                  Koordinat: -7.546495, 110.788492
                </p>
              </div>
            </div>

            <div className="pt-1">
              <a
                href={EFDI_MAPS_SHORT_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[42px] items-center gap-2 rounded-[10px] bg-[#205236] px-4 text-sm font-semibold text-white shadow-2xs transition-colors hover:bg-[#173D28]"
              >
                <span>Buka Google Maps</span>
                <ExternalLink className="h-3.5 w-3.5 text-white/90" aria-hidden="true" />
              </a>
            </div>
          </div>

          <div className="lg:col-span-7">
            <div className="overflow-hidden rounded-2xl border border-[#DFDBD0] bg-[#EBF3EA] shadow-2xs">
              <iframe
                title="Peta Lokasi Efdi Kitchen"
                src={EFDI_MAPS_EMBED_URL}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                className="h-[290px] w-full border-0 sm:h-[340px]"
                allowFullScreen
              />
            </div>
          </div>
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
              <div>
                <p className="text-sm font-semibold text-[#1D2820]">
                  Urutkan Menu
                </p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {SORT_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={sortBy === opt.value}
                      onClick={() => {
                        setSortBy(opt.value);
                        setPage(1);
                      }}
                      className={`min-h-[40px] rounded-xl border px-3 text-xs font-semibold transition-colors ${
                        sortBy === opt.value
                          ? 'border-[#205236] bg-[#EBF3EA] text-[#205236]'
                          : 'border-[#DFDBD0] bg-white text-[#1D2820]'
                      }`}
                    >
                      {opt.label}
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
