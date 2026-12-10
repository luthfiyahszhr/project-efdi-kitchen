import React, { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Leaf,
  LogIn,
  LogOut,
  Menu,
  ShoppingBag,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { useSmoothScroll } from '../ui/SmoothScrollAndMotion';

const CONTACT_WHATSAPP_DISPLAY = '0812-2978-897';
const CONTACT_WHATSAPP_URL =
  'https://wa.me/628122978897?text=Halo%20Efdi%20Kitchen%2C%20saya%20ingin%20bertanya%20mengenai%20pemesanan%20katering.';
const CONTACT_INSTAGRAM_HANDLE = '@efdi_kitchen';
const CONTACT_INSTAGRAM_URL =
  'https://www.instagram.com/efdi_kitchen?lqvp=MWJxN2hsM3Zoa3oxeg==';

export const CustomerLayout: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { currentUser, logout, effectiveStoreStatus, orderDraft } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const { scrollToElement } = useSmoothScroll();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLokasiClick = () => {
    setMobileMenuOpen(false);
    if (location.pathname === '/paket' || location.pathname === '/') {
      scrollToElement(document.getElementById('lokasi-efdi'), -72);
    } else {
      navigate('/paket#lokasi-efdi');
    }
  };

  const draftCount = orderDraft?.items.length ?? 0;
  const ordersNavLabel =
    currentUser?.role === 'Customer' ? 'Pesanan Saya' : 'Cek Pesanan';

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center rounded-[10px] px-3.5 py-2 text-sm font-semibold transition-colors duration-150 ${
      isActive
        ? 'bg-[#173D28] text-[#FBF9F5] ring-1 ring-white/15'
        : 'text-[#D5E6D3] hover:bg-white/10 hover:text-[#FBF9F5]'
    }`;

  return (
    <div className="flex min-h-screen flex-col bg-[#FBF9F5] text-[#1D2820]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#205236] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Lewati ke konten utama
      </a>

      <header className="sticky top-0 z-40 border-b border-[#173D28] bg-[#205236]/96 text-[#FBF9F5] backdrop-blur-md no-print">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <Link
            to="/paket"
            className="group flex items-center gap-2.5 rounded-lg py-1 focus-visible:outline-2 focus-visible:outline-[#FBF9F5]"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FBF9F5] text-[#205236] shadow-2xs transition-transform duration-200 group-hover:scale-[1.03]">
              <Leaf className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div className="leading-tight">
              <span className="font-brand block text-xl font-bold tracking-tight text-[#FBF9F5]">
                Efdi Kitchen
              </span>
            </div>
          </Link>

          {/* Desktop nav */}
          <nav
            aria-label="Navigasi Pelanggan"
            className="hidden items-center gap-1.5 md:flex"
          >
            <NavLink to="/paket" className={navLinkClass}>
              Katalog
            </NavLink>
            <NavLink to="/cek-pesanan" className={navLinkClass}>
              {ordersNavLabel}
            </NavLink>
            <button
              type="button"
              onClick={handleLokasiClick}
              className="inline-flex cursor-pointer items-center rounded-[10px] px-3.5 py-2 text-sm font-semibold text-[#D5E6D3] transition-colors duration-150 hover:bg-white/10 hover:text-[#FBF9F5]"
            >
              Lokasi
            </button>
            {(currentUser?.role === 'Admin' || currentUser?.role === 'Owner') && (
              <NavLink to="/admin" className={navLinkClass}>
                <LayoutDashboard className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Dashboard
              </NavLink>
            )}
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            {draftCount > 0 && (
              <Link
                to={currentUser ? '/pesan' : '/login'}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] border border-white/20 bg-white/10 px-3 text-xs font-semibold text-[#FBF9F5] transition-colors hover:bg-white/18"
              >
                <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Draft Pesanan</span>
                <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-[#D99B26] px-1.5 text-[11px] font-bold text-[#1D2820] tabular-nums">
                  {draftCount}
                </span>
              </Link>
            )}

            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                effectiveStoreStatus.isOpen
                  ? 'border-white/20 bg-white/10 text-[#EBF3EA]'
                  : 'border-[#F3D88C] bg-[#FEF7E0] text-[#855800]'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  effectiveStoreStatus.isOpen ? 'bg-[#7CE3A0]' : 'bg-[#9A6700]'
                }`}
              />
              {effectiveStoreStatus.isOpen ? 'Buka' : 'Tutup'}
            </span>

            {currentUser ? (
              <div className="flex items-center gap-2.5 border-l border-white/20 pl-3">
                <span className="max-w-[150px] truncate text-sm font-medium text-[#FBF9F5]">
                  {currentUser.namaLengkap}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    navigate('/paket');
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] border border-white/20 bg-white/10 px-3 text-xs font-semibold text-[#FBF9F5] transition-colors hover:bg-white/18 cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5 text-[#EBF3EA]" aria-hidden="true" />
                  Keluar
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  to="/register"
                  className="inline-flex min-h-[40px] items-center rounded-[10px] border border-white/25 bg-white/10 px-3.5 text-sm font-semibold text-[#FBF9F5] transition-colors hover:bg-white/18"
                >
                  Daftar
                </Link>
                <Link
                  to="/login"
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[#FBF9F5] px-4 text-sm font-semibold text-[#205236] shadow-2xs transition-all duration-150 hover:bg-[#EBF3EA] active:scale-[0.99]"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  Masuk
                </Link>
              </div>
            )}
          </div>

          {/* Mobile status, draft & menu button */}
          <div className="flex items-center gap-2 md:hidden">
            {draftCount > 0 && (
              <Link
                to={currentUser ? '/pesan' : '/login'}
                aria-label={`Draft pesanan (${draftCount} item)`}
                className="inline-flex h-9 items-center gap-1 rounded-[10px] border border-white/20 bg-white/10 px-2.5 text-xs font-semibold text-[#FBF9F5]"
              >
                <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="tabular-nums">{draftCount}</span>
              </Link>
            )}
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-semibold ${
                effectiveStoreStatus.isOpen
                  ? 'border-white/20 bg-white/10 text-[#EBF3EA]'
                  : 'border-[#F3D88C] bg-[#FEF7E0] text-[#855800]'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  effectiveStoreStatus.isOpen ? 'bg-[#7CE3A0]' : 'bg-[#9A6700]'
                }`}
              />
              {effectiveStoreStatus.isOpen ? 'Buka' : 'Tutup'}
            </span>
            <button
              type="button"
              aria-label={mobileMenuOpen ? 'Tutup menu' : 'Buka menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-white/20 bg-white/10 text-[#FBF9F5] cursor-pointer"
            >
              {mobileMenuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Mobile dropdown menu */}
        {mobileMenuOpen && (
          <div className="border-t border-[#173D28] bg-[#173D28] px-4 py-3 shadow-sm md:hidden">
            <nav className="flex flex-col gap-1" aria-label="Menu Mobile">
              <NavLink
                to="/paket"
                className={navLinkClass}
                onClick={() => setMobileMenuOpen(false)}
              >
                Katalog
              </NavLink>
              <NavLink
                to="/cek-pesanan"
                className={navLinkClass}
                onClick={() => setMobileMenuOpen(false)}
              >
                {ordersNavLabel}
              </NavLink>
              <button
                type="button"
                onClick={handleLokasiClick}
                className="inline-flex cursor-pointer items-center rounded-[10px] px-3.5 py-2 text-left text-sm font-semibold text-[#D5E6D3] transition-colors duration-150 hover:bg-white/10 hover:text-[#FBF9F5]"
              >
                Lokasi
              </button>
              {draftCount > 0 && (
                <Link
                  to={currentUser ? '/pesan' : '/login'}
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex items-center justify-between rounded-[10px] border border-white/20 bg-white/10 px-3.5 py-2 text-sm font-semibold text-[#FBF9F5]"
                >
                  <span className="inline-flex items-center gap-2">
                    <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                    Lanjutkan Draft Pesanan
                  </span>
                  <span className="rounded-full bg-[#D99B26] px-2 py-0.5 text-xs font-bold text-[#1D2820] tabular-nums">
                    {draftCount}
                  </span>
                </Link>
              )}
              {(currentUser?.role === 'Admin' ||
                currentUser?.role === 'Owner') && (
                <NavLink
                  to="/admin"
                  className={navLinkClass}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  <LayoutDashboard className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  Dashboard Pengelola
                </NavLink>
              )}
              <div className="my-2 border-t border-white/15" />
              {currentUser ? (
                <div className="flex items-center justify-between px-2 py-1">
                  <div className="text-sm">
                    <p className="font-semibold text-[#FBF9F5]">
                      {currentUser.namaLengkap}
                    </p>
                    <p className="text-xs text-[#D5E6D3]">{currentUser.role}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      logout();
                      navigate('/paket');
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-white/25 bg-white/10 px-3.5 text-sm font-semibold text-[#FBF9F5]"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Keluar
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <Link
                    to="/register"
                    onClick={() => setMobileMenuOpen(false)}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-[10px] border border-white/25 bg-white/10 px-4 text-sm font-semibold text-[#FBF9F5]"
                  >
                    Daftar
                  </Link>
                  <Link
                    to="/login"
                    onClick={() => setMobileMenuOpen(false)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[10px] bg-[#FBF9F5] px-4 text-sm font-semibold text-[#205236]"
                  >
                    <LogIn className="h-4 w-4" aria-hidden="true" />
                    Masuk
                  </Link>
                </div>
              )}
            </nav>
          </div>
        )}
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>

      <footer className="mt-16 border-t border-[#173D28] bg-[#205236] py-10 text-[#FBF9F5] no-print">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-8 px-4 sm:px-6 lg:flex-row lg:items-center">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#FBF9F5] text-[#205236]">
                <Leaf className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <p className="font-brand text-lg font-bold text-[#FBF9F5]">
                Efdi Kitchen
              </p>
            </div>
            <p className="max-w-md text-xs leading-relaxed text-[#D5E6D3]">
              Dapur katering masakan rumahan Indonesia — pemesanan terjadwal,
              nota digital otomatis, dan pemantauan tahapan produksi hingga siap
              diambil.
            </p>
          </div>

          <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:gap-8">
            <div className="flex items-center gap-2.5">
              <a
                href={CONTACT_WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Chat WhatsApp Efdi Kitchen (${CONTACT_WHATSAPP_DISPLAY})`}
                title={`WhatsApp: ${CONTACT_WHATSAPP_DISPLAY}`}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-[#173D28] text-[#FBF9F5] transition-all duration-150 hover:-translate-y-0.5 hover:border-[#D99B26]/80 hover:bg-[#12301F] hover:text-[#D99B26]"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.79 14.07c-.24.68-1.41 1.3-1.95 1.38-.5.08-1.14.11-1.84-.11-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.27-5.06-4.47-.15-.2-1.21-1.61-1.21-3.07 0-1.46.76-2.18 1.03-2.48.27-.3.59-.37.79-.37.2 0 .4 0 .57.01.18.01.43-.07.67.51.24.58.83 2.02.9 2.17.07.15.12.33.02.53-.1.2-.15.33-.3.5-.15.18-.31.4-.45.54-.15.15-.3.31-.13.61.18.3.78 1.29 1.68 2.09 1.15 1.03 2.12 1.35 2.42 1.5.3.15.48.12.66-.07.18-.2.76-.89.96-1.19.2-.3.4-.25.67-.15.27.1 1.74.82 2.04.97.3.15.5.22.57.34.08.13.08.73-.16 1.41z" />
                </svg>
              </a>
              <a
                href={CONTACT_INSTAGRAM_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Instagram Efdi Kitchen (${CONTACT_INSTAGRAM_HANDLE})`}
                title={`Instagram: ${CONTACT_INSTAGRAM_HANDLE}`}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/20 bg-[#173D28] text-[#FBF9F5] transition-all duration-150 hover:-translate-y-0.5 hover:border-[#D99B26]/80 hover:bg-[#12301F] hover:text-[#D99B26]"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="h-5 w-5"
                  aria-hidden="true"
                >
                  <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                </svg>
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-5 text-xs font-semibold text-[#EBF3EA]">
              <Link to="/paket" className="transition-colors hover:text-[#D99B26]">
                Katalog Paket
              </Link>
              <Link to="/cek-pesanan" className="transition-colors hover:text-[#D99B26]">
                {ordersNavLabel}
              </Link>
              <Link to="/login" className="transition-colors hover:text-[#D99B26]">
                Masuk Akun
              </Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};
