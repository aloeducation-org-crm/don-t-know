/**
 * ALO AI — Autonomous Resource & Intelligence Ecosystem
 * Core normalized TypeScript types (additive, provider-agnostic, zero secrets in responses).
 */

export const ALO_CANONICAL_API_URL = 'https://api.alolabs.net/v1';

export const RESOURCE_SECTORS = [
  { code: 'A', id: 'ai-models', name: 'AI Models and Inference' },
  { code: 'B', id: 'coding-dev-apis', name: 'Coding Agents and Developer APIs' },
  { code: 'C', id: 'free-llm-apis', name: 'Free LLM APIs' },
  { code: 'D', id: 'local-ai', name: 'Local AI and Self-hosted Inference' },
  { code: 'E', id: 'agent-frameworks', name: 'AI Agent Frameworks' },
  { code: 'F', id: 'mcp-servers', name: 'MCP Servers and Tools' },
  { code: 'G', id: 'agent-skills', name: 'Agent Skills and Knowledge' },
  { code: 'H', id: 'sms-messaging', name: 'SMS and Messaging' },
  { code: 'I', id: 'email-automation', name: 'Email and Email Automation' },
  { code: 'J', id: 'voice-audio', name: 'Voice, Speech and Audio' },
  { code: 'K', id: 'video-generation', name: 'Video Generation and Editing' },
  { code: 'L', id: 'image-generation', name: 'Image Generation' },
  { code: 'M', id: 'music-generation', name: 'Music Generation' },
  { code: 'N', id: 'cloud-compute', name: 'Cloud and Compute' },
  { code: 'O', id: 'storage-databases', name: 'Storage and Databases' },
  { code: 'P', id: 'hosting-deploy', name: 'Hosting and Deployment' },
  { code: 'Q', id: 'search-research', name: 'Search and Research' },
  { code: 'R', id: 'scraping-data', name: 'Web Scraping and Data Extraction' },
  { code: 'S', id: 'marketing-social', name: 'Marketing and Social Automation' },
  { code: 'T', id: 'comms-video-call', name: 'Communication and Video Calling' },
  { code: 'U', id: 'security-vuln', name: 'Security and Vulnerability Management' },
  { code: 'V', id: 'devops-infra', name: 'DevOps and Infrastructure' },
  { code: 'W', id: 'monitoring-obs', name: 'Monitoring and Observability' },
  { code: 'X', id: 'mobile-ai', name: 'Mobile AI' },
  { code: 'Y', id: 'robotics-multimodal', name: 'Robotics and Multimodal AI' },
  { code: 'Z', id: 'other-dev', name: 'Other Developer Resources' },
] as const;

export type SectorCode = (typeof RESOURCE_SECTORS)[number]['code'];

export type VerificationStatus =
  | 'discovered'
  | 'pending-verification'
  | 'awaiting-credentials'
  | 'contract-tested'
  | 'live-verified'
  | 'blocked'
  | 'rejected';

export type SourceKind =
  | 'repository'
  | 'organization-listing'
  | 'user-listing'
  | 'pull-request'
  | 'documentation'
  | 'website'
  | 'directory';

export type FreeTierClass =
  | 'open-source-self-hosted'
  | 'free-tier'
  | 'free-trial'
  | 'paid-only'
  | 'freemium'
  | 'UNKNOWN';

export type CapabilityKind =
  | 'chat'
  | 'responses'
  | 'models'
  | 'coding'
  | 'embeddings'
  | 'audio'
  | 'speech'
  | 'transcriptions'
  | 'images'
  | 'videos'
  | 'music'
  | 'search'
  | 'sms'
  | 'email'
  | 'agents'
  | 'storage'
  | 'compute'
  | 'security';

