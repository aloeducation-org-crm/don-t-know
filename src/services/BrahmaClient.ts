/** ALO BRAHMA client — personal AI twin foundation (Phase 1). Relative URLs only. */
export interface BrahmaStatus { ok: boolean; product?: string; authMode?: string; tokenConfigured?: boolean; identity?: { id?: string; role?: string; source?: string }; health?: { status?: string; memUsedPct?: number; mode?: string; geminiConfigured?: boolean }; approvals?: { pending?: number }; error?: string }
export interface BrahmaExecution { id: string; command: string; status: string; decisionSummary: string; result: string; durationMs: number; steps: Array<{ id: string; title: string; status: string; summary: string; durationMs?: number; permission?: string }> }
export interface BrahmaApproval { id: string; action: string; level: string; rationale: string; status: string; createdAt: string; expiresAt?: string; payloadHash?: string; payload?: Record<string, unknown> }
export interface BrahmaSkill { id: string; manifest: { name: string; version: number; language: string; hash: string; sbom: string[] }; status: string; safetyPassed: boolean; safetyFindings: string[] }
export interface BrahmaMemory { id: string; type: string; key: string; value: string; source: string; verified?: boolean }

import { getOwnerToken } from './ownerAuth.ts';
let ownerSessionToken = '';
function token(): string { return ownerSessionToken || getOwnerToken(); }
function headers(json = false): HeadersInit {
  const h: Record<string, string> = {};
  if (json) h['Content-Type'] = 'application/json';
  const t = token(); if (t) h['x-brahma-token'] = t;
  return h;
}
/**
 * Owner credential is attached centrally to every owner-gated BRAHMA route, so no
 * wrapper can forget it (the server re-checks it on every request). The public
 * customer chat endpoint never carries owner credentials.
 */
function withOwnerToken(url: string, init?: RequestInit): RequestInit | undefined {
  if (!url.startsWith('/api/brahma/') || url.startsWith('/api/brahma/customer/chat')) return init;
  const t = token();
  if (!t) return init;
  const h = new Headers(init?.headers);
  if (!h.has('x-brahma-token')) h.set('x-brahma-token', t);
  return { ...init, headers: h };
}
async function j<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, withOwnerToken(url, init));
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `HTTP ${res.status}`);
  return data as T;
}
export function setBrahmaToken(t: string) { ownerSessionToken = String(t || '').trim(); }
export function getBrahmaToken(): string { return ownerSessionToken || getOwnerToken(); }

