import React, { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Leaf,
  LogIn,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const CustomerLayout: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { currentUser, logout, effectiveStoreStatus } = useApp();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `inline-flex items-center rounded-[10px] px-3.5 py-2 text-sm font-semibold transition-colors duration-150 ${
      isActive
        ? 'bg-[#205236] text-[#FBF9F5]'
        : 'text-[#1D2820] hover:bg-[#EFECE4]'
    }`;

  return (
    <div className="flex min-h-screen flex-col bg-[#FBF9F5] text-[#1D2820]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#205236] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Lewati ke konten utama
      </a>

      <header className="sticky top-0 z-40 border-b border-[#DFDBD0] bg-[#FBF9F5]/92 backdrop-blur-md no-print">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            to="/paket"
            className="group flex items-center gap-2.5 rounded-lg py-1 focus-visible:outline-2"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#205236] text-[#FBF9F5] shadow-2xs transition-transform duration-200 group-hover:scale-[1.03]">
              <Leaf className="h-4.5 w-4.5" aria-hidden="true" />
            </span>
            <div className="leading-tight">
              <span className="font-brand block text-xl font-bold tracking-tight text-[#1D2820]">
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
              Cek Pesanan
            </NavLink>
            {(currentUser?.role === 'Admin' || currentUser?.role === 'Owner') && (
              <NavLink to="/admin" className={navLinkClass}>
                <LayoutDashboard className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Dashboard
              </NavLink>
            )}
          </nav>

          <div className="hidden items-center gap-3 md:flex">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                effectiveStoreStatus.isOpen
                  ? 'border-[#C5DEC1] bg-[#EBF3EA] text-[#205236]'
                  : 'border-[#F3D88C] bg-[#FEF7E0] text-[#855800]'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  effectiveStoreStatus.isOpen ? 'bg-[#205236]' : 'bg-[#9A6700]'
                }`}
              />
              {effectiveStoreStatus.isOpen ? 'Buka' : 'Tutup'}
            </span>

            {currentUser ? (
              <div className="flex items-center gap-2.5 border-l border-[#DFDBD0] pl-3">
                <span className="max-w-[150px] truncate text-sm font-medium text-[#1D2820]">
                  {currentUser.namaLengkap}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    navigate('/paket');
                  }}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] border border-[#CFC9BC] bg-white px-3 text-xs font-semibold text-[#1D2820] transition-colors hover:bg-[#F4F2EC] cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5 text-[#525E54]" aria-hidden="true" />
                  Keluar
                </button>
              </div>
            ) : (
              <Link
                to="/login"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] bg-[#205236] px-4 text-sm font-semibold text-[#FBF9F5] transition-all duration-150 hover:bg-[#173D28] active:scale-[0.99]"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                Masuk
              </Link>
            )}
          </div>

          {/* Mobile menu button */}
          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Tutup menu' : 'Buka menu'}
            aria-expanded={mobileMenuOpen}
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] border border-[#DFDBD0] bg-white text-[#1D2820] md:hidden cursor-pointer"
          >
            {mobileMenuOpen ? (
              <X className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Menu className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Mobile dropdown menu */}
        {mobileMenuOpen && (
          <div className="border-t border-[#DFDBD0] bg-[#FBF9F5] px-4 py-3 shadow-sm md:hidden">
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
                Cek Pesanan
              </NavLink>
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
              <div className="my-2 border-t border-[#DFDBD0]" />
              {currentUser ? (
                <div className="flex items-center justify-between px-2 py-1">
                  <div className="text-sm">
                    <p className="font-semibold text-[#1D2820]">
                      {currentUser.namaLengkap}
                    </p>
                    <p className="text-xs text-[#525E54]">{currentUser.role}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      logout();
                      navigate('/paket');
                    }}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-[#CFC9BC] bg-white px-3.5 text-sm font-semibold text-[#1D2820]"
                  >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Keluar
                  </button>
                </div>
              ) : (
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[10px] bg-[#205236] px-4 text-sm font-semibold text-white"
                >
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                  Masuk
                </Link>
              )}
            </nav>
          </div>
        )}
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        {children}
      </main>

      <footer className="mt-16 border-t border-[#DFDBD0] bg-[#F4F2EC] py-10 no-print">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 sm:flex-row sm:items-center sm:px-6">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#205236] text-[#FBF9F5]">
                <Leaf className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <p className="font-brand text-lg font-bold text-[#1D2820]">
                Efdi Kitchen
              </p>
            </div>
            <p className="max-w-md text-xs leading-relaxed text-[#525E54]">
              Dapur katering masakan rumahan Indonesia — pemesanan terjadwal,
              nota digital otomatis, dan pemantauan tahapan produksi hingga siap
              diambil.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-5 text-xs font-semibold text-[#525E54]">
            <Link to="/paket" className="transition-colors hover:text-[#205236]">
              Katalog Paket
            </Link>
            <Link to="/cek-pesanan" className="transition-colors hover:text-[#205236]">
              Cek Pesanan
            </Link>
            <Link to="/login" className="transition-colors hover:text-[#205236]">
              Masuk Akun
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
