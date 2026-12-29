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
import { DurableJsonStore } from './durableState.ts';
import { stateFilePath } from './paths.ts';
import { getStore, transactStore } from './store.ts';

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
 * Capability tokens — durable lifecycle (single authority; see docs/security/).
 *
 * Token = base64url(claims) "." base64url(HMAC-SHA256(claims)). Claims:
 *   v=2, jti (unique), action (exact scope), approvalId, aud (audience),
 *   iat (ms), exp (s, <= iat + MAX_CAPABILITY_TTL_SEC), ph (payload hash or null),
 *   sub (subject or null).
 *
 * State (brahma-capability-state.json, 0600, atomic, fail-closed):
 *   - consumed: jti -> exp   (single-use / replay refusal)
 *   - revoked:  jti -> exp   (owner revocation)
 *   - epochMs: creation time of the state file. Tokens issued before the
 *     epoch are refused, so deleting the state file cannot resurrect a
 *     consumed or revoked token. Records are kept for the token lifetime plus
 *     a grace period, then pruned.
 * If the state file is unreadable, issuance and verification are refused.
 * The file is never silently reset.
 */
/** Maximum capability lifetime. Raising it requires a documented security review. */
export const MAX_CAPABILITY_TTL_SEC = 300;
export const CAPABILITY_AUDIENCE = 'alo-brahma-exec';
const CAPABILITY_GRACE_SEC = 120;

type CapabilityState = { version: 1; epochMs: number; consumed: Record<string, number>; revoked: Record<string, number> };

function isCapabilityState(v: unknown): v is CapabilityState {
  if (!v || typeof v !== 'object') return false;
  const s = v as Partial<CapabilityState>;
  const isMap = (m: unknown) => !!m && typeof m === 'object' && !Array.isArray(m) && Object.values(m as object).every((x) => typeof x === 'number');
  return s.version === 1 && typeof s.epochMs === 'number' && isMap(s.consumed) && isMap(s.revoked);
}

const capabilityStore = new DurableJsonStore<CapabilityState>({
  label: 'capability state',
  file: () => (process.env.BRAHMA_CAPABILITY_FILE || '').trim() || stateFilePath('brahma-capability-state.json'),
  create: () => ({ version: 1, epochMs: Date.now(), consumed: {}, revoked: {} }),
  validate: isCapabilityState,
});

type CapabilityClaims = {
  v: 2; jti: string; action: string; approvalId: string; aud: string; iat: number; exp: number; ph: string | null; sub: string | null;
};

function isClaims(v: unknown): v is CapabilityClaims {
  if (!v || typeof v !== 'object') return false;
  const c = v as Partial<CapabilityClaims>;
  return c.v === 2 && typeof c.jti === 'string' && c.jti.length > 0 && typeof c.action === 'string' && typeof c.approvalId === 'string'
    && c.aud === CAPABILITY_AUDIENCE && typeof c.iat === 'number' && typeof c.exp === 'number'
    && (c.ph === null || typeof c.ph === 'string') && (c.sub === null || typeof c.sub === 'string');
}

function pruneState(s: CapabilityState, nowSec: number): void {
  for (const map of [s.consumed, s.revoked]) {
    for (const [jti, exp] of Object.entries(map)) if (exp < nowSec - CAPABILITY_GRACE_SEC) delete map[jti];
  }
}

function signature(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload).digest('base64url');
}

/** Verify signature and structure only. Does not check time, scope or state. */
function parseSignedToken(token: string): { ok: true; claims: CapabilityClaims } | { ok: false; reason: string } {
  const secret = resolveTokenSecret();
  if (!secret) return { ok: false, reason: 'Capability token verification unavailable: HMAC secret not configured.' };
  const [payload, sig, extra] = String(token || '').split('.');
  if (!payload || !sig || extra !== undefined) return { ok: false, reason: 'Malformed capability token.' };
  if (!safeEqual(sig, signature(payload, secret))) return { ok: false, reason: 'Capability token signature invalid.' };
  let data: unknown;
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8'));
  } catch {
    return { ok: false, reason: 'Capability token payload unreadable.' };
  }
  if (!isClaims(data)) return { ok: false, reason: 'Capability token payload unreadable (unsupported format).' };
  return { ok: true, claims: data };
}

export interface CapabilityIssueOptions { payloadHash?: string; subject?: string }
export interface CapabilityVerifyOptions { consume?: boolean; payloadHash?: string; subject?: string }
export interface CapabilityVerdict { ok: boolean; reason: string; approvalId?: string; jti?: string; exp?: number }

/**
 * Issue a token. `ttlSec` is capped at MAX_CAPABILITY_TTL_SEC; zero or negative
 * values produce an already-expired token (used by tests).
 */
