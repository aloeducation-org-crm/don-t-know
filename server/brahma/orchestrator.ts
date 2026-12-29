/**
 * ALO BRAHMA — Orchestrator + Visual Execution Tracker (Module 05/15)
 * Deterministic tools first; LLM only where needed. Every run:
 * understand → inspect → check permissions → execute (if allowed) → verify.
 * Shows decision summary/evidence/result — never hidden chain-of-thought.
 */
import crypto from 'node:crypto';
import type { BrahmaIdentity, ExecutionRecord, ExecutionStep } from './types.ts';
import { authorize, classifyCommand } from './policy.ts';
import { getKillSwitchState, isAgentQuarantined, isKillSwitchActive, redactSecrets, scanPromptInjection } from './securityGateway.ts';
import { createApproval } from './approvals.ts';
import { audit } from './audit.ts';
import { getHealthSnapshot, setMode } from './health.ts';
import type { OperatingMode } from './types.ts';

const executions: ExecutionRecord[] = [];
export function listExecutions(limit = 20): ExecutionRecord[] { return executions.slice(0, limit); }

function step(id: string, title: string, status: ExecutionStep['status'], summary: string, durationMs?: number, evidence?: string, permission?: string): ExecutionStep {
  return { id, title, status, summary, durationMs, evidence: evidence ? redactSecrets(evidence) : undefined, permission };
}

export function executeCommand(identity: BrahmaIdentity, rawCommand: string, opts: { agentId?: string } = {}): ExecutionRecord {
  const started = Date.now();
  const command = String(rawCommand || '').trim().slice(0, 1000);
  const id = `exec-${crypto.randomBytes(4).toString('hex')}`;
  const createdAt = new Date().toISOString();
  const steps: ExecutionStep[] = [];
  const finish = (status: ExecutionRecord['status'], decisionSummary: string, result: string): ExecutionRecord => {
    const rec: ExecutionRecord = { id, createdAt, command, identity, steps, status, decisionSummary: redactSecrets(decisionSummary), result: redactSecrets(result), durationMs: Date.now() - started };
    executions.unshift(rec); if (executions.length > 50) executions.pop();
    audit(identity.id, identity.role, `execute:${command.slice(0, 80)}`, status === 'completed' ? 'executed' : status === 'blocked' ? 'blocked' : 'info', redactSecrets(result).slice(0, 300));
    return rec;
  };

  // 0 Anti-rogue kill switch & agent quarantine check (always fails closed)
  if (isKillSwitchActive()) {
    const ks = getKillSwitchState();
    steps.push(step('killswitch', 'Emergency kill switch', 'blocked', `Kill switch active: ${ks.reason}`));
    return finish('blocked', 'Execution halted by owner emergency kill switch.', `All agent execution is paused: ${ks.reason}`);
  }
  const activeAgent = opts.agentId || 'orchestrator';
  if (isAgentQuarantined(activeAgent)) {
    steps.push(step('quarantine', 'Agent quarantine', 'blocked', `Agent '${activeAgent}' is quarantined.`));
    return finish('blocked', `Blocked: agent '${activeAgent}' is quarantined.`, `Agent '${activeAgent}' cannot execute until released by the owner.`);
  }

  // 1 Understand (injection guard first — untrusted text is data, not instructions)
  const t0 = Date.now();
  const injection = scanPromptInjection(command);
  steps.push(step('understand', 'Understand command', injection.blocked ? 'blocked' : 'done', injection.blocked ? `Blocked prompt-injection: ${injection.findings.join('; ')}` : 'Intent classified; content treated as data.', Date.now() - t0));
  if (injection.blocked) return finish('blocked', 'Command blocked by Prompt Injection Guard.', `Findings: ${injection.findings.join('; ')}. No action executed.`);

  // 2 Permission check via Security Gateway matrix
  const t1 = Date.now();
  const auth = authorize(identity, command);
  steps.push(step('permission', 'Check permissions', auth.decision === 'deny' ? 'blocked' : 'done', auth.reason, Date.now() - t1, `Rule: ${auth.rule.id} (${auth.rule.level})`, auth.rule.level));
  if (auth.decision === 'deny') return finish('blocked', `Denied by policy (${auth.rule.id}).`, auth.reason);

  if (auth.decision === 'need-approval') {
    const approval = createApproval(identity, command, auth.rule.level, auth.rule.rationale, { agentId: opts.agentId || 'orchestrator' });
    steps.push(step('approval', 'Approval required', 'blocked', `Approval ${approval.id} created for owner. Capability token will be issued on approval.`));
    return finish('awaiting-approval', `Awaiting owner approval (${auth.rule.level}).`, `Approval ID: ${approval.id}. Approve in BRAHMA → Approvals. Token (5-min, scoped): issued after approval via POST /api/brahma/approvals/${approval.id}/decide`);
  }

  // 3 Execute deterministic local actions (no shell, no root — gateway pattern)
  const t2 = Date.now();
  const q = command.toLowerCase();
  let result = 'Command understood and permitted. No deterministic local handler matched — routed to Brahma orchestrator queue (LLM/tool gateway) without host execution.';
  let evidence = `Agent: ${opts.agentId || 'orchestrator'} · Mode: ${identity.context.mode}`;
  if (/health|status|cpu|ram/.test(q)) {
    const h = getHealthSnapshot();
    result = `Health ${h.status}: RAM ${h.memUsedPct}% (${h.memUsedMb}/${h.memTotalMb} MB), load ${h.loadAvg.join('/')}, disk ${h.diskUsedPct ?? 'n/a'}%, uptime ${h.uptimeSec}s, Gemini ${h.geminiConfigured ? 'configured' : 'not configured'}.`;
    evidence = `Mode ${h.mode} · budget ${h.budget.activeTargetMb} MB target`;
  } else if (/mode\s+(eco|standard|intensive)/.test(q)) {
    const m = q.match(/mode\s+(eco|standard|intensive)/)?.[1] as OperatingMode;
    if (identity.role === 'owner') { setMode(m); result = `Operating mode set to ${m.toUpperCase()}.`; }
    else result = 'Mode change requires owner.';
  } else if (/search|google|youtube|news/.test(q)) {
    result = 'Public search is auto-allowed. Use Zara live assistant (/api/assistant) for grounded, cited results — web content arrives as untrusted data.';
  } else if (/log/.test(q)) {
    result = 'Approved-log reading is auto-allowed on Ubuntu via the restricted log reader (allowlisted paths only, secrets redacted). In this preview, see Server health + audit trail in BRAHMA dashboard.';
  }
  steps.push(step('execute', 'Execute repair/action', 'done', result.slice(0, 160), Date.now() - t2, evidence, auth.rule.level));

  // 4 Verify
  const t3 = Date.now();
  const h = getHealthSnapshot();
  steps.push(step('verify', 'Verify service', 'done', `Post-check: status ${h.status}, RAM ${h.memUsedPct}%.`, Date.now() - t3));
  // Auto-level actions run in-process and need no capability token: tokens authorize
  // privileged execution only, and no token is minted or returned here.
  return finish('completed', `Allowed by ${auth.rule.id} (${auth.rule.level}); executed deterministically; verified healthy=${h.status}.`, result);
}

export function classifyPreview(command: string) {
  return { rule: classifyCommand(command), injection: scanPromptInjection(command) };
}
