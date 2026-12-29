/**
 * ALO BRAHMA — 20-Agent Extended Platform Registry & Signed A2A Bus
 *
 * Implements:
 * - All 20 autonomous engineering platform agent categories with separate identities & scopes
 * - HMAC-SHA256 signed inter-agent task envelopes with expiry + persistent replay nonces
 * - Strict no-privilege-escalation invariant: delegated scopes must be a subset of BOTH sender AND receiver
 * - Emergency Kill Switch and per-agent Quarantine enforcement
 */
import crypto from 'node:crypto';
import type { BrahmaIdentity } from './types.ts';
import { audit } from './audit.ts';
import { isAgentQuarantined, isKillSwitchActive, redactSecrets } from './securityGateway.ts';
import { getStore, newId, touch, type A2aMessageRecord } from './store.ts';

export interface PlatformAgentSpec {
  id: string;
  name: string;
  category: string;
  scopes: string[];
  trustLevel: 'orchestrator' | 'specialist' | 'verifier';
  cpuLimitPct: number;
  ramLimitMb: number;
}

export const PLATFORM_AGENTS_20: PlatformAgentSpec[] = [
  { id: 'chief-orchestrator', name: 'Chief Orchestrator Agent', category: 'Orchestration', scopes: ['plan', 'delegate', 'health:read', 'memory:read', 'code:read'], trustLevel: 'orchestrator', cpuLimitPct: 30, ramLimitMb: 384 },
  { id: 'research', name: 'Research Agent', category: 'Research', scopes: ['web:search', 'repo:read', 'memory:read'], trustLevel: 'specialist', cpuLimitPct: 40, ramLimitMb: 320 },
  { id: 'coding', name: 'Coding Agent', category: 'Engineering', scopes: ['code:read', 'code:worktree', 'test:run', 'repo:read'], trustLevel: 'specialist', cpuLimitPct: 80, ramLimitMb: 512 },
  { id: 'code-review', name: 'Code Review Agent', category: 'Quality', scopes: ['code:read', 'diff:review', 'repo:read'], trustLevel: 'verifier', cpuLimitPct: 40, ramLimitMb: 320 },
  { id: 'debugging', name: 'Debugging Agent', category: 'Engineering', scopes: ['code:read', 'logs:read', 'test:run'], trustLevel: 'specialist', cpuLimitPct: 60, ramLimitMb: 384 },
  { id: 'testing', name: 'Testing Agent', category: 'Quality', scopes: ['code:read', 'test:run', 'report:write'], trustLevel: 'verifier', cpuLimitPct: 70, ramLimitMb: 448 },
  { id: 'security-analysis', name: 'Security Analysis Agent', category: 'Security', scopes: ['code:read', 'audit:read', 'scan:run', 'report:write'], trustLevel: 'verifier', cpuLimitPct: 40, ramLimitMb: 320 },
  { id: 'browser', name: 'Browser Agent', category: 'Automation', scopes: ['web:search', 'browser:inspect', 'screenshot:capture'], trustLevel: 'specialist', cpuLimitPct: 50, ramLimitMb: 512 },
  { id: 'documentation', name: 'Documentation Agent', category: 'Docs', scopes: ['code:read', 'repo:read', 'doc:write'], trustLevel: 'specialist', cpuLimitPct: 30, ramLimitMb: 256 },
  { id: 'database', name: 'Database Agent', category: 'Data', scopes: ['db:read', 'schema:diff'], trustLevel: 'specialist', cpuLimitPct: 40, ramLimitMb: 320 },
  { id: 'devops', name: 'DevOps Agent', category: 'Infrastructure', scopes: ['health:read', 'logs:read', 'build:check'], trustLevel: 'specialist', cpuLimitPct: 50, ramLimitMb: 384 },
  { id: 'infra-monitoring', name: 'Infrastructure Monitoring Agent', category: 'Infrastructure', scopes: ['health:read', 'telemetry:read', 'logs:read'], trustLevel: 'specialist', cpuLimitPct: 25, ramLimitMb: 256 },
  { id: 'data-analysis', name: 'Data Analysis Agent', category: 'Data', scopes: ['db:read', 'analytics:read', 'report:write'], trustLevel: 'specialist', cpuLimitPct: 50, ramLimitMb: 384 },
  { id: 'knowledge-mgmt', name: 'Knowledge Management Agent', category: 'Knowledge', scopes: ['knowledge:read', 'knowledge:index'], trustLevel: 'specialist', cpuLimitPct: 30, ramLimitMb: 320 },
  { id: 'memory-mgmt', name: 'Memory Management Agent', category: 'Memory', scopes: ['memory:read', 'memory:summarize'], trustLevel: 'specialist', cpuLimitPct: 25, ramLimitMb: 256 },
  { id: 'automation', name: 'Automation Agent', category: 'Automation', scopes: ['mcp:invoke', 'schedule:propose', 'health:read'], trustLevel: 'specialist', cpuLimitPct: 40, ramLimitMb: 320 },
  { id: 'qa', name: 'Quality Assurance Agent', category: 'Quality', scopes: ['test:run', 'browser:inspect', 'report:write'], trustLevel: 'verifier', cpuLimitPct: 50, ramLimitMb: 384 },
  { id: 'incident-response', name: 'Incident Response Agent', category: 'Security', scopes: ['health:read', 'logs:read', 'audit:read', 'incident:stage'], trustLevel: 'specialist', cpuLimitPct: 35, ramLimitMb: 256 },
  { id: 'performance-opt', name: 'Performance Optimization Agent', category: 'Engineering', scopes: ['code:read', 'telemetry:read', 'bench:run'], trustLevel: 'specialist', cpuLimitPct: 50, ramLimitMb: 384 },
  { id: 'independent-verifier', name: 'Independent Verification Agent', category: 'Verification', scopes: ['audit:read', 'scan:run', 'verify:run', 'test:run', 'code:read'], trustLevel: 'verifier', cpuLimitPct: 40, ramLimitMb: 320 },
];