export const brahmaStatus = () => j<BrahmaStatus>('/api/brahma/status', { headers: headers() });
export const brahmaCatalog = () => j<{ modules: Array<{ n: number; name: string; phase: number; status: string; note: string }>; securityLayers: string[]; roadmap: Array<{ phase: number; name: string; items: string }>; agents: Array<{ id: string; name: string; role: string; tools: string[] }> }>('/api/brahma/catalog');
export const brahmaHealth = () => j<{ status: string; memUsedPct: number; loadAvg: number[]; mode: string }>('/api/brahma/health');
export const brahmaSetMode = (mode: string) => j('/api/brahma/mode', { method: 'POST', headers: headers(true), body: JSON.stringify({ mode }) });
export const brahmaAudit = () => j<{ events: Array<{ seq: number; ts: string; action: string; result: string; detail: string; hash: string }>; chain: { ok: boolean; count: number } }>('/api/brahma/audit?limit=30', { headers: headers() });
export const brahmaApprovals = () => j<{ approvals: BrahmaApproval[] }>('/api/brahma/approvals', { headers: headers() });
export const brahmaDecide = (id: string, approve: boolean) => j<{ capabilityToken?: string }>(`/api/brahma/approvals/${id}/decide`, { method: 'POST', headers: headers(true), body: JSON.stringify({ approve }) });
export const brahmaExecute = (command: string, dryRun = false) => j<{ execution?: BrahmaExecution; preview?: unknown }>(`/api/brahma/execute`, { method: 'POST', headers: headers(true), body: JSON.stringify({ command, dryRun }) });
export const brahmaExecutions = () => j<{ executions: BrahmaExecution[] }>('/api/brahma/executions');
export const brahmaSelfAudit = () => j<{ ok: boolean; auditChainOk?: boolean; authMode?: string }>(`/api/brahma/security-audit`, { headers: headers() });
export const brahmaScan = (text: string) => j<{ blocked: boolean; findings: string[] }>('/api/brahma/security/scan', { method: 'POST', headers: headers(true), body: JSON.stringify({ text }) });
export const brahmaMemories = () => j<{ memories: BrahmaMemory[] }>('/api/brahma/memory', { headers: headers() });
export const brahmaAddMemory = (value: string, type = 'personal') => j('/api/brahma/memory', { method: 'POST', headers: headers(true), body: JSON.stringify({ value, type }) });
export const brahmaDeleteMemory = (id: string) => j(`/api/brahma/memory/${id}`, { method: 'DELETE', headers: headers() });
export const brahmaSkills = () => j<{ skills: BrahmaSkill[] }>('/api/brahma/skills');
export const brahmaStageSkill = (name: string, code: string, language = 'python') => j<{ skill: BrahmaSkill }>('/api/brahma/skills/stage', { method: 'POST', headers: headers(true), body: JSON.stringify({ name, code, language, description: `Staged from BRAHMA dashboard` }) });
export const brahmaPromoteSkill = (id: string) => j(`/api/brahma/skills/${id}/promote`, { method: 'POST', headers: headers() });
export const brahmaRollbackSkill = (id: string) => j(`/api/brahma/skills/${id}/rollback`, { method: 'POST', headers: headers() });
export const brahmaHardwareCheck = (board: string, sensor: string, useDivider: boolean, pins: string[] = []) => j<{ check: { level: string; issues: string[] }; pinConflicts: string[]; guidance: string }>('/api/brahma/hardware/check', { method: 'POST', headers: headers(true), body: JSON.stringify({ board, sensor, useDivider, pins }) });
export const brahmaComponents = () => j<{ components: Array<{ id: string; name: string; voltage: string; verified: boolean }> }>('/api/brahma/hardware/components');
// --- Stages 1-13 ---
export const brahmaProviders = () => j<{ providers: Array<{ id: string; name: string; configured: boolean; reachable?: boolean; models?: string[]; error?: string; detail: string }>; usage: { calls: number; ok: number; failed: number } }>('/api/brahma/providers', { headers: headers() });
export const brahmaTestProvider = (provider: string, model = '') => j<{ ok: boolean; detail: string; error?: string }>(`/api/brahma/providers/test`, { method: 'POST', headers: headers(true), body: JSON.stringify({ provider, model }) });
export const brahmaRoute = (mode: string, dataClass: string) => j<{ route: { provider: string; model: string; reason: string } }>(`/api/brahma/providers/route`, { method: 'POST', headers: headers(true), body: JSON.stringify({ mode, dataClass }) });
export const brahmaConversations = () => j<{ conversations: Array<{ id: string; title: string; updatedAt: string; messageCount: number }> }>(`/api/brahma/conversations`, { headers: headers() });
export const brahmaCreateConversation = (title: string) => j<{ conversation: { id: string } }>(`/api/brahma/conversations`, { method: 'POST', headers: headers(true), body: JSON.stringify({ title }) });
export const brahmaAddMessage = (cid: string, text: string, role = 'owner') => j(`/api/brahma/conversations/${cid}/messages`, { method: 'POST', headers: headers(true), body: JSON.stringify({ text, role }) });
export const brahmaTelemetry = () => j<{ telemetry: Record<string, { value: unknown; source: string; status: string }>; latestAgentReport: unknown }>(`/api/brahma/servers/telemetry`, { headers: headers() });
export const brahmaPairDevice = (platform: string, name: string) => j<{ deviceId: string; secretOnce: string }>(`/api/brahma/servers/pair`, { method: 'POST', headers: headers(true), body: JSON.stringify({ platform, name }) });
export const brahmaDevices = () => j<{ devices: Array<{ id: string; platform: string; name: string; status: string; lastSeenAt?: string }> }>(`/api/brahma/servers/devices`, { headers: headers() });
export const brahmaGithubStatus = () => j<{ ok: boolean; configured: boolean; detail?: string; login?: string }>(`/api/brahma/github/status`, { headers: headers() });
export const brahmaGithubRepos = () => j<{ ok: boolean; repos: Array<{ full_name: string; private: boolean }>; error?: string }>(`/api/brahma/github/repos`, { headers: headers() });
export const brahmaGithubAnalyze = (repo: string) => j<{ ok: boolean; error?: string; analysis?: { framework: string[]; hasTests: boolean; license: string | null; envNames: string[] } }>(`/api/brahma/github/analyze`, { method: 'POST', headers: headers(true), body: JSON.stringify({ repo }) });
export const brahmaDocuments = () => j<{ documents: Array<{ file: string; bytes: number; updatedAt: string }> }>(`/api/brahma/documents`, { headers: headers() });
export const brahmaGenerateDoc = (payload: Record<string, unknown>) => j<{ ok: boolean; file?: string; bytes?: number; error?: string }>(`/api/brahma/documents/generate`, { method: 'POST', headers: headers(true), body: JSON.stringify(payload) });
export const brahmaGeocode = (query: string) => j<{ ok: boolean; results?: Array<{ name: string; lat: number; lon: number }>; error?: string }>(`/api/brahma/geospatial/geocode`, { method: 'POST', headers: headers(true), body: JSON.stringify({ query }) });
export const brahmaRouteGeo = (from: { lat: number; lon: number }, to: { lat: number; lon: number }) => j<{ ok: boolean; distanceKm?: number; durationMin?: number; error?: string }>(`/api/brahma/geospatial/route`, { method: 'POST', headers: headers(true), body: JSON.stringify({ from, to }) });
export const brahmaAgentTasks = () => j<{ tasks: Array<{ id: string; agentId: string; title: string; status: string }> }>(`/api/brahma/agent-tasks`, { headers: headers() });
export const brahmaRunAgentTask = (agentId: string, title: string) => j<{ ok: boolean; task?: { id: string; status: string; result: string }; error?: string }>(`/api/brahma/agent-tasks`, { method: 'POST', headers: headers(true), body: JSON.stringify({ agentId, title }) });
export const brahmaBackupStatus = () => j<{ backups: Array<{ id: string; ts: string; kind: string; ok: boolean; sha256?: string }>; restic: { detail: string } }>(`/api/brahma/backup/status`, { headers: headers() });
export const brahmaSnapshot = () => j(`/api/brahma/backup/snapshot`, { method: 'POST', headers: headers(true), body: '{}' });
export const brahmaVerifyRestore = (file?: string) => j<{ ok: boolean; detail: string }>(`/api/brahma/backup/verify-restore`, { method: 'POST', headers: headers(true), body: JSON.stringify({ file: file || '' }) });
export const brahmaTestSkillRun = (id: string) => j<{ ok: boolean; stdout: string; stderr: string; ms: number }>(`/api/brahma/skills/${id}/test-run`, { method: 'POST', headers: headers(true), body: '{}' });
export const brahmaHomeAssistant = () => j<{ connection: { ok: boolean; detail: string } }>(`/api/brahma/integrations/home-assistant`, { headers: headers() });
export const brahmaSpotify = () => j<{ spotify: { configured: boolean; detail: string; authUrl: string | null } }>(`/api/brahma/integrations/spotify`, { headers: headers() });
export const brahmaVoiceServices = () => j<{ services: Array<{ id: string; ok?: boolean; detail: string }> }>(`/api/brahma/integrations/voice-services`, { headers: headers() });
export const brahmaCustomerChat = (message: string, sessionId?: string) => j<{ answer: string; refused?: boolean; sessionId: string }>(`/api/brahma/customer/chat`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message, sessionId, lang: 'bn-BD' }) });
// --- Stage 1 follow-up: chat, semantic memory, coding, security ---
export const brahmaChat = (message: string, opts: { mode?: string; dataClass?: string; conversationId?: string } = {}) => j<{ ok: boolean; answer: string; provider?: string; model?: string; actionClass?: string; phase?: string; echoGuard?: string; error?: string }>(`/api/brahma/chat`, { method: 'POST', headers: headers(true), body: JSON.stringify({ message, ...opts }) });
export const brahmaPersonality = () => j<{ note: string }>(`/api/brahma/personality`, { headers: headers() });
export const brahmaSetPersonality = (note: string) => j(`/api/brahma/personality`, { method: 'POST', headers: headers(true), body: JSON.stringify({ note }) });
export const brahmaMemorySearch = (query: string) => j<{ mode: string; results: Array<{ score: number; memory: { value: string; type: string } }>; note: string }>(`/api/brahma/memory/search`, { method: 'POST', headers: headers(true), body: JSON.stringify({ query }) });
export const brahmaEnqueueTask = (agentId: string, title: string) => j<{ ok: boolean; task?: { id: string; status: string } }>(`/api/brahma/agent-tasks/enqueue`, { method: 'POST', headers: headers(true), body: JSON.stringify({ agentId, title }) });
export const brahmaClone = (repo: string) => j<{ ok: boolean; workspace?: { id: string; branch: string }; error?: string }>(`/api/brahma/coding/clone`, { method: 'POST', headers: headers(true), body: JSON.stringify({ repo }) });
export const brahmaWsFiles = (id: string) => j<{ files?: string[]; error?: string }>(`/api/brahma/coding/${id}/files`, { headers: headers() });
export const brahmaWsCheck = (id: string, script: string) => j<{ ok: boolean; note: string; stderr: string }>(`/api/brahma/coding/${id}/check`, { method: 'POST', headers: headers(true), body: JSON.stringify({ script }) });
export const brahmaWsDiff = (id: string) => j<{ ok: boolean; stat?: string; diff?: string }>(`/api/brahma/coding/${id}/diff`, { headers: headers() });
export const brahmaSecurityEvents = () => j<{ securityEvents: Array<{ action: string; result: string; detail: string }>; totalFlagged: number }>(`/api/brahma/security/events`, { headers: headers() });
export const brahmaIncidents = () => j<{ incidents: Array<{ id: string; service: string; state: string; status: string }>; detectedNow: number }>(`/api/brahma/autoheal/incidents`, { headers: headers() });
export const brahmaTranscribe = (audioBase64: string) => j<{ ok: boolean; text?: string; detail: string }>(`/api/brahma/voice/transcribe`, { method: 'POST', headers: headers(true), body: JSON.stringify({ audioBase64, mimeType: 'audio/webm' }) });
// --- Master-prompt extensions: GitHub listings + Spotify playback ---
export const brahmaGithubBranches = (repo: string) => j<{ ok: boolean; branches?: Array<{ name: string; sha: string; protected: boolean }>; error?: string }>(`/api/brahma/github/${repo}/branches`, { headers: headers() });
export const brahmaGithubCommits = (repo: string) => j<{ ok: boolean; commits?: Array<{ sha: string; message: string; author: string; date: string }>; error?: string }>(`/api/brahma/github/${repo}/commits`, { headers: headers() });
export const brahmaGithubPulls = (repo: string) => j<{ ok: boolean; pulls?: Array<{ number: number; title: string; head: string; base: string; user: string }>; error?: string }>(`/api/brahma/github/${repo}/pulls?state=open`, { headers: headers() });
export const brahmaGithubIssues = (repo: string) => j<{ ok: boolean; issues?: Array<{ number: number; title: string; state: string; user: string; isPR: boolean }>; error?: string }>(`/api/brahma/github/${repo}/issues`, { headers: headers() });
export const brahmaSpotifyPlay = () => j<{ ok: boolean; verified?: boolean; detail: string; error?: string }>(`/api/brahma/integrations/spotify/play`, { method: 'POST', headers: headers(true), body: '{}' });
export const brahmaSpotifyPause = () => j<{ ok: boolean; detail: string; error?: string }>(`/api/brahma/integrations/spotify/pause`, { method: 'POST', headers: headers(true), body: '{}' });
export const brahmaSpotifyNext = () => j<{ ok: boolean; detail: string; error?: string }>(`/api/brahma/integrations/spotify/next`, { method: 'POST', headers: headers(true), body: '{}' });
export const brahmaEvolutionReact = (goal: string) => j<{ ok: boolean; error?: string; blocked?: boolean; trace?: Array<{ step: number; thought: string; tool: string; observation: string; authorized: boolean }>; selectionNote?: string }>(`/api/brahma/evolution/react`, { method: 'POST', headers: headers(true), body: JSON.stringify({ goal }) });
export const brahmaEvolutionPlan = (goal: string) => j<{ ok: boolean; error?: string; waves?: string[][]; results?: Array<{ id: string; title: string; status: string; detail: string }> }>(`/api/brahma/evolution/plan`, { method: 'POST', headers: headers(true), body: JSON.stringify({ goal, steps: [
  { id: 'health', title: 'Check system health', action: 'evolution run check system health status' },
  { id: 'memory', title: 'Search memory for context', action: 'evolution run memory search knowledge', dependsOn: ['health'] },
  { id: 'lessons', title: 'Recall past lessons', action: 'evolution run recall lessons', dependsOn: ['health'] },
] }) });
export const brahmaSelfEditPropose = (targetPath: string, content: string, rationale: string) => j<{ ok: boolean; error?: string; proposal?: { id: string; targetPath: string; status: string; test?: { tscOk: boolean; ms: number }; diffPreview?: string } }>(`/api/brahma/evolution/self-edit/propose`, { method: 'POST', headers: headers(true), body: JSON.stringify({ targetPath, content, rationale }) });
export const brahmaSelfEditProposals = () => j<{ ok: boolean; error?: string; proposals?: Array<{ id: string; targetPath: string; status: string; proposedBy: string; createdAt: string }> }>(`/api/brahma/evolution/self-edit/proposals`);
export const brahmaSelfEditApply = (id: string, capabilityToken: string) => j<{ ok: boolean; error?: string; needsApproval?: boolean; approvalId?: string; proposal?: { status: string } }>(`/api/brahma/evolution/self-edit/${id}/apply`, { method: 'POST', headers: headers(true), body: JSON.stringify({ capabilityToken }) });
export const brahmaSelfEditReject = (id: string) => j<{ ok: boolean; error?: string; proposal?: { status: string } }>(`/api/brahma/evolution/self-edit/${id}/reject`, { method: 'POST', headers: headers(true), body: '{}' });
export const brahmaPrivilegeRequest = (action: string, justification: string) => j<{ ok: boolean; error?: string; approvalId?: string; note?: string }>(`/api/brahma/privilege/request`, { method: 'POST', headers: headers(true), body: JSON.stringify({ action, justification }) });
export const brahmaPrivilegeRequests = () => j<{ ok: boolean; requests?: Array<{ id: string; action: string; status: string; requestedBy: string }> }>(`/api/brahma/privilege/requests`);
export const brahmaPrivilegeExecute = (action: string, capabilityToken: string) => j<{ ok: boolean; error?: string; handler?: string }>(`/api/brahma/privilege/execute`, { method: 'POST', headers: headers(true), body: JSON.stringify({ action, capabilityToken }) });
export const brahmaEvolutionLessons = (q = '') => j<{ ok: boolean; lessons?: Array<{ key: string; value: string; verified: boolean }> }>(`/api/brahma/evolution/lessons?q=${encodeURIComponent(q)}`);
export const brahmaAgentCard = () => j<Record<string, unknown>>(`/api/brahma/agent-card`);
export const brahmaEvolutionMetrics = () => j<{ ok: boolean; metrics?: { runs: { total: number; ok: number }; selfEdits: Record<string, number>; privileges: Record<string, number>; lessonsStored: number } }>(`/api/brahma/evolution/metrics`);
export const brahmaKnowledgeList = () => j<{ ok: boolean; error?: string; stats?: { items: number; totalChars: number }; items?: Array<{ id: string; title: string; source: string; chars: number }> }>(`/api/brahma/knowledge`);
export const brahmaKnowledgeIngest = (title: string, source: string, text: string) => j<{ ok: boolean; error?: string; deduped?: boolean; item?: { id: string; title: string } }>(`/api/brahma/knowledge/ingest`, { method: 'POST', headers: headers(true), body: JSON.stringify({ title, source, text }) });
export const brahmaKnowledgeSearch = (q: string) => j<{ ok: boolean; error?: string; mode?: string; hits?: Array<{ title: string; score: number; snippet: string }> }>(`/api/brahma/knowledge/search?q=${encodeURIComponent(q)}`);
export const brahmaKnowledgeDelete = (id: string) => j<{ ok: boolean; error?: string }>(`/api/brahma/knowledge/${id}`, { method: 'DELETE', headers: headers(true) });
export const brahmaHostExecutorOps = () => j<{ ok: boolean; ops?: Array<{ op: string; mutating: boolean; requiresToken: boolean; description: string }>; servicesAllowlisted?: number; healthOriginsAllowlisted?: number }>(`/api/brahma/host/executor/ops`);
// --- Production RAG (2026-12-28): real retrieval/answer/ingestion APIs ---
export const brahmaRagStats = () => j<{ ok: boolean; stats?: { chunks: number; ownerChunks: number; customerChunks: number; embeddedChunks: number; embedModels: string[] }; error?: string }>(`/api/brahma/rag/stats`, { headers: headers() });
export const brahmaRagSearch = (query: string) => j<{ ok: boolean; mode?: string; note?: string; hits?: Array<{ title: string; source: string; score: number; snippet: string; chunkIndex: number }>; error?: string }>(`/api/brahma/rag/search`, { method: 'POST', headers: headers(true), body: JSON.stringify({ query }) });
export const brahmaRagAnswer = (question: string) => j<{ ok: boolean; answer?: string; provider?: string; grounded?: boolean; evidenceSufficient?: boolean; retrievalMode?: string; citations?: Array<{ title: string; source: string }>; error?: string }>(`/api/brahma/rag/answer`, { method: 'POST', headers: headers(true), body: JSON.stringify({ question }) });
export const brahmaRagIngest = (title: string, text: string, source = 'dashboard') => j<{ ok: boolean; error?: string; job?: { id: string; status: string } }>(`/api/brahma/rag/ingest`, { method: 'POST', headers: headers(true), body: JSON.stringify({ title, text, source }) });
export const brahmaRagJobs = () => j<{ ok: boolean; jobs?: Array<{ id: string; kind: string; title: string; status: string; attempts: number; progress: number; error?: string }>; error?: string }>(`/api/brahma/rag/jobs`, { headers: headers() });
export const brahmaRagRetry = (id: string) => j<{ ok: boolean; error?: string; job?: { id: string; status: string } }>(`/api/brahma/rag/jobs/${id}/retry`, { method: 'POST', headers: headers(true), body: '{}' });
export const brahmaRagEvaluate = (cases: Array<{ query: string; expectedDocIds?: string[]; expectedAny?: boolean }>) => j<{ ok: boolean; precisionAtK?: number; recallAtK?: number; hitRate?: number; avgLatencyMs?: number; evaluated?: number; error?: string }>(`/api/brahma/rag/evaluate`, { method: 'POST', headers: headers(true), body: JSON.stringify({ cases }) });

