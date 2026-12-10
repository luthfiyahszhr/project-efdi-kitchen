import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  RefreshCw,
} from 'lucide-react';
import { CustomerLayout } from '../../components/layout/CustomerLayout';
import { BackButton, Button, Input } from '../../components/ui/FormControls';
import { useApp } from '../../context/AppContext';

type ResetStep = 'email' | 'reset';

export const ForgotPasswordPage: React.FC = () => {
  const { requestForgotPasswordOtp, resetForgotPassword, pushToast } = useApp();
  const navigate = useNavigate();

  const [step, setStep] = useState<ResetStep>('email');
  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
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

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError('');
    const trimmed = email.trim().toLowerCase();

    if (!/^[^\s@]+@gmail\.com$/i.test(trimmed) || trimmed.length > 150) {
      setErrors({ email: 'Masukkan alamat Gmail terdaftar (@gmail.com).' });
      return;
    }
    setErrors({});

    setIsSendingOtp(true);
    try {
      const res = await requestForgotPasswordOtp(trimmed);
      if (!res.ok) {
        setServerError(res.error || 'Gagal mengirim kode OTP.');
        return;
      }

      setOtpCode('');
      setCooldown(res.cooldownSeconds ?? 60);
      setStep('reset');
      pushToast({
        type: 'info',
        title: 'Kode OTP Terkirim',
        message: `Cek kotak masuk atau spam pada ${trimmed}.`,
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
      const trimmed = email.trim().toLowerCase();
      const res = await requestForgotPasswordOtp(trimmed);
      if (!res.ok) {
        setServerError(res.error || 'Gagal mengirim ulang kode OTP.');
        return;
      }
      setOtpCode('');
      setCooldown(res.cooldownSeconds ?? 60);
      pushToast({
        type: 'info',
        title: 'Kode OTP Baru Terkirim',
        message: `Kode verifikasi baru dikirim ke ${trimmed}.`,
      });
    } finally {
      setIsSendingOtp(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError('');
    const nextErrors: Record<string, string> = {};

    const cleanOtp = otpCode.trim();
    if (!/^\d{6}$/.test(cleanOtp)) {
      nextErrors.otpCode = 'Masukkan 6 digit angka kode OTP dari Gmail Anda.';
    }
    if (password.length < 8) {
      nextErrors.password = 'Kata sandi baru minimal 8 karakter.';
    }
    if (confirmPassword !== password) {
      nextErrors.confirmPassword = 'Konfirmasi kata sandi tidak sama.';
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      const res = await resetForgotPassword({
        email,
        otpCode: cleanOtp,
        password,
      });
      if (!res.ok) {
        setServerError(res.error || 'Gagal mengatur ulang kata sandi.');
        return;
      }

      pushToast({
        type: 'success',
        title: 'Kata Sandi Diperbarui',
        message: 'Silakan masuk kembali menggunakan kata sandi baru Anda.',
      });
      navigate('/login', { replace: true });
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
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center rounded-full border border-[#C6D9C3] bg-[#EBF3EA] px-2.5 py-0.5 text-xs font-semibold text-[#205236] tabular-nums">
                {step === 'email' ? 'Langkah 1 dari 2' : 'Langkah 2 dari 2'}
              </span>
              <span className="text-xs font-medium text-[#525E54]">
                {step === 'email' ? 'Konfirmasi Gmail' : 'OTP & Kata Sandi Baru'}
              </span>
            </div>

            <h1 className="font-brand mt-3 text-2xl font-bold text-[#1D2820] sm:text-3xl">
              {step === 'email' ? 'Lupa Kata Sandi?' : 'Buat Kata Sandi Baru'}
            </h1>
            <p className="mt-1.5 text-sm text-[#525E54]">
              {step === 'email'
                ? 'Masukkan alamat Gmail akun pelanggan Anda untuk menerima kode verifikasi OTP.'
                : 'Masukkan kode OTP 6 digit dari Gmail beserta kata sandi baru Anda.'}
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

            {step === 'email' ? (
              <form onSubmit={handleRequestOtp} className="mt-6 space-y-4" noValidate>
                <Input
                  id="forgot-email"
                  label="Alamat Gmail Terdaftar"
                  type="email"
                  maxLength={150}
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nama@gmail.com"
                  helper="Khusus akun pelanggan yang terdaftar dengan Gmail."
                  error={errors.email}
                />

                <Button
                  type="submit"
                  variant="primary"
                  loading={isSendingOtp}
                  className="w-full"
                  disabled={isSendingOtp}
                >
                  {isSendingOtp ? (
                    'Mengirim kode OTP...'
                  ) : (
                    <>
                      Kirim Kode OTP
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleResetPassword} className="mt-6 space-y-4" noValidate>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C6D9C3] bg-[#EBF3EA] p-4">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#205236]" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[#525E54]">
                        Kode OTP dikirim ke:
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
                      setStep('email');
                    }}
                    className="text-xs font-semibold text-[#205236] hover:underline cursor-pointer"
                  >
                    Ubah Email
                  </button>
                </div>

                <Input
                  id="forgot-otp"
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
                  helper="Berlaku 10 menit. Periksa folder Inbox atau Spam Gmail."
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

                <Input
                  id="forgot-password"
                  label="Kata Sandi Baru"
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
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#525E54] hover:bg-[#F4F2EC] cursor-pointer"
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
                  id="forgot-confirm"
                  label="Konfirmasi Kata Sandi Baru"
                  type={showPass ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ulangi kata sandi baru"
                  error={errors.confirmPassword}
                />

                <div className="space-y-2.5 pt-1">
                  <Button
                    type="submit"
                    variant="primary"
                    loading={isSubmitting}
                    className="w-full"
                    disabled={isSubmitting}
                  >
                    <KeyRound className="h-4 w-4" aria-hidden="true" />
                    {isSubmitting ? 'Menyimpan kata sandi...' : 'Simpan Kata Sandi Baru'}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    disabled={isSubmitting}
                    onClick={() => {
                      setServerError('');
                      setErrors({});
                      setStep('email');
                    }}
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    Kembali ke Email
                  </Button>
                </div>
              </form>
            )}

            <div className="mt-5 border-t border-[#EFECE4] pt-4 text-center text-sm text-[#525E54]">
              Ingat kata sandi Anda?{' '}
              <Link to="/login" className="font-semibold text-[#205236] hover:underline">
                Masuk di sini
              </Link>
            </div>
        </div>
      </div>
    </CustomerLayout>
  );
};