const A2A_SECRET = process.env.BRAHMA_A2A_SECRET || process.env.BRAHMA_TOKEN_SECRET || process.env.BRAHMA_OWNER_TOKEN || crypto.randomBytes(32).toString('hex');

function signEnvelope(data: { id: string; nonce: string; fromAgent: string; toAgent: string; task: string; scopes: string[]; expiresAt: number }): string {
  const canonical = JSON.stringify({
    id: data.id, nonce: data.nonce, fromAgent: data.fromAgent, toAgent: data.toAgent,
    task: data.task, scopes: [...data.scopes].sort(), expiresAt: data.expiresAt,
  });
  return crypto.createHmac('sha256', A2A_SECRET).update(canonical).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a); const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function pruneNonces(now: number): boolean {
  const rec = getStore().a2aNonces;
  let changed = false;
  for (const [k, exp] of Object.entries(rec)) {
    if (exp < now) { delete rec[k]; changed = true; }
  }
  return changed;
}

export function listPlatformAgents() {
  return PLATFORM_AGENTS_20.map((a) => ({ ...a, quarantined: isAgentQuarantined(a.id) }));
}

export function listA2aMessages(limit = 30): A2aMessageRecord[] {
  return getStore().a2aMessages.slice(0, Math.min(100, Math.max(1, limit)));
}

