/**
 * ALO BRAHMA — Multi-agent task lifecycle + supervisor (Stages 3/5).
 * Agents: catalog.ts defines them. Execution = orchestrator executeCommand
 * scoped to the agent (its tools are enforced by policy RBAC role=agent);
 * supervisor then verifies health and only then marks completed.
 */
import { getStore, touch, newId, type AgentTask } from './store.ts';
import { AGENTS } from './catalog.ts';
import { executeCommand } from './orchestrator.ts';
import { getHealthSnapshot } from './health.ts';
import { audit } from './audit.ts';
import type { BrahmaIdentity } from './types.ts';

export function listAgentTasks(): AgentTask[] { return getStore().agentTasks; }
export function agentConfig(id: string) { return getStore().agentConfigs[id] || {}; }

export function runAgentTask(identity: BrahmaIdentity, agentId: string, title: string): { ok: boolean; task?: AgentTask; error?: string } {
  const agent = AGENTS.find((a) => a.id === agentId);
  if (!agent) return { ok: false, error: `Unknown agent '${agentId}'.` };
  const cfg = agentConfig(agentId);
  if (cfg.enabled === false) return { ok: false, error: `Agent '${agentId}' is disabled by owner config.` };
  const task: AgentTask = {
    id: newId('task'), title: title.slice(0, 300), agentId,
    status: 'queued', steps: ['Queued', `Assigned to ${agent.name}`, `Tools allowed: ${agent.tools.join(', ')}`],
    result: '', evidence: '', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
  const s = getStore();
  s.agentTasks = [task, ...s.agentTasks].slice(0, 100); touch();

  // Tool-scope enforcement: agent identity may only request auto-level work.
  const agentIdentity: BrahmaIdentity = {
    ...identity, id: `agent:${agentId}`, role: 'agent', source: `agent:${agentId}`,
    context: { ...identity.context },
  };
  task.status = 'running'; task.steps.push('Running via Security Gateway (agent role)'); touch();
  const rec = executeCommand(agentIdentity, title, { agentId });
  task.steps.push(...rec.steps.map((st) => `${st.status}: ${st.title} — ${st.summary}`));
  if (rec.status === 'awaiting-approval') {
    task.status = 'waiting-approval';
    task.result = `Waiting for owner approval. ${rec.result}`;
    task.evidence = rec.decisionSummary;
  } else if (rec.status === 'completed') {
    // Supervisor verification step — completion only after health re-check.
    const h = getHealthSnapshot();
    task.steps.push(`Supervisor verify: health=${h.status} RAM=${h.memUsedPct}%`);
    if (h.status === 'critical') {
      task.status = 'failed'; task.result = 'Supervisor verification FAILED (critical health) — result not reported as success.';
    } else {
      task.status = 'completed'; task.result = rec.result;
    }
    task.evidence = rec.decisionSummary;
  } else {
    task.status = 'failed'; task.result = rec.result; task.evidence = rec.decisionSummary;
  }
  task.updatedAt = new Date().toISOString(); touch();
  audit(identity.id, identity.role, `agent:task:${agentId}`, task.status === 'completed' ? 'executed' : 'info', `${task.title} -> ${task.status}`);
  return { ok: true, task };
}

export function cancelAgentTask(id: string): boolean {
  const t = getStore().agentTasks.find((x) => x.id === id);
  if (!t) return false;
  t.status = 'cancelled'; t.updatedAt = new Date().toISOString(); touch();
  return true;
}
export function rollbackAgentTask(id: string): boolean {
  const t = getStore().agentTasks.find((x) => x.id === id);
  if (!t) return false;
  t.status = 'rolled-back'; t.steps.push('Rolled back by owner'); t.updatedAt = new Date().toISOString(); touch();
  return true;
}
