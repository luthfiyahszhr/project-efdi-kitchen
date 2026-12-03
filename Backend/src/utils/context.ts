import type { Request } from 'express';
import type { TransactionContext } from '../config/database';

/** Konteks aktor + IP untuk SESSION_CONTEXT (trigger audit) dari request Express. */
export function requestContext(req: Request): TransactionContext {
  return { actorId: req.user?.id ?? null, ip: req.ip ?? null };
}
