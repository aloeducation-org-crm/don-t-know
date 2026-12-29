/**
 * ALO BRAHMA — Durable Human Approval Queue (persisted in locked BrahmaStore).
 * AI can stage; only owner decides. Every approval binds a SHA-256 payload hash
 * so tampering with action/level/payload is detected before approval or execution.
 */
import crypto from 'node:crypto';
import type { ApprovalRequest, BrahmaIdentity, PermissionLevel } from './types.ts';
import { audit } from './audit.ts';
import { redactSecrets } from './securityGateway.ts';
import { getStore, reloadStore, sha256, transactStore } from './store.ts';

const TTL_MS = 15 * 60 * 1000;
const MAX_APPROVALS = 300;

function canonicalizePayload(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(obj).sort()) {
    if (k === '_approvalPayloadHash') continue;
    const v = obj[k];
    if (v && typeof v === 'object' && !Array.isArray(v)) out[k] = canonicalizePayload(v as Record<string, unknown>);
    else out[k] = v;
  }
  return out;
}

export function computeApprovalPayloadHash(action: string, level: PermissionLevel, payload: Record<string, unknown> = {}): string {
  return sha256(JSON.stringify({ action, level, payload: canonicalizePayload(payload) }));
}

export function verifyApprovalIntegrity(req: ApprovalRequest): { ok: boolean; expected?: string; actual?: string } {
  const recorded = typeof req.payload?._approvalPayloadHash === 'string' ? req.payload._approvalPayloadHash : '';
  if (!recorded) return { ok: true }; // legacy pre-hash record
  const actual = computeApprovalPayloadHash(req.action, req.level, req.payload || {});
  return { ok: recorded === actual, expected: recorded, actual };
}

export function createApproval(
  identity: BrahmaIdentity,
  action: string,
  level: PermissionLevel,
  rationale: string,
  payload: Record<string, unknown> = {},
): ApprovalRequest {
  const cleanPayload = { ...payload };
  delete cleanPayload._approvalPayloadHash;
  const payloadHash = computeApprovalPayloadHash(action, level, cleanPayload);
  const req: ApprovalRequest = {
    id: `apr-${crypto.randomBytes(4).toString('hex')}`,
    createdAt: new Date().toISOString(),
    identity,
    action,
    level,
    rationale: redactSecrets(rationale).slice(0, 500),
    payload: { ...cleanPayload, _approvalPayloadHash: payloadHash },
    status: 'pending',
  };
  transactStore((s) => {
    s.approvals.unshift(req);
    if (s.approvals.length > MAX_APPROVALS) s.approvals.length = MAX_APPROVALS;
  });
  audit(identity.id, identity.role, `approval:${action}`, 'info', redactSecrets(`Approval requested (${level}): ${rationale}`));
  return req;
}

export function listApprovals(status?: string): ApprovalRequest[] {
  const now = Date.now();
  let changed = false;
  const result = transactStore((s) => {
    for (const r of s.approvals) {
      if (r.status === 'pending' && now - Date.parse(r.createdAt) > TTL_MS) {
        r.status = 'expired';
        changed = true;
      }
    }
    return s.approvals
      .filter((r) => !status || r.status === status)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((r) => ({ ...r }));
  }, { persist: false });
  if (changed) {
    transactStore((s) => {
      for (const r of s.approvals) {
        if (r.status === 'pending' && now - Date.parse(r.createdAt) > TTL_MS) r.status = 'expired';
      }
    });
  }
  return result;
}

export function decideApproval(
  id: string,
  decider: BrahmaIdentity,
  approve: boolean,
  note = '',
): { ok: boolean; request?: ApprovalRequest; payloadHash?: string; error?: string } {
  const outcome = transactStore((s) => {
    const req = s.approvals.find((r) => r.id === id);
    if (!req) return { ok: false as const, error: 'Approval not found.' };
    if (req.status === 'pending' && Date.now() - Date.parse(req.createdAt) > TTL_MS) {
      req.status = 'expired';
      return { ok: false as const, error: 'Approval already expired.', request: req };
    }
    if (req.status !== 'pending') return { ok: false as const, error: `Approval already ${req.status}.` };
    if (decider.role !== 'owner') {
      return { ok: false as const, deniedRole: true, action: req.action, error: 'Only the owner can approve or reject.' };
    }
    const integrity = verifyApprovalIntegrity(req);
    if (!integrity.ok) {
      req.status = 'rejected';
      req.decidedAt = new Date().toISOString();
      req.decidedBy = 'integrity-guard';
      req.note = 'Payload integrity hash mismatch — possible tampering.';
      return { ok: false as const, tampered: true, action: req.action, error: 'Approval payload integrity verification failed (possible tampering) — rejected fail-closed.' };
    }
    req.status = approve ? 'approved' : 'rejected';
    req.decidedAt = new Date().toISOString();
    req.decidedBy = decider.id;
    req.note = redactSecrets(note).slice(0, 240);
    const payloadHash = typeof req.payload?._approvalPayloadHash === 'string' ? req.payload._approvalPayloadHash : undefined;
    return { ok: true as const, request: { ...req }, payloadHash };
  });

  if (!outcome.ok) {
    if ('deniedRole' in outcome && outcome.deniedRole) {
      audit(decider.id, decider.role, `approval:${outcome.action}`, 'denied', `Non-owner attempted to decide approval ${id}`);
    } else if ('tampered' in outcome && outcome.tampered) {
      audit(decider.id, decider.role, `approval:${outcome.action}`, 'blocked', `Approval ${id} rejected: payload hash mismatch`);
    }
    return { ok: false, error: outcome.error };
  }
  audit(decider.id, decider.role, `approval:${outcome.request.action}`, approve ? 'allowed' : 'denied', `Approval ${id} ${outcome.request.status}. ${outcome.request.note}`);
  return { ok: true, request: outcome.request, payloadHash: outcome.payloadHash };
}

export function approvalStats() {
  const all = getStore().approvals;
  return { pending: all.filter((r) => r.status === 'pending').length, total: all.length };
}

export function reloadApprovals(): ApprovalRequest[] {
  return reloadStore().approvals;
}
