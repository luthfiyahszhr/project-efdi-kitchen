import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Boxes,
  CheckCircle2,
  ChefHat,
  ClipboardList,
  CreditCard,
  Info,
  Package,
  PlusCircle,
  Settings,
  ShieldCheck,
  Truck,
  Users,
} from 'lucide-react';
import { AdminLayout } from '../../components/layout/AdminLayout';
import { StoreStatusBanner } from '../../components/ui/Badges';
import { Button } from '../../components/ui/FormControls';
import { useApp } from '../../context/AppContext';
import {
  formatRupiah,
  formatStockNumber,
  formatTanggalIndonesia,
  getTodayWibDate,
  getWibParts,
} from '../../utils/format';

export const AdminDashboardPage: React.FC = () => {
  const {
    currentUser,
    branches,
    effectiveStoreStatus,
    inventory,
    orders,
    payments,
    getRemainingBalance,
  } = useApp();
  const navigate = useNavigate();

  const wib = getWibParts(new Date());
  const todayIso = getTodayWibDate();
  const isOwner = currentUser?.role === 'Owner';
  const [ownerBranchFilter, setOwnerBranchFilter] = useState<string>('ALL');

  const scopedOrders = useMemo(() => {
    if (!isOwner || ownerBranchFilter === 'ALL') return orders;
    const bid = Number(ownerBranchFilter);
    return orders.filter((o) => o.idCabang === bid);
  }, [isOwner, orders, ownerBranchFilter]);

  const scopedPayments = useMemo(() => {
    if (!isOwner || ownerBranchFilter === 'ALL') return payments;
    const bid = Number(ownerBranchFilter);
    return payments.filter((p) => p.idCabang === bid);
  }, [isOwner, payments, ownerBranchFilter]);

  const scopedInventory = useMemo(() => {
    if (!isOwner || ownerBranchFilter === 'ALL') return inventory;
    const bid = Number(ownerBranchFilter);
    return inventory.map((item) => {
      const match = item.stokCabang?.find((s) => s.idCabang === bid);
      return match
        ? { ...item, stok: match.stok, batasMinimum: match.batasMinimum }
        : item;
    });
  }, [inventory, isOwner, ownerBranchFilter]);

  const lowStockItems = useMemo(
    () =>
      scopedInventory
        .filter((i) => i.batasMinimum !== null && i.stok <= i.batasMinimum)
        .sort(
          (a, b) =>
            (b.batasMinimum ?? 0) - b.stok - ((a.batasMinimum ?? 0) - a.stok)
        ),
    [scopedInventory]
  );

  const unsetMinItems = useMemo(
    () => scopedInventory.filter((i) => i.batasMinimum === null),
    [scopedInventory]
  );

  const todayOrdersCount = scopedOrders.filter(
    (o) => o.tanggalAcara === todayIso && o.statusPesanan !== 'Dibatalkan'
  ).length;
  const newOrdersCount = scopedOrders.filter(
    (o) => o.statusPesanan === 'Pesanan Baru'
  ).length;
  const pendingPaymentsCount = scopedPayments.filter(
    (p) => p.status === 'Menunggu Verifikasi'
  ).length;

  const ownerMonthlySummary = useMemo(() => {
    if (!isOwner) return null;
    const currentMonth = todayIso.slice(0, 7);
    const matchMonth = (isoOrTs?: string) => {
      if (!isoOrTs) return false;
      const d = /^\d{4}-\d{2}-\d{2}$/.test(isoOrTs)
        ? isoOrTs
        : getWibParts(isoOrTs).isoDate;
      return d.slice(0, 7) === currentMonth;
    };
    const penjualan = scopedOrders
      .filter(
        (o) =>
          o.statusPesanan === 'Pesanan Selesai' &&
          matchMonth(o.selesaiPada ?? o.tanggalAcara)
      )
      .reduce((s, o) => s + o.totalHarga, 0);
    const diterima = scopedPayments
      .filter(
        (p) =>
          p.status === 'Diterima' &&
          matchMonth(p.diverifikasiPada ?? p.waktuUnggah)
      )
      .reduce((s, p) => s + p.nominal, 0);
    const piutang = scopedOrders
      .filter(
        (o) =>
          o.statusPesanan !== 'Dibatalkan' &&
          o.statusPembayaran !== 'Lunas' &&
          matchMonth(o.tanggalAcara)
      )
      .reduce((s, o) => s + getRemainingBalance(o), 0);
    return { penjualan, diterima, piutang };
  }, [isOwner, scopedOrders, scopedPayments, todayIso, getRemainingBalance]);

  const shortcuts = [
    {
      to: '/admin/pesanan',
      label: 'Daftar Pesanan',
      desc: `${todayOrdersCount} pesanan aktif hari ini`,
      icon: ClipboardList,
    },
    {
      to: '/admin/pembayaran',
      label: 'Verifikasi Pembayaran',
      desc: `${pendingPaymentsCount} menunggu verifikasi`,
      icon: CreditCard,
    },
    {
      to: '/admin/kebutuhan',
      label: 'Kebutuhan Produksi',
      desc: `${newOrdersCount} pesanan baru siap hitung`,
      icon: ChefHat,
    },
    {
      to: '/admin/stok',
      label: 'Kelola Stok',
      desc: `${lowStockItems.length} item stok menipis`,
      icon: Boxes,
    },
    {
      to: '/admin/pembelian-supplier',
      label: 'Restock Supplier',
      desc: 'Catat barang masuk dari supplier',
      icon: Truck,
    },
    {
      to: '/admin/pengaturan',
      label: 'Pengaturan Operasional',
      desc: 'Jadwal & mode pemesanan',
      icon: Settings,
    },
    {
      to: '/admin/pegawai',
      label: 'Pegawai & Penggajian',
      desc: 'Daftar pegawai cabang & status gaji',
      icon: Users,
    },
    {
      to: '/admin/customer',
      label: 'Akun Customer',
      desc: 'Daftar & reset password',
      icon: Users,
    },
    ...(isOwner
      ? [
          {
            to: '/admin/produk',
            label: 'Kelola Katalog',
            desc: 'Paket & komposisi per porsi',
            icon: Package,
          },
          {
            to: '/admin/supplier',
            label: 'Master Supplier',
            desc: 'Kelola pemasok (khusus Owner)',
            icon: Truck,
          },
          {
            to: '/admin/laporan',
            label: 'Rekap Laporan Transaksi',
            desc: 'Penjualan, penerimaan & piutang',
            icon: BarChart3,
          },
          {
            to: '/admin/audit-log',
            label: 'Audit Log Aktivitas',
            desc: 'Riwayat integritas & aktivitas sistem',
            icon: ShieldCheck,
          },
        ]
      : []),
  ];

  return (
    <AdminLayout
      title="Dashboard Operasional"
      subtitle={`${formatTanggalIndonesia(todayIso, true)} • ${wib.timeShort} WIB`}
      actions={
        <Button
          variant="primary"
          size="sm"
          onClick={() => navigate('/pesan?kanal=datang-langsung')}
        >
          <PlusCircle className="h-4 w-4" aria-hidden="true" />
          Pesanan Datang Langsung
        </Button>
      }
    >
      {/* Greeting Card */}
      <section className="rounded-2xl border border-[#DCE5DA] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[#245C3D]">
              Halo, {currentUser?.namaLengkap} ({currentUser?.role}
              {currentUser?.role === 'Admin' && currentUser.namaCabang
                ? ` • ${currentUser.namaCabang}`
                : ''}
              )
            </p>
            <h2 className="mt-1 text-xl font-bold text-[#243128]">
              Ringkasan Operasional Efdi Kitchen
            </h2>
            <p className="mt-0.5 text-sm text-[#55645A]">
              Tanggal saat ini: {formatTanggalIndonesia(todayIso, true)}, pukul{' '}
              {wib.timeShort} WIB
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isOwner && branches.length > 0 && (
              <select
                aria-label="Filter cabang dashboard"
                value={ownerBranchFilter}
                onChange={(e) => setOwnerBranchFilter(e.target.value)}
                className="min-h-[38px] rounded-[10px] border border-[#CFC9BC] bg-[#FBF9F5] px-3 text-xs font-semibold text-[#1D2820] focus:border-[#205236] focus:bg-white focus:outline-none cursor-pointer"
              >
                <option value="ALL">Semua Cabang</option>
                {branches.map((b) => (
                  <option key={b.id} value={String(b.id)}>
                    {b.nama}
                  </option>
                ))}
              </select>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/admin/pengaturan')}
            >
              Atur Jam Buka/Tutup
            </Button>
          </div>
        </div>

        <div className="mt-4">
          <StoreStatusBanner status={effectiveStoreStatus} compact />
        </div>
      </section>

      {/* Top Operational KPI Cards for Immediate Action */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          to="/admin/pembayaran"
          className={`flex items-center justify-between rounded-2xl border p-5 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-xs ${
            pendingPaymentsCount > 0
              ? 'border-[#F3D88C] bg-[#FEF7E0] hover:border-[#9A6700]'
              : 'border-[#E2E8E0] bg-white hover:border-[#245C3D]'
          }`}
        >
          <div>
            <p className="text-xs font-semibold text-[#55645A]">
              Menunggu Verifikasi
            </p>
            <p className="mt-1 text-2xl font-bold text-[#243128] tabular-nums">
              {pendingPaymentsCount}
            </p>
            <p className="mt-1 text-xs font-medium text-[#855800]">
              {pendingPaymentsCount > 0
                ? 'Perlu diperiksa sekarang →'
                : 'Semua bukti terverifikasi'}
            </p>
          </div>
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/90 text-[#245C3D] shadow-2xs">
            <CreditCard className="h-5 w-5" aria-hidden="true" />
          </span>
        </Link>

        <Link
          to="/admin/pesanan"
          className="flex items-center justify-between rounded-2xl border border-[#E2E8E0] bg-white p-5 transition-all duration-150 hover:-translate-y-0.5 hover:border-[#245C3D] hover:shadow-xs"
        >
          <div>
            <p className="text-xs font-semibold text-[#55645A]">
              Pesanan Acara Hari Ini
            </p>
            <p className="mt-1 text-2xl font-bold text-[#243128] tabular-nums">
              {todayOrdersCount}
            </p>
            <p className="mt-1 text-xs text-[#245C3D] font-medium">
              Lihat jadwal produksi →
            </p>
          </div>
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EEF5EC] text-[#245C3D]">
            <ClipboardList className="h-5 w-5" aria-hidden="true" />
          </span>
        </Link>

        <Link
          to="/admin/kebutuhan"
          className="flex items-center justify-between rounded-2xl border border-[#E2E8E0] bg-white p-5 transition-all duration-150 hover:-translate-y-0.5 hover:border-[#245C3D] hover:shadow-xs"
        >
          <div>
            <p className="text-xs font-semibold text-[#55645A]">
              Pesanan Baru (Siap Hitung)
            </p>
            <p className="mt-1 text-2xl font-bold text-[#243128] tabular-nums">
              {newOrdersCount}
            </p>
            <p className="mt-1 text-xs text-[#245C3D] font-medium">
              Hitung kebutuhan bahan →
            </p>
          </div>
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EEF5EC] text-[#245C3D]">
            <ChefHat className="h-5 w-5" aria-hidden="true" />
          </span>
        </Link>

        <Link
          to="/admin/stok"
          className={`flex items-center justify-between rounded-2xl border p-5 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-xs ${
            lowStockItems.length > 0
              ? 'border-[#FECDCA] bg-[#FEF3F2] hover:border-[#B42318]'
              : 'border-[#E2E8E0] bg-white hover:border-[#245C3D]'
          }`}
        >
          <div>
            <p className="text-xs font-semibold text-[#55645A]">
              Item Stok Menipis
            </p>
            <p
              className={`mt-1 text-2xl font-bold tabular-nums ${
                lowStockItems.length > 0 ? 'text-[#B42318]' : 'text-[#243128]'
              }`}
            >
              {lowStockItems.length}
            </p>
            <p className="mt-1 text-xs font-medium text-[#55645A]">
              {lowStockItems.length > 0
                ? 'Segera tambah stok →'
                : 'Stok dalam batas aman'}
            </p>
          </div>
          <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/90 text-[#245C3D] shadow-xs">
            <Boxes className="h-5 w-5" aria-hidden="true" />
          </span>
        </Link>
      </section>

      {/* Owner-only Financial Quick Summary (BR-46) */}
      {isOwner && ownerMonthlySummary && (
        <section className="rounded-2xl border border-[#C5DEC1] bg-[#EEF5EC]/70 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-[#245C3D]" aria-hidden="true" />
              <h2 className="text-sm font-bold text-[#243128]">
                Ringkasan Keuangan Bulan Ini (Khusus Owner)
              </h2>
            </div>
            <Link
              to="/admin/laporan"
              className="text-xs font-bold text-[#245C3D] hover:underline"
            >
              Buka Rekap Laporan Lengkap →
            </Link>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-[#DCE5DA] bg-white p-4">
              <p className="text-xs text-[#55645A]">Total Penjualan (Selesai)</p>
              <p className="mt-1 text-lg font-bold text-[#245C3D]">
                {formatRupiah(ownerMonthlySummary.penjualan)}
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE5DA] bg-white p-4">
              <p className="text-xs text-[#55645A]">Total Dana Diterima</p>
              <p className="mt-1 text-lg font-bold text-[#137333]">
                {formatRupiah(ownerMonthlySummary.diterima)}
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE5DA] bg-white p-4">
              <p className="text-xs text-[#55645A]">Piutang Pesanan Aktif</p>
              <p className="mt-1 text-lg font-bold text-[#855800]">
                {formatRupiah(ownerMonthlySummary.piutang)}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Low Stock Warnings + Unset Minimum Info */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="lg:col-span-7 rounded-2xl border border-[#DCE5DA] bg-white p-5 sm:p-6">
          <div className="flex items-center justify-between gap-2 border-b border-[#EEF2EC] pb-4">
            <div className="flex items-center gap-2">
              <AlertTriangle
                className="h-5 w-5 text-[#9A6700]"
                aria-hidden="true"
              />
              <h2 className="text-base font-bold text-[#243128]">
                Peringatan Stok Menipis
              </h2>
            </div>
            <Link
              to="/admin/stok"
              className="text-xs font-semibold text-[#245C3D] hover:underline"
            >
              Kelola Stok →
            </Link>
          </div>

          {lowStockItems.length === 0 ? (
            <div className="mt-4 flex items-center gap-2.5 rounded-xl bg-[#EEF5EC] p-4 text-sm text-[#245C3D]">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>
                Seluruh bahan dan kemasan yang memiliki batas minimum berada
                dalam jumlah aman.
              </span>
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-[#F5F7F4] text-xs text-[#55645A]">
                  <tr>
                    <th className="px-3 py-2.5 text-left font-semibold">
                      Item
                    </th>
                    <th className="px-3 py-2.5 text-left font-semibold">
                      Tipe
                    </th>
                    <th className="px-3 py-2.5 text-right font-semibold">
                      Stok Saat Ini
                    </th>
                    <th className="px-3 py-2.5 text-right font-semibold">
                      Batas Minimum
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2EC]">
                  {lowStockItems.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-3 font-semibold text-[#243128]">
                        {item.nama}
                      </td>
                      <td className="px-3 py-3 text-xs text-[#55645A]">
                        {item.tipe}
                      </td>
                      <td className="px-3 py-3 text-right font-bold text-[#B42318]">
                        {formatStockNumber(item.stok)} {item.satuan}
                      </td>
                      <td className="px-3 py-3 text-right text-[#55645A]">
                        {item.batasMinimum !== null
                          ? `${formatStockNumber(item.batasMinimum)} ${item.satuan}`
                          : 'Belum diatur'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Informational Unset Thresholds */}
        <section className="lg:col-span-5 rounded-2xl border border-[#DCE5DA] bg-white p-5 sm:p-6">
          <div className="flex items-center gap-2 border-b border-[#EEF2EC] pb-4">
            <Info className="h-5 w-5 text-[#245C3D]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[#243128]">
              Batas Minimum Belum Diatur
            </h2>
          </div>
          <p className="mt-3 text-xs leading-relaxed text-[#55645A]">
            Item berikut belum memiliki batas minimum sehingga bersifat
            informasional dan tidak dikelompokkan sebagai stok menipis.
          </p>

          {unsetMinItems.length === 0 ? (
            <p className="mt-4 text-sm text-[#55645A]">
              Semua item sudah memiliki batas minimum.
            </p>
          ) : (
            <ul className="mt-4 space-y-2.5">
              {unsetMinItems.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#EEF2EC] bg-[#F5F7F4] px-3.5 py-2.5 text-sm"
                >
                  <div>
                    <p className="font-semibold text-[#243128]">{item.nama}</p>
                    <p className="text-xs text-[#55645A]">
                      Stok: {formatStockNumber(item.stok)} {item.satuan}
                    </p>
                  </div>
                  <span className="rounded-full border border-[#CBD6C8] bg-white px-2.5 py-0.5 text-xs font-medium text-[#55645A]">
                    Belum diatur
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Module Shortcuts */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-[#243128]">
          Navigasi Modul Operasional
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {shortcuts.map((sc) => {
            const Icon = sc.icon;
            return (
              <Link
                key={sc.to}
                to={sc.to}
                className="group flex flex-col justify-between rounded-2xl border border-[#E2E8E0] bg-white p-5 transition-all duration-150 hover:-translate-y-0.5 hover:border-[#245C3D] hover:bg-[#EEF5EC]/35 hover:shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF5EC] text-[#245C3D] group-hover:bg-[#245C3D] group-hover:text-white transition-colors">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <ArrowRight
                    className="h-4 w-4 text-[#55645A] group-hover:text-[#245C3D]"
                    aria-hidden="true"
                  />
                </div>
                <div className="mt-4">
                  <h3 className="text-sm font-bold text-[#243128]">
                    {sc.label}
                  </h3>
                  <p className="mt-1 text-xs text-[#55645A]">{sc.desc}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </AdminLayout>
  );
};