// --- Pass 3/4/5: Kill Switch, Quarantine, MCP, A2A, Browser, Tier & Independent Verification ---
export const brahmaTokenStats = () => j<{ ok: boolean; consumedCount: number; revokedCount: number; persisted: boolean }>('/api/brahma/security/token-stats', { headers: headers() });
export const brahmaKillSwitchState = () => j<{ ok: boolean; state: { active: boolean; reason: string; activatedAt?: string; activatedBy?: string }; quarantined: Record<string, { reason: string; at: string; by: string }> }>('/api/brahma/security/killswitch');
export const brahmaKillSwitchActivate = (reason: string) => j<{ ok: boolean; state: { active: boolean; reason: string } }>('/api/brahma/security/killswitch/activate', { method: 'POST', headers: headers(true), body: JSON.stringify({ reason }) });
export const brahmaKillSwitchDeactivate = (note: string) => j<{ ok: boolean; state: { active: boolean; reason: string } }>('/api/brahma/security/killswitch/deactivate', { method: 'POST', headers: headers(true), body: JSON.stringify({ note }) });
export const brahmaQuarantineAgent = (agentId: string, reason: string) => j<{ ok: boolean; error?: string }>(`/api/brahma/agents/${encodeURIComponent(agentId)}/quarantine`, { method: 'POST', headers: headers(true), body: JSON.stringify({ reason }) });
export const brahmaUnquarantineAgent = (agentId: string) => j<{ ok: boolean; error?: string }>(`/api/brahma/agents/${encodeURIComponent(agentId)}/unquarantine`, { method: 'POST', headers: headers(true), body: '{}' });

