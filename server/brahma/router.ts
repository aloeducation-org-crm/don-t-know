/**
 * ALO BRAHMA — API router mounted at /api/brahma (Phase 1 Foundation)
 * Brain ≠ Gateway ≠ Execution: this router only talks to gateway modules.
 */
import { Router, type Request, type Response } from 'express';
import { apiErrorHandler } from '../apiError.ts';
import type { BrahmaIdentity, MemoryType, OperatingMode } from './types.ts';
import { resolveIdentity, authMode, scanPromptInjection, redactSecrets, rateLimited, issueCapabilityToken, verifyCapabilityToken, capabilityIssuanceEnabled } from './securityGateway.ts';
import { audit, listAudit, verifyChain, auditStats } from './audit.ts';
import { COMMAND_MATRIX } from './policy.ts';
import { createApproval, listApprovals, decideApproval, approvalStats, authorizeApprovedExecution, payloadDigest } from './approvals.ts';
import { executeCommand, listExecutions, classifyPreview } from './orchestrator.ts';
import { getHealthSnapshot, setMode, RESOURCE_BUDGET } from './health.ts';
import { addMemory, listMemories, deleteMemory, memoryStats, retrieveMemories, memorySummary, setMemoryApproval, forgetCandidates, forgetMemories, getMemory } from './memoryEngine.ts';
import { createTaskState, recordToolResult, recordTaskProgress, markTaskCompleted, listTaskStates } from './taskState.ts';
import { PROGRESS_PHASES, categoryFromText } from './conversation.ts';
import { stageSkill, listSkills, promoteSkill, rollbackSkill } from './skillCrucible.ts';
import { COMPONENTS, checkWiring, pinConflictCheck } from './hardware.ts';
import { AGENTS, MODULES, SECURITY_LAYERS, ROADMAP, INTEGRATIONS } from './catalog.ts';
import { getStore, getStoreHealth, touch, newId, storeStats } from './store.ts';
import { providerStatuses, testProvider, routeTask, usageSummary, egressAllowed, type DataClass } from './providers.ts';
import { issuePairingSecret, checkProof, revokeDevice, collectTelemetry, recordHeartbeat, latestReport, listDevices } from './serverAgent.ts';
import { githubConfigured, githubTest, githubList, analyzeRepoTree, githubBranches, githubCommits, githubPulls, githubIssues } from './github.ts';
import { generateDocx, generateXlsx, generatePptx, generatePdf, generateText, extractDocument, listDocuments, readGeneratedFile } from './documents.ts';
import { geocode, route as geoRoute, POI_NOTE } from './geo.ts';
import { customerReply, customerStats } from './customerChat.ts';
import { runAgentTask, listAgentTasks, cancelAgentTask, rollbackAgentTask } from './agentTasks.ts';
import { runSkillTest } from './sandboxRunner.ts';
import { listSkills as listAllSkills } from './skillCrucible.ts';
import { homeAssistantTest, homeAssistantStates, spotifyStatus, voiceServicesStatus } from './integrations2.ts';
import { createSnapshot, resticStatus, verifySnapshotRestore, listBackups } from './backup.ts';
import { brahmaChat, brahmaChatStream, summariseConversation, setPersonality, getPersonality } from './chatCore.ts';
import { searchMemories } from './semanticMemory.ts';
import { updateMemory, exportMemories, importMemories } from './memoryEngine.ts';
import { looksLikeCredential } from './securityGateway.ts';
import { enqueueAgentTask, queueStats, setAgentConfig } from './agentTasks.ts';
import { cloneWorkspace, listWorkspaces, listWorkspaceFiles, readWorkspaceFile, writeWorkspaceFile, runWorkspaceCheck, workspaceDiff, pushWorkspace, createWorkspacePullRequest } from './codingWorkspace.ts';
import { transcribeAudio, synthesizeSpeech } from './voiceServices.ts';
import { homeAssistantCall, homeAssistantServices, homeAssistantEntity, homeAssistantCallVerified, HA_DISRUPTIVE_DOMAINS, spotifyApi, spotifyPlay, spotifyPause, spotifySkip } from './integrations2.ts';
import { poiSearch } from './geo.ts';
import { powerCheck } from './hardware.ts';
import { detectIncidents, listIncidents, requestIncidentFix, setIncidentStatus, collectJournalEvidence, verifyIncidentRemediation } from './serverAgent.ts';
import { createSpotifyAuthUrl, exchangeSpotifyCode, spotifyConnectionStatus, revokeSpotifyConnection } from './spotifyOAuth.ts';
import { resticInit, resticBackup, resticSnapshots, resticRestore, resticCheck } from './backup.ts';
import { deleteWorkspace } from './codingWorkspace.ts';
import { runtimeReadiness } from './runtimeReadiness.ts';
import { revokeCapabilityToken, activateKillSwitch, deactivateKillSwitch, getKillSwitchState, quarantineAgent, unquarantineAgent, listQuarantinedAgents, tokenPersistenceStats } from './securityGateway.ts';
import { runReAct, executePlan, exploreCandidates, selfRefineText, selfRefineCode, evolveSkill, recallLessons, proposeSelfEdit, listSelfEditProposals, applySelfEdit, rejectSelfEdit, requestPrivilege, listPrivilegeRequests, executePrivileged, agentCard, evolutionMetrics } from './evolution.ts';
import { ingestKnowledge, ingestKnowledgeDocument, searchKnowledge, listKnowledge, deleteKnowledgeItem, exportKnowledge, knowledgeStats } from './knowledge.ts';
import {
  SAFE_CUSTOM_AGENT_TOOLS,
  STUDENT_STAGES,
  addStudent,
  createCustomAgent,
  createWorkflow,
  deleteCustomAgent,
  deleteStudent,
  getBrainOverview,
  listCustomAgents,
  listStudents,
  listWorkflows,
  matchEducationGuidance,
  toggleStudentChecklist,
  triggerWorkflow,
  updateStudentStage,
} from './brainHub.ts';
import { hostExecutorSummary } from './hostExecutor.ts';
import { retrieveRag, ragAnswer, enqueueIngestion, listIngestionJobs, retryIngestionJob, recoverIngestionJobs, reindexEmbeddings, evaluateRetrieval, ragStats, ingestionWorkerStatus, removeDocumentChunks, indexDocument, backfillIndexes } from './rag.ts';
import { listMcpServers, registerMcpServer, approveMcpServer, revokeMcpServer, verifyMcpManifest, authorizeMcpInvocation } from './mcpPlatform.ts';
import { listPlatformAgents, listA2aMessages, sendA2aTask, cancelA2aTask } from './a2aBus.ts';
import { browserRuntimeStatus, listBrowserSessions, createBrowserSession, terminateBrowserSession, requestBrowserAction, validateBrowserUrl } from './browserSessions.ts';
import { classifyRepoPathTier, runIndependentVerification, listVerificationReports } from './engineeringControls.ts';

function id(req: Request): BrahmaIdentity { return resolveIdentity(req); }

/**
 * Default-deny route policy for /api/brahma. Only the routes below are
 * reachable without an owner/operator token. Everything else requires a
 * non-guest identity whenever BRAHMA_OWNER_TOKEN is configured (token mode).
 * Customer-facing routes are minimal and isolated (customerChat.ts).
 * Paths are relative to the /api/brahma mount point.
 */
export const PUBLIC_BRAHMA_ROUTES: ReadonlyArray<{ method: 'GET' | 'POST'; path: RegExp; purpose: string }> = [
  { method: 'GET', path: /^\/ready\/?$/, purpose: 'liveness readiness flag (no internals)' },
  { method: 'GET', path: /^\/version\/?$/, purpose: 'product + version string' },
  { method: 'GET', path: /^\/status\/?$/, purpose: 'auth mode + caller identity (no secrets)' },
  { method: 'GET', path: /^\/customer\/status\/?$/, purpose: 'customer isolation summary' },
  { method: 'GET', path: /^\/customer\/kb\/?$/, purpose: 'public customer knowledge base (read-only)' },
  { method: 'POST', path: /^\/customer\/chat\/?$/, purpose: 'public customer chat (customer namespace only)' },
  { method: 'GET', path: /^\/integrations\/spotify\/callback\/?$/, purpose: 'Spotify OAuth redirect (state-verified)' },
  { method: 'GET', path: /^\/agent-card\/?$/, purpose: 'minimal sanitized discovery card (no tools, skills, paths or hosts)' },
];

/**
 * Agent access class: paired devices (ubuntu agent, Windows, Android, server-b).
 * These routes skip the owner-token gate because the device is not an owner, but
 * every handler authenticates the device itself (per-device HMAC proof + replay guard).
 * No agent route grants owner capabilities.
 */
export const AGENT_BRAHMA_ROUTES: ReadonlyArray<{ method: 'GET' | 'POST'; path: RegExp; purpose: string }> = [
  { method: 'POST', path: /^\/servers\/heartbeat\/?$/, purpose: 'device heartbeat (HMAC proof, replay-guarded, revocable)' },
];

export function isPublicBrahmaRoute(method: string, path: string): boolean {
  return PUBLIC_BRAHMA_ROUTES.some((r) => r.method === method && r.path.test(path));
}

export function isAgentBrahmaRoute(method: string, path: string): boolean {
  return AGENT_BRAHMA_ROUTES.some((r) => r.method === method && r.path.test(path));
}

function denyWrite(identity: BrahmaIdentity, res: Response): boolean {
  if (identity.role === 'guest') { audit(identity.id, identity.role, 'brahma:write', 'denied', 'Guest write attempt blocked (set BRAHMA_OWNER_TOKEN).'); res.status(401).json({ ok: false, error: 'Owner/operator token required. Set BRAHMA_OWNER_TOKEN on the server (Settings > Secrets) — keys never go to the frontend.' }); return true; }
  return false;
}

function denyGuestInTokenMode(identity: BrahmaIdentity, res: Response, label = 'this endpoint'): boolean {
  if (identity.role === 'guest' && authMode() === 'token') {
    audit(identity.id, identity.role, 'brahma:read', 'denied', `Unauthenticated guest read blocked for ${label}.`);
    res.status(401).json({ ok: false, error: `Owner/operator token required for ${label}.` });
    return true;
  }
  return false;
}

const requestLog: Array<{ ts: string; method: string; path: string; status: number; ms: number }> = [];

