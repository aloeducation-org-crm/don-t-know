/**
 * ALO BRAHMA — API router mounted at /api/brahma (Phase 1 Foundation)
 * Brain ≠ Gateway ≠ Execution: this router only talks to gateway modules.
 */
import { Router, type Request, type Response } from 'express';
import type { BrahmaIdentity, MemoryType, OperatingMode } from './types.ts';
import { resolveIdentity, authMode, scanPromptInjection, redactSecrets, rateLimited, issueCapabilityToken, verifyCapabilityToken } from './securityGateway.ts';
import { audit, listAudit, verifyChain, auditStats } from './audit.ts';
import { COMMAND_MATRIX } from './policy.ts';
import { createApproval, listApprovals, decideApproval, approvalStats } from './approvals.ts';
import { executeCommand, listExecutions, classifyPreview } from './orchestrator.ts';
import { getHealthSnapshot, setMode, RESOURCE_BUDGET } from './health.ts';
import { addMemory, listMemories, deleteMemory, memoryStats } from './memoryEngine.ts';
import { stageSkill, listSkills, promoteSkill, rollbackSkill } from './skillCrucible.ts';
import { COMPONENTS, checkWiring, pinConflictCheck } from './hardware.ts';
import { AGENTS, MODULES, SECURITY_LAYERS, ROADMAP, INTEGRATIONS } from './catalog.ts';

function id(req: Request): BrahmaIdentity { return resolveIdentity(req); }
function denyWrite(identity: BrahmaIdentity, res: Response): boolean {
  if (identity.role === 'guest') { audit(identity.id, identity.role, 'brahma:write', 'denied', 'Guest write attempt blocked (set BRAHMA_OWNER_TOKEN).'); res.status(401).json({ ok: false, error: 'Owner/operator token required. Set BRAHMA_OWNER_TOKEN on the server (Settings > Secrets) — keys never go to the frontend.' }); return true; }
  return false;
}

