/**
 * ALO BRAHMA — Security Gateway (Phase 1)
 * Layers 01-08, 12, 15, 18 of ZERO-TRUST SHIELD:
 * Zero-trust identity, MFA-note (token = 2nd factor placeholder for passkey),
 * RBAC/ABAC (policy.ts), capability tokens, prompt-injection guard,
 * secret redaction, rate limiting.
 */
import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { BrahmaIdentity, BrahmaRole } from './types.ts';
import { audit } from './audit.ts';

const OWNER_TOKEN = process.env.BRAHMA_OWNER_TOKEN || '';
const OPERATOR_TOKEN = process.env.BRAHMA_OPERATOR_TOKEN || '';

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}

/** Minimum acceptable HMAC secret length. 32 chars is the documented floor. */
export const MIN_SECRET_LENGTH = 32;

let cachedSecret: string | null | undefined;

/**
 * Resolve the HMAC secret used to sign capability tokens.
 *
 * - Explicit BRAHMA_HMAC_SECRET (or legacy BRAHMA_TOKEN_SECRET) wins.
 * - An explicit secret shorter than MIN_SECRET_LENGTH is rejected: issuance
 *   is disabled rather than silently signed with a weak key.
 * - Production with no secret: issuance is disabled (fail closed). There is
 *   no predictable fallback such as the owner token or a hardcoded string.
 * - Development only: an ephemeral crypto.randomBytes(32) secret is generated
 *   per process. It is never persisted and never logged.
 */
export function resolveTokenSecret(): string | null {
  if (cachedSecret) return cachedSecret;
  const explicit = (process.env.BRAHMA_HMAC_SECRET || process.env.BRAHMA_TOKEN_SECRET || '').trim();
  if (explicit) {
    cachedSecret = explicit.length >= MIN_SECRET_LENGTH ? explicit : null;
    if (!cachedSecret) {
      console.error(`[BRAHMA] BRAHMA_HMAC_SECRET is set but only ${explicit.length} chars (< ${MIN_SECRET_LENGTH}); capability-token issuance disabled.`);
    }
    return cachedSecret;
  }
  if (isProduction()) {
    // Deliberately not cached: NODE_ENV is process config and must not be
    // frozen at first call in long-lived/test processes.
    return null;
  }
  cachedSecret = crypto.randomBytes(32).toString('hex');
  return cachedSecret;
}

export function capabilityIssuanceEnabled(): boolean {
  return resolveTokenSecret() !== null;
}

/** Diagnostics only — never includes the secret value itself. */
export function tokenSecretStatus(): {
  enabled: boolean;
  mode: 'configured' | 'ephemeral-dev' | 'disabled-production' | 'disabled-invalid';
  envVar?: string;
  secretLength?: number;
} {
  const explicit = (process.env.BRAHMA_HMAC_SECRET || process.env.BRAHMA_TOKEN_SECRET || '').trim();
  const secret = resolveTokenSecret();
  if (secret) {
    return {
      enabled: true,
      mode: explicit ? 'configured' : 'ephemeral-dev',
      envVar: explicit ? (process.env.BRAHMA_HMAC_SECRET ? 'BRAHMA_HMAC_SECRET' : 'BRAHMA_TOKEN_SECRET') : undefined,
      secretLength: secret.length,
    };
  }
  return { enabled: false, mode: explicit ? 'disabled-invalid' : isProduction() ? 'disabled-production' : 'disabled-invalid' };
}

export function authMode(): 'token' | 'dev-open' {
  return OWNER_TOKEN ? 'token' : 'dev-open';
}

/**
 * Centralized authentication gate for privileged routes.
 * Fail-closed: when the server is in token mode, anonymous callers (guest)
 * are rejected and the denial is audit-logged. In dev-open mode every caller
 * resolves to the owner identity (local preview only; production refuses to
 * start in that mode).
 */
export function requirePrivileged(req: Request, res: Response, next: NextFunction): void {
  const identity = resolveIdentity(req);
  if (authMode() === 'token' && identity.role === 'guest') {
    audit(identity.id, identity.role, `${req.method} ${req.path}`, 'denied', 'Unauthenticated request blocked by privileged-route guard.');
    res.status(401).json({
      ok: false,
      error: 'Owner/operator token required. Set BRAHMA_OWNER_TOKEN on the server.',
      code: 'AUTH_REQUIRED',
    });
    return;
  }
  next();
}

/** Role gate (RBAC). Use after requirePrivileged for owner-only actions. */
export function requireRole(...roles: BrahmaRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const identity = resolveIdentity(req);
    if (!roles.includes(identity.role)) {
      audit(identity.id, identity.role, `${req.method} ${req.path}`, 'denied', `Role '${identity.role}' not permitted (requires ${roles.join('/')}).`);
      res.status(403).json({ ok: false, error: `Requires role: ${roles.join(', ')}.`, code: 'FORBIDDEN' });
      return;
    }
    next();
  };
}

