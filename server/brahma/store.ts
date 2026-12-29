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

import { atomicWriteFileSync, dataDir, ensureDataDir, quarantineCorruptFile, restrictFilePermissions } from './paths.ts';

export const DATA_DIR = dataDir();
const FILE = path.join(DATA_DIR, 'brahma-store.json');
export const STORE_VERSION = 2;

export interface ConversationMsg { ts: string; role: 'owner' | 'assistant' | 'system'; text: string }
export interface Conversation { id: string; title: string; lang: 'bn-BD' | 'en-US'; messages: ConversationMsg[]; createdAt: string; updatedAt: string }
/** Pass 4: persistent task context for continuation after interruption. Owner data only. */
export interface TaskState {
  id: string;
  title: string;
  /** The owner's original intent, redacted and truncated. */
  intent: string;
  repo?: string;
  branch?: string;
  /** Only set from a tool or git result, never from model text. */
  lastVerifiedCommit?: string;
  status: 'active' | 'waiting-approval' | 'blocked' | 'interrupted' | 'completed' | 'failed';
  completedSteps: string[];
  pendingSteps: string[];
  toolResults: Array<{ ts: string; tool: string; ok: boolean; summary: string }>;
  blockers: string[];
  approvalsRequired: string[];
  nextOperation?: string;
  /** Bounded progress log: phase changes only. */
  progress: Array<{ ts: string; phase: string; detail: string }>;
  conversationId?: string;
  createdAt: string;
  updatedAt: string;
}
export interface AgentTask { id: string; title: string; agentId: string; status: 'queued' | 'running' | 'waiting-approval' | 'completed' | 'failed' | 'cancelled' | 'rolled-back'; steps: string[]; result: string; evidence: string; createdAt: string; updatedAt: string }
export interface Device { id: string; platform: 'windows' | 'android' | 'ubuntu-agent' | 'server-b'; name: string; secretHash: string; status: 'paired' | 'revoked'; /** Highest heartbeat timestamp (ms) accepted; replays at or below it are refused. */ lastProofTs?: number; lastSeenAt?: string; info: Record<string, unknown>; createdAt: string }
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
  /** Pass 4 task continuity records (see taskState.ts). */
  taskStates: TaskState[];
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
  return { version: STORE_VERSION, conversations: [], agentTasks: [], taskStates: [], devices: [], serverReports: [], customerSessions: [], customerKb: [], backups: [], providerUsage: [], agentConfigs: {}, incidents: [], workspaces: [], selfEditProposals: [], privilegeRequests: [], evolutionRuns: [], knowledgeItems: [], remediationLog: [], ragChunks: [], ingestionJobs: [] };
}

let data: BrahmaStore = empty();
/** Set when the on-disk store could not be parsed. The corrupt bytes are
 *  quarantined (never overwritten) and this is surfaced via storeStats(). */
let loadError: string | null = null;
let quarantinedTo: string | null = null;
let lastSaveError: string | null = null;
try {
  ensureDataDir(DATA_DIR);
  if (fs.existsSync(FILE)) {
    restrictFilePermissions(FILE);
    const parsed = JSON.parse(fs.readFileSync(FILE, 'utf-8'));
    data = migrate(parsed);
  }
} catch (e) {
  loadError = e instanceof Error ? e.message : String(e);
  const q = quarantineCorruptFile(FILE);
  quarantinedTo = q.quarantinedTo ?? null;
  console.error(`[BRAHMA] brahma-store.json is unreadable (${loadError}). ${q.ok ? `Preserved as ${q.quarantinedTo}; starting empty.` : `Quarantine failed (${q.error}); starting empty and NOT overwriting the file until restored.`}`);
  data = empty();
}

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
    taskStates: Array.isArray(r.taskStates) ? r.taskStates : [],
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
/** Atomic save (temp + fsync + rename). Failures are recorded and logged,
 *  never silently dropped; returns false so callers can react. */
export function saveStore(): boolean {
  // Never overwrite an unreadable store that could not be quarantined.
  if (loadError && !quarantinedTo && fs.existsSync(FILE)) {
    lastSaveError = 'Refusing to overwrite unreadable brahma-store.json (quarantine failed).';
    console.error(`[BRAHMA] ${lastSaveError}`);
    return false;
  }
  try {
    atomicWriteFileSync(FILE, JSON.stringify(data, null, 2));
    dirty = false;
    lastSaveError = null;
    return true;
  } catch (e) {
    lastSaveError = e instanceof Error ? e.message : String(e);
    console.error(`[BRAHMA] Store persist FAILED (${FILE}): ${lastSaveError}`);
    return false;
  }
}
export function getStore(): BrahmaStore { return data; }
export function touch(): void { dirty = true; saveStore(); }
export function storeStats() {
  return { version: data.version, file: FILE, dirty, loadError, quarantinedTo, lastSaveError, conversations: data.conversations.length, agentTasks: data.agentTasks.length, devices: data.devices.length, customerSessions: data.customerSessions.length, backups: data.backups.length, providerUsage: data.providerUsage.length };
}
export const newId = (prefix: string) => `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
