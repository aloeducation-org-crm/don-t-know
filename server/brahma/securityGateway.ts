/**
 * ALO BRAHMA — Security Gateway (Phase 1)
 * Layers 01-08, 12, 15, 18 of ZERO-TRUST SHIELD:
 * Zero-trust identity, MFA-note (token = 2nd factor placeholder for passkey),
 * RBAC/ABAC (policy.ts), capability tokens, prompt-injection guard,
 * secret redaction, rate limiting.
 */
import crypto from 'node:crypto';
import type { Request } from 'express';
import type { BrahmaIdentity, BrahmaRole } from './types.ts';
import { audit } from './audit.ts';

const OWNER_TOKEN = process.env.BRAHMA_OWNER_TOKEN || '';
const OPERATOR_TOKEN = process.env.BRAHMA_OPERATOR_TOKEN || '';
const TOKEN_SECRET = process.env.BRAHMA_TOKEN_SECRET || OWNER_TOKEN || crypto.randomBytes(32).toString('hex');

export function authMode(): 'token' | 'dev-open' {
  return OWNER_TOKEN ? 'token' : 'dev-open';
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a); const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

export function resolveIdentity(req: Request): BrahmaIdentity {
  const ip = String(req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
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
import { getStore, transactStore } from './store.ts';

function pruneTokenRecord(rec: Record<string, number>, now: number): boolean {
  let changed = false;
  for (const [k, exp] of Object.entries(rec)) {
    if (exp < now) { delete rec[k]; changed = true; }
  }
  return changed;
}

export function issueCapabilityToken(action: string, approvalId: string, ttlSec = 300, payloadHash?: string): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const claims: Record<string, unknown> = { action, approvalId, exp, jti: crypto.randomUUID() };
  if (payloadHash) claims.payloadHash = payloadHash;
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyCapabilityToken(
  token: string,
  action: string,
  opts: { consume?: boolean; expectedPayloadHash?: string } = {},
): { ok: boolean; reason: string; approvalId?: string; payloadHash?: string } {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) return { ok: false, reason: 'Malformed capability token.' };
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  if (!safeEqual(sig, expected)) return { ok: false, reason: 'Capability token signature invalid.' };
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as { action?: string; exp?: number; jti?: string; approvalId?: string; payloadHash?: string };
    if (data.action !== action) return { ok: false, reason: 'Capability token scope mismatch.' };
    if (opts.expectedPayloadHash && data.payloadHash && data.payloadHash !== opts.expectedPayloadHash) {
      return { ok: false, reason: 'Capability token payload hash mismatch (tampered request).' };
    }
    const now = Math.floor(Date.now() / 1000);
    if (typeof data.exp !== 'number' || data.exp < now) return { ok: false, reason: 'Capability token expired.' };
    const key = typeof data.jti === 'string' && data.jti ? data.jti : `legacy:${crypto.createHash('sha256').update(String(token)).digest('hex')}`;

    return transactStore((store) => {
      pruneTokenRecord(store.consumedTokens, now);
      pruneTokenRecord(store.revokedTokens, now);
      if (store.revokedTokens[key] !== undefined) {
        return { ok: false, reason: 'Capability token revoked by owner.' };
      }
      if (store.consumedTokens[key] !== undefined) {
        return { ok: false, reason: 'Capability token already used (replay refused).' };
      }
      if (opts.consume) {
        store.consumedTokens[key] = data.exp!;
      }
      return { ok: true, reason: 'Capability token verified.', approvalId: data.approvalId, payloadHash: data.payloadHash };
    }, { persist: Boolean(opts.consume) });
  } catch { return { ok: false, reason: 'Capability token payload unreadable.' }; }
}

/** Owner revocation: signature must be valid; the jti is persisted atomically under lock and rejected across restarts until exp. */
export function revokeCapabilityToken(token: string): { ok: boolean; reason: string } {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) return { ok: false, reason: 'Malformed capability token.' };
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  if (!safeEqual(sig, expected)) return { ok: false, reason: 'Capability token signature invalid.' };
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')) as { exp?: number; jti?: string };
    const now = Math.floor(Date.now() / 1000);
    const key = typeof data.jti === 'string' && data.jti ? data.jti : `legacy:${crypto.createHash('sha256').update(String(token)).digest('hex')}`;
    transactStore((store) => {
      pruneTokenRecord(store.revokedTokens, now);
      store.revokedTokens[key] = typeof data.exp === 'number' ? data.exp : now + 300;
    });
    return { ok: true, reason: 'Capability token revoked (persisted under lock).' };
  } catch { return { ok: false, reason: 'Capability token payload unreadable.' }; }
}

export function tokenPersistenceStats() {
  const now = Math.floor(Date.now() / 1000);
  const store = getStore();
  let needsPrune = false;
  for (const exp of Object.values(store.consumedTokens)) { if (exp < now) { needsPrune = true; break; } }
  if (!needsPrune) {
    for (const exp of Object.values(store.revokedTokens)) { if (exp < now) { needsPrune = true; break; } }
  }
  const snap = transactStore((s) => {
    pruneTokenRecord(s.consumedTokens, now);
    pruneTokenRecord(s.revokedTokens, now);
    return {
      consumedCount: Object.keys(s.consumedTokens).length,
      revokedCount: Object.keys(s.revokedTokens).length,
    };
  }, { persist: needsPrune });
  return { persisted: true, ...snap };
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
 */
export function productionAuthGuard(): { ok: boolean; error?: string } {
  if (process.env.NODE_ENV !== 'production') return { ok: true };
  if (!process.env.BRAHMA_OWNER_TOKEN?.trim()) return { ok: false, error: 'NODE_ENV=production requires BRAHMA_OWNER_TOKEN. Dev-open mode is forbidden in production — refusing to start.' };
  return { ok: true };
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
