import { z } from 'zod';
import { validateBody } from '../middlewares/validate';

export const registerSchema = z.object({
  nama_lengkap: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(150),
  password: z.string().min(8),
  konfirmasi_password: z.string().min(8),
  captcha_token: z.string().min(1).max(4096),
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

export const register = validateBody(registerSchema);
export const login = validateBody(loginSchema);