export interface ResourceCatalogEntry {
  id: string;
  providerName: string;
  serviceName: string;
  sectorCode: SectorCode;
  category: string;
  subcategory: string;
  sourceKind: SourceKind;
  officialWebsite: string;
  documentationUrl: string;
  githubUrl: string | null;
  normalizedUrl: string;
  sourceRefs: string[];
  license: string; // 'UNKNOWN' when unverified
  commercialUseAllowed: 'yes' | 'conditional' | 'no' | 'UNKNOWN';
  integrationType: 'api-rest' | 'openai-compatible' | 'local-http' | 'sdk' | 'mcp' | 'oss-candidate' | 'reference' | 'UNKNOWN';
  authType: 'api-key' | 'oauth' | 'bearer' | 'none-local' | 'smtp-auth' | 'UNKNOWN';
  freeTierClass: FreeTierClass;
  quotas: {
    daily: number | 'UNKNOWN';
    weekly: number | 'UNKNOWN';
    monthly: number | 'UNKNOWN';
    lifetime: number | 'UNKNOWN';
    rateLimit: string; // 'UNKNOWN' when unverified
    resetRule: string;
  };
  expirationDate: string | null;
  geographicRestrictions: string;
  paymentRequired: boolean | 'UNKNOWN';
  cardVerificationRequired: boolean | 'UNKNOWN';
  termsOfServiceUrl: string;
  privacySummary: string;
  dataRetentionPolicy: string;
  status: VerificationStatus;
  lastVerifiedAt: string | null;
  compatibilityScore: number | null; // null until tested
  capabilities: CapabilityKind[];
  healthStatus: 'healthy' | 'degraded' | 'unreachable' | 'untested';
  currentUtilizationPct: number | null;
  fallbackPriority: number;
  notes: string;
  discoveryBatch?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DiscoveryAgentRecord {
  id: string;
  name: string;
  specialty: string;
  sectors: SectorCode[];
  status: 'idle' | 'running' | 'completed' | 'paused';
  lastRunAt: string | null;
  discoveredCount: number;
  verifiedCount: number;
  blockedCount: number;
}

export interface CredentialVaultEntry {
  id: string; // credential_reference id
  label: string;
  providerId: string;
  algorithm: 'aes-256-gcm';
  ivBase64: string;
  tagBase64: string;
  ciphertextBase64: string;
  fingerprint: string; // SHA-256 prefix (never plaintext)
  last4: string; // masked suffix hint only
  createdAt: string;
  rotatedAt: string;
  createdBy: string;
  status: 'active' | 'rotated' | 'revoked';
}

export interface ProviderAccount {
  id: string;
  providerId: string;
  accountLabel: string;
  credentialReference: string | null; // points to CredentialVaultEntry.id or env:<NAME>
  accountType: 'local' | 'free-tier' | 'free-trial' | 'paid' | 'self-hosted' | 'test-adapter';
  status: 'active' | 'disabled' | 'auth-error' | 'exhausted' | 'cooldown';
  capabilities: CapabilityKind[];
  priority: number; // lower = higher priority
  weight: number;
  costPer1kUnitsUsd: number; // 0 for local/free
  qualityScore: number; // 0..100
  avgLatencyMs: number;
  isLocal: boolean;
  isFree: boolean;
  baseUrl?: string;
  defaultModel?: string;
  cooldownUntil?: string | null;
  lastErrorCode?: number | null;
  lastError?: string | null;
  createdAt: string;
  verifiedAt: string | null;
}

export type QuotaWindowType =
  | 'per-minute'
  | 'per-hour'
  | 'daily'
  | 'weekly'
  | 'monthly'
  | 'rolling-window'
  | 'lifetime'
  | 'credit';

export type QuotaResourceType =
  | 'requests'
  | 'tokens'
  | 'characters'
  | 'credits'
  | 'compute-hours'
  | 'storage-mb'
  | 'bandwidth-mb'
  | 'sms-segments'
  | 'emails';

export interface QuotaBucket {
  id: string;
  providerAccountId: string;
  resourceType: QuotaResourceType;
  limit: number; // finite numeric limit (>= 0); unknown quotas are not tracked as unlimited
  used: number;
  reserved: number;
  remaining: number;
  windowType: QuotaWindowType;
  windowSeconds?: number; // used for rolling-window semantics
  providerTimezone: string; // e.g. 'UTC', 'America/Los_Angeles', 'Asia/Dhaka'
  resetDayOfWeek?: number; // 0=Sun..6=Sat for weekly resets
  resetDayOfMonth?: number; // 1..28 for monthly billing resets
  resetAt: string | null; // UTC ISO
  expiresAt: string | null; // UTC ISO
  lastSyncedAt: string;
  confidence: 'authoritative' | 'response-reconciled' | 'estimated';
  rollingEvents?: Array<{ ts: number; units: number }>;
}

export interface UsageEvent {
  id: string;
  requestId: string;
  providerId: string;
  accountId: string;
  resourceId: string;
  apiKeyId?: string;
  operation: string;
  model: string;
  unitsRequested: number;
  unitsConsumed: number;
  estimatedCost: number;
  actualCost: number | null;
  status: 'reserved' | 'completed' | 'failed' | 'reconciled' | 'released';
  fallbackReason?: string;
  timestamp: string;
}

export type RoutingStrategy =
  | 'priority'
  | 'weighted'
  | 'round-robin'
  | 'least-used'
  | 'lowest-cost'
  | 'quality'
  | 'latency'
  | 'health'
  | 'task-specific'
  | 'free-first'
  | 'local-first'
  | 'user-configured';

export interface CircuitState {
  providerAccountId: string;
  state: 'closed' | 'open' | 'half-open';
  consecutiveFailures: number;
  openedAt: string | null;
  nextAttemptAt: string | null;
  lastReason: string;
}

export interface AloApiKeyRecord {
  id: string;
  label: string;
  ownerId: string;
  keyHash: string; // SHA-256 hex (raw key never persisted)
  prefix: string; // e.g. 'alo_live_ab12'
  allowedCapabilities: CapabilityKind[];
  rateLimitPerMinute: number;
  monthlyUnitLimit: number | 'UNKNOWN';
  unitsUsed: number;
  status: 'active' | 'revoked';
  createdAt: string;
  lastUsedAt: string | null;
}

export interface SmsProviderRecord {
  id: string;
  name: string;
  kind: 'free-tier' | 'free-trial' | 'self-hosted' | 'paid';
  countries: string[];
  senderIds: string[];
  rateLimitPerMin: number | 'UNKNOWN';
  monthlySegmentLimit: number | 'UNKNOWN';
  credentialRef: string | null;
  status: VerificationStatus;
  priority: number;
}

export interface SmsMessageRecord {
  id: string;
  to: string;
  senderId: string;
  bodyPreview: string; // truncated, redacted
  encoding: 'GSM-7' | 'UCS-2';
  charCount: number;
  segments: number;
  providerId: string | null;
  status: 'queued-awaiting-credentials' | 'blocked-opt-out' | 'blocked-rate-limit' | 'contract-verified' | 'sent' | 'failed';
  reason: string;
  createdAt: string;
}

export interface EmailProviderRecord {
  id: string;
  name: string;
  kind: 'smtp' | 'transactional-api' | 'marketing-api' | 'self-hosted';
  tierClass: FreeTierClass;
  dailyLimit: number | 'UNKNOWN';
  monthlyLimit: number | 'UNKNOWN';
  credentialRef: string | null;
  spfStatus: 'pass' | 'warn' | 'UNKNOWN';
  dkimStatus: 'pass' | 'warn' | 'UNKNOWN';
  dmarcStatus: 'pass' | 'warn' | 'UNKNOWN';
  status: VerificationStatus;
  priority: number;
}

export interface EmailMessageRecord {
  id: string;
  to: string;
  subject: string;
  providerId: string | null;
  status: 'queued-awaiting-credentials' | 'blocked-suppressed' | 'blocked-invalid' | 'contract-verified' | 'sent' | 'failed';
  reason: string;
  createdAt: string;
}

export interface DepartmentSpec {
  id: string;
  code: string;
  name: string;
  headcount: number;
  mission: string;
  defaultModelPref: string;
  defaultTools: string[];
  memoryScope: 'personal' | 'project' | 'operational' | 'knowledge';
}

export interface AiEmployeeSummary {
  id: string; // EMP-0001 .. EMP-2000
  departmentId: string;
  team: string;
  role: string;
  skills: string[];
  tools: string[];
  modelPref: string;
  permissions: string[];
  memoryScope: 'personal' | 'project' | 'operational' | 'knowledge';
  status: 'standby' | 'assigned' | 'paused';
  tasksCompleted: number;
}

export interface EmployeeTaskRecord {
  id: string;
  employeeId: string;
  departmentId: string;
  title: string;
  priority: 'critical' | 'high' | 'normal' | 'low';
  requiresApproval: boolean;
  approvalId?: string;
  status: 'queued' | 'running' | 'waiting-approval' | 'completed' | 'failed' | 'cancelled';
  result?: string;
  lesson?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BenchmarkRun {
  id: string;
  ts: string;
  model: string;
  providerId: string;
  dataset: string;
  category: 'knowledge' | 'rag' | 'skill-eval' | 'fine-tune-eval';
  passed: number;
  total: number;
  avgLatencyMs: number;
  note: string;
}

export interface EcosystemStore {
  version: number;
  catalog: ResourceCatalogEntry[];
  discoveryAgents: DiscoveryAgentRecord[];
  vault: CredentialVaultEntry[];
  accounts: ProviderAccount[];
  quotaBuckets: QuotaBucket[];
  usageEvents: UsageEvent[];
  circuits: Record<string, CircuitState>;
  routingConfig: {
    defaultStrategy: RoutingStrategy;
    freeFirst: boolean;
    localFirst: boolean;
    taskOverrides: Record<string, RoutingStrategy>;
    roundRobinCursor: number;
  };
  apiKeys: AloApiKeyRecord[];
  smsProviders: SmsProviderRecord[];
  smsMessages: SmsMessageRecord[];
  smsOptOuts: string[];
  emailProviders: EmailProviderRecord[];
  emailMessages: EmailMessageRecord[];
  emailSuppressions: string[];
  employeeOverrides: Record<string, { status: 'standby' | 'assigned' | 'paused'; tasksCompleted: number; lastTaskAt?: string }>;
  employeeTasks: EmployeeTaskRecord[];
  officeSettings: { maxConcurrent: number; dailyTaskBudget: number };
  benchmarks: BenchmarkRun[];
  scheduledJobs: Array<{ id: string; name: string; schedule: string; lastRunAt: string | null; status: 'idle' | 'ok' | 'error'; detail: string }>;
  idempotencyCache: Record<string, { ts: number; status: number; body: Record<string, unknown> }>;
  updatedAt: string;
}