export function createBrahmaRouter(): Router {
  const r = Router();

  r.get('/status', (req, res) => {
    const identity = id(req);
    res.json({ ok: true, product: 'ALO BRAHMA', tagline: 'YOUR PERSONAL AI TWIN — INTELLIGENCE · SECURITY · AUTONOMY · CONTROL', phase: 1, identity: { id: identity.id, role: identity.role, source: identity.source }, authMode: authMode(), tokenConfigured: authMode() === 'token', health: getHealthSnapshot(), approvals: approvalStats(), audit: auditStats(), memory: memoryStats(), modules: MODULES.length, securityLayers: SECURITY_LAYERS.length, agents: AGENTS.length });
  });

  r.get('/catalog', (_req, res) => res.json({ ok: true, modules: MODULES, securityLayers: SECURITY_LAYERS, roadmap: ROADMAP, agents: AGENTS, integrations: INTEGRATIONS, resourceBudget: RESOURCE_BUDGET, commandMatrix: COMMAND_MATRIX.map(({ id, label, level, rationale }) => ({ id, label, level, rationale })) }));

  r.get('/health', (_req, res) => res.json({ ok: true, ...getHealthSnapshot(), resourceBudget: RESOURCE_BUDGET }));
  r.post('/mode', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const m = String(req.body?.mode || '');
    if (!['eco', 'standard', 'intensive'].includes(m)) { res.status(400).json({ ok: false, error: 'mode must be eco|standard|intensive' }); return; }
    if (identity.role !== 'owner' && identity.role !== 'operator') { res.status(403).json({ ok: false, error: 'Mode change requires owner/operator.' }); return; }
    setMode(m as OperatingMode); audit(identity.id, identity.role, 'mode:set', 'allowed', `Mode → ${m}`);
    res.json({ ok: true, mode: m });
  });

  r.get('/agents', (_req, res) => res.json({ ok: true, agents: AGENTS, note: 'Separate role/tools/memory/limits. One agent never inherits another\'s permissions.' }));

  // Execution (Module 05 tracker data)
  r.get('/executions', (_req, res) => res.json({ ok: true, executions: listExecutions(20) }));
  r.post('/execute', (req, res) => {
    const identity = id(req);
    if (rateLimited(identity.id)) { res.status(429).json({ ok: false, error: 'Rate limit exceeded (Layer 18).' }); return; }
    if (denyWrite(identity, res)) return;
    const command = String(req.body?.command || '').trim();
    if (!command) { res.status(400).json({ ok: false, error: 'command is required' }); return; }
    if (req.body?.dryRun) { res.json({ ok: true, dryRun: true, preview: classifyPreview(command) }); return; }
    const rec = executeCommand(identity, command, { agentId: req.body?.agentId });
    res.status(rec.status === 'blocked' ? 403 : 200).json({ ok: rec.status !== 'blocked', execution: rec, voiceState: rec.status === 'blocked' ? 'approval-required' : 'executing' });
  });

  // Approvals
  r.get('/approvals', (req, res) => res.json({ ok: true, approvals: listApprovals(String(req.query.status || '') || undefined) }));
  r.post('/approvals', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const action = String(req.body?.action || '').trim();
    if (!action) { res.status(400).json({ ok: false, error: 'action required' }); return; }
    const preview = classifyPreview(action).rule;
    const approval = createApproval(identity, action, req.body?.level || preview.level, req.body?.rationale || preview.rationale, req.body?.payload || {});
    res.status(201).json({ ok: true, approval });
  });
  r.post('/approvals/:id/decide', (req, res) => {
    const identity = id(req);
    const approve = Boolean(req.body?.approve);
    const out = decideApproval(String(req.params.id), identity, approve, String(req.body?.note || ''));
    if (!out.ok) { res.status(403).json({ ok: false, error: out.error }); return; }
    const capabilityToken = approve && out.request ? issueCapabilityToken(out.request.action, out.request.id) : undefined;
    res.json({ ok: true, approval: out.request, capabilityToken, note: approve ? 'Scoped 5-minute capability token issued. Execution still goes through the gateway.' : undefined });
  });
  r.post('/capability/verify', (req, res) => {
    const out = verifyCapabilityToken(String(req.body?.token || ''), String(req.body?.action || ''));
    res.json({ ok: out.ok, ...out });
  });

  // Audit
  r.get('/audit', (req, res) => res.json({ ok: true, events: listAudit(Number(req.query.limit || 100)), stats: auditStats(), chain: verifyChain() }));
  r.get('/audit/verify', (_req, res) => res.json({ ok: true, chain: verifyChain(), stats: auditStats() }));

  // Security: injection scan + self-audit (Module 16)
  r.post('/security/scan', (req, res) => {
    const text = String(req.body?.text || '');
    res.json({ ok: true, ...scanPromptInjection(text), redacted: redactSecrets(text).slice(0, 400) });
  });
  r.get('/security-audit', (req, res) => {
    const identity = id(req);
    const chain = verifyChain();
    const payload = {
      ok: true, generatedAt: new Date().toISOString(), authMode: authMode(),
      identity: { role: identity.role, source: identity.source },
      auditChainOk: chain.ok, auditEvents: chain.count,
      matrixRules: COMMAND_MATRIX.length, pendingApprovals: approvalStats().pending,
      layers: SECURITY_LAYERS, threatModel: 'Untrusted web/doc/tool content; compromised plugin; mistaken command; unauthorized user. Defense: gateway + least-privilege + sandbox + audit + tested recovery.',
      note: 'Security is measured by threat model, independent testing, isolation, access control, audit and recovery — never by a single tool.',
    };
    if (identity.role !== 'owner' && identity.role !== 'operator') { res.status(401).json({ ok: false, error: 'Owner/operator required for self-audit details.', authMode: authMode() }); return; }
    audit(identity.id, identity.role, 'security:self-audit', 'info', `Chain ok=${chain.ok} events=${chain.count}`);
    res.json(payload);
  });

  // Memory (Module 13)
  r.get('/memory', (req, res) => res.json({ ok: true, memories: listMemories((req.query.type as MemoryType) || undefined, String(req.query.q || '')), stats: memoryStats() }));
  r.post('/memory', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const value = String(req.body?.value || '').trim();
    if (!value) { res.status(400).json({ ok: false, error: 'value required' }); return; }
    const type = (['personal', 'project', 'operational', 'knowledge'].includes(req.body?.type) ? req.body.type : 'personal') as MemoryType;
    const out = addMemory({ type, key: String(req.body?.key || ''), value, source: identity.id, ttlDays: req.body?.ttlDays, verified: Boolean(req.body?.verified) });
    audit(identity.id, identity.role, 'memory:add', 'allowed', `${type}: ${redactSecrets(out.item.key)}`);
    res.status(201).json({ ok: true, ...out });
  });
  r.delete('/memory/:id', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const ok = deleteMemory(String(req.params.id));
    audit(identity.id, identity.role, 'memory:delete', ok ? 'allowed' : 'failed', `id=${req.params.id}`);
    res.json({ ok });
  });

  // Skill Crucible registry (Module 02)
  r.get('/skills', (_req, res) => res.json({ ok: true, skills: listSkills().map(({ code, ...s }) => ({ ...s, codePreview: code.slice(0, 300) })) }));
  r.post('/skills/stage', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const code = String(req.body?.code || '');
    if (!code) { res.status(400).json({ ok: false, error: 'code required (staging only — execution happens in the Ubuntu container sandbox)' }); return; }
    const skill = stageSkill(identity, { name: String(req.body?.name || 'custom_skill'), description: String(req.body?.description || ''), language: req.body?.language || 'python', code });
    res.status(201).json({ ok: true, skill });
  });
  r.post('/skills/:id/promote', (req, res) => {
    const out = promoteSkill(id(req), String(req.params.id));
    res.status(out.ok ? 200 : 403).json({ ok: out.ok, skill: out.skill, error: out.error });
  });
  r.post('/skills/:id/rollback', (req, res) => {
    const out = rollbackSkill(id(req), String(req.params.id));
    res.status(out.ok ? 200 : 400).json({ ok: out.ok, skill: out.skill, error: out.error });
  });

  // Hardware Assembler core (Module 01)
  r.get('/hardware/components', (_req, res) => res.json({ ok: true, components: Object.values(COMPONENTS) }));
  r.post('/hardware/check', (req, res) => {
    const check = checkWiring(String(req.body?.board || 'esp32'), String(req.body?.sensor || 'dht11'), Boolean(req.body?.useDivider));
    const pins = Array.isArray(req.body?.pins) ? req.body.pins.map(String) : [];
    res.json({ ok: true, check, pinConflicts: pinConflictCheck(pins).conflicts, guidance: check.level === 'danger' ? 'Brahma will NOT guide this wiring until the voltage issue is fixed.' : 'Verify pin-by-pin against the component datasheet before powering.' });
  });

  // Integrations registry (Modules 07/08) — metadata only, never secrets
  r.get('/integrations', (_req, res) => res.json({ ok: true, integrations: INTEGRATIONS.map((i) => ({ ...i, credential: 'vault-only (systemd-creds/env 0600)', expiry: 'check on Ubuntu hub', lastUsed: 'see audit' })) }));

  return r;
}