export function sendA2aTask(identity: BrahmaIdentity, input: {
  fromAgent: string; toAgent: string; task: string; scopes: string[]; ttlSec?: number; nonce?: string;
}): { ok: boolean; message?: A2aMessageRecord; error?: string } {
  if (isKillSwitchActive()) return { ok: false, error: 'Emergency kill switch active — A2A bus halted.' };
  const fromSpec = PLATFORM_AGENTS_20.find((a) => a.id === input.fromAgent);
  const toSpec = PLATFORM_AGENTS_20.find((a) => a.id === input.toAgent);
  if (!fromSpec) return { ok: false, error: `Unknown sender agent '${input.fromAgent}'.` };
  if (!toSpec) return { ok: false, error: `Unknown receiver agent '${input.toAgent}'.` };
  if (isAgentQuarantined(fromSpec.id)) return { ok: false, error: `Sender agent '${fromSpec.id}' is quarantined.` };
  if (isAgentQuarantined(toSpec.id)) return { ok: false, error: `Receiver agent '${toSpec.id}' is quarantined.` };

  const task = redactSecrets(String(input.task || '')).trim().slice(0, 400);
  if (!task) return { ok: false, error: 'task description required.' };
  const requestedScopes = Array.isArray(input.scopes) ? [...new Set(input.scopes.map(String).filter(Boolean))] : [];
  if (requestedScopes.length === 0) return { ok: false, error: 'At least one scope required.' };

  // Strict no-privilege-escalation invariant
  const senderAllowed = requestedScopes.every((s) => fromSpec.scopes.includes(s));
  const receiverAllowed = requestedScopes.every((s) => toSpec.scopes.includes(s));
  const escalated = !senderAllowed || !receiverAllowed;

  const now = Math.floor(Date.now() / 1000);
  const nonce = String(input.nonce || crypto.randomBytes(12).toString('hex')).slice(0, 64);
  const store = getStore();
  pruneNonces(now);

  const isReplay = store.a2aNonces[nonce] !== undefined;
  const ttlSec = Math.max(10, Math.min(3600, Math.floor(input.ttlSec || 300)));
  const expiresAt = now + ttlSec;
  const id = newId('a2a');
  const signature = signEnvelope({ id, nonce, fromAgent: fromSpec.id, toAgent: toSpec.id, task, scopes: requestedScopes, expiresAt });

  let status: A2aMessageRecord['status'] = 'accepted';
  let reason = 'Signed A2A delegation accepted within least-privilege intersection.';
  if (isReplay) { status = 'rejected'; reason = `Replay refused: nonce '${nonce}' already used.`; }
  else if (escalated) {
    status = 'rejected';
    reason = !senderAllowed
      ? `Privilege escalation blocked: sender '${fromSpec.id}' lacks requested scope(s).`
      : `Scope mismatch blocked: receiver '${toSpec.id}' is not authorized for requested scope(s).`;
  }

  const record: A2aMessageRecord = {
    id, nonce, fromAgent: fromSpec.id, toAgent: toSpec.id, task, scopes: requestedScopes,
    status, signature, expiresAt, reason, createdAt: new Date().toISOString(),
  };
  if (status === 'accepted') store.a2aNonces[nonce] = expiresAt;
  store.a2aMessages.unshift(record);
  if (store.a2aMessages.length > 100) store.a2aMessages.pop();
  touch();

  audit(identity.id, identity.role, `a2a:${fromSpec.id}->${toSpec.id}`, status === 'accepted' ? 'allowed' : 'blocked', reason);
  if (status !== 'accepted') return { ok: false, message: record, error: reason };
  return { ok: true, message: record };
}

export function verifyA2aEnvelope(msg: A2aMessageRecord): { ok: boolean; reason: string } {
  const now = Math.floor(Date.now() / 1000);
  if (msg.expiresAt < now) return { ok: false, reason: 'A2A envelope expired.' };
  const expected = signEnvelope({
    id: msg.id, nonce: msg.nonce, fromAgent: msg.fromAgent, toAgent: msg.toAgent,
    task: msg.task, scopes: msg.scopes, expiresAt: msg.expiresAt,
  });
  if (!safeEqual(msg.signature, expected)) return { ok: false, reason: 'A2A signature invalid (tampered envelope).' };
  return { ok: true, reason: 'A2A signature and expiry verified.' };
}

export function cancelA2aTask(identity: BrahmaIdentity, messageId: string): { ok: boolean; error?: string } {
  const msg = getStore().a2aMessages.find((m) => m.id === messageId);
  if (!msg) return { ok: false, error: 'A2A message not found.' };
  msg.status = 'cancelled';
  msg.reason = `Cancelled by ${identity.id}`;
  touch();
  audit(identity.id, identity.role, `a2a:cancel:${messageId}`, 'info', msg.reason);
  return { ok: true };
}
