import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '../config/env';
import { AppError } from '../utils/errors';

export type OtpEmailPurpose = 'REGISTER' | 'RESET_PASSWORD';

let transporter: Transporter | null = null;

function getTransporter(): Transporter {
  if (!env.smtp.user || !env.smtp.pass) {
    throw new AppError(
      'ERR-SYS-01',
      503,
      'Layanan pengiriman email OTP (SMTP) belum dikonfigurasi di backend.'
    );
  }
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.smtp.host,
      port: env.smtp.port,
      secure: env.smtp.secure,
      auth: {
        user: env.smtp.user,
        pass: env.smtp.pass,
      },
    });
  }
  return transporter;
}

export async function sendOtpEmail(
  toEmail: string,
  otpCode: string,
  purpose: OtpEmailPurpose,
  expiryMinutes: number
): Promise<void> {
  const mailer = getTransporter();
  const fromAddress = env.smtp.from || `Efdi Kitchen <${env.smtp.user}>`;
  const isRegister = purpose === 'REGISTER';
  const subject = isRegister
    ? `Kode Verifikasi Pendaftaran Efdi Kitchen: ${otpCode}`
    : `Kode Reset Kata Sandi Efdi Kitchen: ${otpCode}`;
  const headline = isRegister
    ? 'Verifikasi Alamat Gmail Anda'
    : 'Permintaan Reset Kata Sandi';
  const intro = isRegister
    ? 'Gunakan kode OTP berikut untuk menyelesaikan pendaftaran akun pelanggan di Efdi Kitchen:'
    : 'Gunakan kode OTP berikut untuk mengatur ulang kata sandi akun Efdi Kitchen Anda:';

  const html = `
    <div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;background:#FBF9F5;color:#1D2820;border:1px solid #DFDBD0;border-radius:16px;">
      <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.1em;text-transform:uppercase;color:#205236;">
        EFDI KITCHEN
      </p>
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#1D2820;">${headline}</h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#525E54;">${intro}</p>
      <div style="margin:0 0 20px;padding:18px;background:#FFFFFF;border:1px solid #C6D9C3;border-radius:12px;text-align:center;">
        <span style="font-family:'JetBrains Mono',Consolas,monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:#205236;">
          ${otpCode}
        </span>
      </div>
      <p style="margin:0 0 8px;font-size:13px;color:#525E54;">
        Kode ini berlaku selama <strong>${expiryMinutes} menit</strong> dan hanya dapat digunakan satu kali.
      </p>
      <p style="margin:0;font-size:12px;color:#788279;">
        Jangan bagikan kode ini kepada siapa pun. Abaikan email ini jika Anda tidak merasa melakukan permintaan ini.
      </p>
    </div>
  `;

  const text = `${headline}\n\n${intro}\n\nKode OTP: ${otpCode}\n\nKode berlaku selama ${expiryMinutes} menit. Jangan bagikan kode ini kepada siapa pun.`;

  try {
    await mailer.sendMail({
      from: fromAddress,
      to: toEmail,
      subject,
      text,
      html,
    });
  } catch (error) {
    console.error('[SMTP] Gagal mengirim email OTP:', error);
    throw new AppError(
      'ERR-SYS-01',
      503,
      'Gagal mengirim kode OTP ke Gmail. Periksa konfigurasi SMTP backend atau coba beberapa saat lagi.'
    );
  }
}