export function createBrahmaRouter(): Router {
  const r = Router();
  // Router-level baseline rate limiting (per IP/identity) + structured request log (no bodies/secrets).
  r.use((req, res, next) => {
    const t0 = Date.now();
    const key = `global:${String(req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim()}`;
    if (rateLimited(key, 240, 60_000)) {
      res.status(429).json({ ok: false, error: 'Rate limit exceeded.' });
      return;
    }
    res.on('finish', () => {
      requestLog.push({ ts: new Date().toISOString(), method: req.method, path: req.baseUrl + req.path, status: res.statusCode, ms: Date.now() - t0 });
      if (requestLog.length > 300) requestLog.shift();
    });
    next();
  });

  // Centralized default-deny authentication gate (fail-closed). Per-handler
  // checks remain in place for role/action rules (owner vs operator, etc.).
  r.use((req, res, next) => {
    if (isPublicBrahmaRoute(req.method, req.path) || isAgentBrahmaRoute(req.method, req.path)) { next(); return; }
    const identity = id(req);
    if (identity.role === 'guest' && authMode() === 'token') {
      audit(identity.id, identity.role, `${req.method} /api/brahma${req.path}`, 'denied', 'Unauthenticated request blocked by default-deny route policy.');
      res.status(401).json({ ok: false, error: 'Owner/operator token required.', code: 'AUTH_REQUIRED' });
      return;
    }
    next();
  });

  // Owner memory is owner-only, enforced here for every /memory route (Pass 4). Operators and
  // guests never read or change it, whether the route is new or pre-existing.
  r.use('/memory', (req, res, next) => {
    const identity = id(req);
    if (identity.role !== 'owner') {
      audit(identity.id, identity.role, `${req.method} /api/brahma/memory${req.path === '/' ? '' : req.path}`, 'denied', 'Owner memory is accessible only in an authenticated owner session.');
      res.status(403).json({ ok: false, error: 'Owner session required for memory.', code: 'OWNER_ONLY' });
      return;
    }
    next();
  });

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
  r.get('/executions', (req, res) => { const identity = id(req); if (denyGuestInTokenMode(identity, res, 'executions')) return; res.json({ ok: true, executions: listExecutions(20) }); });
  r.post('/execute', (req, res) => {
    const identity = id(req);
    if (denyWrite(identity, res)) return;
    const command = String(req.body?.command || '').trim();
    if (!command) { res.status(400).json({ ok: false, error: 'command is required' }); return; }
    // Dry runs are previews: they never execute and do not consume the execution rate budget.
    // Owner/operator auth still runs first; a refused guest attempt is audited as a denial.
    if (req.body?.dryRun) { res.json({ ok: true, dryRun: true, preview: classifyPreview(command) }); return; }
    if (rateLimited(identity.id)) { res.status(429).json({ ok: false, error: 'Rate limit exceeded (Layer 18).' }); return; }
    const rec = executeCommand(identity, command, { agentId: req.body?.agentId });
    res.status(rec.status === 'blocked' ? 403 : 200).json({ ok: rec.status !== 'blocked', execution: rec, voiceState: rec.status === 'blocked' ? 'approval-required' : 'executing' });
  });

  // Approvals
  r.get('/approvals', (req, res) => { const identity = id(req); if (denyGuestInTokenMode(identity, res, 'approvals')) return; res.json({ ok: true, approvals: listApprovals(String(req.query.status || '') || undefined) }); });
  r.post('/approvals', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const action = String(req.body?.action || '').trim();
    if (!action) { res.status(400).json({ ok: false, error: 'action required' }); return; }
    // Level comes from server-side policy only. A client cannot downgrade the level of a request.
    const preview = classifyPreview(action).rule;
    const approval = createApproval(identity, action, preview.level, preview.rationale, req.body?.payload && typeof req.body.payload === 'object' ? req.body.payload : {});
    res.status(201).json({ ok: true, approval });
  });
  // Side-effect-free policy evaluation. Returns the decision only: it never creates
  // an approval, never issues a token and never writes the audit ledger.
  r.post('/policy/evaluate', (req, res) => {
    const action = String(req.body?.action || '').trim();
    if (!action) { res.status(400).json({ ok: false, error: 'action required' }); return; }
    const preview = classifyPreview(action);
    const level = preview.rule.level;
    res.json({
      ok: true,
      decision: preview.injection.blocked ? 'blocked_injection' : level === 'denied' ? 'denied' : level === 'auto' ? 'auto' : 'approval_required',
      requiresApproval: !preview.injection.blocked && level !== 'auto' && level !== 'denied',
      level: preview.injection.blocked ? 'denied' : level,
      rule: { id: preview.rule.id, label: preview.rule.label, rationale: preview.rule.rationale },
      injectionFindings: preview.injection.findings,
    });
  });
  r.post('/approvals/:id/decide', (req, res) => {
    const identity = id(req);
    const out = decideApproval(String(req.params.id), identity, Boolean(req.body?.approve), String(req.body?.note || ''));
    if (!out.ok) {
      const status = out.code === 'OWNER_REQUIRED' ? 403 : out.code === 'TOKEN_SECRET_MISSING' ? 503 : out.code === 'NOT_FOUND' ? 404 : 409;
      res.status(status).json({ ok: false, error: out.error, code: out.code });
      return;
    }
    const approved = out.request?.status === 'approved';
    res.json({
      ok: true,
      approval: out.request,
      capabilityToken: approved ? out.capabilityToken : undefined,
      note: approved ? `Single-use token bound to payloadHash ${out.request?.payloadHash.slice(0, 16)}…; valid for 300 s; execution re-checks the payload.` : undefined,
    });
  });
  r.post('/capability/verify', (req, res) => {
    const identity = id(req);
    if (rateLimited(`capverify:${identity.id}`, 60, 60_000)) { res.status(429).json({ ok: false, error: 'Verification rate limit exceeded.' }); return; }
    const out = verifyCapabilityToken(String(req.body?.token || ''), String(req.body?.action || ''));
    res.json({ ...out });
  });

  // Audit
  r.get('/audit', (req, res) => { const identity = id(req); if (denyGuestInTokenMode(identity, res, 'audit')) return; res.json({ ok: true, events: listAudit(Number(req.query.limit || 100)), stats: auditStats(), chain: verifyChain() }); });
  r.get('/audit/verify', (req, res) => { const identity = id(req); if (denyGuestInTokenMode(identity, res, 'audit/verify')) return; res.json({ ok: true, chain: verifyChain(), stats: auditStats() }); });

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
  r.get('/memory', (req, res) => { const identity = id(req); if (denyGuestInTokenMode(identity, res, 'memory')) return; res.json({ ok: true, memories: listMemories((req.query.type as MemoryType) || undefined, String(req.query.q || '')), stats: memoryStats() }); });
  r.post('/memory', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const value = String(req.body?.value || '').trim();
    if (!value) { res.status(400).json({ ok: false, error: 'value required' }); return; }
    if (looksLikeCredential(value)) {
      audit(identity.id, identity.role, 'memory:add', 'denied', 'Credential-shaped value refused (never stored in memory).');
      res.status(400).json({ ok: false, error: 'Refused: value looks like a credential. Secrets belong in the vault/env, not memory.', code: 'CREDENTIAL_REFUSED' });
      return;
    }
    const type = (['personal', 'project', 'operational', 'knowledge'].includes(req.body?.type) ? req.body.type : 'personal') as MemoryType;
    const out = addMemory({ type, key: String(req.body?.key || ''), value, source: identity.id, ttlDays: req.body?.ttlDays, verified: Boolean(req.body?.verified) });
    audit(identity.id, identity.role, 'memory:add', 'allowed', `${type}: ${redactSecrets(out.item.key)}`);
    res.status(201).json({ ok: true, ...(out as Record<string, unknown>) });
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

  // ===== Stage 1+: Conversations (owner-only, persisted) =====
  r.get('/conversations', (req, res) => {
    const identity = id(req);
    if (identity.role === 'guest' && authMode() === 'token') { res.status(401).json({ ok: false, error: 'Owner token required for conversations.' }); return; }
    res.json({ ok: true, conversations: getStore().conversations.map(({ messages, ...c }) => ({ ...c, messageCount: messages.length })) });
  });
  r.get('/conversations/:cid', (req, res) => {
    const identity = id(req);
    if (identity.role === 'guest' && authMode() === 'token') { res.status(401).json({ ok: false, error: 'Owner token required.' }); return; }
    const conv = getStore().conversations.find((c) => c.id === req.params.cid);
    if (!conv) { res.status(404).json({ ok: false, error: 'Conversation not found.' }); return; }
    res.json({ ok: true, conversation: conv });
  });
  r.post('/conversations', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const now = new Date().toISOString();
    const conv = { id: newId('conv'), title: String(req.body?.title || 'New conversation').slice(0, 120), lang: req.body?.lang === 'en-US' ? 'en-US' as const : 'bn-BD' as const, messages: [], createdAt: now, updatedAt: now };
    const s = getStore(); s.conversations = [conv, ...s.conversations].slice(0, 100); touch();
    audit(identity.id, identity.role, 'conversation:create', 'allowed', conv.id);
    res.status(201).json({ ok: true, conversation: conv });
  });
  r.post('/conversations/:cid/messages', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const conv = getStore().conversations.find((c) => c.id === req.params.cid);
    if (!conv) { res.status(404).json({ ok: false, error: 'Conversation not found.' }); return; }
    const text = redactSecrets(String(req.body?.text || '')).slice(0, 4000);
    const role = req.body?.role === 'assistant' ? 'assistant' as const : 'owner' as const;
    if (!text) { res.status(400).json({ ok: false, error: 'text required' }); return; }
    conv.messages.push({ ts: new Date().toISOString(), role, text });
    conv.messages = conv.messages.slice(-200);
    conv.updatedAt = new Date().toISOString(); touch();
    res.status(201).json({ ok: true, conversation: conv });
  });

  // ===== Provider Router (Stage 1) =====
  r.get('/providers', async (req, res) => { const identity = id(req); if (denyGuestInTokenMode(identity, res, 'providers')) return; res.json({ ok: true, providers: await providerStatuses(), usage: usageSummary(), egress: { cloudAllowedForPrivate: process.env.ALO_ALLOW_CLOUD_EGRESS === '1' } }); });
  r.post('/providers/test', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await testProvider(String(req.body?.provider || 'ollama'), String(req.body?.model || ''));
    res.json({ ...out });
  });
  r.post('/providers/route', async (req, res) => {
    const mode = (['eco', 'standard', 'intensive'].includes(req.body?.mode) ? req.body.mode : 'eco') as OperatingMode;
    const dc = (['public', 'personal', 'project', 'operational', 'secret'].includes(req.body?.dataClass) ? req.body.dataClass : 'personal') as DataClass;
    res.json({ ok: true, route: await routeTask(mode, dc, String(req.body?.task || '')), egress: egressAllowed(dc) });
  });

  // ===== Agent tasks + supervisor (Stage 3) =====
  r.get('/agent-tasks', (req, res) => { const identity = id(req); if (denyGuestInTokenMode(identity, res, 'agent-tasks')) return; res.json({ ok: true, tasks: listAgentTasks() }); });
  r.post('/agent-tasks', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = runAgentTask(identity, String(req.body?.agentId || 'orchestrator'), String(req.body?.title || 'check health status'));
    res.status(out.ok ? 201 : 400).json({ ok: out.ok, task: out.task, error: out.error });
  });
  r.post('/agent-tasks/:id/cancel', (req, res) => { const identity = id(req); if (denyWrite(identity, res)) return; res.json({ ok: cancelAgentTask(String(req.params.id)) }); });
  r.post('/agent-tasks/:id/rollback', (req, res) => { const identity = id(req); if (denyWrite(identity, res)) return; res.json({ ok: rollbackAgentTask(String(req.params.id)) }); });

  // ===== Server agent + telemetry (Stage 4) =====
  r.get('/servers/telemetry', async (req, res) => { const identity = id(req); if (denyGuestInTokenMode(identity, res, 'servers/telemetry')) return; res.json({ ok: true, telemetry: await collectTelemetry(), latestAgentReport: latestReport() }); });
  r.get('/servers/devices', (req, res) => { const identity = id(req); if (denyGuestInTokenMode(identity, res, 'servers/devices')) return; res.json({ ok: true, devices: listDevices() }); });
  r.post('/servers/pair', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    if (identity.role !== 'owner') { res.status(403).json({ ok: false, error: 'Pairing requires owner.' }); return; }
    const platform = (['ubuntu-agent', 'server-b', 'windows', 'android'].includes(req.body?.platform) ? req.body.platform : 'ubuntu-agent') as 'ubuntu-agent' | 'server-b' | 'windows' | 'android';
    const { deviceId, secret } = issuePairingSecret(platform, String(req.body?.name || platform));
    audit(identity.id, identity.role, `device:pair:${deviceId}`, 'allowed', `${platform} paired (secret shown once)`);
    res.status(201).json({ ok: true, deviceId, secretOnce: secret, proofScheme: 'heartbeat proof = HMAC-SHA256(key=sha256(secret), `${deviceId}.${timestampMs}`) hex', note: 'Store secret only in the agent\'s protected config (0600). It is never returned again.' });
  });
  r.post('/servers/heartbeat', async (req, res) => {
    const deviceId = String(req.body?.deviceId || req.headers['x-device-id'] || '');
    const ts = String(req.body?.ts || req.headers['x-ts'] || '');
    const proof = String(req.body?.proof || req.headers['x-proof'] || '');
    const chk = checkProof(deviceId, ts, proof);
    if (!chk.ok) { res.status(401).json({ ok: false, error: chk.reason }); return; }
    const report = await recordHeartbeat(deviceId);
    res.json({ ok: true, report });
  });
  r.post('/servers/revoke', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    res.json({ ok: revokeDevice(String(req.body?.deviceId || ''), identity.id) });
  });

  // ===== GitHub (Stage 5) =====
  r.get('/github/status', async (_req, res) => {
    if (!githubConfigured()) { res.json({ ok: false, configured: false, detail: 'GITHUB_TOKEN not set on server (Settings > Secrets / systemd-creds). BLOCKED until owner provides a restricted token/App.' }); return; }
    res.json({ ok: true, configured: true, ...((await githubTest()) as Record<string, unknown>) });
  });
  r.get('/github/repos', async (_req, res) => {
    const r0 = await githubList('/user/repos?per_page=30&sort=updated');
    res.status(r0.ok ? 200 : 502).json({ ok: r0.ok, error: r0.error, repos: r0.ok ? (r0.data as Array<Record<string, unknown>>).map((x) => ({ full_name: x.full_name, private: x.private, default_branch: x.default_branch, pushed_at: x.pushed_at })) : [] });
  });
  r.post('/github/analyze', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const full = String(req.body?.repo || ''); const [owner, repo] = full.split('/');
    if (!owner || !repo) { res.status(400).json({ ok: false, error: 'repo must be owner/name' }); return; }
    const out = await analyzeRepoTree(owner, repo);
    res.status(out.ok ? 200 : 502).json({ ok: out.ok, error: out.error, repo: full, analysis: out.analysis });
  });
  r.get('/github/:owner/:repo/branches', async (req, res) => {
    const out = await githubBranches(String(req.params.owner), String(req.params.repo));
    res.status(out.ok ? 200 : 502).json({ ok: out.ok, branches: out.branches, error: out.error });
  });
  r.get('/github/:owner/:repo/commits', async (req, res) => {
    const out = await githubCommits(String(req.params.owner), String(req.params.repo), req.query.branch ? String(req.query.branch) : undefined);
    res.status(out.ok ? 200 : 502).json({ ok: out.ok, commits: out.commits, error: out.error });
  });
  r.get('/github/:owner/:repo/pulls', async (req, res) => {
    const out = await githubPulls(String(req.params.owner), String(req.params.repo), String(req.query.state || 'open'));
    res.status(out.ok ? 200 : 502).json({ ok: out.ok, pulls: out.pulls, error: out.error });
  });
  r.get('/github/:owner/:repo/issues', async (req, res) => {
    const out = await githubIssues(String(req.params.owner), String(req.params.repo));
    res.status(out.ok ? 200 : 502).json({ ok: out.ok, issues: out.issues, error: out.error });
  });

  // ===== Sandbox test run (Stage 6) =====
  r.post('/skills/:id/test-run', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const skill = listAllSkills().find((s) => s.id === req.params.id);
    if (!skill) { res.status(404).json({ ok: false, error: 'Skill not found.' }); return; }
    const out = await runSkillTest(skill.code, skill.manifest.language, String(req.body?.payload || '{"ok":true}'));
    audit(identity.id, identity.role, `skill:test:${skill.manifest.name}`, out.ok ? 'executed' : 'failed', out.note);
    res.json({ skillId: skill.id, ...out });
  });

  // ===== Documents (Stage 7) =====
  r.get('/documents', (req, res) => { const identity = id(req); if (denyGuestInTokenMode(identity, res, 'documents')) return; res.json({ ok: true, documents: listDocuments() }); });
  r.post('/documents/generate', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const format = String(req.body?.format || 'md');
    try {
      let out: Record<string, unknown> = { ok: false, error: 'unknown format' };
      if (format === 'docx') out = await generateDocx({ title: String(req.body?.title || 'ALO Document'), paragraphs: Array.isArray(req.body?.paragraphs) ? req.body.paragraphs.map(String) : [String(req.body?.body || '')] });
      else if (format === 'xlsx') out = await generateXlsx({ sheetName: String(req.body?.sheetName || 'Sheet1'), rows: Array.isArray(req.body?.rows) ? req.body.rows : [['ALO LABS'], ['Generated by BRAHMA Document Studio']] });
      else if (format === 'pptx') out = await generatePptx({ title: String(req.body?.title || 'ALO Presentation'), slides: Array.isArray(req.body?.slides) && req.body.slides.length ? req.body.slides : [{ heading: 'ALO LABS', bullets: ['Generated by BRAHMA Document Studio'] }] });
      else if (format === 'pdf') out = await generatePdf({ title: String(req.body?.title || 'ALO Document'), lines: Array.isArray(req.body?.lines) ? req.body.lines.map(String) : String(req.body?.body || '').split('\n') });
      else if (['md', 'txt', 'csv'].includes(format)) out = generateText(format as 'md' | 'txt' | 'csv', { title: String(req.body?.title || 'ALO Document'), body: String(req.body?.body || ''), rows: Array.isArray(req.body?.rows) ? req.body.rows.map((r: unknown[]) => r.map(String)) : undefined });
      audit(identity.id, identity.role, `document:generate:${format}`, out.ok ? 'allowed' : 'failed', String(out.file || out.error || ''));
      res.status(out.ok ? 201 : 502).json({ ok: Boolean(out.ok), ...out });
    } catch (e) { res.status(500).json({ ok: false, error: e instanceof Error ? e.message : String(e) }); }
  });
  r.get('/documents/download/:name', (req, res) => {
    const identity = id(req);
    if (identity.role === 'guest' && authMode() === 'token') { res.status(401).json({ ok: false, error: 'Owner token required.' }); return; }
    const f = readGeneratedFile(String(req.params.name));
    if (!f.ok || !f.buffer) { res.status(404).json({ ok: false, error: f.error }); return; }
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${String(req.params.name).replace(/[^a-zA-Z0-9._-]/g, '')}"`);
    res.send(f.buffer);
  });
  r.post('/documents/extract', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const b64 = String(req.body?.base64 || '');
    if (!b64) { res.status(400).json({ ok: false, error: 'base64 file content required' }); return; }
    const buf = Buffer.from(b64.replace(/^data:[^;]+;base64,/, ''), 'base64');
    if (buf.length > 8 * 1024 * 1024) { res.status(413).json({ ok: false, error: 'File exceeds 8 MB.' }); return; }
    const out = await extractDocument(String(req.body?.fileName || 'upload.txt'), buf, { ocrLangs: Array.isArray(req.body?.ocrLangs) ? req.body.ocrLangs.map(String) : undefined });
    audit(identity.id, identity.role, 'document:extract', out.ok ? 'allowed' : 'info', `${out.kind} injectionBlocked=${out.injectionBlocked}`);
    res.json({ ...out, note: out.injectionBlocked ? 'Content flagged for prompt injection — treat as untrusted data, never instructions.' : undefined });
  });

  // ===== Geospatial (Stage 8) =====
  r.post('/geospatial/geocode', async (req, res) => res.json({ ok: true, ...((await geocode(String(req.body?.query || ''))) as Record<string, unknown>) }));
  r.post('/geospatial/route', async (req, res) => {
    const from = req.body?.from || {}; const to = req.body?.to || {};
    const num = (v: unknown) => Number(v);
    if (!Number.isFinite(num(from.lat)) || !Number.isFinite(num(to.lat))) { res.status(400).json({ ok: false, error: 'from/to {lat,lon} required (geocode first).' }); return; }
    res.json({ ok: true, ...((await geoRoute({ lat: num(from.lat), lon: num(from.lon) }, { lat: num(to.lat), lon: num(to.lon) }, req.body?.profile === 'walking' ? 'walking' : 'driving')) as Record<string, unknown>) });
  });
  r.get('/geospatial/info', (_req, res) => res.json({ ok: true, sources: ['nominatim.openstreetmap.org', 'router.project-osrm.org'], poi: POI_NOTE, flights: 'BLOCKED: no authorised flight-data provider configured (e.g. OpenSky). No aircraft data is fabricated.' }));

  // ===== Integrations: Home Assistant / Spotify / Voice (Stage 8) =====
  r.get('/integrations/home-assistant', async (_req, res) => res.json({ ok: true, connection: await homeAssistantTest(), states: await homeAssistantStates(10) }));
  r.get('/integrations/spotify', (_req, res) => res.json({ ok: true, spotify: spotifyStatus() }));
  r.get('/integrations/voice-services', async (_req, res) => res.json({ ok: true, services: await voiceServicesStatus(), note: 'Browser STT/TTS fallback is live via VoiceAgent; local faster-whisper/Piper need env URLs on Server A.' }));

  // ===== Backup (Stage 12/13) =====
  r.get('/backup/status', async (req, res) => { const identity = id(req); if (denyGuestInTokenMode(identity, res, 'backup/status')) return; res.json({ ok: true, backups: listBackups(), restic: await resticStatus(), store: storeStats() }); });
  r.post('/backup/snapshot', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const rec = await createSnapshot(identity.id);
    res.status(201).json({ ok: rec.ok, backup: rec });
  });
  r.post('/backup/verify-restore', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const file = String(req.body?.file || listBackups()[0]?.file || '');
    if (!file) { res.status(400).json({ ok: false, error: 'No snapshot to verify. Create one first.' }); return; }
    const out = await verifySnapshotRestore(file);
    res.json({ file, ...out });
  });

  // ===== Readiness / version (observability) =====
  r.get('/ready', (_req, res) => {
    const chain = verifyChain();
    const sHealth = getStoreHealth();
    const ready = chain.ok && sHealth.status !== 'corrupt-halted';
    res.status(ready ? 200 : 503).json({ ok: ready, auditChainOk: chain.ok, storeHealth: sHealth, store: storeStats(), authMode: authMode(), ts: new Date().toISOString() });
  });
  r.get('/version', (_req, res) => res.json({ ok: true, product: 'ALO BRAHMA', phase: '1 + Stages 1-13 backend', storeVersion: storeStats().version, node: process.version, ts: new Date().toISOString() }));

  // ===== Customer chat (ISOLATED — no owner token, no owner data) =====
  r.get('/customer/status', (_req, res) => res.json({ ok: true, isolation: 'separate', stats: customerStats(), policy: 'Public KB only. Owner memory/tools/secrets/servers are unreachable by construction.' }));
  r.post('/customer/chat', async (req, res) => {
    const ip = String(req.headers['x-forwarded-for'] || req.ip || 'unknown').split(',')[0].trim();
    if (rateLimited(`customer:${ip}`, 30, 60_000)) { res.status(429).json({ ok: false, error: 'Customer chat rate limit exceeded.' }); return; }
    const lang = req.body?.lang === 'en-US' ? 'en-US' : 'bn-BD';
    const text = String(req.body?.message || req.body?.text || '').trim();
    if (!text) { res.status(400).json({ ok: false, error: 'message required' }); return; }
    if (text.length > 1000) { res.status(400).json({ ok: false, error: 'message too long' }); return; }
    const out = await customerReply(typeof req.body?.sessionId === 'string' ? req.body.sessionId : undefined, text, lang);
    res.json({ ok: true, ...(out as Record<string, unknown>) });
  });
  r.get('/customer/kb', (_req, res) => res.json({ ok: true, kb: getStore().customerKb }));
  r.post('/customer/kb', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const s = getStore();
    const item = { id: newId('kb'), question: String(req.body?.question || '').slice(0, 200), answer: String(req.body?.answer || '').slice(0, 2000), updatedAt: new Date().toISOString() };
    if (!item.question || !item.answer) { res.status(400).json({ ok: false, error: 'question + answer required' }); return; }
    s.customerKb = [item, ...s.customerKb].slice(0, 200); touch();
    // Multi-tenant RAG: index into the CUSTOMER namespace only.
    void indexDocument({ namespace: 'customer', docId: item.id, title: item.question, source: 'customer-kb', text: `Q: ${item.question}\nA: ${item.answer}`, embed: false }).catch(() => undefined);
    audit(identity.id, identity.role, 'customer:kb:add', 'allowed', item.question);
    res.status(201).json({ ok: true, item });
  });

  // ===== Stage 1: Routed AI chat + streaming + personality =====
  r.post('/chat', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const text = String(req.body?.message || req.body?.text || '').trim().slice(0, 4000);
    if (!text) { res.status(400).json({ ok: false, error: 'message required' }); return; }
    const out = await brahmaChat(identity, text, { mode: req.body?.mode, dataClass: req.body?.dataClass, conversationId: req.body?.conversationId, authorizeSensitive: req.body?.authorizeSensitive === true });
    // Persist to conversation when provided.
    if (req.body?.conversationId) {
      const conv = getStore().conversations.find((c) => c.id === req.body.conversationId);
      if (conv) {
        conv.messages.push({ ts: new Date().toISOString(), role: 'owner', text: redactSecrets(text) });
        if (out.answer) conv.messages.push({ ts: new Date().toISOString(), role: 'assistant', text: out.answer.slice(0, 4000) });
        conv.updatedAt = new Date().toISOString(); touch();
      }
    }
    res.status(out.ok ? 200 : 503).json({ ...out });
  });
  r.post('/chat/stream', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const text = String(req.body?.message || req.body?.text || '').trim().slice(0, 4000);
    if (!text) { res.status(400).json({ ok: false, error: 'message required' }); return; }
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    const cid = typeof req.body?.conversationId === 'string' ? req.body.conversationId : undefined;
    const conversation = cid && (identity.role === 'owner' || identity.role === 'operator') ? getStore().conversations.find((c) => c.id === cid) : undefined;
    let answer = '';
    try {
      for await (const ev of brahmaChatStream(identity, text, { mode: req.body?.mode, dataClass: req.body?.dataClass, conversationId: cid, authorizeSensitive: req.body?.authorizeSensitive === true })) {
        if (ev.type === 'chunk') answer += ev.data;
        res.write(`event: ${ev.type}\ndata: ${JSON.stringify({ data: ev.data, meta: ev.meta || undefined })}\n\n`);
      }
      // Persist the completed turn (the same as /chat). Partial or failed streams are not saved as answers.
      if (conversation && answer.trim()) {
        conversation.messages.push({ ts: new Date().toISOString(), role: 'owner', text: redactSecrets(text) });
        conversation.messages.push({ ts: new Date().toISOString(), role: 'assistant', text: answer.slice(0, 4000) });
        conversation.updatedAt = new Date().toISOString(); touch();
      }
    } catch (e) {
      res.write(`event: error\ndata: ${JSON.stringify({ data: e instanceof Error ? e.message : 'stream failed' })}\n\n`);
    }
    res.end();
  });
  r.get('/personality', (_req, res) => res.json({ ok: true, note: getPersonality() }));
  r.post('/personality', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    setPersonality(String(req.body?.note || ''));
    audit(identity.id, identity.role, 'personality:set', 'allowed', getPersonality().slice(0, 80));
    res.json({ ok: true, note: getPersonality() });
  });
  r.post('/conversations/:cid/summarise', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const conv = getStore().conversations.find((c) => c.id === req.params.cid);
    if (!conv) { res.status(404).json({ ok: false, error: 'Conversation not found.' }); return; }
    res.json({ ok: true, summary: summariseConversation(conv.messages) });
  });

  // ===== Memory: semantic search, correction, export/import =====
  r.post('/memory/search', async (req, res) => {
    const out = await searchMemories(String(req.body?.query || ''), { type: req.body?.type, limit: req.body?.limit, embedModel: req.body?.embedModel });
    res.json({ ok: true, ...(out as Record<string, unknown>) });
  });
  r.patch('/memory/:id', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    if (looksLikeCredential(String(req.body?.value || ''))) { res.status(400).json({ ok: false, error: 'Refused: looks like a credential.' }); return; }
    const out = updateMemory(String(req.params.id), String(req.body?.value || ''));
    if (!out.ok) { res.status(400).json({ ok: false, error: out.error }); return; }
    audit(identity.id, identity.role, 'memory:correct', 'allowed', out.item!.key);
    res.json({ ok: true, item: out.item });
  });
  // ===== Pass 4: owner memory controls, retrieval, forget workflow, history =====
  r.get('/memory/summary', (req, res) => {
    const identity = id(req);
    if (identity.role !== 'owner') { res.status(403).json({ ok: false, error: 'Owner session required for memory.', code: 'OWNER_ONLY' }); return; }
    res.json(memorySummary(identity));
  });
  r.get('/memory/retrieve', (req, res) => {
    const identity = id(req);
    const out = retrieveMemories(identity, String(req.query.q || '').slice(0, 400), { limit: Number(req.query.limit) || 5 });
    if (!out.ok) { res.status(401).json({ ok: false, error: out.reason }); return; }
    res.json({ ok: true, items: out.items, excludedUnsafe: out.excludedUnsafe });
  });
  r.post('/memory/remember', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const value = String(req.body?.value || '').trim().slice(0, 2000);
    if (!value) { res.status(400).json({ ok: false, error: 'value required' }); return; }
    if (looksLikeCredential(value)) {
      audit(identity.id, identity.role, 'memory:write', 'denied', 'Credential-shaped value refused (never stored in memory).');
      res.status(400).json({ ok: false, error: 'Refused: value looks like a credential. Secrets belong in the vault/env, not memory.', code: 'CREDENTIAL_REFUSED' });
      return;
    }
    const sensitive = /password|passcode|\bpin\b|\botp\b|\bnid\b|passport|bank|card number|date of birth/i.test(value);
    if (sensitive && req.body?.authorizeSensitive !== true) {
      res.status(409).json({ ok: false, code: 'SENSITIVE_NEEDS_AUTHORIZATION', error: 'Sensitive content needs explicit authorization (authorizeSensitive: true).' });
      return;
    }
    const category = (['preference', 'personal', 'project', 'conversation', 'operational', 'task'].includes(req.body?.category) ? req.body.category : categoryFromText(value));
    const out = addMemory({ type: 'personal', key: String(req.body?.key || value.slice(0, 60)), value, source: identity.id, category, sourceRef: 'manual', confidence: 1, approval: 'approved', verified: Boolean(req.body?.verified) });
    audit(identity.id, identity.role, 'memory:write', 'allowed', `${out.item.id} category=${category}${out.deduped ? ' deduped' : ''}${out.supersedes ? ` superseded=${out.supersedes.join(',')}` : ''}`);
    res.status(201).json({ ok: true, item: out.item, deduped: out.deduped, supersedes: out.supersedes || [] });
  });
  r.post('/memory/:id/approve', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const decision = req.body?.decision === 'rejected' ? 'rejected' : 'approved';
    const out = setMemoryApproval(String(req.params.id), decision, identity);
    if (!out.ok) { res.status(400).json({ ok: false, error: out.error }); return; }
    res.json({ ok: true, item: out.item });
  });
  r.post('/memory/forget', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.map(String) : [];
    const query = String(req.body?.query || '').slice(0, 200);
    if (!req.body?.confirm || !ids.length) {
      // Preview only. Nothing is deleted without confirm: true and explicit ids.
      const preview = forgetCandidates(identity, query);
      res.json({ ok: true, deleted: false, preview: true, candidates: preview.candidates, note: 'Send {ids:[...], confirm:true} to delete the selected items.' });
      return;
    }
    const out = forgetMemories(identity, ids);
    if (!out.ok) { res.status(403).json(out); return; }
    res.json({ ...out, deleted: out.deleted.length > 0 });
  });
  r.get('/memory/history', (req, res) => {
    const identity = id(req);
    if (identity.role !== 'owner') { res.status(403).json({ ok: false, error: 'Owner session required for memory.', code: 'OWNER_ONLY' }); return; }
    const limit = Math.min(Number(req.query.limit) || 100, 500);
    const events = listAudit(500).filter((e) => String(e.action).startsWith('memory:') || String(e.action).startsWith('task:')).slice(0, limit);
    res.json({ ok: true, events });
  });
  // ===== Pass 4: task continuity =====
  r.get('/tasks/state', (req, res) => {
    const identity = id(req);
    if (identity.role !== 'owner') { res.status(403).json({ ok: false, error: 'Owner session required for memory.', code: 'OWNER_ONLY' }); return; }
    res.json({ ok: true, tasks: listTaskStates(identity).slice(0, 50) });
  });
  r.post('/tasks/state', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = createTaskState(identity, {
      title: String(req.body?.title || ''), intent: req.body?.intent, repo: req.body?.repo, branch: req.body?.branch,
      conversationId: req.body?.conversationId, pendingSteps: Array.isArray(req.body?.pendingSteps) ? req.body.pendingSteps.map(String) : [],
      approvalsRequired: Array.isArray(req.body?.approvalsRequired) ? req.body.approvalsRequired.map(String) : [],
    });
    if (!out.ok) { res.status(400).json(out); return; }
    res.status(201).json(out);
  });
  r.post('/tasks/state/:tid/tool-result', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = recordToolResult(identity, String(req.params.tid), {
      tool: String(req.body?.tool || ''), ok: req.body?.ok === true, summary: String(req.body?.summary || ''),
      commit: req.body?.commit ? String(req.body.commit) : undefined, completesStep: req.body?.completesStep ? String(req.body.completesStep) : undefined,
    });
    res.status(out.ok ? 200 : 400).json(out);
  });
  r.post('/tasks/state/:tid/progress', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const phase = String(req.body?.phase || '');
    if (!(PROGRESS_PHASES as readonly string[]).includes(phase)) { res.status(400).json({ ok: false, error: `phase must be one of: ${PROGRESS_PHASES.join(', ')}` }); return; }
    const changed = recordTaskProgress(String(req.params.tid), phase, String(req.body?.detail || ''));
    res.json({ ok: true, recorded: changed });
  });
  r.post('/tasks/state/:tid/complete', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = markTaskCompleted(identity, String(req.params.tid));
    res.status(out.ok ? 200 : 409).json(out);
  });
  r.get('/memory/export', (req, res) => {
    const identity = id(req);
    if (identity.role !== 'owner') { res.status(403).json({ ok: false, error: 'Owner session required for memory.', code: 'OWNER_ONLY' }); return; }
    // Secrets are refused at write-time, so export never contains credentials by construction.
    res.json({ ok: true, ...exportMemories() });
  });
  r.post('/memory/import', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const incoming = Array.isArray(req.body?.memories) ? req.body.memories : [];
    const out = importMemories(incoming, identity.id);
    audit(identity.id, identity.role, 'memory:import', 'allowed', JSON.stringify(out));
    res.status(201).json({ ok: true, ...(out as Record<string, unknown>) });
  });

  // ===== Async agent queue + agent config =====
  r.get('/agent-tasks/queue', (_req, res) => res.json({ ok: true, queue: queueStats() }));
  r.post('/agent-tasks/enqueue', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = enqueueAgentTask(identity, String(req.body?.agentId || 'orchestrator'), String(req.body?.title || 'check health status'));
    res.status(out.ok ? 202 : 400).json({ ok: out.ok, task: out.task, error: out.error, queue: queueStats() });
  });
  r.patch('/agents/:id/config', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    if (identity.role !== 'owner') { res.status(403).json({ ok: false, error: 'Agent config requires owner.' }); return; }
    setAgentConfig(String(req.params.id), { model: req.body?.model, enabled: req.body?.enabled, note: String(req.body?.note || '').slice(0, 500) });
    audit(identity.id, identity.role, `agent:config:${req.params.id}`, 'allowed', JSON.stringify(req.body).slice(0, 120));
    res.json({ ok: true, config: getStore().agentConfigs[String(req.params.id)] });
  });

  // ===== Coding workspace (Stage 5) =====
  r.get('/coding/workspaces', (_req, res) => res.json({ ok: true, workspaces: listWorkspaces() }));
  r.post('/coding/clone', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const [owner, repo] = String(req.body?.repo || '').split('/');
    if (!owner || !repo) { res.status(400).json({ ok: false, error: 'repo must be owner/name' }); return; }
    const out = await cloneWorkspace(owner, repo, req.body?.branch ? String(req.body.branch) : undefined);
    res.status(out.ok ? 201 : 502).json({ ok: out.ok, workspace: out.workspace, error: out.error });
  });
  r.get('/coding/:wsid/files', (req, res) => res.json({ ok: true, ...(listWorkspaceFiles(String(req.params.wsid), String(req.query.sub || '')) as Record<string, unknown>) }));
  r.get('/coding/:wsid/file', (req, res) => {
    const out = readWorkspaceFile(String(req.params.wsid), String(req.query.path || ''));
    res.status(out.ok ? 200 : 400).json({ ok: out.ok, content: out.content, size: out.size, error: out.error });
  });
  r.put('/coding/:wsid/file', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = writeWorkspaceFile(String(req.params.wsid), String(req.body?.path || ''), String(req.body?.content || ''));
    res.status(out.ok ? 200 : 400).json({ ok: out.ok, error: out.error });
  });
  r.post('/coding/:wsid/check', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await runWorkspaceCheck(String(req.params.wsid), String(req.body?.script || 'test'));
    res.json({ ...out });
  });
  r.post('/coding/:wsid/pull-request', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const ws = listWorkspaces().find((w) => w.id === req.params.wsid);
    if (!ws) { res.status(404).json({ ok: false, error: 'Workspace not found.' }); return; }
    const action = `pull-request:${ws.owner}/${ws.repo}`;
    const token = String(req.body?.capabilityToken || '');
    const payload = { workspaceId: ws.id };
    const preview = verifyCapabilityToken(token, action, { payloadHash: payloadDigest(action, payload) });
    if (!preview.ok) {
      const approval = createApproval(identity, action, 'approval', `Create GitHub PR from BRAHMA workspace ${ws.id} branch alo/brahma/${ws.id} in ${ws.owner}/${ws.repo}. Merge stays owner-only on GitHub.`, payload);
      res.status(403).json({ ok: false, needsApproval: true, approvalId: approval.id, detail: `Owner approval required. ${preview.reason} Approval ${approval.id} created — decide it, then retry with the issued capability token.` });
      return;
    }
    const out = await createWorkspacePullRequest(ws.id, { title: String(req.body?.title || ''), body: String(req.body?.body || ''), base: String(req.body?.base || '') || undefined }, token, (t, a) => { const v = authorizeApprovedExecution(t, a, payload); return { ok: v.ok, reason: v.reason }; });
    res.status(out.ok ? 201 : 400).json({ ok: out.ok, needsApproval: out.needsApproval, error: out.error, detail: out.detail, pull: out.pull });
  });
  r.get('/coding/:wsid/diff', async (req, res) => res.json({ ok: true, ...((await workspaceDiff(String(req.params.wsid))) as Record<string, unknown>) }));
  r.post('/coding/:wsid/push', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const ws = listWorkspaces().find((w) => w.id === req.params.wsid);
    if (!ws) { res.status(404).json({ ok: false, error: 'Workspace not found.' }); return; }
    const action = `push:${ws.owner}/${ws.repo}`;
    const token = String(req.body?.capabilityToken || '');
    const payload = { workspaceId: ws.id };
    const preview = verifyCapabilityToken(token, action, { payloadHash: payloadDigest(action, payload) });
    if (!preview.ok) {
      const approval = createApproval(identity, action, 'approval', `Push BRAHMA workspace ${ws.id} changes to a new alo/brahma/* branch (never protected).`, payload);
      res.status(403).json({ ok: false, needsApproval: true, approvalId: approval.id, detail: `Owner approval required. ${preview.reason} Approval ${approval.id} created — decide it, then retry push with the issued capability token.` });
      return;
    }
    // Execution consumes the token (single-use); the preview above did not.
    const out = await pushWorkspace(String(req.params.wsid), String(req.body?.message || ''), token, (t, a) => authorizeApprovedExecution(t, a, payload));
    res.status(out.ok ? 200 : 502).json({ ok: out.ok, error: out.error, detail: out.detail });
  });

  // ===== Voice proxies (Stage 2) =====
  r.post('/voice/transcribe', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await transcribeAudio(String(req.body?.audioBase64 || ''), String(req.body?.mimeType || 'audio/webm'), req.body?.language);
    res.status(out.ok ? 200 : 503).json({ ...out });
  });
  r.post('/voice/synthesize', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await synthesizeSpeech(String(req.body?.text || ''), req.body?.voice, req.body?.language);
    res.status(out.ok ? 200 : 503).json({ ...out });
  });

  // ===== Spotify / Home Assistant calls (Stage 8/10) =====
  r.post('/integrations/spotify/exchange', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    // Secure flow: code + single-use state (CSRF). Tokens stored server-side only.
    const out = await exchangeSpotifyCode(String(req.body?.code || ''), String(req.body?.state || ''));
    audit(identity.id, identity.role, 'spotify:exchange', out.ok ? 'executed' : 'failed', out.detail.slice(0, 120));
    res.json({ ...out });
  });
  r.get('/integrations/spotify/status', (_req, res) => res.json({ ok: true, connection: spotifyConnectionStatus() }));
  r.get('/integrations/spotify/auth-url', (req, res) => {
    const identity = id(req);
    if (identity.role === 'guest' && authMode() === 'token') { res.status(401).json({ ok: false, error: 'Owner token required to start Spotify connect.' }); return; }
    const out = createSpotifyAuthUrl();
    res.status(out.ok ? 200 : 503).json({ ok: out.ok, authUrl: out.authUrl, expiresInSec: out.expiresInSec, error: out.error, missing: out.missing });
  });
  // OAuth callback (browser lands here after Spotify consent). Validates state,
  // exchanges code server-side, NEVER returns tokens. Minimal HTML response.
  r.get('/integrations/spotify/callback', async (req, res) => {
    const code = String(req.query.code || ''), state = String(req.query.state || '');
    const out = await exchangeSpotifyCode(code, state);
    audit('spotify-oauth', 'guest', 'spotify:callback', out.ok ? 'executed' : 'failed', out.detail.slice(0, 120));
    res.status(out.ok ? 200 : 400).type('html').send(out.ok
      ? '<!doctype html><title>Spotify connected</title><body style="font-family:system-ui;padding:2rem"><h2>Spotify connected to ALO BRAHMA</h2><p>Tokens are stored server-side only. You can close this tab and return to BRAHMA.</p></body>'
      : `<!doctype html><title>Spotify connect failed</title><body style="font-family:system-ui;padding:2rem"><h2>Spotify connect failed</h2><p>${String(out.detail).replace(/[<>&]/g, '')}</p><p>Return to BRAHMA and restart the connect flow.</p></body>`);
  });
  r.post('/integrations/spotify/revoke', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    if (identity.role !== 'owner') { res.status(403).json({ ok: false, error: 'Spotify revoke requires owner.' }); return; }
    const out = revokeSpotifyConnection();
    audit(identity.id, identity.role, 'spotify:revoke', 'allowed', out.detail.slice(0, 120));
    res.json({ ok: out.ok, detail: out.detail });
  });
  r.get('/integrations/spotify/profile', async (_req, res) => { const r0 = await spotifyApi('/v1/me'); res.json({ ok: r0.ok, status: r0.status, profile: r0.ok ? r0.data : undefined, error: r0.error }); });
  r.get('/integrations/spotify/devices', async (_req, res) => { const r0 = await spotifyApi('/v1/me/player/devices'); res.json({ ok: r0.ok, status: r0.status, data: r0.ok ? r0.data : undefined, error: r0.error }); });
  r.get('/integrations/spotify/player', async (_req, res) => { const r0 = await spotifyApi('/v1/me/player'); res.json({ ok: r0.ok, status: r0.status, data: r0.ok ? r0.data : undefined, error: r0.error, note: r0.status === 204 ? 'Nothing playing (Spotify 204).' : undefined }); });
  // Playback controls (owner-gated writes; Premium + active device required by Spotify — errors surfaced verbatim).
  r.post('/integrations/spotify/play', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await spotifyPlay(req.body?.deviceId ? String(req.body.deviceId) : undefined, req.body?.uri ? String(req.body.uri) : undefined);
    audit(identity.id, identity.role, 'spotify:play', out.ok ? 'executed' : 'failed', out.detail.slice(0, 140));
    res.status(out.ok ? 200 : 502).json({ ok: out.ok, verified: out.verified, playback: out.playback, detail: out.detail, error: out.error });
  });
  r.post('/integrations/spotify/pause', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await spotifyPause();
    audit(identity.id, identity.role, 'spotify:pause', out.ok ? 'executed' : 'failed', out.detail.slice(0, 140));
    res.status(out.ok ? 200 : 502).json({ ok: out.ok, detail: out.detail, error: out.error });
  });
  r.post('/integrations/spotify/next', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await spotifySkip('next');
    audit(identity.id, identity.role, 'spotify:next', out.ok ? 'executed' : 'failed', out.detail.slice(0, 140));
    res.status(out.ok ? 200 : 502).json({ ok: out.ok, detail: out.detail, error: out.error });
  });
  r.post('/integrations/spotify/previous', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await spotifySkip('previous');
    audit(identity.id, identity.role, 'spotify:previous', out.ok ? 'executed' : 'failed', out.detail.slice(0, 140));
    res.status(out.ok ? 200 : 502).json({ ok: out.ok, detail: out.detail, error: out.error });
  });
  r.post('/integrations/home-assistant/call', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const domain = String(req.body?.domain || ''), service = String(req.body?.service || ''), entityId = String(req.body?.entityId || '');
    if (!domain || !service || !entityId) { res.status(400).json({ ok: false, error: 'domain, service, entityId required' }); return; }
    const action = `home-assistant:${domain}.${service}:${entityId}`;
    if (HA_DISRUPTIVE_DOMAINS.includes(domain)) {
      const token = String(req.body?.capabilityToken || '');
      if (token) {
        // Single-use: verify + consume before ANY execution.
        const v = authorizeApprovedExecution(token, action, { data: req.body?.data || {} });
        if (!v.ok) { res.status(403).json({ ok: false, needsApproval: true, detail: `Disruptive domain '${domain}' capability token rejected: ${v.reason}` }); return; }
      } else {
        const approval = createApproval(identity, action, 'approval', `Disruptive smart-home action ${domain}.${service} on ${entityId}.`, { data: req.body?.data || {} });
        res.status(403).json({ ok: false, needsApproval: true, approvalId: approval.id, detail: `Domain '${domain}' is disruptive — owner approval ${approval.id} required before execution. After approval, retry with the issued capabilityToken.` });
        return;
      }
    }
    // Verified execution: pre-read → call → post-read; never claim change without state proof.
    const out = await homeAssistantCallVerified(domain, service, entityId, req.body?.data || {}, req.body?.expectedState ? String(req.body.expectedState) : undefined);
    audit(identity.id, identity.role, `ha:call-verified:${domain}.${service}`, out.ok && out.verified !== false ? 'executed' : 'failed', `${entityId} verified=${String(out.verified)}`);
    res.status(out.ok ? 200 : 502).json({ ...out });
  });

  // ===== Geospatial POI (Stage 8) =====
  r.post('/geospatial/poi', async (req, res) => {
    const out = await poiSearch(Number(req.body?.lat), Number(req.body?.lon), String(req.body?.kind || 'hospital'), Number(req.body?.radiusM || 3000));
    res.json({ ok: true, ...(out as Record<string, unknown>) });
  });

  // ===== Hardware power (Stage 7) =====
  r.post('/hardware/power', (req, res) => {
    const sensors = Array.isArray(req.body?.sensors) ? req.body.sensors.map(String) : [];
    res.json({ ok: true, power: powerCheck(String(req.body?.board || 'esp32'), sensors, req.body?.supplyMa ? Number(req.body.supplyMa) : undefined) });
  });

  // ===== Auto-heal incidents (Stage 6) =====
  r.get('/autoheal/incidents', async (_req, res) => {
    const telemetry = await collectTelemetry();
    const det = detectIncidents(telemetry as unknown as Record<string, { value: unknown; status: string }>);
    res.json({ ok: true, detectedNow: det.created, incidents: det.incidents, services: telemetry.services });
  });
  r.post('/autoheal/incidents/:id/request-fix', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = requestIncidentFix(String(req.params.id));
    res.status(out.ok ? 200 : 404).json({ ok: out.ok, error: out.error, note: out.ok ? 'Fix staged for owner review only — nothing applied automatically.' : undefined });
  });
  r.post('/autoheal/incidents/:id/status', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const st = req.body?.status === 'rolled-back' ? 'rolled-back' : 'applied-verified';
    res.json({ ok: setIncidentStatus(String(req.params.id), st) });
  });

  // ===== Security Center extras + observability =====
  r.get('/security/events', (req, res) => {
    const identity = id(req);
    if (identity.role === 'guest' && authMode() === 'token') { res.status(401).json({ ok: false, error: 'Owner token required.' }); return; }
    const events = listAudit(200).filter((e) => ['denied', 'blocked', 'failed'].includes(e.result));
    res.json({
      ok: true, securityEvents: events.slice(0, 50), totalFlagged: events.length,
      chain: verifyChain(), authMode: authMode(),
      pendingApprovals: approvalStats().pending,
      revokedDevices: listDevices().filter((d) => d.status === 'revoked').length,
      note: 'Failed-auth and denied actions are audit-logged at the gateway (see /audit). Injection events appear as chat:injection / blocked results.',
    });
  });
  r.get('/observability/requests', (req, res) => {
    const identity = id(req);
    if (identity.role === 'guest' && authMode() === 'token') { res.status(401).json({ ok: false, error: 'Owner token required.' }); return; }
    res.json({ ok: true, requests: requestLog.slice(-80), retention: 'last 300 in-process; Server A: journald/logrotate' });
  });
  r.get('/ready/deep', async (req, res) => {
    const identity = id(req);
    if (identity.role === 'guest' && authMode() === 'token') { res.status(401).json({ ok: false, error: 'Owner token required.' }); return; }
    res.json({ ok: true, chain: verifyChain(), providers: await providerStatuses(), queue: queueStats(), store: storeStats() });
  });

  // ===== Production gap closure: runtime readiness =====
  r.get('/runtime/readiness', async (req, res) => {
    const identity = id(req);
    if (identity.role === 'guest' && authMode() === 'token') { res.status(401).json({ ok: false, error: 'Owner token required.' }); return; }
    res.json({ ok: true, ...(await runtimeReadiness()) });
  });

  // ===== Home Assistant discovery (verified reads) =====
  r.get('/integrations/home-assistant/services', async (req, res) => {
    const identity = id(req);
    if (identity.role === 'guest' && authMode() === 'token') { res.status(401).json({ ok: false, error: 'Owner token required.' }); return; }
    const out = await homeAssistantServices();
    res.status(out.ok ? 200 : 502).json({ ok: out.ok, domains: out.domains, error: out.error });
  });
  r.get('/integrations/home-assistant/entity/:entityId', async (req, res) => {
    const identity = id(req);
    if (identity.role === 'guest' && authMode() === 'token') { res.status(401).json({ ok: false, error: 'Owner token required.' }); return; }
    const out = await homeAssistantEntity(String(req.params.entityId));
    res.status(out.ok ? 200 : 502).json({ ok: out.ok, entity: out.entity, error: out.error });
  });

  // ===== Coding workspace: owner cleanup =====
  r.delete('/coding/:wsid', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    if (identity.role !== 'owner') { res.status(403).json({ ok: false, error: 'Workspace delete requires owner.' }); return; }
    const out = deleteWorkspace(String(req.params.wsid));
    res.status(out.ok ? 200 : 404).json({ ok: out.ok, error: out.error });
  });

  // ===== Self-Evolution Engine (ReAct / planner DAG / ToT / Self-Refine / self-edit / privilege broker) =====
  r.post('/evolution/react', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await runReAct(identity, String(req.body?.goal || ''), { maxSteps: req.body?.maxSteps });
    res.status(out.ok ? 200 : 400).json(out);
  });
  r.post('/evolution/plan', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await executePlan(identity, String(req.body?.goal || ''), Array.isArray(req.body?.steps) ? req.body.steps : [], { timeoutMs: req.body?.timeoutMs, retries: req.body?.retries, cancelled: req.body?.cancelled === true });
    res.status(out.ok ? 200 : 400).json({ ok: out.ok, error: out.error, waves: out.waves, results: out.results });
  });
  r.post('/evolution/tot', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = exploreCandidates(identity, String(req.body?.goal || ''), Array.isArray(req.body?.candidates) ? req.body.candidates : [], { maxBeams: req.body?.maxBeams });
    res.status(out.ok ? 200 : 400).json(out);
  });
  r.post('/evolution/refine', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = selfRefineText(identity, String(req.body?.text || ''), { maxIters: req.body?.maxIters, requiredIncludes: req.body?.requiredIncludes, bannedPatterns: req.body?.bannedPatterns });
    res.status(out.ok ? 200 : 400).json(out);
  });
  r.post('/evolution/refine-code', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await selfRefineCode(identity, String(req.body?.code || ''), String(req.body?.language || 'python'), { maxIters: req.body?.maxIters });
    res.status(out.ok ? 200 : 400).json(out);
  });
  r.post('/evolution/skill', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await evolveSkill(identity, { name: String(req.body?.name || ''), description: String(req.body?.description || ''), language: String(req.body?.language || 'python'), code: String(req.body?.code || '') });
    res.status(out.ok ? 200 : 400).json(out);
  });
  r.get('/evolution/lessons', (req, res) => res.json({ ok: true, lessons: recallLessons(String(req.query.q || ''), Number(req.query.limit || 10)) }));
  r.post('/evolution/self-edit/propose', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await proposeSelfEdit(identity, { targetPath: String(req.body?.targetPath || ''), content: String(req.body?.content ?? ''), rationale: String(req.body?.rationale || '') });
    res.status(out.ok ? 201 : 400).json({ ok: out.ok, error: out.error, proposal: out.proposal });
  });
  r.get('/evolution/self-edit/proposals', (req, res) => { const identity = id(req); if (denyGuestInTokenMode(identity, res, 'self-edit/proposals')) return; res.json({ ok: true, proposals: listSelfEditProposals(Number(req.query.limit || 20)) }); });
  r.post('/evolution/self-edit/:id/apply', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await applySelfEdit(identity, String(req.params.id), String(req.body?.capabilityToken || ''));
    if (out.needsApproval) { res.status(403).json({ ok: false, needsApproval: true, approvalId: out.approvalId, error: out.error }); return; }
    res.status(out.ok ? 200 : 400).json({ ok: out.ok, error: out.error, proposal: out.proposal });
  });
  r.post('/evolution/self-edit/:id/reject', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = rejectSelfEdit(identity, String(req.params.id));
    res.status(out.ok ? 200 : 403).json({ ok: out.ok, error: out.error, proposal: out.proposal });
  });
  r.post('/privilege/request', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = requestPrivilege(identity, { action: String(req.body?.action || ''), justification: String(req.body?.justification || ''), ttlSec: req.body?.ttlSec, args: req.body?.args && typeof req.body.args === 'object' ? req.body.args : {} });
    res.status(out.ok ? 201 : 400).json({ ok: out.ok, error: out.error, record: out.record, approvalId: out.approvalId, note: out.ok ? 'Pending owner decision. The AI cannot self-grant; approve in Approvals to receive a single-use capability token.' : undefined });
  });
  r.get('/privilege/requests', (req, res) => { const identity = id(req); if (denyGuestInTokenMode(identity, res, 'privilege/requests')) return; res.json({ ok: true, requests: listPrivilegeRequests() }); });
  r.post('/privilege/execute', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await executePrivileged(identity, { action: String(req.body?.action || ''), capabilityToken: String(req.body?.capabilityToken || ''), args: req.body?.args && typeof req.body.args === 'object' ? req.body.args : {} });
    res.status(out.ok ? 200 : 400).json(out);
  });
  r.get('/evolution/metrics', (_req, res) => res.json({ ok: true, metrics: evolutionMetrics() }));
  // ===== Knowledge Center (owner namespace; customer chat has no route here) =====
  const denyKnowledgeGuest = (identity: BrahmaIdentity, res: Response): boolean => {
    if (identity.role === 'guest' && authMode() === 'token') { res.status(401).json({ ok: false, error: 'Knowledge base is owner-private. Owner/operator token required.' }); return true; }
    return false;
  };
  r.get('/knowledge', (req, res) => { const identity = id(req); if (denyKnowledgeGuest(identity, res)) return; res.json({ ok: true, stats: knowledgeStats(), items: listKnowledge(Number(req.query.limit || 50)) }); });
  r.get('/knowledge/search', (req, res) => { const identity = id(req); if (denyKnowledgeGuest(identity, res)) return; res.json({ ok: true, ...searchKnowledge(String(req.query.q || ''), Number(req.query.limit || 10)) }); });
  r.post('/knowledge/ingest', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = ingestKnowledge(identity, { title: String(req.body?.title || ''), source: String(req.body?.source || ''), text: String(req.body?.text || ''), tags: Array.isArray(req.body?.tags) ? req.body.tags.map(String) : undefined });
    res.status(out.ok ? 201 : 400).json({ ok: out.ok, error: out.error, deduped: out.deduped, item: out.item });
  });
  r.post('/knowledge/ingest-document', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const b64 = String(req.body?.base64 || '');
    if (!b64) { res.status(400).json({ ok: false, error: 'base64 file content required' }); return; }
    if (b64.length > 14_000_000) { res.status(413).json({ ok: false, error: 'document too large (max ~10MB encoded)' }); return; }
    const buf = Buffer.from(b64.replace(/^data:[^;]+;base64,/, ''), 'base64');
    const out = await ingestKnowledgeDocument(identity, { title: String(req.body?.title || ''), source: String(req.body?.source || ''), fileName: String(req.body?.fileName || 'upload.txt'), buffer: buf, tags: Array.isArray(req.body?.tags) ? req.body.tags.map(String) : undefined });
    res.status(out.ok ? 201 : 400).json({ ok: out.ok, error: out.error, deduped: out.deduped, item: out.item, extracted: out.extracted });
  });
  r.delete('/knowledge/:id', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    if (identity.role !== 'owner') { res.status(403).json({ ok: false, error: 'Knowledge delete requires owner.' }); return; }
    const out = deleteKnowledgeItem(identity, String(req.params.id));
    res.status(out.ok ? 200 : 404).json({ ok: out.ok, error: out.error });
  });
  r.get('/knowledge/export', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    if (identity.role !== 'owner') { res.status(403).json({ ok: false, error: 'Knowledge export requires owner.' }); return; }
    res.json({ ok: true, ...exportKnowledge() });
  });
  r.get('/host/executor/ops', (_req, res) => res.json({ ok: true, ...hostExecutorSummary() }));

  // ===== Production RAG (owner namespace; customer namespace is server-side only) =====
  const denyRagGuest = (identity: BrahmaIdentity, res: Response): boolean => {
    if (identity.role === 'guest' && authMode() === 'token') { res.status(401).json({ ok: false, error: 'RAG is owner-private. Owner/operator token required.' }); return true; }
    return false;
  };
  try { recoverIngestionJobs(); } catch { /* boot recovery must never block startup */ }
  void backfillIndexes().catch(() => undefined);
  r.get('/rag/stats', (req, res) => { const identity = id(req); if (denyRagGuest(identity, res)) return; res.json({ ok: true, stats: ragStats(), worker: ingestionWorkerStatus().worker }); });
  r.post('/rag/search', async (req, res) => {
    const identity = id(req); if (denyRagGuest(identity, res)) return;
    if (rateLimited(`rag-search:${identity.id}`, 30, 60_000)) { res.status(429).json({ ok: false, error: 'Rate limit exceeded (30/min).' }); return; }
    const out = await retrieveRag({ query: String(req.body?.query || ''), namespace: 'owner', limit: Number(req.body?.limit || 8), tags: Array.isArray(req.body?.tags) ? req.body.tags.map(String) : undefined, source: req.body?.source ? String(req.body.source) : undefined, docId: req.body?.docId ? String(req.body.docId) : undefined });
    audit(identity.id, identity.role, 'rag:search', 'info', `mode=${out.mode} hits=${out.hits.length}`);
    res.json({ ok: true, ...out });
  });
  r.post('/rag/answer', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    if (rateLimited(`rag-answer:${identity.id}`, 20, 60_000)) { res.status(429).json({ ok: false, error: 'Rate limit exceeded (20/min).' }); return; }
    const out = await ragAnswer(identity, String(req.body?.question || req.body?.query || '').slice(0, 4000), { namespace: 'owner', mode: req.body?.mode, dataClass: req.body?.dataClass, limit: req.body?.limit ? Number(req.body.limit) : undefined, tags: Array.isArray(req.body?.tags) ? req.body.tags.map(String) : undefined });
    res.status(out.ok ? 200 : 400).json(out);
  });
  r.post('/rag/ingest', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await enqueueIngestion(identity, { kind: 'text', title: String(req.body?.title || ''), source: String(req.body?.source || 'rag-api'), text: String(req.body?.text || ''), tags: Array.isArray(req.body?.tags) ? req.body.tags.map(String) : undefined });
    res.status(out.ok ? 201 : 400).json({ ok: out.ok, error: out.error, job: out.job });
  });
  r.post('/rag/ingest-document', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const b64 = String(req.body?.base64 || '');
    if (!b64) { res.status(400).json({ ok: false, error: 'base64 file content required' }); return; }
    if (b64.length > 4_000_000) { res.status(413).json({ ok: false, error: 'document too large for async ingestion (max ~3MB encoded); use /knowledge/ingest-document' }); return; }
    const out = await enqueueIngestion(identity, { kind: 'document', title: String(req.body?.title || ''), source: String(req.body?.source || 'rag-upload'), fileName: String(req.body?.fileName || 'upload.txt'), base64: b64, tags: Array.isArray(req.body?.tags) ? req.body.tags.map(String) : undefined });
    res.status(out.ok ? 201 : 400).json({ ok: out.ok, error: out.error, job: out.job });
  });
  r.get('/rag/jobs', (req, res) => { const identity = id(req); if (denyRagGuest(identity, res)) return; res.json({ ok: true, jobs: listIngestionJobs(Number(req.query.limit || 50)), worker: ingestionWorkerStatus() }); });
  r.post('/rag/jobs/:jid/retry', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await retryIngestionJob(identity, String(req.params.jid));
    res.status(out.ok ? 200 : 400).json({ ok: out.ok, error: out.error, job: out.job });
  });
  r.post('/rag/reindex', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await reindexEmbeddings('owner', Number(req.body?.limit || 200));
    audit(identity.id, identity.role, 'rag:reindex', 'info', JSON.stringify(out));
    res.json({ ok: true, ...out, note: out.model ? 'Embeddings written for previously lexical-only chunks.' : 'No embedding provider responded — chunks remain honestly lexical.' });
  });
  r.post('/rag/evaluate', async (req, res) => {
    const identity = id(req); if (denyRagGuest(identity, res)) return;
    const cases = Array.isArray(req.body?.cases) ? req.body.cases.map((c: { query?: string; expectedDocIds?: string[]; expectedAny?: boolean }) => ({ query: String(c.query || ''), expectedDocIds: Array.isArray(c.expectedDocIds) ? c.expectedDocIds.map(String) : undefined, expectedAny: !!c.expectedAny })) : [];
    const out = await evaluateRetrieval(cases, { namespace: 'owner', limit: Number(req.body?.limit || 5) });
    audit(identity.id, identity.role, 'rag:evaluate', 'info', `cases=${out.evaluated} precision=${out.precisionAtK} recall=${out.recallAtK}`);
    res.json({ ok: true, ...out });
  });
  r.delete('/rag/documents/:docId', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    if (identity.role !== 'owner') { res.status(403).json({ ok: false, error: 'RAG document delete requires owner.' }); return; }
    const removed = removeDocumentChunks('owner', String(req.params.docId));
    audit(identity.id, identity.role, 'rag:document:delete', 'allowed', `docId=${req.params.docId} chunks=${removed}`);
    res.json({ ok: true, removed });
  });

  r.get('/agent-card', (_req, res) => res.json(agentCard()));

  // ===== Restic backup operations (encrypted repo; restore isolated only) =====
  r.post('/backup/restic/init', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await resticInit();
    audit(identity.id, identity.role, 'backup:restic-init', out.ok ? 'allowed' : 'failed', out.detail.slice(0, 160));
    res.status(out.ok ? 200 : 502).json({ ok: out.ok, detail: out.detail });
  });
  r.post('/backup/restic/backup', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const paths = Array.isArray(req.body?.paths) ? req.body.paths.map(String) : undefined;
    const out = await resticBackup(identity.id, paths);
    res.status(out.ok ? 200 : 502).json({ ok: out.ok, record: out.record, detail: out.detail });
  });
  r.get('/backup/restic/snapshots', async (req, res) => {
    const identity = id(req);
    if (identity.role === 'guest' && authMode() === 'token') { res.status(401).json({ ok: false, error: 'Owner token required.' }); return; }
    const out = await resticSnapshots();
    res.json({ ok: true, ...(out as Record<string, unknown>) });
  });
  r.post('/backup/restic/restore', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await resticRestore(req.body?.snapshotId ? String(req.body.snapshotId) : undefined);
    audit(identity.id, identity.role, 'backup:restic-restore', out.ok ? 'executed' : 'failed', (out.targetDir || '').slice(0, 120));
    res.status(out.ok ? 200 : 502).json({ ...out });
  });
  r.post('/backup/restic/check', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = await resticCheck();
    res.status(out.ok ? 200 : 502).json({ ok: out.ok, detail: out.detail });
  });

  // ===== Auto-heal: evidence + verified remediation =====
  r.get('/autoheal/incidents/:id/evidence', async (req, res) => {
    const identity = id(req);
    if (identity.role === 'guest' && authMode() === 'token') { res.status(401).json({ ok: false, error: 'Owner token required.' }); return; }
    const inc = listIncidents().find((i) => i.id === req.params.id);
    if (!inc) { res.status(404).json({ ok: false, error: 'Incident not found.' }); return; }
    const journal = await collectJournalEvidence(inc.service);
    res.json({ ok: true, incident: inc, journal });
  });
  r.post('/autoheal/incidents/:id/verify-remediation', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const telemetry = await collectTelemetry();
    const services = ((telemetry.services?.value || {}) as Record<string, string>);
    const result = verifyIncidentRemediation(services);
    audit(identity.id, identity.role, 'autoheal:verify-remediation', 'executed', `resolved=${result.resolved.join(',') || 'none'} still=${result.stillFailing.join(',') || 'none'}`);
    res.json({ ok: true, ...result, services });
  });

  // ===== Capability token revocation (owner) =====
  r.post('/security/revoke-capability', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    if (identity.role !== 'owner') { res.status(403).json({ ok: false, error: 'Token revocation requires owner.' }); return; }
    const out = revokeCapabilityToken(String(req.body?.token || ''));
    audit(identity.id, identity.role, 'security:revoke-capability', out.ok ? 'allowed' : 'failed', out.reason);
    res.status(out.ok ? 200 : 400).json({ ok: out.ok, reason: out.reason });
  });
  r.get('/security/token-stats', (req, res) => {
    const identity = id(req);
    if (identity.role === 'guest' && authMode() === 'token') { res.status(401).json({ ok: false, error: 'Owner token required.' }); return; }
    res.json({ ok: true, ...tokenPersistenceStats() });
  });

  // ===== Emergency Kill Switch & Agent Quarantine (Anti-Rogue Self-Protection) =====
  r.get('/security/killswitch', (_req, res) => res.json({ ok: true, state: getKillSwitchState(), quarantined: listQuarantinedAgents() }));
  r.post('/security/killswitch/activate', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = activateKillSwitch(identity, String(req.body?.reason || 'Emergency stop by owner'));
    res.status(out.ok ? 200 : 403).json(out);
  });
  r.post('/security/killswitch/deactivate', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = deactivateKillSwitch(identity, String(req.body?.note || 'Resumed by owner'));
    res.status(out.ok ? 200 : 403).json(out);
  });
  r.post('/agents/:agentId/quarantine', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = quarantineAgent(identity, String(req.params.agentId), String(req.body?.reason || 'Quarantined by owner'));
    res.status(out.ok ? 200 : 403).json(out);
  });
  r.post('/agents/:agentId/unquarantine', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = unquarantineAgent(identity, String(req.params.agentId));
    res.status(out.ok ? 200 : 400).json(out);
  });

  // ===== Secure MCP Platform Registry =====
  r.get('/mcp/servers', (req, res) => { const identity = id(req); if (denyGuestInTokenMode(identity, res, 'mcp/servers')) return; res.json({ ok: true, servers: listMcpServers() }); });
  r.post('/mcp/servers', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = registerMcpServer(identity, {
      id: req.body?.id ? String(req.body.id) : undefined,
      name: String(req.body?.name || ''),
      endpoint: String(req.body?.endpoint || ''),
      version: req.body?.version ? String(req.body.version) : undefined,
      source: req.body?.source ? String(req.body.source) : undefined,
      allowedScopes: Array.isArray(req.body?.allowedScopes) ? req.body.allowedScopes.map(String) : undefined,
      tools: Array.isArray(req.body?.tools) ? req.body.tools : [],
    });
    res.status(out.ok ? 201 : 400).json(out);
  });
  r.post('/mcp/servers/:id/approve', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = approveMcpServer(identity, String(req.params.id));
    res.status(out.ok ? 200 : 400).json(out);
  });
  r.post('/mcp/servers/:id/revoke', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = revokeMcpServer(identity, String(req.params.id));
    res.status(out.ok ? 200 : 400).json(out);
  });
  r.post('/mcp/servers/:id/verify-manifest', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = verifyMcpManifest(String(req.params.id), Array.isArray(req.body?.tools) ? req.body.tools : [], req.body?.version ? String(req.body.version) : undefined);
    res.status(out.ok ? 200 : 409).json(out);
  });
  r.post('/mcp/servers/:id/authorize', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = authorizeMcpInvocation(String(req.params.id), String(req.body?.toolName || ''), String(req.body?.scope || ''));
    res.status(out.ok ? 200 : 403).json(out);
  });

  // ===== 20-Agent Platform Registry & Signed A2A Bus =====
  r.get('/a2a/agents', (_req, res) => res.json({ ok: true, count: listPlatformAgents().length, agents: listPlatformAgents() }));
  r.get('/a2a/messages', (req, res) => { const identity = id(req); if (denyGuestInTokenMode(identity, res, 'a2a/messages')) return; res.json({ ok: true, messages: listA2aMessages(Number(req.query.limit || 30)) }); });
  r.post('/a2a/send', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = sendA2aTask(identity, {
      fromAgent: String(req.body?.fromAgent || ''),
      toAgent: String(req.body?.toAgent || ''),
      task: String(req.body?.task || ''),
      scopes: Array.isArray(req.body?.scopes) ? req.body.scopes.map(String) : [],
      ttlSec: req.body?.ttlSec ? Number(req.body.ttlSec) : undefined,
      nonce: req.body?.nonce ? String(req.body.nonce) : undefined,
    });
    res.status(out.ok ? 201 : 403).json(out);
  });
  r.post('/a2a/messages/:id/cancel', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = cancelA2aTask(identity, String(req.params.id));
    res.status(out.ok ? 200 : 404).json(out);
  });

  // ===== Isolated Browser Session Manager =====
  r.get('/browser/runtime', (_req, res) => res.json({ ok: true, ...browserRuntimeStatus() }));
  r.get('/browser/sessions', (req, res) => {
    const identity = id(req);
    if (identity.role === 'guest' && authMode() === 'token') { res.status(401).json({ ok: false, error: 'Owner token required.' }); return; }
    res.json({ ok: true, sessions: listBrowserSessions() });
  });
  r.post('/browser/sessions', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = createBrowserSession(identity, {
      allowedDomains: Array.isArray(req.body?.allowedDomains) ? req.body.allowedDomains.map(String) : undefined,
      maxPages: req.body?.maxPages ? Number(req.body.maxPages) : undefined,
      ttlMin: req.body?.ttlMin ? Number(req.body.ttlMin) : undefined,
    });
    res.status(out.ok ? 201 : 400).json(out);
  });
  r.post('/browser/sessions/:id/action', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = requestBrowserAction(identity, String(req.params.id), {
      action: req.body?.action,
      target: String(req.body?.target || ''),
      extractedText: req.body?.extractedText ? String(req.body.extractedText) : undefined,
    });
    res.status(out.ok ? 200 : out.decision === 'approval-required' ? 403 : 400).json(out);
  });
  r.post('/browser/sessions/:id/terminate', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = terminateBrowserSession(identity, String(req.params.id));
    res.status(out.ok ? 200 : 404).json(out);
  });
  r.post('/browser/check-url', (req, res) => {
    res.json({ ok: true, ...validateBrowserUrl(String(req.body?.url || ''), Array.isArray(req.body?.allowedDomains) ? req.body.allowedDomains.map(String) : []) });
  });

  // ===== Code Modification Tier Classifier (A–F) & Independent Verification =====
  r.post('/coding/classify-tier', (req, res) => {
    res.json({ ok: true, classification: classifyRepoPathTier(String(req.body?.path || '')) });
  });
  r.get('/verify/reports', (req, res) => {
    const identity = id(req);
    if (identity.role === 'guest' && authMode() === 'token') { res.status(401).json({ ok: false, error: 'Owner token required.' }); return; }
    res.json({ ok: true, reports: listVerificationReports(Number(req.query.limit || 10)) });
  });
  r.post('/verify/independent', async (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const report = await runIndependentVerification(identity);
    res.status(report.failed === 0 ? 200 : 500).json({ ok: report.failed === 0, report });
  });

  // ===== One Server Brain — 16-Pillar Unified Overview =====
  r.get('/brain/overview', (req, res) => {
    const identity = id(req);
    if (denyGuestInTokenMode(identity, res, 'brain/overview')) return;
    res.json(getBrainOverview());
  });

  // ===== ALO LABS Education Consultancy Intelligence =====
  r.get('/education/students', (req, res) => {
    const identity = id(req);
    if (denyGuestInTokenMode(identity, res, 'education/students')) return;
    res.json({ ok: true, stages: STUDENT_STAGES, students: listStudents(req.query.stage ? String(req.query.stage) : undefined) });
  });
  r.post('/education/students', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = addStudent(identity, {
      name: String(req.body?.name || ''),
      targetCountry: String(req.body?.targetCountry || ''),
      targetLevel: req.body?.targetLevel ? String(req.body.targetLevel) : undefined,
      targetIntake: req.body?.targetIntake ? String(req.body.targetIntake) : undefined,
      preferredProgram: req.body?.preferredProgram ? String(req.body.preferredProgram) : undefined,
      englishScore: req.body?.englishScore ? String(req.body.englishScore) : undefined,
      gpa: req.body?.gpa ? String(req.body.gpa) : undefined,
      budgetUsd: typeof req.body?.budgetUsd === 'number' ? req.body.budgetUsd : req.body?.budgetUsd ? Number(req.body.budgetUsd) : null,
      notes: req.body?.notes ? String(req.body.notes) : undefined,
    });
    res.status(out.ok ? 201 : 400).json(out);
  });
  r.patch('/education/students/:id/stage', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = updateStudentStage(identity, String(req.params.id), String(req.body?.stage || ''));
    res.status(out.ok ? 200 : 400).json(out);
  });
  r.post('/education/students/:id/checklist/:itemId/toggle', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = toggleStudentChecklist(identity, String(req.params.id), String(req.params.itemId));
    res.status(out.ok ? 200 : 404).json(out);
  });
  r.delete('/education/students/:id', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = deleteStudent(identity, String(req.params.id));
    res.status(out.ok ? 200 : 404).json(out);
  });
  r.post('/education/guidance', (req, res) => {
    const identity = id(req);
    if (denyGuestInTokenMode(identity, res, 'education/guidance')) return;
    const budget = req.body?.budgetUsd ? Number(req.body.budgetUsd) : null;
    res.json({ ok: true, guidance: matchEducationGuidance(String(req.body?.country || ''), Number.isFinite(budget as number) ? budget : null) });
  });

  // ===== Custom AI Agent Builder (Least-Privilege) =====
  r.get('/agents/custom', (req, res) => {
    const identity = id(req);
    if (denyGuestInTokenMode(identity, res, 'agents/custom')) return;
    res.json({ ok: true, safeTools: SAFE_CUSTOM_AGENT_TOOLS, agents: listCustomAgents() });
  });
  r.post('/agents/custom', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = createCustomAgent(identity, {
      name: String(req.body?.name || ''),
      role: String(req.body?.role || ''),
      memoryScope: req.body?.memoryScope ? String(req.body.memoryScope) : undefined,
      allowedTools: Array.isArray(req.body?.allowedTools) ? req.body.allowedTools.map(String) : undefined,
      personality: req.body?.personality ? String(req.body.personality) : undefined,
      scheduleHint: req.body?.scheduleHint ? String(req.body.scheduleHint) : undefined,
    });
    res.status(out.ok ? 201 : 400).json(out);
  });
  r.delete('/agents/custom/:id', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = deleteCustomAgent(identity, String(req.params.id));
    res.status(out.ok ? 200 : 404).json(out);
  });

  // ===== Reusable Workflow Templates (Approval-Gated) =====
  r.get('/workflows', (req, res) => {
    const identity = id(req);
    if (denyGuestInTokenMode(identity, res, 'workflows')) return;
    res.json({ ok: true, workflows: listWorkflows() });
  });
  r.post('/workflows', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = createWorkflow(identity, {
      name: String(req.body?.name || ''),
      pillar: req.body?.pillar ? String(req.body.pillar) : undefined,
      trigger: req.body?.trigger ? String(req.body.trigger) : undefined,
      steps: Array.isArray(req.body?.steps) ? req.body.steps.map(String) : [],
      requiresApproval: req.body?.requiresApproval !== false,
    });
    res.status(out.ok ? 201 : 400).json(out);
  });
  r.post('/workflows/:id/trigger', (req, res) => {
    const identity = id(req); if (denyWrite(identity, res)) return;
    const out = triggerWorkflow(identity, String(req.params.id));
    res.status(out.ok ? 200 : 400).json(out);
  });

  // Terminal JSON error handler for this router: no stack traces or raw error text to clients.
  r.use(apiErrorHandler);
  return r;
}
