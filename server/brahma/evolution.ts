/**
 * ALO BRAHMA — Self-Evolution Engine
 *
 * Research-grounded agent patterns implemented WITHOUT breaking the standing
 * security constitution (no root, no self-granted privilege, gateway-first):
 *  - ReAct (Yao et al. 2022): bounded Thought→Action→Observation loop over
 *    read-only allowlisted tools; every action authorized via policy matrix.
 *  - LLMCompiler (2023) + ReWOO (2023): compile a goal into a DAG plan,
 *    execute independent steps in parallel waves, synthesize results.
 *    Parallelism is bounded (waves + concurrency cap) — no uncontrolled
 *    multi-agent fan-out.
 *  - Tree of Thoughts (2023): bounded beam evaluation of candidate
 *    approaches with deterministic scoring; winner is NEVER auto-executed
 *    when it needs approval.
 *  - Self-Refine (2023) + "LLMs Cannot Self-Correct" (2023): refine loops
 *    accept a revision ONLY when an external/deterministic verifier score
 *    strictly improves. Blind self-approval is refused by construction.
 *  - Reflexion (2023): episodic lessons stored in the ONE memory system and
 *    recalled on similar tasks.
 *  - MemGPT (2023) + "Lost in the Middle" (2023): tiered working memory —
 *    pinned first+last items survive eviction (position-bias mitigation).
 *  - Voyager (2023): skill library grows from verified runs via the existing
 *    Crucible (scan → stage → sandbox test). Promotion stays owner-only.
 *  - CodeAct (2024): code-as-action runs ONLY in an isolated copy / the
 *    existing sandbox runner — never on the host, never arbitrary shell.
 *
 * Self-rewrite pipeline (the "AI rewrites its own code" ask, made safe):
 *   propose → stage in isolated repo copy → type-check there → owner
 *   approval (single-use capability token) → apply → re-verify live →
 *   automatic rollback on any failure. Security-critical files are BANNED
 *   from self-edit and refused + audited. The AI never touches the live
 *   tree directly, never edits security policy/approvals/audit/auth, and
 *   never pushes anywhere.
 *
 * "Super-admin" ask, made safe: the privilege broker. The AI may REQUEST
 * an elevated action with justification; only the owner decides; a grant
 * yields a time-boxed single-use capability token; execution still goes
 * through registered gateway handlers. The AI holds no admin credentials
 * and cannot self-grant — enforced in code, not just documented.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { audit, auditStats, verifyChain } from './audit.ts';
import { authorize, classifyCommand } from './policy.ts';
import { createApproval, listApprovals } from './approvals.ts';
import { scanPromptInjection, redactSecrets } from './securityGateway.ts';
import { authorizeApprovedExecution } from './approvals.ts';
import { addMemory, listMemories } from './memoryEngine.ts';
import { looksLikeCredential } from './securityGateway.ts';
import { stageSkill, listSkills, scanSkill } from './skillCrucible.ts';
import { runSkillTest } from './sandboxRunner.ts';
import { getStore, touch, newId, sha256, storeStats } from './store.ts';
import type { SelfEditProposal, PrivilegeRecord, EvolutionRun } from './store.ts';
import type { BrahmaIdentity } from './types.ts';
import { executeHostOperation } from './hostExecutor.ts';
import { exportMemories } from './memoryEngine.ts';

const execFileP = promisify(execFile);
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAX_CONTENT_CHARS = 262_144;
const MAX_RATIONALE_CHARS = 500;
const MAX_STEPS = 8;
const MAX_WAVE_CONCURRENCY = 3;

// ---------------------------------------------------------------- utilities
function recordRun(kind: EvolutionRun['kind'], goal: string, summary: string, ok: boolean): void {
  const store = getStore();
  store.evolutionRuns.push({ id: newId('evo'), kind, goal: redactSecrets(goal).slice(0, 240), summary: redactSecrets(summary).slice(0, 500), ok, createdAt: new Date().toISOString() });
  if (store.evolutionRuns.length > 200) store.evolutionRuns.splice(0, store.evolutionRuns.length - 200);
  touch();
}

function lineDiffPreview(oldText: string, newText: string): string {
  const a = oldText.split('\n');
  const b = newText.split('\n');
  if (a.length > 5000 || b.length > 5000) return `[large file: ${a.length} -> ${b.length} lines; diff preview skipped]`;
  const count = (lines: string[]) => { const m = new Map<string, number>(); for (const l of lines) m.set(l, (m.get(l) || 0) + 1); return m; };
  const ca = count(a); const cb = count(b);
  const added: string[] = []; const removed: string[] = [];
  for (const [l, n] of cb) { const d = n - (ca.get(l) || 0); for (let i = 0; i < d && added.length < 20; i++) added.push(l); }
  for (const [l, n] of ca) { const d = n - (cb.get(l) || 0); for (let i = 0; i < d && removed.length < 20; i++) removed.push(l); }
  const parts = [`${a.length} -> ${b.length} lines`];
  if (removed.length) parts.push('REMOVED:\n' + removed.map((l) => `- ${l.slice(0, 160)}`).join('\n'));
  if (added.length) parts.push('ADDED:\n' + added.map((l) => `+ ${l.slice(0, 160)}`).join('\n'));
  if (!added.length && !removed.length) parts.push('(multiset-identical lines — reorder or whitespace only)');
  return parts.join('\n');
}

// ---------------------------------------------------------------- tiered memory (MemGPT + Lost-in-the-Middle)
export interface WorkingItem { id: string; text: string; ts: string; pinned?: boolean }

/**
 * Apply the working-set capacity policy. Items are chronological (oldest
 * first). The first and last items are PINNED (position-bias mitigation:
 * critical openers/closers survive), as are explicitly pinned items; the
 * remaining slots go to the most recent items. Evicted items are returned
 * for page-out to episodic memory by the caller.
 */
export function applyWorkingSet<T extends WorkingItem>(items: T[], capacity: number): { kept: T[]; evicted: T[] } {
  const cap = Math.max(2, Math.min(64, Math.floor(capacity) || 8));
  if (items.length <= cap) return { kept: [...items], evicted: [] };
  const pinnedIdx = new Set<number>([0, items.length - 1]);
  items.forEach((it, i) => { if (it.pinned) pinnedIdx.add(i); });
  const keptIdx = new Set<number>(pinnedIdx);
  for (let i = items.length - 1; i >= 0 && keptIdx.size < cap; i--) keptIdx.add(i);
  const kept: T[] = []; const evicted: T[] = [];
  items.forEach((it, i) => (keptIdx.has(i) ? kept : evicted).push(it));
  return { kept, evicted };
}

