/**
 * ALO BRAHMA — Persistent task continuity (Pass 4 §10).
 *
 * A TaskState is the owner's record of a multi-step task. Rules:
 *  - "completed" is refused unless every pending step is done AND at least one
 *    tool result reports ok. A model reply can never move a task to completed.
 *  - lastVerifiedCommit is only set from an ok tool result (git/GitHub output).
 *  - Status answers are generated from these fields, not from free text.
 *  - Owner-only. Customer and guest identities receive nothing.
 */
import { getStore, touch, newId, type TaskState } from './store.ts';
import { audit } from './audit.ts';
import { redactSecrets, looksLikeCredential } from './securityGateway.ts';
import type { BrahmaIdentity } from './types.ts';

const STALE_MS = 24 * 3600 * 1000;
const MAX_PROGRESS = 50;

const isOwner = (i: BrahmaIdentity) => i.role === 'owner' || i.role === 'operator';
const clip = (s: string, n: number) => redactSecrets(String(s || '')).replace(/\s+/g, ' ').trim().slice(0, n);

export function createTaskState(identity: BrahmaIdentity, input: {
  title: string; intent?: string; repo?: string; branch?: string; conversationId?: string;
  pendingSteps?: string[]; approvalsRequired?: string[];
}): { ok: boolean; task?: TaskState; error?: string } {
  if (!isOwner(identity)) return { ok: false, error: 'Owner only.' };
  const title = clip(input.title, 160);
  if (!title) return { ok: false, error: 'title required' };
  const now = new Date().toISOString();
  const task: TaskState = {
    id: newId('task'), title, intent: clip(input.intent || title, 400),
    repo: input.repo ? clip(input.repo, 120) : undefined,
    branch: input.branch ? clip(input.branch, 120) : undefined,
    status: input.approvalsRequired?.length ? 'waiting-approval' : 'active',
    completedSteps: [], pendingSteps: (input.pendingSteps || []).map((s) => clip(s, 160)).slice(0, 30),
    toolResults: [], blockers: [], approvalsRequired: (input.approvalsRequired || []).map((s) => clip(s, 160)).slice(0, 10),
    nextOperation: input.pendingSteps?.[0] ? clip(input.pendingSteps[0], 160) : undefined,
    progress: [{ ts: now, phase: 'task-received', detail: title }],
    conversationId: input.conversationId, createdAt: now, updatedAt: now,
  };
  const s = getStore(); s.taskStates = [task, ...s.taskStates].slice(0, 200); touch();
  audit(identity.id, identity.role, 'task:create', 'allowed', `${task.id} ${title.slice(0, 80)}`);
  return { ok: true, task };
}

function find(id: string): TaskState | undefined { return getStore().taskStates.find((t) => t.id === id); }

/** Progress is recorded on phase change only, so repeated identical updates are not stored. */
export function recordTaskProgress(id: string, phase: string, detail = ''): boolean {
  const t = find(id); if (!t) return false;
  const last = t.progress[t.progress.length - 1];
  if (last && last.phase === phase && last.detail === clip(detail, 200)) return false;
  t.progress.push({ ts: new Date().toISOString(), phase, detail: clip(detail, 200) });
  t.progress = t.progress.slice(-MAX_PROGRESS); t.updatedAt = new Date().toISOString(); touch();
  return true;
}

export function recordToolResult(identity: BrahmaIdentity, id: string, r: { tool: string; ok: boolean; summary: string; commit?: string; completesStep?: string }): { ok: boolean; error?: string } {
  if (!isOwner(identity)) return { ok: false, error: 'Owner only.' };
  const t = find(id); if (!t) return { ok: false, error: 'Task not found.' };
  const summary = clip(r.summary, 240);
  if (looksLikeCredential(summary)) return { ok: false, error: 'Refused: tool summary looks like a credential.' };
  const now = new Date().toISOString();
  t.toolResults.push({ ts: now, tool: clip(r.tool, 60), ok: r.ok, summary });
  t.toolResults = t.toolResults.slice(-50);
  if (r.ok && r.commit && /^[0-9a-f]{7,40}$/.test(r.commit)) t.lastVerifiedCommit = r.commit;
  if (r.ok && r.completesStep) {
    const step = clip(r.completesStep, 160);
    if (t.pendingSteps.includes(step)) {
      t.pendingSteps = t.pendingSteps.filter((s) => s !== step);
      t.completedSteps.push(step);
      t.nextOperation = t.pendingSteps[0];
    }
  }
  if (!r.ok) { t.blockers.push(`${clip(r.tool, 60)} failed: ${summary}`); t.blockers = t.blockers.slice(-20); t.status = 'blocked'; }
  t.updatedAt = now; touch();
  audit(identity.id, identity.role, 'task:tool-result', r.ok ? 'executed' : 'info', `${id} ${clip(r.tool, 60)} ok=${r.ok}`);
  return { ok: true };
}

