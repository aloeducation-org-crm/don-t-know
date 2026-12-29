/**
 * ALO BRAHMA — Shared types (Phase 1: Foundation)
 *
 * Principles (from Master Spec):
 * - AI Brain, Security Gateway and Execution Engine stay separate.
 * - No AI model gets direct Ubuntu root access.
 * - Every action passes through an authorized execution gateway.
 * - Every important action leaves a complete audit trail.
 */

export type BrahmaRole = 'owner' | 'operator' | 'agent' | 'guest';

export type BrahmaIdentity = {
  id: string;
  role: BrahmaRole;
  /** e.g. 'owner-token', 'dev-loopback', 'agent:developer-ai' */
  source: string;
  /** ABAC context */
  context: {
    ip: string;
    userAgent: string;
    server: 'A' | 'B' | 'unknown';
    mode: OperatingMode;
  };
};

export type OperatingMode = 'eco' | 'standard' | 'intensive';

export type PermissionLevel =
  | 'auto' // automatic, no approval
  | 'policy' // policy-controlled (standing authorization)
  | 'approval' // explicit owner approval required
  | 'manual' // manual confirmation (type-to-confirm)
  | 'denied'; // denied by default

export type CommandRule = {
  id: string;
  label: string;
  level: PermissionLevel;
  /** Regex matched against the command/action name */
  match: RegExp;
  /** Standing authorization (owner pre-approved) */
  standing?: boolean;
  /** Human-readable rationale shown in approval UI */
  rationale: string;
};

export type ApprovalRequest = {
  id: string;
  createdAt: string;
  identity: BrahmaIdentity;
  action: string;
  level: PermissionLevel;
  rationale: string;
  payload: Record<string, unknown>;
  /** Pending requests expire at this time. */
  expiresAt: string;
  /** SHA-256 over the canonical {action, payload}. Execution is refused if it differs. */
  payloadHash: string;
  status: 'pending' | 'approved' | 'rejected' | 'expired' | 'executed';
  decidedAt?: string;
  decidedBy?: string;
  note?: string;
  /** Execution window end for an approved request. */
  approvedUntil?: string;
  executedAt?: string;
};

export type AuditEvent = {
  seq: number;
  ts: string;
  identityId: string;
  role: BrahmaRole;
  action: string;
  result: 'allowed' | 'denied' | 'blocked' | 'executed' | 'failed' | 'info';
  detail: string;
  /** hash chain: sha256(prevHash + seq + ts + action + detail) */
  prevHash: string;
  hash: string;
};

export type ExecutionStep = {
  id: string;
  title: string;
  status: 'pending' | 'running' | 'done' | 'failed' | 'blocked';
  durationMs?: number;
  /** Short decision summary — NEVER hidden chain-of-thought */
  summary: string;
  evidence?: string;
  permission?: string;
};

export type ExecutionRecord = {
  id: string;
  createdAt: string;
  command: string;
  identity: BrahmaIdentity;
  steps: ExecutionStep[];
  status: 'completed' | 'failed' | 'blocked' | 'awaiting-approval';
  /** Decision summary, evidence, action, result — no private reasoning */
  decisionSummary: string;
  result: string;
  durationMs: number;
};

export type BrahmaAgentId =
  | 'orchestrator'
  | 'developer'
  | 'security'
  | 'infrastructure'
  | 'research'
  | 'document'
  | 'automation'
  | 'data'
  | 'monitoring';

export type BrahmaAgent = {
  id: BrahmaAgentId;
  name: string;
  role: string;
  /** Separate tool permissions — one agent never inherits another's */
  tools: string[];
  memoryScope: 'personal' | 'project' | 'operational' | 'knowledge';
  cpuLimitPct: number;
  ramLimitMb: number;
  timeoutMs: number;
};

export type MemoryType = 'personal' | 'project' | 'operational' | 'knowledge';

/** Pass 4 categories (A–F). Stored alongside the existing `type` scope; old records have none. */
export type MemoryCategory = 'preference' | 'personal' | 'project' | 'conversation' | 'operational' | 'task';
export type MemoryApproval = 'approved' | 'pending' | 'rejected';

export type BrahmaMemory = {
  id: string;
  type: MemoryType;
  key: string;
  value: string;
  source: string;
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
  verified: boolean;
  /** Optional Pass 4 fields. Legacy records without them are treated as approved, active, unscoped. */
  category?: MemoryCategory;
  /** Where the memory came from, e.g. `conv:<id>#<index>` or `manual`. Never a secret. */
  sourceRef?: string;
  /** 0..1. Explicit owner statements are 1.0; inferred proposals are lower. */
  confidence?: number;
  approval?: MemoryApproval;
  status?: 'active' | 'superseded';
  supersededBy?: string;
  /** `until-deleted` (default) or `ttl` (expiresAt set). */
  retention?: 'until-deleted' | 'ttl';
  /** Optional Pass 5 version counter and prior value history. */
  version?: number;
  history?: Array<{ ts: string; value: string; version: number }>;
};

export type SkillManifest = {
  name: string;
  version: number;
  language: 'python' | 'bash' | 'typescript' | 'go';
  description: string;
  permissions: string[];
  network: 'none' | 'allowlisted';
  allowedHosts: string[];
  cpuLimitPct: number;
  ramLimitMb: number;
  timeoutMs: number;
  hash: string;
  sbom: string[];
};

export type BrahmaSkill = {
  id: string;
  manifest: SkillManifest;
  code: string;
  status: 'staged' | 'testing' | 'awaiting-approval' | 'promoted' | 'blocked' | 'rolled-back';
  safetyPassed: boolean;
  safetyFindings: string[];
  createdAt: string;
  promotedAt?: string;
  previousVersionId?: string;
};

export type HealthSnapshot = {
  ts: string;
  uptimeSec: number;
  loadAvg: number[];
  memUsedPct: number;
  memTotalMb: number;
  memUsedMb: number;
  diskUsedPct: number | null;
  geminiConfigured: boolean;
  mode: OperatingMode;
  status: 'healthy' | 'degraded' | 'critical';
};

export type VoiceState =
  | 'standby'
  | 'listening'
  | 'processing'
  | 'executing'
  | 'approval-required'
  | 'error'
  | 'muted';

export const VOICE_STATE_COLORS: Record<VoiceState, string> = {
  standby: '#f5c518', // Gold
  listening: '#22d3ee', // Cyan
  processing: '#a78bfa', // Purple
  executing: '#34d399', // Green
  'approval-required': '#fb923c', // Orange
  error: '#f43f5e', // Red
  muted: '#94a3b8', // Grey
};

export const VOICE_STATE_LABELS: Record<VoiceState, { en: string; bn: string }> = {
  standby: { en: 'Standby', bn: 'স্ট্যান্ডবাই' },
  listening: { en: 'Listening', bn: 'শুনছি' },
  processing: { en: 'Processing', bn: 'প্রক্রিয়াকরণ' },
  executing: { en: 'Executing', bn: 'কাজ করছে' },
  'approval-required': { en: 'Approval Required', bn: 'অনুমোদন প্রয়োজন' },
  error: { en: 'Error', bn: 'ত্রুটি' },
  muted: { en: 'Muted', bn: 'মিউট' },
};