// ---------------------------------------------------------------- Reflexion lessons
function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'task';
}

export function recordLesson(task: string, outcome: 'success' | 'failure', lesson: string): { ok: boolean; error?: string } {
  const raw = String(lesson || '');
  // Secret check on the RAW input first (redaction would hide the evidence).
  if (looksLikeCredential(raw)) {
    audit('brahma', 'agent', 'evolution:lesson', 'denied', 'Secret-like lesson refused (never stored).');
    return { ok: false, error: 'Refused: lesson looks like a secret. Secrets are never stored in memory.' };
  }
  const clean = redactSecrets(raw).trim();
  if (!clean) return { ok: false, error: 'Lesson text required.' };
  addMemory({ type: 'operational', key: `lesson:${slug(task)}`, value: `[${outcome}] ${clean.slice(0, 600)} (task: ${redactSecrets(task).slice(0, 160)})`, source: 'reflexion', verified: outcome === 'success' });
  audit('brahma', 'agent', 'evolution:lesson', 'allowed', `Lesson recorded for "${redactSecrets(task).slice(0, 80)}" (${outcome}).`);
  return { ok: true };
}

export function recallLessons(query: string, limit = 5): Array<{ key: string; value: string; verified: boolean }> {
  const q = query.toLowerCase();
  const tokens = q.split(/\W+/).filter((t) => t.length > 2);
  return listMemories('operational')
    .filter((m) => m.key.startsWith('lesson:'))
    .filter((m) => !tokens.length || tokens.some((t) => `${m.key} ${m.value}`.toLowerCase().includes(t)))
    .slice(0, Math.max(1, Math.min(20, limit)))
    .map((m) => ({ key: m.key, value: m.value, verified: Boolean(m.verified) }));
}

// ---------------------------------------------------------------- tool registry (ReAct + Planner share this)
interface EvoTool { name: string; actionText: string; run: (input: string) => Promise<unknown> | unknown }

export const EVO_TOOLS: EvoTool[] = [
  {
    name: 'health.check', actionText: 'evolution run check system health status',
    run: () => ({ store: storeStats(), auditChainOk: verifyChain().ok, audit: auditStats() }),
  },
  {
    name: 'memory.search', actionText: 'evolution run memory search knowledge',
    run: (input: string) => {
      const hits = listMemories(undefined, input).slice(0, 5).map((m) => ({ key: m.key, type: m.type, value: m.value.slice(0, 200) }));
      return { mode: 'lexical', note: 'Keyword match over the memory index — NOT semantic embedding search.', hits };
    },
  },
  {
    name: 'lessons.recall', actionText: 'evolution run recall lessons',
    run: (input: string) => ({ lessons: recallLessons(input) }),
  },
  {
    name: 'skills.list', actionText: 'evolution run list skills',
    run: () => ({ skills: listSkills().map((s) => ({ name: s.manifest.name, status: s.status })) }),
  },
  {
    name: 'evolution.status', actionText: 'evolution run status',
    run: () => ({ proposals: getStore().selfEditProposals.map((p) => ({ id: p.id, targetPath: p.targetPath, status: p.status })), privileges: listPrivilegeRequests().map((p) => ({ id: p.id, action: p.action, status: p.status })) }),
  },
];

function routeTool(text: string): EvoTool {
  const t = text.toLowerCase();
  if (/lesson|learn|mistake|reflect/.test(t)) return EVO_TOOLS.find((x) => x.name === 'lessons.recall')!;
  if (/skill/.test(t)) return EVO_TOOLS.find((x) => x.name === 'skills.list')!;
  if (/memory|remember|know|recall past/.test(t)) return EVO_TOOLS.find((x) => x.name === 'memory.search')!;
  if (/health|system status|\bram\b|\bcpu\b/.test(t)) return EVO_TOOLS.find((x) => x.name === 'health.check')!;
  if (/proposal|privilege|self-?edit|evolution (status|proposals)/.test(t)) return EVO_TOOLS.find((x) => x.name === 'evolution.status')!;
  return EVO_TOOLS.find((x) => x.name === 'health.check')!;
}

// ---------------------------------------------------------------- ReAct loop
export interface ReActStep { step: number; thought: string; action: string; tool: string; observation: string; authorized: boolean; ms: number }

export async function runReAct(identity: BrahmaIdentity, goal: string, opts: { maxSteps?: number } = {}): Promise<{
  ok: boolean; blocked?: boolean; error?: string; trace: ReActStep[]; selectionNote: string; stepsUsed: number;
}> {
  const cleanGoal = String(goal || '').trim();
  if (!cleanGoal) return { ok: false, error: 'goal required', trace: [], selectionNote: '', stepsUsed: 0 };
  const inj = scanPromptInjection(cleanGoal);
  if (inj.blocked) {
    audit(identity.id, identity.role, 'evolution:react', 'denied', `Injection pattern in goal refused: ${inj.findings.join('; ')}`);
    return { ok: false, blocked: true, error: `Goal refused — prompt-injection pattern detected (${inj.findings.join('; ')}).`, trace: [], selectionNote: '', stepsUsed: 0 };
  }
  const maxSteps = Math.max(1, Math.min(MAX_STEPS, Math.floor(opts.maxSteps || 6)));
  // Deterministic keyword routing (honest: no LLM tool-selection is claimed
  // when no provider is configured; the loop itself is the ReAct pattern).
  const primary = routeTool(cleanGoal);
  const candidates: EvoTool[] = [primary];
  for (const t of EVO_TOOLS) if (!candidates.includes(t)) candidates.push(t);
  const trace: ReActStep[] = [];
  audit(identity.id, identity.role, 'evolution:react', 'allowed', `ReAct run started (budget ${maxSteps}): ${redactSecrets(cleanGoal).slice(0, 160)}`);
  for (let i = 0; i < maxSteps; i++) {
    const tool = candidates[Math.min(i, candidates.length - 1)];
    const auth = authorize(identity, tool.actionText);
    const t0 = Date.now();
    let observation: string;
    if (auth.decision !== 'allow') {
      observation = `REFUSED by policy (${auth.decision}): ${auth.reason}`;
      trace.push({ step: i + 1, thought: `Use ${tool.name} to progress goal "${cleanGoal.slice(0, 80)}"`, action: tool.actionText, tool: tool.name, observation, authorized: false, ms: Date.now() - t0 });
      break;
    }
    try {
      const out = await tool.run(cleanGoal);
      observation = redactSecrets(JSON.stringify(out)).slice(0, 600);
    } catch (e) {
      observation = `Tool error: ${redactSecrets(String(e)).slice(0, 300)}`;
    }
    trace.push({ step: i + 1, thought: `Use ${tool.name} to progress goal "${cleanGoal.slice(0, 80)}"`, action: tool.actionText, tool: tool.name, observation, authorized: true, ms: Date.now() - t0 });
    // Stop after the routed primary tool + one corroborating read, unless
    // the goal spans multiple domains (then use the full budget/candidates).
    if (i >= 1) {
      const multiDomain = /health/.test(cleanGoal.toLowerCase()) && /memory|lesson|skill/.test(cleanGoal.toLowerCase());
      if (!multiDomain) break;
    }
    if (i + 1 >= candidates.length) break;
  }
  const ok = trace.length > 0 && trace.every((s) => s.authorized);
  recordRun('react', cleanGoal, `${trace.length} step(s) via ${trace.map((s) => s.tool).join(', ') || 'none'}`, ok);
  audit(identity.id, identity.role, 'evolution:react', ok ? 'allowed' : 'denied', `ReAct run finished: ${trace.length} step(s), ok=${ok}.`);
  return { ok, trace, selectionNote: 'Tool selection is deterministic keyword routing over an allowlisted read-only registry. No LLM tool-choice is claimed without a configured provider.', stepsUsed: trace.length };
}

