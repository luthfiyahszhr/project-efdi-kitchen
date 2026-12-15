import React, { Suspense, lazy, useEffect, useRef } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { ToastContainer } from './components/ui/Feedback';
import { SmoothScrollProvider } from './components/ui/SmoothScrollAndMotion';
import { AppProvider, useApp } from './context/AppContext';
import type { Role } from './types/domain';

const CatalogPage = lazy(() =>
  import('./pages/customer/CatalogPage').then((m) => ({
    default: m.CatalogPage,
  }))
);

const PackageDetailPage = lazy(() =>
  import('./pages/customer/PackageDetailPage').then((m) => ({
    default: m.PackageDetailPage,
  }))
);
const LoginPage = lazy(() =>
  import('./pages/auth/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const RegisterPage = lazy(() =>
  import('./pages/auth/RegisterPage').then((m) => ({ default: m.RegisterPage }))
);
const ForgotPasswordPage = lazy(() =>
  import('./pages/auth/ForgotPasswordPage').then((m) => ({
    default: m.ForgotPasswordPage,
  }))
);
const OrderFormPage = lazy(() =>
  import('./pages/customer/OrderFormPage').then((m) => ({
    default: m.OrderFormPage,
  }))
);
const CheckOrderPage = lazy(() =>
  import('./pages/customer/CheckOrderPage').then((m) => ({
    default: m.CheckOrderPage,
  }))
);
const OrderSummaryPage = lazy(() =>
  import('./pages/customer/OrderSummaryPage').then((m) => ({
    default: m.OrderSummaryPage,
  }))
);
const PaymentUploadPage = lazy(() =>
  import('./pages/customer/PaymentUploadPage').then((m) => ({
    default: m.PaymentUploadPage,
  }))
);
const OrderStatusPage = lazy(() =>
  import('./pages/customer/OrderStatusPage').then((m) => ({
    default: m.OrderStatusPage,
  }))
);

const AdminDashboardPage = lazy(() =>
  import('./pages/admin/AdminDashboardPage').then((m) => ({
    default: m.AdminDashboardPage,
  }))
);
const AdminOrdersPage = lazy(() =>
  import('./pages/admin/AdminOrdersPage').then((m) => ({
    default: m.AdminOrdersPage,
  }))
);
const AdminPaymentsPage = lazy(() =>
  import('./pages/admin/AdminPaymentsPage').then((m) => ({
    default: m.AdminPaymentsPage,
  }))
);
const AdminProductsPage = lazy(() =>
  import('./pages/admin/AdminProductsPage').then((m) => ({
    default: m.AdminProductsPage,
  }))
);
const AdminNeedsPage = lazy(() =>
  import('./pages/admin/AdminNeedsPage').then((m) => ({
    default: m.AdminNeedsPage,
  }))
);
const AdminStockPage = lazy(() =>
  import('./pages/admin/AdminStockPage').then((m) => ({
    default: m.AdminStockPage,
  }))
);
const AdminSettingsPage = lazy(() =>
  import('./pages/admin/AdminSettingsPage').then((m) => ({
    default: m.AdminSettingsPage,
  }))
);
const AdminCustomersPage = lazy(() =>
  import('./pages/admin/AdminCustomersPage').then((m) => ({
    default: m.AdminCustomersPage,
  }))
);
const AdminReportsPage = lazy(() =>
  import('./pages/admin/AdminReportsPage').then((m) => ({
    default: m.AdminReportsPage,
  }))
);
const AdminAuditLogPage = lazy(() =>
  import('./pages/admin/AdminAuditLogPage').then((m) => ({
    default: m.AdminAuditLogPage,
  }))
);
const AdminSuppliersPage = lazy(() =>
  import('./pages/admin/AdminSuppliersPage').then((m) => ({
    default: m.AdminSuppliersPage,
  }))
);
const AdminRestockPage = lazy(() =>
  import('./pages/admin/AdminRestockPage').then((m) => ({
    default: m.AdminRestockPage,
  }))
);
const AdminEmployeesPage = lazy(() =>
  import('./pages/admin/AdminEmployeesPage').then((m) => ({
    default: m.AdminEmployeesPage,
  }))
);

const PageLoader: React.FC = () => (
  <div
    role="status"
    aria-live="polite"
    className="flex min-h-[60vh] items-center justify-center text-sm font-medium text-[#55645A]"
  >
    Memuat halaman...
  </div>
);

const RequireAuth: React.FC<{
  allowedRoles?: Role[];
  children: React.ReactNode;
}> = ({ allowedRoles, children }) => {
  const { authReady, currentUser, pushToast } = useApp();
  const location = useLocation();
  const notifiedPathRef = useRef<string | null>(null);

  const isForbidden =
    authReady &&
    Boolean(currentUser) &&
    Boolean(allowedRoles && !allowedRoles.includes(currentUser!.role));

  useEffect(() => {
    if (!isForbidden || !currentUser) return;
    if (notifiedPathRef.current === location.pathname) return;
    notifiedPathRef.current = location.pathname;

    if (currentUser.role === 'Customer') {
      pushToast({
        type: 'error',
        title: 'Akses Ditolak (ERR-AUTH-07)',
        message: 'Anda tidak memiliki izin untuk mengakses halaman ini.',
      });
    } else {
      pushToast({
        type: 'error',
        title: 'Akses Terbatas (ERR-AUTH-03)',
        message: 'Anda tidak memiliki izin untuk mengakses ini',
      });
    }
  }, [isForbidden, currentUser, location.pathname, pushToast]);

  if (!authReady) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex min-h-screen items-center justify-center text-sm text-[#55645A]"
      >
        Menghubungkan ke Efdi Kitchen...
      </div>
    );
  }

  if (!currentUser) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location.pathname + location.search }}
      />
    );
  }

  if (allowedRoles && !allowedRoles.includes(currentUser.role)) {
    const redirectTarget =
      currentUser.role === 'Admin' || currentUser.role === 'Owner'
        ? '/admin'
        : '/paket';
    return <Navigate to={redirectTarget} replace />;
  }

  return <>{children}</>;
};

