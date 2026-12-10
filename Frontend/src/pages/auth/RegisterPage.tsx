import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Mail,
  RefreshCw,
} from 'lucide-react';
import { CustomerLayout } from '../../components/layout/CustomerLayout';
import { BackButton, Button, Input } from '../../components/ui/FormControls';
import { useApp } from '../../context/AppContext';
import { isValidIndonesianPhone } from '../../utils/format';

type RegisterStep = 'form' | 'otp';

export const RegisterPage: React.FC = () => {
  const { requestRegisterOtp, registerCustomer, orderDraft, pushToast } = useApp();
  const navigate = useNavigate();

  const [step, setStep] = useState<RegisterStep>('form');
  const [namaLengkap, setNamaLengkap] = useState('');
  const [noKontak, setNoKontak] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  const [otpCode, setOtpCode] = useState('');
  const [cooldown, setCooldown] = useState(0);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const validateStep1 = (): boolean => {
    const nextErrors: Record<string, string> = {};
    const trimmedEmail = email.trim().toLowerCase();

    if (namaLengkap.trim().length < 2 || namaLengkap.trim().length > 100) {
      nextErrors.namaLengkap = 'Nama lengkap harus 2–100 karakter.';
    }
    if (!isValidIndonesianPhone(noKontak.trim())) {
      nextErrors.noKontak = 'Masukkan nomor telepon valid (10–15 digit, diawali 08 atau +62).';
    }
    if (
      !/^[^\s@]+@gmail\.com$/i.test(trimmedEmail) ||
      trimmedEmail.length > 150
    ) {
      nextErrors.email = 'Gunakan alamat Gmail aktif (@gmail.com).';
    }
    if (password.length < 8) {
      nextErrors.password = 'Kata sandi minimal 8 karakter.';
    }
    if (confirmPassword !== password) {
      nextErrors.confirmPassword = 'Konfirmasi kata sandi tidak sama.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError('');
    if (!validateStep1()) return;

    setIsSendingOtp(true);
    try {
      const res = await requestRegisterOtp(email);
      if (!res.ok) {
        setServerError(res.error || 'Gagal mengirim kode OTP ke Gmail.');
        return;
      }

      setOtpCode('');
      setCooldown(res.cooldownSeconds ?? 60);
      setStep('otp');
      pushToast({
        type: 'info',
        title: 'Kode OTP Terkirim',
        message: `Cek kotak masuk atau spam pada ${email.trim().toLowerCase()}.`,
      });
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleResendOtp = async () => {
    if (cooldown > 0 || isSendingOtp) return;
    setServerError('');
    setIsSendingOtp(true);
    try {
      const res = await requestRegisterOtp(email);
      if (!res.ok) {
        setServerError(res.error || 'Gagal mengirim ulang kode OTP.');
        return;
      }
      setOtpCode('');
      setCooldown(res.cooldownSeconds ?? 60);
      pushToast({
        type: 'info',
        title: 'Kode OTP Baru Terkirim',
        message: `Kode verifikasi baru telah dikirim ke ${email.trim().toLowerCase()}.`,
      });
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleVerifyAndRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError('');

    const cleanOtp = otpCode.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      setErrors({ otpCode: 'Masukkan 6 digit angka kode OTP dari Gmail Anda.' });
      return;
    }
    setErrors({});

    setIsSubmitting(true);
    try {
      const res = await registerCustomer({
        namaLengkap,
        email,
        noKontak,
        password,
        otpCode: cleanOtp,
      });
      if (!res.ok) {
        setServerError(res.error || 'Verifikasi OTP atau pendaftaran gagal.');
        return;
      }

      pushToast({
        type: 'success',
        title: 'Pendaftaran Berhasil',
        message: `Selamat datang, ${namaLengkap.trim()}.`,
      });

      if (orderDraft?.returnToAfterAuth) {
        navigate(orderDraft.returnToAfterAuth, { replace: true });
      } else {
        navigate('/paket', { replace: true });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const formattedCooldown = `00:${String(cooldown).padStart(2, '0')}`;

  return (
    <CustomerLayout>
      <div className="animate-fade-up mx-auto max-w-xl px-4 py-8 sm:px-6 lg:py-12">
        <div className="mb-5">
          <BackButton fallbackTo="/login" />
        </div>
        <div className="card-editorial rounded-2xl p-6 sm:p-8">
          {/* Step indicator */}
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center rounded-full border border-[#C6D9C3] bg-[#EBF3EA] px-2.5 py-0.5 text-xs font-semibold text-[#205236] tabular-nums">
              {step === 'form' ? 'Langkah 1 dari 2' : 'Langkah 2 dari 2'}
            </span>
            <span className="text-xs font-medium text-[#525E54]">
              {step === 'form' ? 'Data Akun' : 'Verifikasi Gmail'}
            </span>
          </div>

          <h1 className="font-brand mt-3 text-2xl font-bold text-[#1D2820] sm:text-3xl">
            {step === 'form' ? 'Daftar Akun Pelanggan' : 'Masukkan Kode Verifikasi'}
          </h1>
          <p className="mt-1.5 text-sm text-[#525E54]">
            {step === 'form'
              ? 'Buat akun untuk memesan katering dan memantau proses pesanan Anda.'
              : 'Kami telah mengirim kode OTP 6 digit untuk memverifikasi kepemilikan Gmail Anda.'}
          </p>

          {serverError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#FECDCA] bg-[#FEF3F2] p-3.5 text-sm text-[#B42318]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{serverError}</span>
            </div>
          )}

          {step === 'form' ? (
            <form onSubmit={handleRequestOtp} className="mt-6 space-y-4" noValidate>
              <Input
                id="reg-nama"
                label="Nama Lengkap"
                required
                maxLength={100}
                value={namaLengkap}
                onChange={(e) => setNamaLengkap(e.target.value)}
                placeholder="Contoh: Nadia Pratama"
                error={errors.namaLengkap}
              />

              <Input
                id="reg-telepon"
                label="Nomor Telepon (WhatsApp/HP)"
                type="tel"
                maxLength={20}
                required
                value={noKontak}
                onChange={(e) => setNoKontak(e.target.value)}
                placeholder="Contoh: 081234567890 atau +62812..."
                helper="10–15 digit, diawali 08 atau +62. Digunakan otomatis saat pemesanan."
                error={errors.noKontak}
              />

              <Input
                id="reg-email"
                label="Alamat Gmail"
                type="email"
                maxLength={150}
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nama@gmail.com"
                helper="Wajib menggunakan akun Gmail aktif (@gmail.com) untuk menerima kode OTP."
                error={errors.email}
              />

              <Input
                id="reg-password"
                label="Kata Sandi"
                type={showPass ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
                error={errors.password}
                rightAdornment={
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    aria-label={showPass ? 'Sembunyikan sandi' : 'Tampilkan sandi'}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#525E54] hover:bg-[#F5F7F4] cursor-pointer"
                  >
                    {showPass ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                }
              />

              <Input
                id="reg-confirm"
                label="Konfirmasi Kata Sandi"
                type={showPass ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ulangi kata sandi"
                error={errors.confirmPassword}
              />

              <Button
                type="submit"
                variant="primary"
                loading={isSendingOtp}
                className="w-full"
                disabled={isSendingOtp}
              >
                {isSendingOtp ? (
                  'Mengirim kode ke Gmail...'
                ) : (
                  <>
                    Kirim Kode Verifikasi
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                )}
              </Button>
            </form>
          ) : (
            <form onSubmit={handleVerifyAndRegister} className="mt-6 space-y-5" noValidate>
              {/* Destination Gmail summary */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C6D9C3] bg-[#EBF3EA] p-4">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#205236]" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#525E54]">
                      Kode 6 digit dikirim ke:
                    </p>
                    <p className="truncate text-sm font-bold text-[#1D2820]">
                      {email.trim().toLowerCase()}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setServerError('');
                    setErrors({});
                    setStep('form');
                  }}
                  className="text-xs font-semibold text-[#205236] hover:underline cursor-pointer"
                >
                  Ubah Data
                </button>
              </div>

              <Input
                id="reg-otp"
                label="Kode OTP (6 digit)"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={otpCode}
                onChange={(e) => {
                  const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 6);
                  setOtpCode(digitsOnly);
                }}
                placeholder="000000"
                helper="Berlaku selama 10 menit. Periksa folder Inbox atau Spam Gmail Anda."
                className="text-center font-mono text-xl font-bold tracking-[0.45em] tabular-nums"
                error={errors.otpCode}
              />

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#525E54]">
                <span>Tidak menerima kode?</span>
                {cooldown > 0 ? (
                  <span className="font-semibold text-[#525E54] tabular-nums">
                    Kirim ulang dalam {formattedCooldown}
                  </span>
                ) : (
                  <button
                    type="button"
                    disabled={isSendingOtp}
                    onClick={handleResendOtp}
                    className="inline-flex items-center gap-1.5 font-semibold text-[#205236] hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${isSendingOtp ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    {isSendingOtp ? 'Mengirim ulang...' : 'Kirim Ulang Kode'}
                  </button>
                )}
              </div>

              <div className="space-y-2.5">
                <Button
                  type="submit"
                  variant="primary"
                  loading={isSubmitting}
                  className="w-full"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Memverifikasi & mendaftar...' : 'Verifikasi & Daftar'}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  disabled={isSubmitting}
                  onClick={() => {
                    setServerError('');
                    setErrors({});
                    setStep('form');
                  }}
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Kembali ke Data Akun
                </Button>
              </div>
            </form>
          )}

          <p className="mt-5 border-t border-[#EFECE4] pt-4 text-center text-sm text-[#525E54]">
            Sudah memiliki akun?{' '}
            <Link to="/login" className="font-semibold text-[#205236] hover:underline">
              Masuk di sini
            </Link>
          </p>
        </div>
      </div>
    </CustomerLayout>
  );
};
