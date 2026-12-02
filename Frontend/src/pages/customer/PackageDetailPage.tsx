import React, { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Calculator, CheckCircle2, ShoppingBag } from 'lucide-react';
import { CustomerLayout } from '../../components/layout/CustomerLayout';
import { StoreStatusBanner } from '../../components/ui/Badges';
import { ProductPhoto } from '../../components/ui/DataDisplay';
import { EmptyState, SkeletonCard } from '../../components/ui/Feedback';
import { Button } from '../../components/ui/FormControls';
import { SplitWordsHeading } from '../../components/ui/SmoothScrollAndMotion';
import { useApp } from '../../context/AppContext';
import { formatRupiah } from '../../utils/format';

export const PackageDetailPage: React.FC = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const {
    authReady,
    products,
    effectiveStoreStatus,
    currentUser,
    orderDraft,
    setOrderDraft,
  } = useApp();

  const [simulasiPorsi, setSimulasiPorsi] = useState<string>('20');

  const product = products.find((p) => p.id === Number(id) && p.aktif);

  const parsedPorsi = Math.max(1, Math.floor(Number(simulasiPorsi) || 1));
  const estimasiTotal = product ? product.hargaPerPorsi * parsedPorsi : 0;
  const estimasiDp = Math.ceil(estimasiTotal * 0.5);

  const handleOrder = () => {
    if (!product || !effectiveStoreStatus.isOpen) return;
    const existingItems = orderDraft?.items ?? [];
    const exists = existingItems.some((it) => it.produkId === product.id);
    const nextItems = exists
      ? existingItems.map((it) =>
          it.produkId === product.id ? { ...it, jumlahPorsi: parsedPorsi } : it
        )
      : [...existingItems, { produkId: product.id, jumlahPorsi: parsedPorsi }];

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

  if (!authReady && !product) {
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

            <div className="mt-3 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold text-[#205236] tabular-nums">
                {formatRupiah(product.hargaPerPorsi)}
              </span>
              <span className="text-sm text-[#525E54]">/ porsi</span>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[#525E54]">
              {product.deskripsi}
            </p>

            {/* Isi Paket */}
            <div className="card-editorial mt-6 p-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#1D2820]">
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
                    <p className="text-xs font-semibold text-[#205236]">
                      DP Minimum (50%)
                    </p>
                    <p className="mt-0.5 text-sm font-bold text-[#205236] tabular-nums">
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
              Estimasi {parsedPorsi} porsi (DP 50%)
            </p>
            <p className="text-base font-bold text-[#205236] tabular-nums">
              {formatRupiah(estimasiTotal)}{' '}
              <span className="text-xs font-semibold text-[#525E54]">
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
