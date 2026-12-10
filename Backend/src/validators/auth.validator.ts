import { z } from 'zod';
import { validateBody } from '../middlewares/validate';

const gmailSchema = z
  .string()
  .trim()
  .email('Masukkan alamat Gmail yang valid')
  .max(150)
  .refine((val) => val.toLowerCase().endsWith('@gmail.com'), {
    message: 'Gunakan alamat Gmail aktif (@gmail.com)',
  });

const phoneSchema = z
  .string()
  .trim()
  .regex(
    /^(?:08\d{8,13}|\+62[1-9]\d{7,12})$/,
    'Masukkan nomor telepon yang valid (10–15 digit, diawali 08 atau +62)'
  );

export const requestRegisterOtpSchema = z.object({
  email: gmailSchema,
}).strict();

export const registerSchema = z.object({
  nama_lengkap: z.string().trim().min(2).max(100),
  email: gmailSchema,
  no_kontak: phoneSchema,
  password: z.string().min(8),
  konfirmasi_password: z.string().min(8),
  otp_code: z.string().trim().regex(/^\d{6}$/, 'Kode OTP harus terdiri dari 6 digit angka'),
  asal: z.enum(['PESAN', 'KATALOG']).optional().default('KATALOG'),
}).strict();

export const loginSchema = z.object({
  kredensial: z.string().trim().email('Masukkan alamat email yang valid').max(150).optional(),
  email: z.string().trim().email('Masukkan alamat email yang valid').max(150).optional(),
  password: z.string().min(8),
}).strict().refine((value) => Boolean(value.kredensial || value.email), {
  path: ['kredensial'],
  message: 'Email wajib diisi',
});

export const requestRegisterOtp = validateBody(requestRegisterOtpSchema);
export const register = validateBody(registerSchema);
export const login = validateBody(loginSchema);

export const requestForgotPasswordOtpSchema = z.object({
  email: gmailSchema,
}).strict();

export const resetForgotPasswordSchema = z.object({
  email: gmailSchema,
  otp_code: z.string().trim().regex(/^\d{6}$/, 'Kode OTP harus terdiri dari 6 digit angka'),
  password: z.string().min(8, 'Kata sandi baru minimal 8 karakter'),
  konfirmasi_password: z.string().min(8, 'Konfirmasi kata sandi minimal 8 karakter'),
}).strict();

export const requestForgotPasswordOtp = validateBody(requestForgotPasswordOtpSchema);
export const resetForgotPassword = validateBody(resetForgotPasswordSchema);
