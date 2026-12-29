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
import type { ApprovalRequest } from './types.ts';

import { atomicWriteFileSync, dataDir, ensureDataDir, quarantineCorruptFile, restrictFilePermissions } from './paths.ts';

export const DATA_DIR = dataDir();
const FILE = path.join(DATA_DIR, 'brahma-store.json');
const LAST_GOOD_FILE = path.join(DATA_DIR, 'brahma-store.last-good.json');
const LOCK_FILE = `${FILE}.lock`;
export const STORE_VERSION = 2;

export interface StoreHealth {
  status: 'ok' | 'recovered-from-backup' | 'corrupt-halted';
  recoveredFrom?: string;
  corruptArchive?: string;
  lastError?: string;
  lastCommittedAt?: string;
  file: string;
}

const SLEEP_BUF = new Int32Array(new SharedArrayBuffer(4));
function sleepSync(ms: number): void {
  Atomics.wait(SLEEP_BUF, 0, 0, ms);
}

function isPidAlive(pid: number): boolean {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; }
}

/**
 * Cross-process exclusive advisory lock using atomic O_CREAT|O_EXCL (`wx`).
 * Recovers stale locks only when the owning PID is dead or age exceeds staleMs.
 */
export function withFileLock<T>(lockPath: string, fn: () => T, opts: { timeoutMs?: number; staleMs?: number } = {}): T {
  const timeoutMs = opts.timeoutMs ?? 5000;
  const staleMs = opts.staleMs ?? 30_000;
  const deadline = Date.now() + timeoutMs;
  const dir = path.dirname(lockPath);
  fs.mkdirSync(dir, { recursive: true });
  const token = crypto.randomBytes(8).toString('hex');
  const payload = `${process.pid}:${Date.now()}:${token}`;
  const tmpLock = `${lockPath}.tmp-${process.pid}-${token}`;
  let useLink = true;
  let acquired = false;

  const tryAcquire = (): boolean => {
    if (useLink) {
      try {
        const fd = fs.openSync(tmpLock, 'wx', 0o600);
        try {
          fs.writeSync(fd, payload);
          fs.fsyncSync(fd);
        } finally {
          fs.closeSync(fd);
        }
        try {
          fs.linkSync(tmpLock, lockPath);
          return true;
        } catch (e) {
          const code = (e as NodeJS.ErrnoException).code;
          if (code === 'EEXIST') return false;
          if (code === 'ENOSYS' || code === 'EXDEV' || code === 'EPERM') {
            useLink = false;
          } else {
            throw e;
          }
        } finally {
          try { fs.unlinkSync(tmpLock); } catch { /* ignore */ }
        }
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code;
        if (code === 'EEXIST') {
          try { fs.unlinkSync(tmpLock); } catch { /* ignore */ }
          return false;
        }
        throw e;
      }
    }
    try {
      const fd = fs.openSync(lockPath, 'wx', 0o600);
      try {
        fs.writeSync(fd, payload);
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      return true;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') return false;
      throw e;
    }
  };

  while (!acquired) {
    acquired = tryAcquire();
    if (acquired) break;
    try {
      const st = fs.statSync(lockPath);
      const raw = fs.readFileSync(lockPath, 'utf-8').trim();
      const [pidStr, tsStr, lockTok] = raw.split(':');
      const ownerPid = Number(pidStr);
      const parsedTs = Number(tsStr);
      const age = parsedTs > 0 ? Date.now() - parsedTs : Date.now() - st.mtimeMs;
      const deadOwner = ownerPid > 0 && !isPidAlive(ownerPid);
      const expired = age > staleMs;
      if (deadOwner || expired) {
        // Re-check before unlinking to minimize ABA race against a brand-new owner.
        const confirm = fs.readFileSync(lockPath, 'utf-8').trim();
        const [, , confirmTok] = confirm.split(':');
        if (confirm === raw && (lockTok === undefined || confirmTok === lockTok)) {
          fs.unlinkSync(lockPath);
          continue;
        }
      }
    } catch { /* lock released concurrently — retry */ }
    if (Date.now() >= deadline) {
      throw new Error(`Timed out acquiring exclusive lock '${path.basename(lockPath)}' after ${timeoutMs}ms.`);
    }
    sleepSync(8 + Math.floor(Math.random() * 12));
  }
  try {
    return fn();
  } finally {
    try {
      const cur = fs.readFileSync(lockPath, 'utf-8').trim();
      if (cur.endsWith(`:${token}`)) fs.unlinkSync(lockPath);
    } catch { /* already gone */ }
  }
}

function fsyncDirBestEffort(dir: string): void {
  try {
    const fd = fs.openSync(dir, 'r');
    try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  } catch { /* platforms that disallow dir fsync */ }
}

function atomicWriteJson(target: string, obj: unknown): void {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.tmp-${process.pid}-${crypto.randomBytes(4).toString('hex')}`;
  const content = JSON.stringify(obj, null, 2);
  const fd = fs.openSync(tmp, 'w', 0o600);
  try {
    fs.writeFileSync(fd, content, 'utf-8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, target);
  fsyncDirBestEffort(path.dirname(target));
}

function cleanupOrphanedTemps(): void {
  try {
    const now = Date.now();
    for (const name of fs.readdirSync(DATA_DIR)) {
      if (!name.startsWith('brahma-store.json.tmp-')) continue;
      const p = path.join(DATA_DIR, name);
      try {
        const st = fs.statSync(p);
        if (now - st.mtimeMs > 60_000) fs.unlinkSync(p);
      } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
}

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

export interface KillSwitchState {
  active: boolean;
  reason: string;
  activatedAt?: string;
  activatedBy?: string;
}

export interface QuarantinedAgentRecord {
  reason: string;
  at: string;
  by: string;
}

export interface McpToolDef {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  permissionLevel: 'read' | 'write' | 'admin';
}

export interface McpServerRecord {
  id: string;
  name: string;
  endpoint: string;
  version: string;
  source: string;
  status: 'approved' | 'pending-approval' | 'revoked' | 'quarantined';
  allowedScopes: string[];
  tools: McpToolDef[];
  manifestHash: string;
  registeredBy: string;
  approvedBy?: string;
  approvedAt?: string;
  lastVerifiedAt?: string;
  poisonFindings: string[];
  createdAt: string;
}

export interface A2aMessageRecord {
  id: string;
  nonce: string;
  fromAgent: string;
  toAgent: string;
  task: string;
  scopes: string[];
  status: 'accepted' | 'rejected' | 'cancelled' | 'completed';
  signature: string;
  expiresAt: number;
  reason: string;
  createdAt: string;
}

export interface BrowserSessionRecord {
  id: string;
  ownerId: string;
  status: 'active' | 'terminated';
  allowedDomains: string[];
  pagesVisited: number;
  maxPages: number;
  downloadPolicy: 'deny-executables';
  storagePartition: string;
  expiresAt: string;
  createdAt: string;
  terminatedAt?: string;
  logs: Array<{ ts: string; action: string; target: string; decision: string; detail: string }>;
}

export interface VerificationCheckResult {
  id: string;
  name: string;
  category: string;
  status: 'PASS' | 'FAIL';
  evidence: string;
}

export interface VerificationReport {
  id: string;
  ts: string;
  triggeredBy: string;
  passed: number;
  failed: number;
  checks: VerificationCheckResult[];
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
  consumedTokens: Record<string, number>;
  revokedTokens: Record<string, number>;
  killSwitch: KillSwitchState;
  quarantinedAgents: Record<string, QuarantinedAgentRecord>;
  mcpServers: McpServerRecord[];
  a2aNonces: Record<string, number>;
  a2aMessages: A2aMessageRecord[];
  browserSessions: BrowserSessionRecord[];
  independentVerifications: VerificationReport[];
  approvals: ApprovalRequest[];
  educationStudents: Array<{
    id: string; name: string; targetCountry: string; targetLevel: string; targetIntake: string;
    preferredProgram: string; englishScore: string; gpa: string; budgetUsd: number | null;
    stage: 'lead' | 'counseling' | 'docs-pending' | 'applied' | 'offer' | 'visa' | 'enrolled';
    checklist: Array<{ id: string; label: string; done: boolean }>;
    notes: string; createdAt: string; updatedAt: string;
  }>;
  customAgents: Array<{
    id: string; name: string; role: string;
    memoryScope: 'personal' | 'project' | 'operational' | 'knowledge';
    allowedTools: string[]; personality: string; scheduleHint: string;
    status: 'active' | 'paused'; createdBy: string; createdAt: string;
  }>;
  workflowTemplates: Array<{
    id: string; name: string; pillar: string; trigger: 'manual' | 'schedule' | 'event';
    steps: string[]; requiresApproval: boolean; runCount: number; lastRunAt?: string; createdAt: string;
  }>;
}

function empty(): BrahmaStore {
  return {
    version: STORE_VERSION,
    conversations: [],
    agentTasks: [],
    taskStates: [],
    devices: [],
    serverReports: [],
    customerSessions: [],
    customerKb: [],
    backups: [],
    providerUsage: [],
    agentConfigs: {},
    incidents: [],
    workspaces: [],
    selfEditProposals: [],
    privilegeRequests: [],
    evolutionRuns: [],
    knowledgeItems: [],
    remediationLog: [],
    ragChunks: [],
    ingestionJobs: [],
    consumedTokens: {},
    revokedTokens: {},
    killSwitch: { active: false, reason: '' },
    quarantinedAgents: {},
    mcpServers: [],
    a2aNonces: {},
    a2aMessages: [],
    browserSessions: [],
    independentVerifications: [],
    approvals: [],
    educationStudents: [],
    customAgents: [],
    workflowTemplates: [],
  };
}

function isValidStoreShape(raw: unknown): raw is Partial<BrahmaStore> {
  return raw !== null && typeof raw === 'object' && !Array.isArray(raw);
}

let storeHealth: StoreHealth = { status: 'ok', file: FILE };
/** Set when the on-disk store could not be parsed. The corrupt bytes are
 *  quarantined (never overwritten) and this is surfaced via storeStats(). */
let loadError: string | null = null;
let quarantinedTo: string | null = null;
let lastSaveError: string | null = null;

function loadInitialStore(strictProduction = true): BrahmaStore {
  ensureDataDir(DATA_DIR);
  cleanupOrphanedTemps();
  if (!fs.existsSync(FILE)) {
    storeHealth = { status: 'ok', file: FILE };
    return empty();
  }
  try {
    restrictFilePermissions(FILE);
    const parsed = JSON.parse(fs.readFileSync(FILE, 'utf-8'));
    if (!isValidStoreShape(parsed)) throw new Error('Root store JSON is not an object.');
    storeHealth = { ...storeHealth, status: 'ok', file: FILE };
    return migrate(parsed);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    loadError = reason;
    const archiveName = `brahma-store.corrupt-${Date.now()}.json`;
    const archivePath = path.join(DATA_DIR, archiveName);
    try {
      fs.copyFileSync(FILE, archivePath);
      quarantinedTo = archivePath;
    } catch {
      const q = quarantineCorruptFile(FILE);
      quarantinedTo = q.quarantinedTo ?? null;
    }
    // Attempt validated recovery from last-good committed snapshot.
    if (fs.existsSync(LAST_GOOD_FILE)) {
      try {
        const bak = JSON.parse(fs.readFileSync(LAST_GOOD_FILE, 'utf-8'));
        if (!isValidStoreShape(bak)) throw new Error('Backup JSON invalid.');
        const recovered = migrate(bak);
        storeHealth = {
          status: 'recovered-from-backup',
          recoveredFrom: LAST_GOOD_FILE,
          corruptArchive: quarantinedTo ?? archivePath,
          lastError: reason,
          file: FILE,
        };
        atomicWriteJson(FILE, recovered);
        return recovered;
      } catch { /* fall through to fail-closed */ }
    }
    storeHealth = {
      status: 'corrupt-halted',
      corruptArchive: quarantinedTo ?? archivePath,
      lastError: reason,
      file: FILE,
    };
    if (strictProduction && process.env.NODE_ENV === 'production') {
      throw new Error(`FATAL: brahma-store.json is corrupted (${reason}) and no valid recovery backup exists. Preserved at ${quarantinedTo ?? archivePath}. Refusing to start with empty production state.`);
    }
    console.error(`[BRAHMA STORE] Corruption detected (${reason}). Corrupt copy preserved at ${quarantinedTo ?? archivePath}. No valid last-good backup available.`);
    return empty();
  }
}

let data: BrahmaStore = loadInitialStore(true);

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
    consumedTokens: r.consumedTokens && typeof r.consumedTokens === 'object' ? r.consumedTokens : {},
    revokedTokens: r.revokedTokens && typeof r.revokedTokens === 'object' ? r.revokedTokens : {},
    killSwitch: r.killSwitch && typeof r.killSwitch === 'object' && typeof r.killSwitch.active === 'boolean' ? r.killSwitch : { active: false, reason: '' },
    quarantinedAgents: r.quarantinedAgents && typeof r.quarantinedAgents === 'object' ? r.quarantinedAgents : {},
    mcpServers: Array.isArray(r.mcpServers) ? r.mcpServers : [],
    a2aNonces: r.a2aNonces && typeof r.a2aNonces === 'object' ? r.a2aNonces : {},
    a2aMessages: Array.isArray(r.a2aMessages) ? r.a2aMessages : [],
    browserSessions: Array.isArray(r.browserSessions) ? r.browserSessions : [],
    independentVerifications: Array.isArray(r.independentVerifications) ? r.independentVerifications : [],
    approvals: Array.isArray(r.approvals) ? r.approvals : [],
    educationStudents: Array.isArray(r.educationStudents) ? r.educationStudents : [],
    customAgents: Array.isArray(r.customAgents) ? r.customAgents : [],
    workflowTemplates: Array.isArray(r.workflowTemplates) ? r.workflowTemplates : [],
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
    const json = JSON.stringify(data, null, 2);
    atomicWriteFileSync(FILE, json);
    try {
      atomicWriteFileSync(LAST_GOOD_FILE, json);
    } catch { /* best-effort recovery backup */ }
    dirty = false;
    lastSaveError = null;
    storeHealth = { ...storeHealth, status: 'ok', lastCommittedAt: new Date().toISOString(), file: FILE };
    return true;
  } catch (e) {
    lastSaveError = e instanceof Error ? e.message : String(e);
    console.error(`[BRAHMA] Store persist FAILED (${FILE}): ${lastSaveError}`);
    return false;
  }
}

/** Reload the committed store from disk (used for cross-process consistency and tests). */
export function reloadStore(opts: { strictProduction?: boolean } = {}): BrahmaStore {
  if (!fs.existsSync(FILE)) {
    data = empty();
    storeHealth = { status: 'ok', file: FILE };
    return data;
  }
  data = loadInitialStore(opts.strictProduction ?? true);
  dirty = false;
  return data;
}

/**
 * Atomic cross-process read-modify-write transaction over brahma-store.json.
 * Reloads fresh state under the exclusive lock, runs `fn`, and persists atomically.
 */
export function transactStore<T>(fn: (store: BrahmaStore) => T, opts: { persist?: boolean } = {}): T {
  const shouldPersist = opts.persist !== false;
  return withFileLock(LOCK_FILE, () => {
    reloadStore({ strictProduction: false });
    const result = fn(data);
    if (shouldPersist) {
      if (!saveStore()) {
        throw new Error(lastSaveError || 'Failed to persist brahma-store.json.');
      }
    }
    return result;
  });
}

export function getStoreHealth(): StoreHealth { return { ...storeHealth }; }
export function getStore(): BrahmaStore { return data; }
export function touch(): void {
  dirty = true;
  try { saveStore(); } catch (e) {
    console.error('[BRAHMA STORE] Persist failed:', e instanceof Error ? e.message : String(e));
  }
}
export function storeStats() {
  return { version: data.version, file: FILE, dirty, loadError, quarantinedTo, lastSaveError, conversations: data.conversations.length, agentTasks: data.agentTasks.length, devices: data.devices.length, customerSessions: data.customerSessions.length, backups: data.backups.length, providerUsage: data.providerUsage.length };
}
export const newId = (prefix: string) => `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
export const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');