export const brahmaMcpServers = () => j<{ ok: boolean; servers: Array<{ id: string; name: string; version: string; status: string; manifestHash: string; allowedScopes: string[]; poisonFindings: string[] }> }>('/api/brahma/mcp/servers', { headers: headers() });
export const brahmaMcpRevoke = (id: string) => j<{ ok: boolean; error?: string }>(`/api/brahma/mcp/servers/${encodeURIComponent(id)}/revoke`, { method: 'POST', headers: headers(true), body: '{}' });

export const brahmaPlatformAgents = () => j<{ ok: boolean; count: number; agents: Array<{ id: string; name: string; category: string; trustLevel: string; scopes: string[]; quarantined?: boolean }> }>('/api/brahma/a2a/agents');
export const brahmaA2aMessages = (limit = 30) => j<{ ok: boolean; messages: Array<{ id: string; fromAgent: string; toAgent: string; task: string; scopes: string[]; status: string; reason: string }> }>(`/api/brahma/a2a/messages?limit=${limit}`, { headers: headers() });
export const brahmaA2aSend = (fromAgent: string, toAgent: string, task: string, scopes: string[]) => j<{ ok: boolean; message?: { id: string; status: string; reason: string }; error?: string }>('/api/brahma/a2a/send', { method: 'POST', headers: headers(true), body: JSON.stringify({ fromAgent, toAgent, task, scopes }) });

