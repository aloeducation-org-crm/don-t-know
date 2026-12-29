/**
 * ALO BRAHMA — Human approval authority.
 *
 * The AI can stage a request; only an authenticated owner can approve it.
 * Lifecycle: pending -> approved | rejected | expired; approved -> executed.
 *
 *  - Each request stores an immutable payload and its SHA-256 (payloadHash).
 *  - Approval issues a capability token bound to approvalId + payloadHash, with
 *    a lifetime capped at MAX_CAPABILITY_TTL_SEC (the execution window).
 *  - authorizeApprovedExecution() is the single execution gate: it checks the
 *    approval status, window, payload hash and single-use token together, then
 *    marks the approval executed. Any payload change is refused before execution.
 *  - Requests persist in brahma-approvals.json (fail-closed on corruption).
 *
 * Policy evaluation (policy.ts / orchestrator classifyPreview) is pure and never
 * creates approvals. Creation is an explicit separate operation.
 */
import crypto from 'node:crypto';
import type { ApprovalRequest, BrahmaIdentity, PermissionLevel } from './types.ts';
import { audit } from './audit.ts';
import { DurableJsonStore } from './durableState.ts';
import { stateFilePath } from './paths.ts';
import { MAX_CAPABILITY_TTL_SEC, capabilityIssuanceEnabled, issueCapabilityToken, redactSecrets, verifyCapabilityToken } from './securityGateway.ts';

/** Pending requests must be decided within this window. */
export const PENDING_TTL_MS = 15 * 60 * 1000;
/** Execution window after owner approval (also the capability token lifetime). */
export const APPROVED_TTL_SEC = MAX_CAPABILITY_TTL_SEC;

type ApprovalState = { version: 1; approvals: Record<string, ApprovalRequest> };

function isApprovalState(v: unknown): v is ApprovalState {
  if (!v || typeof v !== 'object') return false;
  const s = v as Partial<ApprovalState>;
  return s.version === 1 && !!s.approvals && typeof s.approvals === 'object' && !Array.isArray(s.approvals);
}

const approvalStore = new DurableJsonStore<ApprovalState>({
  label: 'approval store',
  file: () => (process.env.BRAHMA_APPROVALS_FILE || '').trim() || stateFilePath('brahma-approvals.json'),
  create: () => ({ version: 1, approvals: {} }),
  validate: isApprovalState,
});

/** Deterministic JSON: object keys sorted recursively. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  const obj = value as Record<string, unknown>;
  return `{${Object.keys(obj).sort().filter((k) => obj[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
}

/** SHA-256 binding an approval to exactly one action and payload. */
export function payloadDigest(action: string, payload: Record<string, unknown>): string {
  return crypto.createHash('sha256').update(canonicalJson({ action, payload })).digest('hex');
}

function expireStale(state: ApprovalState, nowMs: number): void {
  for (const r of Object.values(state.approvals)) {
    if (r.status === 'pending' && Date.parse(r.expiresAt) < nowMs) r.status = 'expired';
    if (r.status === 'approved' && r.approvedUntil && Date.parse(r.approvedUntil) < nowMs) r.status = 'expired';
  }
}

function requireStore<R>(fn: (state: ApprovalState) => R): R {
  const r = approvalStore.mutate((s) => { expireStale(s, Date.now()); return fn(s); });
  if (!r.ok) throw new Error(`Approval store unavailable: ${r.error}`);
  return r.result;
}

export function createApproval(identity: BrahmaIdentity, action: string, level: PermissionLevel, rationale: string, payload: Record<string, unknown> = {}): ApprovalRequest {
  const now = Date.now();
  const req: ApprovalRequest = {
    id: `apr-${crypto.randomBytes(4).toString('hex')}`,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + PENDING_TTL_MS).toISOString(),
    identity, action, level, rationale, payload,
    payloadHash: payloadDigest(action, payload),
    status: 'pending',
  };
  requireStore((s) => { s.approvals[req.id] = req; });
  audit(identity.id, identity.role, `approval:${action}`, 'info', redactSecrets(`Approval requested (${level}) payloadHash=${req.payloadHash.slice(0, 16)}: ${rationale}`));
  return req;
}

