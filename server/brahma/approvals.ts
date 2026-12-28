/** ALO BRAHMA — Human approval queue. AI can stage; only owner decides. */
import crypto from 'node:crypto';
import type { ApprovalRequest, BrahmaIdentity, PermissionLevel } from './types.ts';
import { audit } from './audit.ts';
import { redactSecrets } from './securityGateway.ts';

const TTL_MS = 15 * 60 * 1000;
const store = new Map<string, ApprovalRequest>();

export function createApproval(identity: BrahmaIdentity, action: string, level: PermissionLevel, rationale: string, payload: Record<string, unknown> = {}): ApprovalRequest {
  const req: ApprovalRequest = {
    id: `apr-${crypto.randomBytes(4).toString('hex')}`,
    createdAt: new Date().toISOString(), identity, action, level, rationale,
    payload, status: 'pending',
  };
  store.set(req.id, req);
  audit(identity.id, identity.role, `approval:${action}`, 'info', redactSecrets(`Approval requested (${level}): ${rationale}`));
  return req;
}

export function listApprovals(status?: string): ApprovalRequest[] {
  const now = Date.now();
  for (const r of store.values()) {
    if (r.status === 'pending' && now - Date.parse(r.createdAt) > TTL_MS) r.status = 'expired';
  }
  return [...store.values()].filter((r) => !status || r.status === status)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function decideApproval(id: string, decider: BrahmaIdentity, approve: boolean, note = ''): { ok: boolean; request?: ApprovalRequest; error?: string } {
  const req = store.get(id);
  if (!req) return { ok: false, error: 'Approval not found.' };
  if (req.status !== 'pending') return { ok: false, error: `Approval already ${req.status}.` };
  if (decider.role !== 'owner') {
    audit(decider.id, decider.role, `approval:${req.action}`, 'denied', `Non-owner attempted to decide approval ${id}`);
    return { ok: false, error: 'Only the owner can approve or reject.' };
  }
  req.status = approve ? 'approved' : 'rejected';
  req.decidedAt = new Date().toISOString(); req.decidedBy = decider.id; req.note = redactSecrets(note).slice(0, 240);
  audit(decider.id, decider.role, `approval:${req.action}`, approve ? 'allowed' : 'denied', `Approval ${id} ${req.status}. ${req.note}`);
  return { ok: true, request: req };
}

export function approvalStats() {
  const all = [...store.values()];
  return { pending: all.filter((r) => r.status === 'pending').length, total: all.length };
}
