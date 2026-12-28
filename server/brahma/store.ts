/**
 * ALO BRAHMA — unified local-first store (Stage 1+).
 * One versioned JSON document + atomic replace. Phase-1 JSON files
 * (memoryEngine/audit/skills) stay canonical for their domains; this store
 * holds conversations, agent tasks, devices, server agents, customer
 * sessions, backups and provider usage — migrated, never duplicated.
 * Production scale-out path: PostgreSQL (docs/DATABASE-ARCHITECTURE.md).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const DATA_DIR = process.env.ALO_DATA_DIR || path.join(process.cwd(), 'data');
const FILE = path.join(DATA_DIR, 'brahma-store.json');
export const STORE_VERSION = 2;

export interface ConversationMsg { ts: string; role: 'owner' | 'assistant' | 'system'; text: string }
export interface Conversation { id: string; title: string; lang: 'bn-BD' | 'en-US'; messages: ConversationMsg[]; createdAt: string; updatedAt: string }
export interface AgentTask { id: string; title: string; agentId: string; status: 'queued' | 'running' | 'waiting-approval' | 'completed' | 'failed' | 'cancelled' | 'rolled-back'; steps: string[]; result: string; evidence: string; createdAt: string; updatedAt: string }
export interface Device { id: string; platform: 'windows' | 'android' | 'ubuntu-agent' | 'server-b'; name: string; secretHash: string; status: 'paired' | 'revoked'; lastSeenAt?: string; info: Record<string, unknown>; createdAt: string }
export interface ServerReport { deviceId: string; ts: string; telemetry: Record<string, unknown> }
export interface CustomerSession { id: string; createdAt: string; messages: ConversationMsg[] }
export interface BackupRecord { id: string; ts: string; kind: 'snapshot' | 'restic'; ok: boolean; file?: string; sha256?: string; detail: string }
export interface Incident { id: string; ts: string; service: string; state: string; evidence: string; fixProposal: string; status: 'open' | 'awaiting-approval' | 'applied-verified' | 'rolled-back' }
export interface WorkspaceRecord { id: string; owner: string; repo: string; branch: string; dir: string; createdAt: string; changes: Array<{ ts: string; path: string; action: string }> }

export interface SelfEditProposal { id: string; targetPath: string; contentHash: string; baseHash: string; rationale: string; proposedBy: string; status: 'proposed' | 'proposed-test-failed' | 'applied-verified' | 'rolled-back' | 'rejected' | 'stale'; test: { tscOk: boolean; output: string; ms: number }; diffPreview: string; createdAt: string; decidedAt?: string; decidedBy?: string }

export interface PrivilegeRecord { id: string; approvalId: string; action: string; requestedBy: string; justification: string; status: 'pending' | 'approved' | 'rejected' | 'executed'; createdAt: string; executedAt?: string }

export interface EvolutionRun { id: string; kind: 'react' | 'plan' | 'tot' | 'refine' | 'skill'; goal: string; summary: string; ok: boolean; createdAt: string }

export interface KnowledgeItem { id: string; title: string; source: string; contentHash: string; text: string; tags: string[]; createdAt: string; updatedAt: string }

export interface RemediationLogEntry { service: string; incidentId: string; ts: string }

/** Production RAG (2026-12-28): persistent chunk/vector index + ingestion jobs.
 *  Additive-only sections: older store files migrate with empty defaults.
 *  `namespace` is the hard tenant boundary: owner chunks are NEVER visible to
 *  customer retrieval and vice-versa (enforced in rag.ts, not in callers). */
export interface RagChunk {
  id: string; namespace: 'owner' | 'customer'; tenantId: string;
  docId: string; title: string; source: string; chunkIndex: number;
  text: string; contentHash: string; tags: string[]; version: number;
  embedding?: number[]; embedModel?: string;
  createdAt: string; updatedAt: string;
}

export interface IngestionJob {
  id: string; kind: 'text' | 'document'; namespace: 'owner' | 'customer'; tenantId: string;
  title: string; source: string; fileName?: string; tags: string[];
  status: 'queued' | 'running' | 'completed' | 'failed' | 'dead';
  attempts: number; maxAttempts: number; progress: number;
  error?: string; docId?: string; deduped?: boolean; note?: string;
  payloadText?: string; payloadBase64?: string;
  createdAt: string; updatedAt: string; startedAt?: string; finishedAt?: string;
}

