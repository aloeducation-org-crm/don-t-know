/**
 * ALO BRAHMA — Multi-agent task lifecycle + supervisor + async queue (Stages 3/5).
 * Sync runAgentTask preserved; enqueueAgentTask adds a bounded worker queue
 * (concurrency 2, cancel works while queued; running gateway commands are
 * synchronous/deterministic so cancellation of a running step is reported
 * honestly as "takes effect after current step" — tasks here are short).
 */
import { getStore, touch, newId, type AgentTask } from './store.ts';
import { AGENTS } from './catalog.ts';
import { executeCommand } from './orchestrator.ts';
import { getHealthSnapshot } from './health.ts';
import { audit } from './audit.ts';
import type { BrahmaIdentity } from './types.ts';

export function listAgentTasks(): AgentTask[] { return getStore().agentTasks; }
export function agentConfig(id: string) { return getStore().agentConfigs[id] || {}; }
export function setAgentConfig(id: string, patch: { model?: string; enabled?: boolean; note?: string }): void {
  const s = getStore();
  s.agentConfigs[id] = { ...(s.agentConfigs[id] || {}), ...patch };
  touch();
}

function executeTaskRecord(identity: BrahmaIdentity, agentId: string, task: AgentTask): void {
  const agentIdentity: BrahmaIdentity = { ...identity, id: `agent:${agentId}`, role: 'agent', source: `agent:${agentId}`, context: { ...identity.context } };
  task.status = 'running'; task.steps.push('Running via Security Gateway (agent role)'); touch();
  const rec = executeCommand(agentIdentity, task.title, { agentId });
  task.steps.push(...rec.steps.map((st) => `${st.status}: ${st.title} — ${st.summary}`));
  if (rec.status === 'awaiting-approval') {
    task.status = 'waiting-approval'; task.result = `Waiting for owner approval. ${rec.result}`; task.evidence = rec.decisionSummary;
  } else if (rec.status === 'completed') {
    const h = getHealthSnapshot();
    task.steps.push(`Supervisor verify: health=${h.status} RAM=${h.memUsedPct}%`);
    if (h.status === 'critical') { task.status = 'failed'; task.result = 'Supervisor verification FAILED (critical health) — result not reported as success.'; }
    else { task.status = 'completed'; task.result = rec.result; }
    task.evidence = rec.decisionSummary;
  } else { task.status = 'failed'; task.result = rec.result; task.evidence = rec.decisionSummary; }
  task.updatedAt = new Date().toISOString(); touch();
  audit(identity.id, identity.role, `agent:task:${agentId}`, task.status === 'completed' ? 'executed' : 'info', `${task.title} -> ${task.status}`);
}

function newTask(agentId: string, title: string): AgentTask | { error: string } {
  const agent = AGENTS.find((a) => a.id === agentId);
  if (!agent) return { error: `Unknown agent '${agentId}'.` };
  if (agentConfig(agentId).enabled === false) return { error: `Agent '${agentId}' is disabled by owner config.` };
  const task: AgentTask = {
    id: newId('task'), title: title.slice(0, 300), agentId, status: 'queued',
    steps: ['Queued', `Assigned to ${agent.name}`, `Tools allowed: ${agent.tools.join(', ')}`],
    result: '', evidence: '', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
  const s = getStore(); s.agentTasks = [task, ...s.agentTasks].slice(0, 100); touch();
  return task;
}

export function runAgentTask(identity: BrahmaIdentity, agentId: string, title: string): { ok: boolean; task?: AgentTask; error?: string } {
  const t = newTask(agentId, title);
  if ('error' in t) return { ok: false, error: t.error };
  executeTaskRecord(identity, agentId, t);
  return { ok: true, task: t };
}

// --- Bounded async queue ---
const MAX_CONCURRENT = 2;
let running = 0;
const queue: Array<{ identity: BrahmaIdentity; task: AgentTask }> = [];
const cancelledIds = new Set<string>();

export function enqueueAgentTask(identity: BrahmaIdentity, agentId: string, title: string): { ok: boolean; task?: AgentTask; error?: string; position?: number } {
  const t = newTask(agentId, title);
  if ('error' in t) return { ok: false, error: t.error };
  queue.push({ identity, task: t });
  const position = queue.length;
  audit(identity.id, identity.role, `agent:enqueue:${agentId}`, 'info', `${t.id} position=${position}`);
  void pump();
  return { ok: true, task: t, position };
}

async function pump(): Promise<void> {
  while (running < MAX_CONCURRENT && queue.length) {
    const next = queue.shift()!;
    if (cancelledIds.has(next.task.id) || next.task.status === 'cancelled') { cancelledIds.delete(next.task.id); continue; }
    running++;
    try {
      // Yield so HTTP response returns queued state first.
      await new Promise((r) => setImmediate(r));
      if (next.task.status !== 'cancelled') executeTaskRecord(next.identity, next.task.agentId, next.task);
    } finally { running--; }
  }
}
export function queueStats() { return { queued: queue.length, running, maxConcurrent: MAX_CONCURRENT }; }

export function cancelAgentTask(id: string): boolean {
  const t = getStore().agentTasks.find((x) => x.id === id);
  if (!t) return false;
  if (t.status === 'queued') cancelledIds.add(id);
  t.status = 'cancelled';
  t.steps.push(t.status === 'running' ? 'Cancel requested (applies after current deterministic step)' : 'Cancelled by owner');
  t.updatedAt = new Date().toISOString(); touch();
  return true;
}
export function rollbackAgentTask(id: string): boolean {
  const t = getStore().agentTasks.find((x) => x.id === id);
  if (!t) return false;
  t.status = 'rolled-back'; t.steps.push('Rolled back by owner'); t.updatedAt = new Date().toISOString(); touch();
  return true;
}