export function listApprovals(status?: string): ApprovalRequest[] {
  return requireStore((s) => Object.values(s.approvals))
    .filter((r) => !status || r.status === status)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function getApproval(id: string): ApprovalRequest | undefined {
  return requireStore((s) => s.approvals[id]);
}

export interface DecisionResult { ok: boolean; request?: ApprovalRequest; capabilityToken?: string; error?: string; code?: string }

/** Owner decision. Approval issues the single-use, payload-bound capability token. */
export function decideApproval(id: string, decider: BrahmaIdentity, approve: boolean, note = ''): DecisionResult {
  if (decider.role !== 'owner') {
    audit(decider.id, decider.role, `approval:${id}`, 'denied', 'Non-owner attempted to decide an approval.');
    return { ok: false, error: 'Only the owner can approve or reject.', code: 'OWNER_REQUIRED' };
  }
  if (approve && !capabilityIssuanceEnabled()) {
    return { ok: false, error: 'Approval not recorded: BRAHMA_HMAC_SECRET (>= 32 chars) is not configured on the server.', code: 'TOKEN_SECRET_MISSING' };
  }
  const outcome = requireStore((s): DecisionResult => {
    const req = s.approvals[id];
    if (!req) return { ok: false, error: 'Approval not found.', code: 'NOT_FOUND' };
    if (req.status !== 'pending') return { ok: false, error: `Approval already ${req.status}.`, code: 'NOT_PENDING' };
    req.decidedAt = new Date().toISOString();
    req.decidedBy = decider.id;
    req.note = redactSecrets(note).slice(0, 240);
    if (!approve) {
      req.status = 'rejected';
      return { ok: true, request: req };
    }
    req.status = 'approved';
    req.approvedUntil = new Date(Date.now() + APPROVED_TTL_SEC * 1000).toISOString();
    const token = issueCapabilityToken(req.action, req.id, APPROVED_TTL_SEC, { payloadHash: req.payloadHash });
    return { ok: true, request: req, capabilityToken: token };
  });
  if (outcome.ok && outcome.request) {
    audit(decider.id, decider.role, `approval:${outcome.request.action}`, approve ? 'allowed' : 'denied', `Approval ${id} ${outcome.request.status} payloadHash=${outcome.request.payloadHash.slice(0, 16)}. ${outcome.request.note ?? ''}`);
  }
  return outcome;
}

/**
 * The single execution gate for approved actions. Checks, in order: token
 * signature/scope/expiry; approval exists and is approved within its window;
 * the presented payload hashes to the approved payloadHash; then consumes the
 * token (single use) and marks the approval executed.
 */
export function authorizeApprovedExecution(token: string, action: string, payload: Record<string, unknown>): { ok: boolean; reason: string; approvalId?: string } {
  const digest = payloadDigest(action, payload);
  const peek = verifyCapabilityToken(token, action, { payloadHash: digest });
  if (!peek.ok || !peek.approvalId) return { ok: false, reason: peek.reason };
  const rec = getApproval(peek.approvalId);
  if (!rec) return { ok: false, reason: 'No approval record for this capability token.' };
  if (rec.status !== 'approved') return { ok: false, reason: `Approval is '${rec.status}', not approved.` };
  if (rec.approvedUntil && Date.now() > Date.parse(rec.approvedUntil)) return { ok: false, reason: 'Approval execution window has expired.' };
  if (rec.payloadHash !== digest) return { ok: false, reason: 'Payload changed after approval (hash mismatch); execution refused.' };
  const used = verifyCapabilityToken(token, action, { payloadHash: digest, consume: true });
  if (!used.ok) return { ok: false, reason: used.reason };
  requireStore((s) => {
    const r = s.approvals[rec.id];
    if (r) { r.status = 'executed'; r.executedAt = new Date().toISOString(); }
  });
  audit('gateway', 'owner', `approval:${action}`, 'executed', `Approval ${rec.id} executed (single-use token consumed).`);
  return { ok: true, reason: 'Approved execution authorized; token consumed.', approvalId: rec.id };
}

export function approvalStats() {
  const all = requireStore((s) => Object.values(s.approvals));
  return { pending: all.filter((r) => r.status === 'pending').length, approved: all.filter((r) => r.status === 'approved').length, total: all.length };
}

export function reloadApprovals(): ApprovalRequest[] {
  return reloadStore().approvals;
}