export function issueCapabilityToken(action: string, approvalId: string, ttlSec = MAX_CAPABILITY_TTL_SEC, opts: CapabilityIssueOptions = {}): string {
  const secret = resolveTokenSecret();
  if (!secret) throw new Error('Capability token issuance is disabled: set BRAHMA_HMAC_SECRET (>= 32 chars) on the server.');
  const state = capabilityStore.read();
  if (!state.ok) throw new Error(`Capability token issuance refused: ${state.error}`);
  const nowMs = Date.now();
  const ttl = Math.min(Math.floor(ttlSec), MAX_CAPABILITY_TTL_SEC);
  const claims: CapabilityClaims = {
    v: 2, jti: crypto.randomUUID(), action, approvalId, aud: CAPABILITY_AUDIENCE,
    iat: nowMs, exp: Math.floor(nowMs / 1000) + ttl, ph: opts.payloadHash ?? null, sub: opts.subject ?? null,
  };
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${payload}.${signature(payload, secret)}`;
}

/**
 * Verify a token for `action`. With `consume: true` the jti is recorded as used
 * atomically with the check (single-use). Without it the call is a read-only preview.
 */
export function verifyCapabilityToken(token: string, action: string, opts: CapabilityVerifyOptions = {}): CapabilityVerdict {
  const parsed = parseSignedToken(token);
  if (!parsed.ok) return parsed;
  const c = parsed.claims;
  const nowMs = Date.now();
  if (c.action !== action) return { ok: false, reason: 'Capability token scope mismatch.' };
  if (c.exp < Math.floor(nowMs / 1000)) return { ok: false, reason: 'Capability token expired.' };
  if (opts.subject !== undefined && c.sub !== opts.subject) return { ok: false, reason: 'Capability token subject mismatch.' };
  // Fail closed: a payload-bound token can only be used by a caller that proves the payload hash.
  const bound = c.ph !== null && c.ph !== undefined;
  if (bound && opts.payloadHash === undefined) {
    return { ok: false, reason: 'Capability token is payload-bound; the payload hash must be presented.' };
  }
  if (opts.payloadHash !== undefined && c.ph !== opts.payloadHash) {
    return { ok: false, reason: 'Capability payload mismatch: the action payload differs from the approved payload (refused).' };
  }
  const verdict = (): CapabilityVerdict => ({ ok: true, reason: 'Capability token verified.', approvalId: c.approvalId, jti: c.jti, exp: c.exp });
  if (opts.consume) {
    const r = capabilityStore.mutate((s) => {
      if (c.iat < s.epochMs) return { ok: false, reason: 'Capability token predates the current state epoch (refused).' } as CapabilityVerdict;
      pruneState(s, Math.floor(nowMs / 1000));
      if (s.revoked[c.jti] !== undefined) return { ok: false, reason: 'Capability token revoked by owner.' } as CapabilityVerdict;
      if (s.consumed[c.jti] !== undefined) return { ok: false, reason: 'Capability token already used (replay refused).' } as CapabilityVerdict;
      s.consumed[c.jti] = c.exp;
      return verdict();
    });
    if (!r.ok) return { ok: false, reason: `Capability state unavailable: ${r.error}` };
    return r.result;
  }
  const r = capabilityStore.read();
  if (!r.ok) return { ok: false, reason: `Capability state unavailable: ${r.error}` };
  if (c.iat < r.value.epochMs) return { ok: false, reason: 'Capability token predates the current state epoch (refused).' };
  if (r.value.revoked[c.jti] !== undefined) return { ok: false, reason: 'Capability token revoked by owner.' };
  if (r.value.consumed[c.jti] !== undefined) return { ok: false, reason: 'Capability token already used (replay refused).' };
  return verdict();
}

/** Owner revocation. Valid signature required; the jti is refused everywhere until expiry, across restarts. */
export function revokeCapabilityToken(token: string): { ok: boolean; reason: string } {
  const parsed = parseSignedToken(token);
  if (!parsed.ok) return { ok: false, reason: parsed.reason };
  const { jti, exp } = parsed.claims;
  const r = capabilityStore.mutate((s) => { s.revoked[jti] = exp; return true; });
  if (!r.ok) return { ok: false, reason: `Capability state unavailable: ${r.error}` };
  return { ok: true, reason: 'Capability token revoked; refused until expiry and across restarts.' };
}

export function tokenPersistenceStats() {
  const now = Math.floor(Date.now() / 1000);
  const r = capabilityStore.read();
  if (!r.ok) {
    return { persisted: false, consumedCount: 0, revokedCount: 0, error: r.error };
  }
  const hasExpired = Object.values(r.value.consumed).some((exp) => exp < now - CAPABILITY_GRACE_SEC)
    || Object.values(r.value.revoked).some((exp) => exp < now - CAPABILITY_GRACE_SEC);
  if (hasExpired) {
    const pruned = capabilityStore.mutate((s) => {
      pruneState(s, now);
      return { consumedCount: Object.keys(s.consumed).length, revokedCount: Object.keys(s.revoked).length };
    });
    if (pruned.ok) return { persisted: true, ...pruned.result };
  }
  return {
    persisted: true,
    consumedCount: Object.keys(r.value.consumed).length,
    revokedCount: Object.keys(r.value.revoked).length,
  };
}

/** Emergency Kill Switch (Anti-Rogue Agent Self-Protection). */
export function getKillSwitchState() {
  return { ...getStore().killSwitch };
}
export function isKillSwitchActive(): boolean {
  return Boolean(getStore().killSwitch.active);
}
export function activateKillSwitch(identity: BrahmaIdentity, reason: string): { ok: boolean; state: ReturnType<typeof getKillSwitchState>; error?: string } {
  if (identity.role !== 'owner') {
    audit(identity.id, identity.role, 'killswitch:activate', 'denied', 'Only owner can activate emergency kill switch.');
    return { ok: false, state: getKillSwitchState(), error: 'Owner role required.' };
  }
  const state = transactStore((store) => {
    store.killSwitch = {
      active: true,
      reason: redactSecrets(String(reason || 'Emergency stop activated by owner.')).slice(0, 300),
      activatedAt: new Date().toISOString(),
      activatedBy: identity.id,
    };
    return { ...store.killSwitch };
  });
  audit(identity.id, identity.role, 'killswitch:activate', 'blocked', state.reason);
  return { ok: true, state };
}
export function deactivateKillSwitch(identity: BrahmaIdentity, note = 'Owner resumed operations'): { ok: boolean; state: ReturnType<typeof getKillSwitchState>; error?: string } {
  if (identity.role !== 'owner') {
    audit(identity.id, identity.role, 'killswitch:deactivate', 'denied', 'Only owner can clear emergency kill switch.');
    return { ok: false, state: getKillSwitchState(), error: 'Owner role required.' };
  }
  const state = transactStore((store) => {
    store.killSwitch = { active: false, reason: redactSecrets(String(note)).slice(0, 200) };
    return { ...store.killSwitch };
  });
  audit(identity.id, identity.role, 'killswitch:deactivate', 'allowed', state.reason);
  return { ok: true, state };
}

/** Agent Quarantine — isolated per-agent suspension enforced at orchestrator, task runner, and A2A bus. */
export function quarantineAgent(identity: BrahmaIdentity, agentId: string, reason: string): { ok: boolean; error?: string } {
  if (identity.role !== 'owner') return { ok: false, error: 'Only owner can quarantine agents.' };
  const cleanId = String(agentId || '').trim().toLowerCase().slice(0, 48);
  if (!cleanId) return { ok: false, error: 'agentId required.' };
  const cleanReason = redactSecrets(String(reason || 'Quarantined by owner.')).slice(0, 240);
  transactStore((store) => {
    store.quarantinedAgents[cleanId] = { reason: cleanReason, at: new Date().toISOString(), by: identity.id };
  });
  audit(identity.id, identity.role, `agent:quarantine:${cleanId}`, 'blocked', cleanReason);
  return { ok: true };
}
export function unquarantineAgent(identity: BrahmaIdentity, agentId: string): { ok: boolean; error?: string } {
  if (identity.role !== 'owner') return { ok: false, error: 'Only owner can release quarantined agents.' };
  const cleanId = String(agentId || '').trim().toLowerCase().slice(0, 48);
  const removed = transactStore((store) => {
    if (!store.quarantinedAgents[cleanId]) return false;
    delete store.quarantinedAgents[cleanId];
    return true;
  });
  if (!removed) return { ok: false, error: 'Agent is not quarantined.' };
  audit(identity.id, identity.role, `agent:unquarantine:${cleanId}`, 'allowed', 'Released from quarantine by owner.');
  return { ok: true };
}
export function isAgentQuarantined(agentId: string): boolean {
  return Boolean(getStore().quarantinedAgents[String(agentId || '').trim().toLowerCase()]);
}
export function listQuarantinedAgents() {
  return { ...getStore().quarantinedAgents };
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
const SECRET_RE = /(AIza[0-9A-Za-z\-_]{20,}|sk-[0-9A-Za-z\-_]{16,}|ghp_[0-9A-Za-z]{20,}|github_pat_[0-9A-Za-z_]{20,}|glpat-[0-9A-Za-z\-_]{10,}|xox[baprs]-[0-9A-Za-z\-]{10,}|Bearer\s+[A-Za-z0-9\-_.]{16,}|(api[_-]?key|secret|password|token)\s*[:=]\s*\S+)/gi;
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