/** Refused unless the task has no pending steps and at least one ok tool result. */
export function markTaskCompleted(identity: BrahmaIdentity, id: string): { ok: boolean; error?: string } {
  if (!isOwner(identity)) return { ok: false, error: 'Owner only.' };
  const t = find(id); if (!t) return { ok: false, error: 'Task not found.' };
  if (t.pendingSteps.length) return { ok: false, error: `Not complete: ${t.pendingSteps.length} step(s) pending.` };
  if (!t.toolResults.some((r) => r.ok)) return { ok: false, error: 'Not complete: no verified tool result is recorded.' };
  if (t.approvalsRequired.length) return { ok: false, error: `Not complete: owner approval still required (${t.approvalsRequired.join('; ')}).` };
  t.status = 'completed'; t.updatedAt = new Date().toISOString(); touch();
  audit(identity.id, identity.role, 'task:completed', 'executed', id);
  return { ok: true };
}

/** A task that has not been updated for 24 h is reported as interrupted, never as completed. */
export function effectiveTaskStatus(t: TaskState, now = Date.now()): string {
  if ((t.status === 'active' || t.status === 'waiting-approval' || t.status === 'blocked') && now - Date.parse(t.updatedAt) > STALE_MS) return 'interrupted';
  return t.status;
}

export function activeTaskState(identity: BrahmaIdentity): TaskState | undefined {
  if (!isOwner(identity)) return undefined;
  return getStore().taskStates.find((t) => effectiveTaskStatus(t) !== 'completed' && effectiveTaskStatus(t) !== 'failed');
}

export function listTaskStates(identity: BrahmaIdentity): TaskState[] {
  return isOwner(identity) ? getStore().taskStates : [];
}

/**
 * Deterministic status answer built only from recorded fields. It leads with the
 * direct answer. It never says "complete" unless markTaskCompleted() accepted it.
 */
export function taskStatusAnswer(t: TaskState, bangla: boolean): string {
  const status = effectiveTaskStatus(t);
  const lines: string[] = [];
  if (status === 'completed') {
    lines.push(bangla ? `"${t.title}" কাজটি সম্পন্ন হয়েছে।` : `"${t.title}" is complete.`);
  } else {
    const rem = t.pendingSteps.length;
    lines.push(bangla
      ? `"${t.title}" এখনও শেষ হয়নি (অবস্থা: ${status})।`
      : `"${t.title}" is not finished yet (status: ${status}).`);
    if (rem) lines.push(bangla ? `বাকি আছে: ${t.pendingSteps.join('; ')}।` : `Still pending: ${t.pendingSteps.join('; ')}.`);
  }
  if (t.completedSteps.length) lines.push(bangla ? `সম্পন্ন: ${t.completedSteps.join('; ')}।` : `Done: ${t.completedSteps.join('; ')}.`);
  if (t.lastVerifiedCommit) lines.push(bangla ? `শেষ যাচাই করা কমিট: ${t.lastVerifiedCommit}।` : `Last verified commit: ${t.lastVerifiedCommit}.`);
  const okTools = t.toolResults.filter((r) => r.ok).slice(-3);
  if (okTools.length) lines.push(bangla ? `যাচাই: ${okTools.map((r) => `${r.tool} — ${r.summary}`).join('; ')}।` : `Verified by: ${okTools.map((r) => `${r.tool} (${r.summary})`).join('; ')}.`);
  if (t.blockers.length) lines.push(bangla ? `বাধা: ${t.blockers.slice(-3).join('; ')}।` : `Blockers: ${t.blockers.slice(-3).join('; ')}.`);
  if (t.approvalsRequired.length) lines.push(bangla ? `আপনার অনুমোদন লাগবে: ${t.approvalsRequired.join('; ')}।` : `Needs your approval: ${t.approvalsRequired.join('; ')}.`);
  if (t.nextOperation && status !== 'completed') lines.push(bangla ? `পরের ধাপ: ${t.nextOperation}।` : `Next: ${t.nextOperation}.`);
  if (!t.toolResults.length) lines.push(bangla ? 'কোনো টুলের যাচাই ফলাফল রেকর্ড নেই।' : 'No verified tool result is recorded for this task.');
  return lines.join(' ');
}

/** Active task if any, otherwise the most recently updated task (so "did you finish?" after completion still answers). */
export function latestTaskState(identity: BrahmaIdentity): TaskState | undefined {
  if (!isOwner(identity)) return undefined;
  return [...getStore().taskStates].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
}
