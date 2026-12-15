import React, { useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Boxes,
  ChefHat,
  ClipboardList,
  CreditCard,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Settings,
  ShieldCheck,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { BackButton } from '../ui/FormControls';

export const AdminLayout: React.FC<{
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}> = ({ title, subtitle, actions, children }) => {
  const { currentUser, logout, payments, effectiveStoreStatus } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const isAdminHome = location.pathname === '/admin';

  const pendingPaymentsCount = payments.filter(
    (p) => p.status === 'Menunggu Verifikasi'
  ).length;

  const isOwner = currentUser?.role === 'Owner';

  const navItems = [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/admin/pesanan', label: 'Daftar Pesanan', icon: ClipboardList },
    {
      to: '/admin/pembayaran',
      label: 'Verifikasi Pembayaran',
      icon: CreditCard,
      badge: pendingPaymentsCount > 0 ? pendingPaymentsCount : undefined,
    },
    { to: '/admin/kebutuhan', label: 'Kebutuhan Produksi', icon: ChefHat },
    { to: '/admin/stok', label: 'Kelola Stok', icon: Boxes },
    { to: '/admin/pembelian-supplier', label: 'Restock Supplier', icon: Truck },
    { to: '/admin/pengaturan', label: 'Pengaturan Operasional', icon: Settings },
    { to: '/admin/pegawai', label: 'Pegawai & Penggajian', icon: Users },
    { to: '/admin/customer', label: 'Akun Customer', icon: Users },
    ...(isOwner
      ? [
          { to: '/admin/produk', label: 'Kelola Katalog', icon: Package },
          { to: '/admin/supplier', label: 'Master Supplier', icon: Truck },
          { to: '/admin/laporan', label: 'Rekap Laporan', icon: BarChart3 },
          { to: '/admin/audit-log', label: 'Audit Log', icon: ShieldCheck },
        ]
      : []),
  ];

  const renderNav = (onSelect?: () => void) => (
    <nav
      className="flex-1 space-y-1 overflow-y-auto px-3 py-4"
      aria-label="Menu Pengelola"
    >
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onSelect}
            className={({ isActive }) =>
              `flex items-center justify-between gap-2 rounded-[10px] px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                isActive
                  ? 'bg-white text-[#205236] shadow-2xs'
                  : 'text-white/85 hover:bg-white/10 hover:text-white'
              }`
            }
          >
            <span className="flex items-center gap-2.5">
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </span>
            {item.badge !== undefined && (
              <span className="rounded-full bg-[#E8B84A] px-2 py-0.5 text-xs font-bold text-[#243128]">
                {item.badge}
              </span>
            )}
          </NavLink>
        );
      })}

      <div className="pt-2 mt-2 border-t border-white/15">
        <Link
          to="/paket"
          onClick={onSelect}
          className="flex items-center justify-between gap-2 rounded-[10px] border border-white/20 bg-white/10 px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-white/15"
        >
          <span>Lihat Katalog Pelanggan</span>
          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </Link>
      </div>
    </nav>
  );

  return (
    <div className="flex min-h-screen items-start bg-[#F5F7F4] text-[#243128]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-[#245C3D] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Lewati ke konten utama
      </a>
      {/* Desktop Sidebar (Sticky, does not scroll with page) */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-[#173D28] bg-[#205236] text-white lg:sticky lg:top-0 lg:flex lg:h-screen no-print">
        <div className="flex h-16 shrink-0 items-center border-b border-white/15 px-5">
          <div>
            <p className="font-brand text-base font-bold text-white">
              Efdi Kitchen
            </p>
            <p className="text-xs font-medium text-white/75">
              {currentUser?.role}
              {currentUser?.role === 'Admin' && currentUser.namaCabang
                ? ` • ${currentUser.namaCabang}`
                : currentUser?.role === 'Owner'
                  ? ' • Semua Cabang'
                  : ''}
            </p>
          </div>
        </div>

        {renderNav()}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden no-print">
          <div
            className="fixed inset-0 bg-[#18221B]/40 backdrop-blur-[2px]"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="animate-fade-up relative z-10 flex w-72 max-w-[85vw] flex-col bg-[#205236] text-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-white/15 px-4">
              <div>
                <p className="font-brand text-base font-bold text-white">
                  Efdi Kitchen
                </p>
                <p className="text-xs text-white/75">
                  {currentUser?.role}
                  {currentUser?.role === 'Admin' && currentUser.namaCabang
                    ? ` • ${currentUser.namaCabang}`
                    : ''}
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup navigasi"
                onClick={() => setDrawerOpen(false)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-white hover:bg-white/10"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            {renderNav(() => setDrawerOpen(false))}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[#173D28] bg-[#205236] px-4 text-white sm:px-6 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Buka menu navigasi"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/25 text-white hover:bg-white/10 lg:hidden cursor-pointer"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold text-white sm:text-lg">
                {title}
              </h1>
              {subtitle && (
                <p className="hidden truncate text-xs text-white/80 sm:block">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                effectiveStoreStatus.isOpen
                  ? 'bg-[#EBF3EA] text-[#205236]'
                  : 'bg-[#FEF7E0] text-[#855800]'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  effectiveStoreStatus.isOpen ? 'bg-[#205236]' : 'bg-[#9A6700]'
                }`}
              />
              {effectiveStoreStatus.isOpen ? 'Toko Buka' : 'Toko Tutup'}
            </span>
            <div className="hidden text-right sm:block">
              <p className="text-xs font-semibold text-white">
                {currentUser?.namaLengkap}
              </p>
              <p className="text-xs text-white/75">{currentUser?.role}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                logout();
                navigate('/login');
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[10px] border border-white/25 bg-white/10 px-3.5 text-sm font-semibold text-white hover:bg-white/20 cursor-pointer"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Keluar</span>
            </button>
          </div>
        </header>

        <main id="main-content" tabIndex={-1} className="flex-1 p-4 sm:p-6 outline-none">
          <div className="animate-fade-up mx-auto max-w-7xl space-y-6">
            {(!isAdminHome || actions) && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  {!isAdminHome && <BackButton fallbackTo="/admin" />}
                  {subtitle && (
                    <p className="text-xs text-[#525E54] sm:hidden">{subtitle}</p>
                  )}
                </div>
                {actions && (
                  <div className="flex flex-wrap items-center gap-2 ml-auto">
                    {actions}
                  </div>
                )}
              </div>
            )}
            {children}
          </div>
        </main>
      </div>
    </div>
  );
};