export const brahmaBrowserRuntime = () => j<{ ok: boolean; playwrightInstalled: boolean; mode: string; note: string }>('/api/brahma/browser/runtime');
export const brahmaBrowserSessions = () => j<{ ok: boolean; sessions: Array<{ id: string; status: string; pagesVisited: number; maxPages: number; allowedDomains: string[] }> }>('/api/brahma/browser/sessions', { headers: headers() });
export const brahmaBrowserCreate = (allowedDomains: string[]) => j<{ ok: boolean; session?: { id: string; status: string }; error?: string }>('/api/brahma/browser/sessions', { method: 'POST', headers: headers(true), body: JSON.stringify({ allowedDomains }) });
export const brahmaBrowserCheckUrl = (url: string, allowedDomains: string[]) => j<{ ok: boolean; reason: string }>('/api/brahma/browser/check-url', { method: 'POST', headers: headers(true), body: JSON.stringify({ url, allowedDomains }) });

export const brahmaClassifyTier = (path: string) => j<{ ok: boolean; classification: { path: string; tier: string; autonomousAllowed: boolean; requiresOwnerApproval: boolean; requiresIndependentReview: boolean; rationale: string } }>('/api/brahma/coding/classify-tier', { method: 'POST', headers: headers(true), body: JSON.stringify({ path }) });
export const brahmaRunIndependentVerify = () => j<{ ok: boolean; report: { id: string; ts: string; passed: number; failed: number; checks: Array<{ id: string; name: string; category: string; status: 'PASS' | 'FAIL'; evidence: string }> } }>('/api/brahma/verify/independent', { method: 'POST', headers: headers(true), body: '{}' });