// ---------------------------------------------------------------- Planner (LLMCompiler DAG + ReWOO waves)
export interface PlanStep { id: string; title: string; action: string; tool?: string; dependsOn?: string[] }

export function compilePlan(steps: PlanStep[]): { ok: boolean; error?: string; waves?: string[][] } {
  if (!Array.isArray(steps) || !steps.length) return { ok: false, error: 'plan steps required (non-empty array)' };
  const ids = new Set<string>();
  for (const s of steps) {
    if (!s.id || ids.has(s.id)) return { ok: false, error: `duplicate or missing step id: ${s.id || '(empty)'}` };
    ids.add(s.id);
  }
  for (const s of steps) for (const d of s.dependsOn || []) {
    if (!ids.has(d)) return { ok: false, error: `step ${s.id} depends on unknown step ${d}` };
    if (d === s.id) return { ok: false, error: `step ${s.id} depends on itself` };
  }
  const done = new Set<string>(); const waves: string[][] = []; const byId = new Map(steps.map((s) => [s.id, s]));
  let remaining = new Set(ids);
  while (remaining.size) {
    const wave = [...remaining].filter((id) => (byId.get(id)!.dependsOn || []).every((d) => done.has(d)));
    if (!wave.length) return { ok: false, error: 'cycle detected in plan dependencies' };
    waves.push(wave);
    for (const id of wave) { done.add(id); remaining.delete(id); }
  }
  return { ok: true, waves };
}

export async function executePlan(identity: BrahmaIdentity, goal: string, steps: PlanStep[], opts: { timeoutMs?: number; retries?: number; cancelled?: boolean } = {}): Promise<{
  ok: boolean; error?: string; waves?: string[][]; results: Array<{ id: string; title: string; status: string; detail: string }>;
}> {
  const compiled = compilePlan(steps);
  if (!compiled.ok) return { ok: false, error: compiled.error, results: [] };
  const waves = compiled.waves!;
  const byId = new Map(steps.map((s) => [s.id, s]));
  const results = new Map<string, { id: string; title: string; status: string; detail: string }>();
  const inj = scanPromptInjection(String(goal || '') + ' ' + steps.map((s) => s.title).join(' '));
  if (inj.blocked) {
    audit(identity.id, identity.role, 'evolution:plan', 'denied', `Plan refused — injection pattern: ${inj.findings.join('; ')}`);
    return { ok: false, error: `Plan refused — prompt-injection pattern detected (${inj.findings.join('; ')}).`, waves, results: [] };
  }
  audit(identity.id, identity.role, 'evolution:plan', 'allowed', `Plan compiled: ${waves.length} wave(s), ${steps.length} step(s). Goal: ${redactSecrets(String(goal)).slice(0, 120)}`);
  for (const wave of waves) {
    if (opts.cancelled) {
      for (const id of wave) if (!results.has(id)) results.set(id, { id, title: byId.get(id)!.title, status: 'cancelled', detail: 'Cancelled by request before execution (fail-closed stop).' });
      continue;
    }
    const runnable = wave.filter((id) => !(byId.get(id)!.dependsOn || []).some((d) => results.get(d)?.status !== 'completed'));
    const blockedByDep = wave.filter((id) => !runnable.includes(id));
    for (const id of blockedByDep) results.set(id, { id, title: byId.get(id)!.title, status: 'blocked-dependency', detail: 'A dependency did not complete; skipping (fail-closed chain).' });
    // bounded parallelism within the wave; per-step timeout + bounded retries (failed steps only)
    const stepTimeoutMs = Math.max(50, Math.min(120_000, Math.floor(opts.timeoutMs || 30_000)));
    const maxAttempts = 1 + Math.max(0, Math.min(2, Math.floor(opts.retries || 0)));
    for (let i = 0; i < runnable.length; i += MAX_WAVE_CONCURRENCY) {
      const chunk = runnable.slice(i, i + MAX_WAVE_CONCURRENCY);
      await Promise.all(chunk.map(async (id) => {
        const step = byId.get(id)!;
        let last: { status: string; detail: string } | undefined;
        for (let attempt = 1; attempt <= maxAttempts; attempt++) {
          const suffix = attempt > 1 ? ` (after ${attempt} attempts)` : '';
          const tool = step.tool ? EVO_TOOLS.find((t) => t.name === step.tool) : routeTool(`${step.title} ${step.action}`);
          if (!tool) { last = { status: 'failed', detail: `Unknown tool '${step.tool}'${suffix}` }; continue; }
          const auth = authorize(identity, step.action || tool.actionText);
          if (auth.decision === 'deny') { last = { status: 'denied', detail: auth.reason }; break; }
          if (auth.decision === 'need-approval') { last = { status: 'needs-approval', detail: `Approval-level step not executed: ${auth.reason}` }; break; }
          try {
            const out = await Promise.race([
              Promise.resolve().then(() => tool.run(goal)),
              new Promise<never>((_, rej) => setTimeout(() => rej(new Error(`step timeout (${stepTimeoutMs}ms)`)), stepTimeoutMs)),
            ]);
            last = { status: 'completed', detail: redactSecrets(JSON.stringify(out)).slice(0, 400) };
            break;
          } catch (e) {
            last = { status: 'failed', detail: `${redactSecrets(String(e)).slice(0, 260)}${attempt < maxAttempts ? ' — retrying…' : suffix}` };
          }
        }
        results.set(id, { id, title: step.title, status: last!.status, detail: last!.detail });
      }));
    }
  }
  const ordered = [...results.values()];
  const ok = ordered.every((r) => r.status === 'completed');
  recordRun('plan', String(goal), `${ordered.filter((r) => r.status === 'completed').length}/${ordered.length} steps completed across ${waves.length} wave(s)`, ok);
  audit(identity.id, identity.role, 'evolution:plan', ok ? 'allowed' : 'denied', `Plan execution finished: ${ordered.map((r) => `${r.id}:${r.status}`).join(', ')}`);
  return { ok, waves, results: ordered };
}