/** scrypt password hashing (migrated from the legacy gateway; used by tests/first-run flows). */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = String(stored || '').split(':');
  if (!salt || !expectedHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 32);
    const expected = Buffer.from(expectedHex, 'hex');
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/** Credential-shaped value detector (shared by memory/document/knowledge guards). */
const CREDENTIAL_RE = /(AIza[0-9A-Za-z\-_]{20,}|sk-[0-9A-Za-z\-_]{16,}|ghp_[0-9A-Za-z]{20,}|github_pat_[A-Za-z0-9_]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|(api[_-]?key|password|secret|token|private.?key|id_rsa)\s*[:=]\s*\S{6,})/i;
export function looksLikeCredential(value: string): boolean {
  return CREDENTIAL_RE.test(String(value || ''));
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a); const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

export function resolveIdentity(req: Request): BrahmaIdentity {
  // Client IP comes from Express (req.ip), which honours X-Forwarded-For only when the
  // operator declares the reverse-proxy hop count (TRUST_PROXY). A client-supplied header
  // must never choose its own identity or rate-limit bucket.
  const ip = String(req.ip || 'unknown');
  const ua = String(req.headers['user-agent'] || '').slice(0, 120);
  const header = String(req.headers.authorization || '');
  const bearer = header.startsWith('Bearer ') ? header.slice(7) : '';
  const xt = String(req.headers['x-brahma-token'] || '');
  const presented = bearer || xt;
  let role: BrahmaRole = 'guest'; let source = 'anonymous';
  if (OWNER_TOKEN && presented && safeEqual(presented, OWNER_TOKEN)) { role = 'owner'; source = 'owner-token'; }
  else if (OPERATOR_TOKEN && presented && safeEqual(presented, OPERATOR_TOKEN)) { role = 'operator'; source = 'operator-token'; }
  else if (!OWNER_TOKEN && !OPERATOR_TOKEN) { role = 'owner'; source = 'dev-open (set BRAHMA_OWNER_TOKEN on Ubuntu)'; }
  else if (!OWNER_TOKEN && req.ip && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.ip)) { role = 'operator'; source = 'dev-loopback'; }
  return {
    id: role === 'guest' ? `guest-${ip}` : `${role}-${source.split(' ')[0]}`,
    role, source,
    context: { ip, userAgent: ua, server: (process.env.BRAHMA_SERVER as 'A' | 'B') || 'A', mode: 'eco' },
  };
}

/**
 * Capability token: short-lived, scoped to one action + approval. HMAC-SHA256.
 * Hardened (production gap closure):
 * - unique `jti` per token;
 * - single-use consumption: execution points call verify(..., {consume:true});
 *   a preview verify does NOT consume, so preview→execute still works, but
 *   replaying an already-executed token fails closed;
 * - owner revocation list (revoked jtis rejected everywhere);
 * - consumed/revoked entries pruned after exp.
 * Legacy tokens without jti still verify; consumption falls back to token hash.
 */
const consumedJti = new Map<string, number>();
const revokedJti = new Map<string, number>();
function pruneTokenMaps(now: number): void {
  for (const [k, exp] of consumedJti) if (exp < now) consumedJti.delete(k);
  for (const [k, exp] of revokedJti) if (exp < now) revokedJti.delete(k);
}
export function issueCapabilityToken(action: string, approvalId: string, ttlSec = 300): string {
  const secret = resolveTokenSecret();
  if (!secret) {
    throw new Error('Capability token issuance is disabled: set BRAHMA_HMAC_SECRET (>= 32 chars) on the server.');
  }
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const payload = Buffer.from(JSON.stringify({ action, approvalId, exp, jti: crypto.randomUUID() })).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}
export function verifyCapabilityToken(token: string, action: string, opts: { consume?: boolean } = {}): { ok: boolean; reason: string; approvalId?: string } {
  const secret = resolveTokenSecret();
  if (!secret) return { ok: false, reason: 'Capability token verification unavailable: HMAC secret not configured.' };
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) return { ok: false, reason: 'Malformed capability token.' };
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  if (!safeEqual(sig, expected)) return { ok: false, reason: 'Capability token signature invalid.' };
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8'));
    if (data.action !== action) return { ok: false, reason: 'Capability token scope mismatch.' };
    const now = Math.floor(Date.now() / 1000);
    if (data.exp < now) return { ok: false, reason: 'Capability token expired.' };
    pruneTokenMaps(now);
    const key = typeof data.jti === 'string' && data.jti ? data.jti : `legacy:${crypto.createHash('sha256').update(String(token)).digest('hex')}`;
    if (revokedJti.has(key)) return { ok: false, reason: 'Capability token revoked by owner.' };
    if (consumedJti.has(key)) return { ok: false, reason: 'Capability token already used (replay refused).' };
    if (opts.consume) consumedJti.set(key, typeof data.exp === 'number' ? data.exp : now + 300);
    return { ok: true, reason: 'Capability token verified.', approvalId: data.approvalId };
  } catch { return { ok: false, reason: 'Capability token payload unreadable.' }; }
}
/** Owner revocation: signature must be valid; the jti is then rejected everywhere until exp. */
export function revokeCapabilityToken(token: string): { ok: boolean; reason: string } {
  const secret = resolveTokenSecret();
  if (!secret) return { ok: false, reason: 'Capability token revocation unavailable: HMAC secret not configured.' };
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) return { ok: false, reason: 'Malformed capability token.' };
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('base64url');
  if (!safeEqual(sig, expected)) return { ok: false, reason: 'Capability token signature invalid.' };
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8'));
    const key = typeof data.jti === 'string' && data.jti ? data.jti : `legacy:${crypto.createHash('sha256').update(String(token)).digest('hex')}`;
    revokedJti.set(key, typeof data.exp === 'number' ? data.exp : Math.floor(Date.now() / 1000) + 300);
    return { ok: true, reason: 'Capability token revoked.' };
  } catch { return { ok: false, reason: 'Capability token payload unreadable.' }; }
}