// --- One Server Brain (16 Pillars), Education Consultancy, Custom Agents & Workflows ---
export const brahmaBrainOverview = () => j<{
  ok: boolean;
  headline: string;
  counts: { totalPillars: number; live: number; partial: number; approvalGated: number; needsConnection: number };
  pillars: Array<{ n: number; id: string; icon: string; titleEn: string; titleBn: string; status: string; bonus?: boolean; liveSummary: string; capabilities: string[] }>;
  liveCounters: { memories: number; conversations: number; approvedMcpServers: number; customAgents: number; educationStudents: number; workflowTemplates: number; pendingApprovals: number; auditEvents: number; auditChainOk: boolean; backups: number; killSwitchActive: boolean };
}>('/api/brahma/brain/overview', { headers: headers() });

export const brahmaEduStudents = (stage?: string) => j<{
  ok: boolean;
  stages: string[];
  students: Array<{ id: string; name: string; targetCountry: string; targetLevel: string; targetIntake: string; preferredProgram: string; budgetUsd: number | null; stage: string; checklist: Array<{ id: string; label: string; done: boolean }> }>;
}>(`/api/brahma/education/students${stage ? `?stage=${encodeURIComponent(stage)}` : ''}`, { headers: headers() });

export const brahmaEduAddStudent = (payload: { name: string; targetCountry: string; budgetUsd?: number | null; targetLevel?: string; targetIntake?: string; preferredProgram?: string; englishScore?: string; gpa?: string; notes?: string }) => j<{
  ok: boolean;
  student?: { id: string; name: string; targetCountry: string; stage: string; checklist: Array<{ id: string; label: string; done: boolean }> };
  error?: string;
}>('/api/brahma/education/students', { method: 'POST', headers: headers(true), body: JSON.stringify(payload) });

export const brahmaEduGuidance = (country: string, budgetUsd?: number | null) => j<{
  ok: boolean;
  guidance: { country: string; typicalTuitionUsd: string; englishBenchmark: string; visaTrack: string; scholarshipHints: string[]; budgetNote: string; verificationNote: string };
}>('/api/brahma/education/guidance', { method: 'POST', headers: headers(true), body: JSON.stringify({ country, budgetUsd }) });

export const brahmaCustomAgents = () => j<{
  ok: boolean;
  safeTools: string[];
  agents: Array<{ id: string; name: string; role: string; memoryScope: string; allowedTools: string[]; status: string }>;
}>('/api/brahma/agents/custom', { headers: headers() });

export const brahmaCreateCustomAgent = (payload: { name: string; role: string; memoryScope?: string; allowedTools?: string[]; personality?: string; scheduleHint?: string }) => j<{
  ok: boolean;
  agent?: { id: string; name: string; role: string; allowedTools: string[] };
  rejectedTools?: string[];
  error?: string;
}>('/api/brahma/agents/custom', { method: 'POST', headers: headers(true), body: JSON.stringify(payload) });

export const brahmaWorkflows = () => j<{
  ok: boolean;
  workflows: Array<{ id: string; name: string; pillar: string; trigger: string; steps: string[]; requiresApproval: boolean; runCount: number; lastRunAt?: string }>;
}>('/api/brahma/workflows', { headers: headers() });

export const brahmaTriggerWorkflow = (id: string) => j<{
  ok: boolean;
  status?: string;
  approvalId?: string;
  error?: string;
}>(`/api/brahma/workflows/${encodeURIComponent(id)}/trigger`, { method: 'POST', headers: headers(true), body: '{}' });

// ===== Dashboard compatibility layer =====
// The legacy BRAHMA dashboard and voice-command handlers call these names. Each
// adapter maps onto a live /api/brahma route and returns the honest server result
// (or the honest error). Nothing here fabricates telemetry, approvals or results.
// Authorization is enforced by the server; the `role` argument is informational only.

export interface SecurityOverview {
  summary: { auth: { mode: string }; auditChainValid: boolean; auditEntries: number; injectionEvents: number; pendingApprovals: number };
  approvals: Array<{ id: string; status: string; action: string; target: string; reason: string; expiresAt?: string; payloadHash?: string; payloadJson?: string }>;
}
export interface PolicyDecision { allowed: boolean; requiresApproval: boolean; decision: string; reason: string }
export interface ServerInventory { servers: Array<{ id: string; name: string; status: string; cpuCores?: number; ramUsedPct?: number; ramTotalGb?: number; reportedSpec?: string }>; autoFailoverEnabled: boolean }
export interface SystemMode { ok: boolean; mode: string; runtime: { platform: string; cpuCount: number | null; memoryUsedPct: number | null; uptimeSec: number | null } }


