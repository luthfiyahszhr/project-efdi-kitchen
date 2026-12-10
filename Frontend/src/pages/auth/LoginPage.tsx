import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Info,
  Lock,
} from 'lucide-react';
import { CustomerLayout } from '../../components/layout/CustomerLayout';
import { BackButton, Button, Input } from '../../components/ui/FormControls';
import { useApp } from '../../context/AppContext';

export const LoginPage: React.FC = () => {
  const {
    login,
    orderDraft,
    failedLoginAttempts,
    isAccountLocked,
  } = useApp();
  const navigate = useNavigate();
  const location = useLocation();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const fromState = (location.state as { from?: string } | null)?.from;
  const isLocked = isAccountLocked;

  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!identifier.trim() || !password) {
      setErrorMsg('Alamat email dan kata sandi wajib diisi.');
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await login(identifier, password);
      if (!res.ok || !res.user) {
        setErrorMsg(res.error || 'Alamat email atau kata sandi tidak sesuai.');
        return;
      }

      if (res.user.role === 'Admin' || res.user.role === 'Owner') {
        navigate('/admin', { replace: true });
        return;
      }

      if (orderDraft?.returnToAfterAuth) {
        navigate(orderDraft.returnToAfterAuth, { replace: true });
        return;
      }

      if (fromState && fromState !== '/login' && fromState !== '/register') {
        navigate(fromState, { replace: true });
        return;
      }

      navigate('/paket', { replace: true });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <CustomerLayout>
      <div className="animate-fade-up mx-auto max-w-xl px-4 py-8 sm:px-6 lg:py-12">
        <div className="mb-5">
          <BackButton fallbackTo="/paket" />
        </div>
        <div className="card-editorial rounded-2xl p-6 sm:p-8">
            <h1 className="font-brand text-2xl font-bold text-[#1D2820] sm:text-3xl">
              Masuk ke Akun
            </h1>
            <p className="mt-1.5 text-sm text-[#525E54]">
              Masuk untuk membuat pesanan katering, mengunggah bukti pembayaran,
              atau mengelola operasional dapur.
            </p>

            {orderDraft && (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#C6D9C3] bg-[#EBF3EA] p-3.5 text-xs text-[#205236]">
                <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Silakan masuk terlebih dahulu. Pilihan paket Anda akan tetap
                  tersimpan dan langsung dilanjutkan ke formulir pemesanan.
                </span>
              </div>
            )}

            {!orderDraft && fromState === '/cek-pesanan' && (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#C6D9C3] bg-[#EBF3EA] p-3.5 text-xs text-[#205236]">
                <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  Masuk terlebih dahulu untuk melihat daftar pesanan dan melacak
                  status pembayaran maupun produksi Anda.
                </span>
              </div>
            )}

            {isLocked && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#FECDCA] bg-[#FEF3F2] p-4 text-sm text-[#B42318]"
              >
                <Lock className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-bold">Akun Terkunci Sementara (15 Menit)</p>
                  <p className="mt-0.5 text-xs">
                    Terdapat 5 kegagalan masuk berturut-turut. Demi keamanan,
                    percobaan masuk ditahan selama 15 menit.
                  </p>
                </div>
              </div>
            )}

            {errorMsg && !isLocked && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#FECDCA] bg-[#FEF3F2] p-3.5 text-sm text-[#B42318]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-medium">{errorMsg}</p>
                  {failedLoginAttempts > 0 && failedLoginAttempts < 5 && (
                    <p className="mt-0.5 text-xs">
                      Percobaan gagal: {failedLoginAttempts} dari 5 sebelum akun
                      dikunci 15 menit.
                    </p>
                  )}
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
              <Input
                id="login-identifier"
                label="Alamat Email"
                type="email"
                maxLength={150}
                required
                autoComplete="email"
                placeholder="nama@email.com"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
              />

              <Input
                id="login-password"
                label="Kata Sandi"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                placeholder="Masukkan kata sandi"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                rightAdornment={
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={
                      showPassword
                        ? 'Sembunyikan kata sandi'
                        : 'Tampilkan kata sandi'
                    }
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#525E54] hover:bg-[#F4F2EC] cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                }
              />

              <Button
                type="submit"
                variant="primary"
                loading={isSubmitting}
                className="w-full"
                disabled={isLocked || isSubmitting}
              >
                Masuk
              </Button>
            </form>

            <div className="mt-5 space-y-2 border-t border-[#EFECE4] pt-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[#1D2820]">
                  Belum punya akun pelanggan?{' '}
                  <Link
                    to="/register"
                    className="font-semibold text-[#205236] hover:underline"
                  >
                    Daftar
                  </Link>
                </p>
                <Link
                  to="/lupa-password"
                  className="font-semibold text-[#205236] hover:underline"
                >
                  Lupa kata sandi?
                </Link>
              </div>
              <p className="text-xs text-[#525E54]">
                Jika kehilangan akses ke Gmail terdaftar, silakan hubungi pengelola
                Efdi Kitchen untuk bantuan reset akun.
              </p>
            </div>

        </div>
      </div>
    </CustomerLayout>
  );
};
