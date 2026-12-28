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
const TOKEN_SECRET = process.env.BRAHMA_TOKEN_SECRET || OWNER_TOKEN || 'brahma-dev-secret-change-me';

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

/** Capability token: short-lived, scoped to one action + approval. HMAC-SHA256. */
export function issueCapabilityToken(action: string, approvalId: string, ttlSec = 300): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const payload = Buffer.from(JSON.stringify({ action, approvalId, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}
export function verifyCapabilityToken(token: string, action: string): { ok: boolean; reason: string; approvalId?: string } {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) return { ok: false, reason: 'Malformed capability token.' };
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('base64url');
  if (!safeEqual(sig, expected)) return { ok: false, reason: 'Capability token signature invalid.' };
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8'));
    if (data.action !== action) return { ok: false, reason: 'Capability token scope mismatch.' };
    if (data.exp < Math.floor(Date.now() / 1000)) return { ok: false, reason: 'Capability token expired.' };
    return { ok: true, reason: 'Capability token verified.', approvalId: data.approvalId };
  } catch { return { ok: false, reason: 'Capability token payload unreadable.' }; }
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