/** Map a server call onto the `{ ok, error }` contract: refusals (HTTP errors) become a result, never a throw. */
async function outcome(run: () => Promise<{ ok?: boolean; error?: string }>): Promise<{ ok: boolean; error?: string }> {
  try {
    const r = await run();
    return { ok: r.ok === true, error: r.error };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function claimOwnerAuth(_credential: string): Promise<{ ok: boolean; error?: string }> {
  return { ok: false, error: 'First-run claim is not available on this server. Owner access is configured with BRAHMA_OWNER_TOKEN.' };
}

export async function verifyOwnerAuth(credential: string): Promise<{ ok: boolean; token?: string; error?: string }> {
  const res = await fetch('/api/brahma/status', { headers: { 'x-brahma-token': credential } });
  const data = (await res.json().catch(() => ({}))) as BrahmaStatus;
  if (data.identity?.role === 'owner') {
    return { ok: true, token: credential };
  }
  return { ok: false, error: data.identity?.role ? `Authenticated as ${data.identity.role}; owner required.` : 'Authentication failed.' };
}

export async function fetchSecurityOverview(): Promise<SecurityOverview | null> {
  try {
    const [sa, ap, au] = await Promise.all([
      j<{ authMode?: string; auditChainOk?: boolean; auditEvents?: number; pendingApprovals?: number }>('/api/brahma/security-audit', { headers: headers() }),
      brahmaApprovals(),
      brahmaAudit(),
    ]);
    // injectionEvents counts guard hits in the most recent audit window (30 events).
    const injectionEvents = au.events.filter((e) => /injection|prompt_guard/i.test(`${e.action} ${e.detail}`)).length;
    return {
      summary: {
        auth: { mode: sa.authMode ?? 'unknown' },
        auditChainValid: sa.auditChainOk === true,
        auditEntries: sa.auditEvents ?? 0,
        injectionEvents,
        pendingApprovals: sa.pendingApprovals ?? ap.approvals.filter((a) => a.status === 'pending').length,
      },
      approvals: ap.approvals.map((a) => ({ id: a.id, status: a.status, action: a.action, target: a.level, reason: a.rationale, expiresAt: a.expiresAt, payloadHash: a.payloadHash, payloadJson: a.payload ? JSON.stringify(a.payload).slice(0, 300) : undefined })),
    };
  } catch {
    return null;
  }
}

export async function fetchServerInventory(): Promise<ServerInventory> {
  const servers: ServerInventory['servers'] = [];
  try {
    const t = await brahmaTelemetry();
    const num = (k: string) => { const v = t.telemetry[k]?.value; return typeof v === 'number' ? v : undefined; };
    servers.push({
      id: 'runtime-host',
      name: String(t.telemetry.hostname?.value ?? 'Active host'),
      status: 'online',
      cpuCores: num('cpuCount'),
      ramUsedPct: num('ramUsedPct'),
      ramTotalGb: num('ramTotalMb') !== undefined ? Math.round((num('ramTotalMb') as number) / 1024) : undefined,
    });
  } catch {
    servers.push({ id: 'runtime-host', name: 'Active host', status: 'unreachable' });
  }
  try {
    const d = await brahmaDevices();
    for (const dev of d.devices) servers.push({ id: dev.id, name: dev.name, status: dev.status, reportedSpec: dev.platform });
  } catch { /* device registry unavailable: host row is still reported */ }
  // Automatic failover is not implemented anywhere in the server; it is never enabled.
  return { servers, autoFailoverEnabled: false };
}

export async function fetchSystemMode(): Promise<SystemMode> {
  const [h, t] = await Promise.all([brahmaHealth(), brahmaTelemetry().catch(() => null)]);
  const num = (k: string) => { const v = t?.telemetry[k]?.value; return typeof v === 'number' ? v : null; };
  return {
    ok: true,
    mode: h.mode,
    runtime: { platform: 'server', cpuCount: num('cpuCount'), memoryUsedPct: h.memUsedPct ?? null, uptimeSec: num('uptimeSec') },
  };
}

export async function updateSystemMode(mode: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const r = await brahmaSetMode(mode) as { ok?: boolean; error?: string };
    return { ok: r.ok === true, error: r.error };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** Policy check through the server's Command Matrix. Dry-run only: nothing executes here. */
/** Side-effect-free policy evaluation (POST /api/brahma/policy/evaluate). Never queues an approval or runs an action. */
export const brahmaPolicyEvaluate = (action: string) => j<{ ok: boolean; decision: string; requiresApproval: boolean; level: string; rule: { id: string; label: string; rationale: string }; injectionFindings: string[] }>('/api/brahma/policy/evaluate', { method: 'POST', headers: headers(true), body: JSON.stringify({ action }) });
/** Explicit approval creation (POST /api/brahma/approvals). The owner triggers this; evaluation never does. */
export const brahmaRequestApproval = (action: string, rationale: string, payload: Record<string, unknown> = {}) => j<{ ok?: boolean; approval?: { id: string }; error?: string }>('/api/brahma/approvals', { method: 'POST', headers: headers(true), body: JSON.stringify({ action, rationale, payload }) });

export async function evaluateSecurityPolicy(params: { action: string; role?: string; target?: string; promptText?: string }): Promise<PolicyDecision> {
  if (params.promptText) {
    const scan = await brahmaScan(params.promptText);
    if (scan.blocked) return { allowed: false, requiresApproval: false, decision: 'blocked_injection', reason: `Prompt injection guard: ${scan.findings.join('; ')}` };
  }
  const action = params.target ? `${params.action} ${params.target}` : params.action;
  const pre = await brahmaPolicyEvaluate(action);
  const level = pre.level || 'approval';
  if (level === 'denied') return { allowed: false, requiresApproval: false, decision: 'denied', reason: `Denied by policy (${pre.rule?.id ?? 'matrix'}): ${pre.rule?.rationale ?? ''}` };
  if (level !== 'auto') {
    return { allowed: false, requiresApproval: true, decision: 'approval_required', reason: `Owner approval required (level: ${level}). Not executed and nothing was queued; the owner must request approval explicitly.` };
  }
  return { allowed: true, requiresApproval: false, decision: 'auto', reason: `Allowed by ${pre.rule?.id ?? 'matrix'} (auto).` };
}

/** Explicit owner action: evaluate, then create the approval request for the exact action shown. */
export async function requestPolicyApproval(params: { action: string; target?: string }): Promise<{ ok: boolean; approvalId?: string; reason: string }> {
  const action = params.target ? `${params.action} ${params.target}` : params.action;
  const pre = await brahmaPolicyEvaluate(action);
  if (pre.level === 'denied') return { ok: false, reason: `Denied by policy (${pre.rule?.id ?? 'matrix'}); no approval can be requested.` };
  const q = await brahmaRequestApproval(action, pre.rule?.rationale || 'Owner-requested approval', {});
  if (q.approval) return { ok: true, approvalId: q.approval.id, reason: `Approval ${q.approval.id} requested for the exact action shown. Not executed.` };
  return { ok: false, reason: q.error ?? 'Approval request was not recorded.' };
}

export async function verifyAuditIntegrity(): Promise<{ valid: boolean; checked: number; reason?: string }> {
  const r = await j<{ chain: { ok: boolean; count: number; reason?: string } }>('/api/brahma/audit/verify', { headers: headers() });
  return { valid: r.chain.ok === true, checked: r.chain.count ?? 0, reason: r.chain.reason };
}

export async function validateHardwareSafety(params: { boardId: string; sensorId: string; hasVoltageDivider: boolean }): Promise<{ classification: string; safe: boolean; warnings: string[]; pinConflicts: string[]; svg?: string }> {
  const r = await brahmaHardwareCheck(params.boardId, params.sensorId, params.hasVoltageDivider);
  return {
    classification: r.check.level,
    safe: r.check.level !== 'danger',
    warnings: r.check.issues ?? [],
    pinConflicts: r.pinConflicts ?? [],
  };
}

export async function runAgentAction(agentId: string, action: string, title: string): Promise<{ ok: boolean; error?: string }> {
  return outcome(() => brahmaRunAgentTask(agentId, `${action}: ${title}`));
}

export async function fetchAgentsAndTraces(): Promise<{ agents: Array<{ id: string; name: string }>; traces: Array<{ status: string; agentId: string; totalMs: number; command: string }> }> {
  const [cat, ex] = await Promise.all([brahmaCatalog(), brahmaExecutions()]);
  return {
    agents: cat.agents.map((a) => ({ id: a.id, name: a.name })),
    traces: ex.executions.map((e) => ({ status: e.status, agentId: 'orchestrator', totalMs: e.durationMs, command: e.command })),
  };
}

export async function fetchApiHub(): Promise<{ categories: Array<{ category: string; status: string }> }> {
  const p = await brahmaProviders();
  return { categories: p.providers.map((x) => ({ category: x.id, status: x.configured ? 'configured' : 'not-configured' })) };
}

export async function testApiHubConnection(kind: 'ai' | 'github'): Promise<{ ok: boolean; detail: string }> {
  if (kind === 'github') {
    const r = await brahmaGithubStatus() as { ok?: boolean; detail?: string; error?: string; configured?: boolean };
    return { ok: r.ok === true, detail: r.detail ?? r.error ?? (r.configured ? 'GitHub configured.' : 'GitHub not configured.') };
  }
  const p = await brahmaProviders();
  const target = p.providers.find((x) => x.configured);
  if (!target) return { ok: false, detail: 'No AI provider is configured on the server (see Settings > Secrets).' };
  const r = await brahmaTestProvider(target.id);
  return { ok: r.ok === true, detail: r.detail || r.error || (r.ok ? 'Provider reachable.' : 'Provider test failed.') };
}

export async function fetchModuleCatalog(): Promise<{ counts: Record<string, number>; modules: Array<{ id: number; name: string; status: string; note: string }> }> {
  const cat = await brahmaCatalog();
  const counts: Record<string, number> = {};
  for (const m of cat.modules) counts[m.status] = (counts[m.status] ?? 0) + 1;
  return { counts, modules: cat.modules.map((m) => ({ id: m.n, name: m.name, status: m.status, note: m.note })) };
}

export async function sendCustomerChatTest(message: string): Promise<{ allowed: boolean; reply: string; blockedReason?: string }> {
  const r = await j<{ ok?: boolean; refused?: boolean; reason?: string; answer?: string; error?: string }>('/api/brahma/customer/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message }) });
  if (r.ok === false) return { allowed: false, reply: r.error ?? 'Customer chat unavailable.', blockedReason: r.error };
  return { allowed: !r.refused, reply: r.answer ?? '', blockedReason: r.refused ? r.reason : undefined };
}

export async function fetchDocuments(): Promise<{ documents: Array<{ filename: string; sizeBytes: number }> }> {
  const d = await brahmaDocuments();
  return { documents: d.documents.map((x) => ({ filename: x.file, sizeBytes: x.bytes })) };
}

export async function generateDocument(title: string, format: string, body: string): Promise<{ ok: boolean; document?: { filename: string }; error?: string }> {
  const r = await brahmaGenerateDoc({ format, title, body, paragraphs: body ? [body] : [] });
  return { ok: r.ok === true, document: r.file ? { filename: r.file } : undefined, error: r.error };
}

/** Owner decision on an approval. Uses the explicit token when given (dashboard session), else the stored owner token. */
export async function resolveApprovalRequest(id: string, decision: 'approved' | 'rejected', token?: string): Promise<{ ok: boolean; error?: string }> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  const t = token || getBrahmaToken();
  if (t) h['x-brahma-token'] = t;
  const res = await fetch(`/api/brahma/approvals/${encodeURIComponent(id)}/decide`, { method: 'POST', headers: h, body: JSON.stringify({ approve: decision === 'approved' }) });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; capabilityToken?: string };
  return { ok: res.ok && data.ok === true, error: data.error };
}

export async function fetchBrahmaMemories(): Promise<{ memories: Array<{ id: string; tier: string; value: string }> }> {
  const r = await brahmaMemories();
  return { memories: r.memories.map((m) => ({ id: m.id, tier: m.type, value: m.value })) };
}

export async function createBrahmaMemory(tier: string, value: string): Promise<{ ok: boolean; error?: string }> {
  return outcome(() => brahmaAddMemory(value, tier) as Promise<{ ok?: boolean; error?: string }>);
}
