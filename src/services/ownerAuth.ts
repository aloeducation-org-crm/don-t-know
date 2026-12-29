/**
 * Owner credential transport for the browser.
 *
 * The server is the only authority: every owner/operator route re-checks the
 * presented token (server/brahma/securityGateway.ts). This module only decides
 * what the browser presents. The token is read from localStorage (set via the
 * BRAHMA dashboard) and sent as `x-brahma-token`; it is never embedded in
 * bundled code.
 */
export const OWNER_TOKEN_STORAGE_KEY = 'brahma-owner-token';

export function getOwnerToken(): string {
  try {
    return localStorage.getItem(OWNER_TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

/** Headers for owner-gated `/api/*` calls. Extra headers are merged in. */
export function ownerHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const h: Record<string, string> = { ...extra };
  const t = getOwnerToken();
  if (t) h['x-brahma-token'] = t;
  return h;
}