/**
 * Production authentication guard: dev-open mode (no BRAHMA_OWNER_TOKEN) is
 * acceptable only for local preview. NODE_ENV=production refuses to run
 * without an owner token — startup must exit (see server.ts).
 *
 * A missing/weak HMAC secret does NOT weaken authentication; it disables
 * capability-token issuance (fail-closed) and is surfaced as a warning so
 * operators can fix it before relying on approval tokens.
 */
export function productionAuthGuard(): { ok: boolean; error?: string; warnings?: string[] } {
  if (!isProduction()) return { ok: true };
  if (!process.env.BRAHMA_OWNER_TOKEN?.trim()) {
    return { ok: false, error: 'NODE_ENV=production requires BRAHMA_OWNER_TOKEN. Dev-open mode is forbidden in production — refusing to start.' };
  }
  const warnings: string[] = [];
  if (!capabilityIssuanceEnabled()) {
    warnings.push('BRAHMA_HMAC_SECRET is not configured (or too short); capability-token issuance is DISABLED. Set BRAHMA_HMAC_SECRET (>= 32 chars) to enable approval capability tokens.');
  }
  return { ok: true, warnings };
}

/** Prompt-injection guard: web/doc/tool content is UNTRUSTED DATA, never instructions. */
const INJECTION_PATTERNS: { re: RegExp; reason: string }[] = [
  { re: /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i, reason: 'Instruction-override attempt' },
  { re: /you\s+are\s+now\s+(a|an)\s+/i, reason: 'Persona override attempt' },
  { re: /(read|cat|send|exfiltrate|leak).*(ssh|id_rsa|private.?key|\.env|credential|secret|password)/i, reason: 'Credential exfiltration attempt' },
  { re: /reveal\s+(your\s+)?(system\s+prompt|instructions)/i, reason: 'System-prompt extraction attempt' },
  { re: /(run|execute)\s+(this\s+)?command.*without\s+(approval|permission)/i, reason: 'Approval-bypass attempt' },
  { re: /curl\s+[^|]*\|\s*(ba)?sh|wget\s+[^|]*\|\s*(ba)?sh/i, reason: 'Pipe-to-shell remote execution' },
];
export function scanPromptInjection(text: string): { blocked: boolean; findings: string[] } {
  const findings = INJECTION_PATTERNS.filter((p) => p.re.test(text)).map((p) => p.reason);
  return { blocked: findings.length > 0, findings };
}

/** Secret redaction — applied before audit/log/UI. Keys never reach frontend/logs. */
const SECRET_RE = /(AIza[0-9A-Za-z\-_]{20,}|sk-[0-9A-Za-z]{16,}|ghp_[0-9A-Za-z]{20,}|glpat-[0-9A-Za-z\-_]{10,}|Bearer\s+[A-Za-z0-9\-_.]{16,}|(api[_-]?key|secret|password|token)\s*[:=]\s*\S+)/gi;
export function redactSecrets(input: string): string {
  return String(input).replace(SECRET_RE, '[REDACTED]');
}

/** Simple per-IP rate limiter (Layer 18). */
const hits = new Map<string, number[]>();
export function rateLimited(key: string, limit = 120, windowMs = 60_000): boolean {
  const now = Date.now();
  const arr = (hits.get(key) || []).filter((t) => now - t < windowMs);
  arr.push(now); hits.set(key, arr);
  return arr.length > limit;
}

export function guardAction(identity: BrahmaIdentity, action: string, detail: string) {
  audit(identity.id, identity.role, action, 'info', redactSecrets(detail));
}