export interface BrahmaStore {
  version: number;
  conversations: Conversation[];
  agentTasks: AgentTask[];
  devices: Device[];
  serverReports: ServerReport[];
  customerSessions: CustomerSession[];
  customerKb: Array<{ id: string; question: string; answer: string; updatedAt: string }>;
  backups: BackupRecord[];
  providerUsage: Array<{ ts: string; provider: string; model: string; ok: boolean; ms: number; error?: string }>;
  agentConfigs: Record<string, { model?: string; enabled?: boolean; note?: string }>;
  incidents: Incident[];
  workspaces: WorkspaceRecord[];
  selfEditProposals: SelfEditProposal[];
  privilegeRequests: PrivilegeRecord[];
  evolutionRuns: EvolutionRun[];
  knowledgeItems: KnowledgeItem[];
  remediationLog: RemediationLogEntry[];
  ragChunks: RagChunk[];
  ingestionJobs: IngestionJob[];
}

function empty(): BrahmaStore {
  return { version: STORE_VERSION, conversations: [], agentTasks: [], devices: [], serverReports: [], customerSessions: [], customerKb: [], backups: [], providerUsage: [], agentConfigs: {}, incidents: [], workspaces: [], selfEditProposals: [], privilegeRequests: [], evolutionRuns: [], knowledgeItems: [], remediationLog: [], ragChunks: [], ingestionJobs: [] };
}

let data: BrahmaStore = empty();
try {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(FILE)) {
    const parsed = JSON.parse(fs.readFileSync(FILE, 'utf-8'));
    data = migrate(parsed);
  }
} catch { data = empty(); }

/** v1 (Phase-1-only files) -> v2 unified store. Idempotent, non-destructive. */
export function migrate(raw: unknown): BrahmaStore {
  const base = empty();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<BrahmaStore>;
  return {
    ...base, ...r,
    version: STORE_VERSION,
    conversations: Array.isArray(r.conversations) ? r.conversations : [],
    agentTasks: Array.isArray(r.agentTasks) ? r.agentTasks : [],
    devices: Array.isArray(r.devices) ? r.devices : [],
    serverReports: Array.isArray(r.serverReports) ? r.serverReports : [],
    customerSessions: Array.isArray(r.customerSessions) ? r.customerSessions : [],
    customerKb: Array.isArray(r.customerKb) ? r.customerKb : [],
    backups: Array.isArray(r.backups) ? r.backups : [],
    providerUsage: Array.isArray(r.providerUsage) ? r.providerUsage : [],
    incidents: Array.isArray(r.incidents) ? r.incidents : [],
    workspaces: Array.isArray(r.workspaces) ? r.workspaces : [],
    selfEditProposals: Array.isArray(r.selfEditProposals) ? r.selfEditProposals : [],
    privilegeRequests: Array.isArray(r.privilegeRequests) ? r.privilegeRequests : [],
    evolutionRuns: Array.isArray(r.evolutionRuns) ? r.evolutionRuns : [],
    knowledgeItems: Array.isArray(r.knowledgeItems) ? r.knowledgeItems : [],
    remediationLog: Array.isArray(r.remediationLog) ? r.remediationLog : [],
    ragChunks: Array.isArray(r.ragChunks) ? r.ragChunks : [],
    ingestionJobs: Array.isArray(r.ingestionJobs) ? r.ingestionJobs : [],
    agentConfigs: r.agentConfigs && typeof r.agentConfigs === 'object' ? r.agentConfigs : {},
  };
}

let dirty = false;
export function saveStore(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${FILE}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmp, FILE);
    dirty = false;
  } catch { /* ephemeral fallback: memory-only */ }
}
export function getStore(): BrahmaStore { return data; }
export function touch(): void { dirty = true; saveStore(); }
export function storeStats() {
  return { version: data.version, file: FILE, dirty, conversations: data.conversations.length, agentTasks: data.agentTasks.length, devices: data.devices.length, customerSessions: data.customerSessions.length, backups: data.backups.length, providerUsage: data.providerUsage.length };
}
export const newId = (prefix: string) => `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