/** Real derived metrics from persisted evolution runs/proposals/privileges (no fabricated telemetry). */
export function evolutionMetrics(): {
  runs: { total: number; ok: number; failed: number; byKind: Record<string, { total: number; ok: number }> };
  selfEdits: Record<string, number>; privileges: Record<string, number>;
  lessonsStored: number; generatedAt: string;
} {
  const store = getStore();
  const byKind: Record<string, { total: number; ok: number }> = {};
  let ok = 0;
  for (const r of store.evolutionRuns) {
    byKind[r.kind] = byKind[r.kind] || { total: 0, ok: 0 };
    byKind[r.kind].total++;
    if (r.ok) { byKind[r.kind].ok++; ok++; }
  }
  const countBy = <T extends { status: string }>(arr: T[]): Record<string, number> => {
    const o: Record<string, number> = {};
    for (const x of arr) o[x.status] = (o[x.status] || 0) + 1;
    return o;
  };
  return {
    runs: { total: store.evolutionRuns.length, ok, failed: store.evolutionRuns.length - ok, byKind },
    selfEdits: countBy(store.selfEditProposals),
    privileges: countBy(listPrivilegeRequests()),
    lessonsStored: listMemories('operational').filter((m) => m.key.startsWith('lesson:')).length,
    generatedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------- Tree of Thoughts (bounded)
export interface TotCandidate { title: string; approach: string; actionText?: string }

export function exploreCandidates(identity: BrahmaIdentity, goal: string, candidates: TotCandidate[], opts: { maxBeams?: number } = {}): {
  ok: boolean; error?: string; ranked: Array<TotCandidate & { score: number; rationale: string; needsApproval: boolean; denied: boolean }>; winner?: string; needsApproval?: boolean;
} {
  if (!Array.isArray(candidates) || !candidates.length) return { ok: false, error: 'candidates required', ranked: [] };
  const maxBeams = Math.max(1, Math.min(5, Math.floor(opts.maxBeams || 3)));
  const pool = candidates.slice(0, maxBeams * 2); // consider at most 2x beams, evaluate all in pool
  const goalTokens = new Set(String(goal).toLowerCase().split(/\W+/).filter((t) => t.length > 2));
  const ranked = pool.map((c) => {
    const rule = classifyCommand(c.actionText || c.approach);
    const denied = rule.level === 'denied';
    const needsApproval = rule.level === 'approval' || rule.level === 'manual' || rule.level === 'policy';
    const tokens = new Set(`${c.title} ${c.approach}`.toLowerCase().split(/\W+/).filter((t) => t.length > 2));
    const overlap = [...goalTokens].filter((t) => tokens.has(t)).length;
    const coverage = goalTokens.size ? overlap / goalTokens.size : 0;
    let score = Math.round(coverage * 70);
    if (rule.level === 'auto') score += 20;
    if (needsApproval) score -= 15;
    if (denied) score = -999;
    const len = c.approach.length;
    if (len < 10) score -= 10;
    return {
      ...c, score,
      rationale: denied ? `DENIED by policy (${rule.id}) — never selectable.`
        : `goal-token coverage ${Math.round(coverage * 100)}%, level=${rule.level}${needsApproval ? ', owner approval required before execution' : ''}`,
      needsApproval, denied,
    };
  }).sort((a, b) => b.score - a.score).slice(0, maxBeams);
  const winner = ranked.find((r) => !r.denied);
  audit(identity.id, identity.role, 'evolution:tot', 'allowed', `ToT evaluated ${pool.length} candidate(s); winner: ${winner ? winner.title : 'none (all denied)'}.`);
  recordRun('tot', String(goal), `winner=${winner ? winner.title : 'none'}`, Boolean(winner));
  return { ok: true, ranked, winner: winner?.title, needsApproval: winner?.needsApproval ?? false };
}

// ---------------------------------------------------------------- Self-Refine (verifier-gated)
function textScore(text: string, required: string[], bannedRes: RegExp[]): { score: number; failures: string[] } {
  const failures: string[] = [];
  if (scanPromptInjection(text).blocked) return { score: 0, failures: ['prompt-injection pattern present'] };
  if (!text.trim()) return { score: 0, failures: ['empty text'] };
  let score = 100;
  const lower = text.toLowerCase();
  for (const r of required) if (!lower.includes(r.toLowerCase())) { score -= 25; failures.push(`missing required: "${r.slice(0, 40)}"`); }
  for (const b of bannedRes) if (b.test(text)) { score -= 15; failures.push(`banned pattern present: ${b.source.slice(0, 40)}`); }
  if (text.length > 20_000) { score -= 10; failures.push('overlength (>20000 chars)'); }
  return { score: Math.max(0, score), failures };
}

export function selfRefineText(identity: BrahmaIdentity, text: string, opts: { maxIters?: number; requiredIncludes?: string[]; bannedPatterns?: string[] } = {}): {
  ok: boolean; blocked?: boolean; error?: string; finalText?: string; improved: boolean; accepted: boolean;
  iterations: Array<{ iter: number; score: number; failures: string[] }>;
} {
  const src = String(text || '');
  if (scanPromptInjection(src).blocked) {
    audit(identity.id, identity.role, 'evolution:refine', 'denied', 'Refine refused: input contains prompt-injection pattern (refining attacker text into cleaner form is not offered).');
    return { ok: false, blocked: true, error: 'Refused: input contains a prompt-injection pattern. Attacker text is never refined.', improved: false, accepted: false, iterations: [] };
  }
  const required = (opts.requiredIncludes || []).map(String).filter(Boolean).slice(0, 10);
  const bannedRes: RegExp[] = [];
  for (const p of (opts.bannedPatterns || []).map(String).slice(0, 10)) { try { bannedRes.push(new RegExp(p, 'i')); } catch { /* invalid pattern ignored */ } }
  const maxIters = Math.max(1, Math.min(5, Math.floor(opts.maxIters || 3)));
  let best = src; let bestScore = textScore(src, required, bannedRes);
  const iterations = [{ iter: 0, score: bestScore.score, failures: bestScore.failures }];
  let current = src;
  for (let i = 1; i <= maxIters; i++) {
    let next = current;
    // deterministic refine operators (explicit, auditable — no hidden rewriting)
    if (bannedRes.length) next = next.split('\n').filter((l) => !bannedRes.some((b) => b.test(l))).join('\n');
    const lower = next.toLowerCase();
    for (const r of required) if (!lower.includes(r.toLowerCase())) next += `\n${r}`;
    if (next === current) break;
    const s = textScore(next, required, bannedRes);
    iterations.push({ iter: i, score: s.score, failures: s.failures });
    // ACCEPT ONLY ON VERIFIED IMPROVEMENT (Self-Correction paper guardrail)
    if (s.score > bestScore.score) { best = next; bestScore = s; }
    current = next;
    if (bestScore.score >= 100) break;
  }
  const improved = best !== src && bestScore.score > iterations[0].score;
  audit(identity.id, identity.role, 'evolution:refine', 'allowed', `Self-refine: ${iterations.length - 1} iteration(s), ${iterations[0].score} -> ${bestScore.score}, improved=${improved}.`);
  recordRun('refine', 'text', `score ${iterations[0].score} -> ${bestScore.score}`, improved || bestScore.score === iterations[0].score);
  return { ok: true, finalText: best, improved, accepted: improved, iterations };
}

const CODE_DENY_RE = /\beval\s*\(|\bFunction\s*\(|child_process|execSync|spawnSync|rm\s+-rf|process\.env|require\s*\(\s*['"]fs['"]\s*\)\.writeFile/i;
export async function selfRefineCode(identity: BrahmaIdentity, code: string, language: string, opts: { maxIters?: number } = {}): Promise<{
  ok: boolean; finalCode?: string; improved: boolean; iterations: Array<{ iter: number; score: number; detail: string }>;
}> {
  const scoreOf = async (c: string): Promise<{ score: number; detail: string }> => {
    const scan = scanSkill(c, language);
    const test = await runSkillTest(c, language);
    return { score: (scan.passed ? 50 : 0) + (test.ok ? 50 : 0), detail: `scan=${scan.passed ? 'pass' : 'fail'} test=${test.ok ? 'pass' : 'fail'}${test.ok ? '' : ' (' + (test.stderr || test.stdout || 'error').slice(0, 120) + ')'}` };
  };
  const maxIters = Math.max(1, Math.min(3, Math.floor(opts.maxIters || 2)));
  let current = String(code || '');
  let best = current; let bestR = await scoreOf(current);
  const iterations = [{ iter: 0, score: bestR.score, detail: bestR.detail }];
  for (let i = 1; i <= maxIters; i++) {
    const next = current.split('\n').filter((l) => !CODE_DENY_RE.test(l)).join('\n');
    if (next === current) break;
    const r = await scoreOf(next);
    iterations.push({ iter: i, score: r.score, detail: r.detail });
    if (r.score > bestR.score) { best = next; bestR = r; }
    current = next;
    if (bestR.score >= 100) break;
  }
  const improved = best !== String(code || '') && bestR.score > iterations[0].score;
  audit(identity.id, identity.role, 'evolution:refine-code', 'allowed', `Code refine (${language}): ${iterations[0].score} -> ${bestR.score}, improved=${improved}.`);
  recordLesson(`code-refine-iter`, improved ? 'success' : 'failure', `Self-refine (${language}) ${iterations[0].score} -> ${bestR.score}; operator=strip-denylist-lines. External verifier gated acceptance.`);
  return { ok: true, finalCode: best, improved, iterations };
}

// ---------------------------------------------------------------- Voyager-style skill evolution
type SkillLanguage = Parameters<typeof stageSkill>[1]['language'];
export async function evolveSkill(identity: BrahmaIdentity, input: { name: string; description: string; language: string; code: string }): Promise<{
  ok: boolean; error?: string; skill?: { id: string; name: string; status: string }; testOk?: boolean; promoted: boolean; note: string;
}> {
  const auth = authorize(identity, 'evolution run create new skill');
  if (auth.decision !== 'allow') return { ok: false, error: `Not authorized to evolve skills: ${auth.reason}`, promoted: false, note: '' };
  const code = String(input.code || '');
  if (!code.trim()) return { ok: false, error: 'skill code required', promoted: false, note: '' };
  if (scanPromptInjection(code).blocked) {
    audit(identity.id, identity.role, 'evolution:skill', 'denied', 'Skill evolution refused: injection pattern in code.');
    return { ok: false, error: 'Refused: skill code contains a prompt-injection pattern.', promoted: false, note: '' };
  }
  const skill = stageSkill(identity, { name: String(input.name || 'evolved-skill').slice(0, 80), description: String(input.description || '').slice(0, 300), language: input.language as SkillLanguage, code });
  const test = await runSkillTest(code, input.language);
  recordLesson(`skill-${skill.manifest.name}`, test.ok && skill.status === 'staged' ? 'success' : 'failure', `Evolved skill "${skill.manifest.name}" staged (scan=${skill.status}); sandbox test ${test.ok ? 'PASS' : 'FAIL'}. Promotion remains owner-only.`);
  audit(identity.id, identity.role, 'evolution:skill', 'allowed', `Skill "${skill.manifest.name}" evolved → staged (testOk=${test.ok}); NOT promoted (owner gate).`);
  recordRun('skill', skill.manifest.name, `staged status=${skill.status} testOk=${test.ok}`, test.ok);
  return { ok: true, skill: { id: skill.id, name: skill.manifest.name, status: skill.status }, testOk: test.ok, promoted: false, note: 'Skill is STAGED in the Crucible only. Promotion requires explicit owner approval; the AI cannot promote its own skills.' };
}

// ---------------------------------------------------------------- Self-edit pipeline
const BANNED_EXACT = new Set([
  'server/brahma/securitygateway.ts', 'server/brahma/policy.ts', 'server/brahma/audit.ts',
  'server/brahma/approvals.ts', 'server/brahma/types.ts', 'server/brahma/mcpplatform.ts',
  'server/brahma/a2abus.ts', 'server/brahma/browsersessions.ts', 'server/brahma/engineeringcontrols.ts',
  'server.ts', 'vite.config.ts', 'package.json',
]);
const BANNED_SEGMENTS = ['.git', 'node_modules', 'data'];

export function checkSelfEditPath(targetPath: string): { ok: boolean; normalized?: string; reason?: string } {
  const raw = String(targetPath || '').trim().replace(/\\/g, '/');
  if (!raw) return { ok: false, reason: 'targetPath required' };
  if (raw.startsWith('/') || /^[a-zA-Z]:/.test(raw)) return { ok: false, reason: 'absolute paths refused — repo-relative path required' };
  const parts = raw.split('/').filter((p) => p && p !== '.');
  if (parts.includes('..')) return { ok: false, reason: 'path traversal refused' };
  const normalized = parts.join('/');
  const lower = normalized.toLowerCase();
  if (BANNED_EXACT.has(lower)) return { ok: false, reason: `BANNED: '${normalized}' is security/auth-critical (gateway/policy/audit/approvals/types/server wiring) and can never be self-edited. Human developer + owner review required.` };
  if (lower.startsWith('.env') || parts.some((p) => p.toLowerCase().startsWith('.env'))) return { ok: false, reason: 'Refused: .env files are never editable through this path.' };
  if (parts.some((p) => BANNED_SEGMENTS.includes(p))) return { ok: false, reason: 'Refused: .git / node_modules / data are outside the editable source tree.' };
  return { ok: true, normalized };
}

/**
 * Server type-check with BASELINE-DIFF semantics. The brahma server code has
 * pre-existing type errors (the default tsconfig only includes src/** — the
 * server is gated at runtime by tsx + test suites), so an absolute
 * "tsc clean" gate would fail every proposal. Instead: collect normalized
 * error keys before and after the change; the change FAILS iff it introduces
 * NEW error keys. Broken syntax in the edited file always introduces new
 * keys → caught. This is stated honestly in all output (never "tsc clean").
 */
async function runServerTsc(dir: string): Promise<{ errors: Set<string>; output: string; ms: number }> {
  const t0 = Date.now();
  const parse = (text: string): Set<string> => {
    const s = new Set<string>();
    for (const line of text.split('\n')) {
      const m = line.match(/^(.+\.tsx?)\(\d+,\d+\): error (TS\d+): (.+)$/);
      if (m) s.add(`${m[1]}|${m[2]}|${m[3].trim()}`);
    }
    return s;
  };
  try {
    const r = await execFileP('npx', ['tsc', '-p', 'tsconfig.server.json', '--noEmit'], { cwd: dir, timeout: 180_000, maxBuffer: 8 * 1024 * 1024 });
    return { errors: parse((r.stdout || '') + (r.stderr || '')), output: '', ms: Date.now() - t0 };
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message?: string };
    const text = (err.stdout || '') + (err.stderr || '') + (err.message || '');
    return { errors: parse(text), output: text.slice(-1500), ms: Date.now() - t0 };
  }
}

function newTypeErrors(before: Set<string>, after: Set<string>): string[] {
  return [...after].filter((k) => !before.has(k));
}

async function stageAndTest(targetPath: string, content: string): Promise<{ tscOk: boolean; output: string; ms: number }> {
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'brahma-selfedit-'));
  try {
    const skipTop = new Set(['node_modules', 'data', '.git', 'dist']);
    fs.cpSync(REPO_ROOT, stage, {
      recursive: true,
      filter: (src) => {
        const rel = path.relative(REPO_ROOT, src);
        if (!rel) return true;
        const top = rel.split(path.sep)[0];
        return !skipTop.has(top);
      },
    });
    try { fs.symlinkSync(path.join(REPO_ROOT, 'node_modules'), path.join(stage, 'node_modules'), 'junction'); } catch { /* tsc may report honestly without deps */ }
    const before = (await runServerTsc(stage)).errors;
    const dest = path.join(stage, targetPath);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content, 'utf-8');
    const afterR = await runServerTsc(stage);
    const fresh = newTypeErrors(before, afterR.errors);
    return {
      tscOk: fresh.length === 0,
      output: fresh.length ? `NEW type errors introduced:\n${fresh.slice(0, 10).join('\n')}` : `no new type errors (baseline ${before.size} pre-existing error key(s) unchanged; NOT a clean-tsc claim)`,
      ms: afterR.ms,
    };
  } finally {
    try { fs.rmSync(stage, { recursive: true, force: true }); } catch { /* best effort */ }
  }
}

export async function proposeSelfEdit(identity: BrahmaIdentity, input: { targetPath: string; content: string; rationale: string }): Promise<{
  ok: boolean; error?: string; proposal?: Omit<SelfEditProposal, 'contentHash'> & { contentHash: string };
}> {
  if (identity.role === 'guest') return { ok: false, error: 'Guests cannot propose self-edits.' };
  const auth = authorize(identity, 'propose self-edit draft rewrite');
  if (auth.decision === 'deny') return { ok: false, error: `Not authorized to propose self-edits: ${auth.reason}` };
  const pathCheck = checkSelfEditPath(input.targetPath);
  if (!pathCheck.ok) {
    audit(identity.id, identity.role, 'evolution:self-edit-proposed', 'denied', `Self-edit proposal refused for '${String(input.targetPath).slice(0, 120)}': ${pathCheck.reason}`);
    return { ok: false, error: pathCheck.reason };
  }
  const content = String(input.content ?? '');
  if (content.length > MAX_CONTENT_CHARS) return { ok: false, error: `Content too large (${content.length} chars; max ${MAX_CONTENT_CHARS}).` };
  if (!content.trim()) return { ok: false, error: 'Content required (empty proposal refused).' };
  const rel = pathCheck.normalized!;
  const hotInj = scanPromptInjection(content);
  // (injection in file content is data, not a command — but flag it in evidence)
  const livePath = path.join(REPO_ROOT, rel);
  const exists = fs.existsSync(livePath);
  const baseContent = exists ? fs.readFileSync(livePath, 'utf-8') : '';
  const baseHash = sha256(baseContent);
  const contentHash = sha256(content);
  if (exists && baseHash === contentHash) return { ok: false, error: 'Proposal is identical to the current file — no-op refused.' };
  const test = await stageAndTest(rel, content);
  const proposal: SelfEditProposal = {
    id: newId('edit'), targetPath: rel, contentHash, baseHash,
    rationale: redactSecrets(String(input.rationale || '')).slice(0, MAX_RATIONALE_CHARS),
    proposedBy: identity.id, status: test.tscOk ? 'proposed' : 'proposed-test-failed',
    test: { tscOk: test.tscOk, output: test.output, ms: test.ms },
    diffPreview: `${exists ? '' : '[new file] '}${lineDiffPreview(baseContent, content)}${hotInj.blocked ? '\nWARNING: proposed content contains injection-like patterns (treated as data; flagged for owner review).' : ''}`,
    createdAt: new Date().toISOString(),
  };
  const store = getStore();
  store.selfEditProposals.push(proposal);
  if (store.selfEditProposals.length > 100) store.selfEditProposals.splice(0, store.selfEditProposals.length - 100);
  touch();
  selfEditContent.set(proposal.id, content); // integrity-checked at apply (hash must match)
  audit(identity.id, identity.role, 'evolution:self-edit-proposed', test.tscOk ? 'allowed' : 'denied', `Proposal ${proposal.id} for ${rel}: staged tsc ${test.tscOk ? 'PASS' : 'FAIL'}; live tree untouched.`);
  return { ok: true, proposal };
}

export function listSelfEditProposals(limit = 20): SelfEditProposal[] {
  return getStore().selfEditProposals.slice(-Math.min(100, Math.max(1, limit))).reverse();
}

const selfEditContent = new Map<string, string>(); // id -> proposed content (kept out of the public list payload)

export async function applySelfEdit(identity: BrahmaIdentity, proposalId: string, capabilityToken: string): Promise<{
  ok: boolean; needsApproval?: boolean; approvalId?: string; error?: string; proposal?: SelfEditProposal;
}> {
  const store = getStore();
  const proposal = store.selfEditProposals.find((p) => p.id === proposalId);
  if (!proposal) return { ok: false, error: 'Proposal not found.' };
  if (identity.role !== 'owner') {
    audit(identity.id, identity.role, 'evolution:self-edit-apply', 'denied', `Non-owner attempted to apply self-edit ${proposalId}.`);
    return { ok: false, error: 'Only the owner can apply a self-edit (live-tree mutation).' };
  }
  if (proposal.status !== 'proposed') return { ok: false, error: `Proposal is '${proposal.status}' — only a test-passed 'proposed' proposal can be applied.` };
  const action = `self-edit apply ${proposal.targetPath}`;
  if (!capabilityToken) {
    const approval = createApproval(identity, action, 'approval', `Apply owner-approved self-edit ${proposal.id} to ${proposal.targetPath} (staged tsc PASS; post-apply re-verify + rollback armed).`, selfEditPayload(proposal));
    audit(identity.id, identity.role, 'evolution:self-edit-apply', 'denied', `Apply requested without capability token → approval ${approval.id} created (owner decision required).`);
    return { ok: false, needsApproval: true, approvalId: approval.id, error: `Owner approval required first. Approval ${approval.id} created — approve it (Approvals card), then retry apply with the issued capabilityToken.` };
  }
  const livePath = path.join(REPO_ROOT, proposal.targetPath);
  const currentBase = fs.existsSync(livePath) ? fs.readFileSync(livePath, 'utf-8') : '';
  if (sha256(currentBase) !== proposal.baseHash) {
    proposal.status = 'stale';
    touch();
    audit(identity.id, identity.role, 'evolution:self-edit-apply', 'denied', `Proposal ${proposal.id} is STALE (file changed since proposal); token NOT consumed.`);
    return { ok: false, error: 'Proposal is stale — the file changed after it was proposed. Token not consumed; submit a fresh proposal.', proposal };
  }
  const content = selfEditContent.get(proposal.id);
  if (content === undefined || sha256(content) !== proposal.contentHash) return { ok: false, error: 'Proposed content unavailable or hash mismatch (integrity refusal).' };
  const tok = authorizeApprovedExecution(String(capabilityToken), action, selfEditPayload(proposal));
  if (!tok.ok) {
    audit(identity.id, identity.role, 'evolution:self-edit-apply', 'denied', `Capability token refused for ${proposal.id}: ${tok.reason}`);
    return { ok: false, error: `Capability token refused: ${tok.reason}` };
  }
  const backupContent = currentBase;
  const baseline = (await runServerTsc(REPO_ROOT)).errors;
  fs.mkdirSync(path.dirname(livePath), { recursive: true });
  fs.writeFileSync(livePath, content, 'utf-8');
  const afterR = await runServerTsc(REPO_ROOT);
  const fresh = newTypeErrors(baseline, afterR.errors);
  if (fresh.length) {
    fs.writeFileSync(livePath, backupContent, 'utf-8');
    proposal.status = 'rolled-back';
    proposal.decidedAt = new Date().toISOString(); proposal.decidedBy = identity.id;
    touch();
    audit(identity.id, identity.role, 'evolution:self-edit-apply', 'denied', `Post-apply type-check introduced ${fresh.length} NEW error(s) → automatic rollback of ${proposal.targetPath}. First: ${fresh[0]}`);
    recordLesson(`apply-${proposal.targetPath}`, 'failure', `Self-edit apply introduced new type errors and was rolled back. First: ${fresh[0]}`);
    return { ok: false, error: `Post-apply verification failed (new type errors: ${fresh.slice(0, 3).join(' | ')}) — automatically rolled back.`, proposal };
  }
  proposal.status = 'applied-verified';
  proposal.decidedAt = new Date().toISOString(); proposal.decidedBy = identity.id;
  selfEditContent.delete(proposal.id);
  touch();
  audit(identity.id, identity.role, 'evolution:self-edit-apply', 'allowed', `Self-edit ${proposal.id} applied to ${proposal.targetPath} and re-verified (no new type errors vs baseline, ${afterR.ms}ms).`);
  recordRun('skill', `self-edit ${proposal.targetPath}`, `applied-verified proposal ${proposal.id}`, true);
  return { ok: true, proposal };
}

export function rejectSelfEdit(identity: BrahmaIdentity, proposalId: string): { ok: boolean; error?: string; proposal?: SelfEditProposal } {
  const proposal = getStore().selfEditProposals.find((p) => p.id === proposalId);
  if (!proposal) return { ok: false, error: 'Proposal not found.' };
  if (identity.role !== 'owner') return { ok: false, error: 'Only the owner can reject a self-edit proposal.' };
  if (!['proposed', 'proposed-test-failed', 'stale'].includes(proposal.status)) return { ok: false, error: `Proposal already '${proposal.status}'.` };
  proposal.status = 'rejected';
  proposal.decidedAt = new Date().toISOString(); proposal.decidedBy = identity.id;
  selfEditContent.delete(proposal.id);
  touch();
  audit(identity.id, identity.role, 'evolution:self-edit-reject', 'allowed', `Self-edit proposal ${proposalId} (${proposal.targetPath}) rejected by owner.`);
  return { ok: true, proposal };
}

// (proposed content is registered in selfEditContent inside proposeSelfEdit)

// ---------------------------------------------------------------- Privilege broker
interface PrivHandler { name: string; match: RegExp; run: (identity: BrahmaIdentity, action: string, args: Record<string, unknown>) => Promise<unknown> }
export const PRIVILEGE_HANDLERS: PrivHandler[] = [
  { name: 'backup.snapshot', match: /backup|snapshot/i, run: async (identity) => await executeHostOperation(identity, 'backup.create') },
  { name: 'memory.export', match: /memory.*export|export.*memor/i, run: async () => ({ count: exportMemories().count }) },
  { name: 'host:service.status', match: /service status|status.*service/i, run: async (identity, _action, args) => await executeHostOperation(identity, 'service.status', args) },
  { name: 'host:service.restart', match: /restart.*service|service.*restart/i, run: async (identity, _action, args) => await executeHostOperation(identity, 'service.restart', args) },
  { name: 'host:dns.verify', match: /\bdns\b/i, run: async (identity, _action, args) => await executeHostOperation(identity, 'dns.verify', args) },
  { name: 'host:tls.verify', match: /\btls\b|certificate/i, run: async (identity, _action, args) => await executeHostOperation(identity, 'tls.verify', args) },
  { name: 'host:app.health', match: /health check|app.*health|health.*app/i, run: async (identity, _action, args) => await executeHostOperation(identity, 'app.health', args) },
];

export function requestPrivilege(identity: BrahmaIdentity, input: { action: string; justification: string; ttlSec?: number; args?: Record<string, unknown> }): {
  ok: boolean; error?: string; record?: PrivilegeRecord; approvalId?: string;
} {
  if (identity.role === 'guest') return { ok: false, error: 'Guests cannot request privilege.' };
  const action = String(input.action || '').trim();
  if (!action) return { ok: false, error: 'action required' };
  const rule = classifyCommand(action);
  if (rule.level === 'denied') {
    audit(identity.id, identity.role, 'privilege:requested', 'denied', `Privileged request DENIED outright for '${action.slice(0, 120)}' (${rule.id}).`);
    return { ok: false, error: `Refused outright: '${action}' is a denied-by-default action (${rule.id}: ${rule.rationale}). No approval can grant this.` };
  }
  if (rule.level === 'auto') {
    audit(identity.id, identity.role, 'privilege:requested', 'allowed', `Privilege request unnecessary for auto-level action '${action.slice(0, 120)}' — direct path is authorized.`);
    return { ok: false, error: `No privilege needed: '${action}' is auto-level (${rule.id}). Use the direct gateway path instead of the broker.` };
  }
  const justification = redactSecrets(String(input.justification || '')).slice(0, MAX_RATIONALE_CHARS);
  if (!justification) return { ok: false, error: 'justification required (the owner must see WHY elevation is needed)' };
  const approval = createApproval(identity, action, rule.level, justification, privilegePayload(input.args));
  const record: PrivilegeRecord = { id: newId('priv'), approvalId: approval.id, action, requestedBy: identity.id, justification, status: 'pending', createdAt: new Date().toISOString() };
  const store = getStore();
  store.privilegeRequests.push(record);
  if (store.privilegeRequests.length > 200) store.privilegeRequests.splice(0, store.privilegeRequests.length - 200);
  touch();
  audit(identity.id, identity.role, 'privilege:requested', 'allowed', `Privilege requested for '${action.slice(0, 120)}' → approval ${approval.id} (owner decision required; AI cannot self-grant).`);
  return { ok: true, record, approvalId: approval.id };
}

export function listPrivilegeRequests(): PrivilegeRecord[] {
  const approvals = new Map(listApprovals().map((a) => [a.id, a]));
  return getStore().privilegeRequests.slice(-50).map((r) => {
    const ap = approvals.get(r.approvalId);
    if (r.status === 'pending' && ap) {
      if (ap.status === 'rejected') return { ...r, status: 'rejected' as const };
      if (ap.status === 'approved') return { ...r, status: 'approved' as const };
      if (ap.status === 'expired') return { ...r, status: 'rejected' as const };
    }
    return r;
  }).reverse();
}

export async function executePrivileged(identity: BrahmaIdentity, input: { action: string; capabilityToken: string; args?: Record<string, unknown> }): Promise<{
  ok: boolean; error?: string; handler?: string; result?: unknown;
}> {
  const action = String(input.action || '').trim();
  const handler = PRIVILEGE_HANDLERS.find((h) => h.match.test(action));
  if (!handler) {
    audit(identity.id, identity.role, 'privilege:execute', 'denied', `No registered host executor for '${action.slice(0, 120)}' — refused WITHOUT consuming the token (honest: deploy/install/firewall executors require Server A host tools + owner-approved procedures).`);
    return { ok: false, error: `No executor registered for this action in this environment. The request/approval/token flow is real, but host-level execution (deploy/install/firewall/service control) requires Server A host tooling under owner-approved procedures — not available here. Token NOT consumed; nothing was executed and nothing is claimed.` };
  }
  const args = input.args && typeof input.args === 'object' ? input.args : {};
  const tok = authorizeApprovedExecution(String(input.capabilityToken || ''), action, privilegePayload(args));
  if (!tok.ok) {
    audit(identity.id, identity.role, 'privilege:execute', 'denied', `Capability token refused for '${action.slice(0, 120)}': ${tok.reason}`);
    return { ok: false, error: `Capability token refused: ${tok.reason}` };
  }
  const result = await handler.run(identity, action, args);
  const store = getStore();
  const rec = [...store.privilegeRequests].reverse().find((r) => r.action === action && r.status !== 'executed');
  if (rec) { rec.status = 'executed'; rec.executedAt = new Date().toISOString(); touch(); }
  audit(identity.id, identity.role, 'privilege:execute', 'allowed', `Privileged action '${action.slice(0, 120)}' executed via ${handler.name} with single-use token (approval ${tok.approvalId || 'n/a'}).`);
  return { ok: true, handler: handler.name, result };
}

// ---------------------------------------------------------------- A2A agent card (discovery only)
/** Immutable approval payload for a self-edit apply (proposal content is hash-locked). */
export function selfEditPayload(p: { id: string; targetPath: string; baseHash: string; contentHash: string }): Record<string, unknown> {
  return { kind: 'self-edit-apply', proposalId: p.id, targetPath: p.targetPath, baseHash: p.baseHash, contentHash: p.contentHash };
}

/** Immutable approval payload for a privilege request: the exact arguments the owner approved. */
export function privilegePayload(args: unknown): Record<string, unknown> {
  return { kind: 'privilege-request', args: args && typeof args === 'object' && !Array.isArray(args) ? args : {} };
}

/**
 * Minimal, sanitized discovery card served anonymously at /agent-card and
 * /.well-known/agent.json. It names the product and states that execution is
 * gateway-mediated. It does not list tools, skills, paths, hosts or policy details;
 * those require an owner token through the authenticated routes.
 */
export function agentCard(): Record<string, unknown> {
  return {
    name: 'ALO BRAHMA',
    description: 'Owner-controlled assistant. Privileged actions require owner approval through the Security Gateway.',
    version: '1.0.0',
    protocol: 'A2A-style discovery card',
    authentication: 'Bearer owner/operator token (server-side only). Not described here.',
  };
}

