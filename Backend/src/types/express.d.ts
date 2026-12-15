import 'express';
import type { SessionRecord } from '../services/session.service';

export type Role = 'Customer' | 'Admin' | 'Owner' | 'Pegawai';

export interface AuthUser {
  id: number;
  role: Role;
  email: string;
  idCabang: number | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      session?: SessionRecord | null;
    }
  }
}
