/**
 * Terminal JSON error handler for `/api/*`. Unexpected exceptions are logged
 * server-side (secrets redacted) and answered with a generic JSON body. Stack
 * traces and raw error text are never sent to clients.
 */
import type { NextFunction, Request, Response } from 'express';
import { redactSecrets } from './brahma/securityGateway.ts';

export function apiErrorHandler(err: unknown, req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    next(err);
    return;
  }
  const declared = (err as { status?: unknown })?.status;
  const status = typeof declared === 'number' && declared >= 400 && declared < 600 ? declared : 500;
  const message = err instanceof Error ? err.message : String(err);
  console.error(`[ALO AI Server] ${req.method} ${req.path} failed (${status}): ${redactSecrets(message).slice(0, 300)}`);
  if (status < 500) {
    res.status(status).json({ ok: false, error: 'Bad request.', code: 'BAD_REQUEST' });
    return;
  }
  res.status(500).json({ ok: false, error: 'Internal server error.', code: 'INTERNAL_ERROR' });
}