const AppRoutes: React.FC = () => (
  <Suspense fallback={<PageLoader />}>
    <Routes>
      <Route path="/" element={<Navigate to="/paket" replace />} />

      {/* Customer & Public Screens */}
      <Route path="/paket" element={<CatalogPage />} />
      <Route path="/paket/:id" element={<PackageDetailPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/lupa-password" element={<ForgotPasswordPage />} />

      <Route
        path="/pesan"
        element={
          <RequireAuth>
            <OrderFormPage />
          </RequireAuth>
        }
      />
      <Route
        path="/cek-pesanan"
        element={
          <RequireAuth>
            <CheckOrderPage />
          </RequireAuth>
        }
      />
      <Route
        path="/pesanan/:kode/ringkasan"
        element={
          <RequireAuth>
            <OrderSummaryPage />
          </RequireAuth>
        }
      />
      <Route
        path="/pesanan/:kode/bayar"
        element={
          <RequireAuth>
            <PaymentUploadPage />
          </RequireAuth>
        }
      />
      <Route
        path="/pesanan/:kode"
        element={
          <RequireAuth>
            <OrderStatusPage />
          </RequireAuth>
        }
      />

      {/* Admin & Owner Screens */}
      <Route
        path="/admin"
        element={
          <RequireAuth allowedRoles={['Admin', 'Owner']}>
            <AdminDashboardPage />
          </RequireAuth>
        }
      />
      <Route
        path="/admin/pesanan"
        element={
          <RequireAuth allowedRoles={['Admin', 'Owner']}>
            <AdminOrdersPage />
          </RequireAuth>
        }
      />
      <Route
        path="/admin/pembayaran"
        element={
          <RequireAuth allowedRoles={['Admin', 'Owner']}>
            <AdminPaymentsPage />
          </RequireAuth>
        }
      />
      <Route
        path="/admin/produk"
        element={
          <RequireAuth allowedRoles={['Owner']}>
            <AdminProductsPage />
          </RequireAuth>
        }
      />
      <Route
        path="/admin/kebutuhan"
        element={
          <RequireAuth allowedRoles={['Admin', 'Owner']}>
            <AdminNeedsPage />
          </RequireAuth>
        }
      />
      <Route
        path="/admin/stok"
        element={
          <RequireAuth allowedRoles={['Admin', 'Owner']}>
            <AdminStockPage />
          </RequireAuth>
        }
      />
      <Route
        path="/admin/pengaturan"
        element={
          <RequireAuth allowedRoles={['Admin', 'Owner']}>
            <AdminSettingsPage />
          </RequireAuth>
        }
      />
      <Route
        path="/admin/customer"
        element={
          <RequireAuth allowedRoles={['Admin', 'Owner']}>
            <AdminCustomersPage />
          </RequireAuth>
        }
      />
      <Route
        path="/admin/laporan"
        element={
          <RequireAuth allowedRoles={['Owner']}>
            <AdminReportsPage />
          </RequireAuth>
        }
      />
      <Route
        path="/admin/audit-log"
        element={
          <RequireAuth allowedRoles={['Owner']}>
            <AdminAuditLogPage />
          </RequireAuth>
        }
      />
      <Route
        path="/admin/supplier"
        element={
          <RequireAuth allowedRoles={['Owner']}>
            <AdminSuppliersPage />
          </RequireAuth>
        }
      />
      <Route
        path="/admin/pembelian-supplier"
        element={
          <RequireAuth allowedRoles={['Admin', 'Owner']}>
            <AdminRestockPage />
          </RequireAuth>
        }
      />
      <Route
        path="/admin/pegawai"
        element={
          <RequireAuth allowedRoles={['Admin', 'Owner']}>
            <AdminEmployeesPage />
          </RequireAuth>
        }
      />

      <Route path="*" element={<Navigate to="/paket" replace />} />
    </Routes>
  </Suspense>
);

export function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <SmoothScrollProvider>
          <AppRoutes />
          <ToastContainer />
        </SmoothScrollProvider>
      </BrowserRouter>
    </AppProvider>
  );
}

export default App;
