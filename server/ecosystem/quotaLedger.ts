/**
 * ALO AI Ecosystem — Intelligent Quota & Resource Ledger.
 *
 * Enforces:
 *  - Independent provider accounts and quota buckets (per-minute/hour/day/week/month/rolling/lifetime/credit).
 *  - UTC internal storage while preserving provider timezone & custom reset semantics (day of week/month).
 *  - Atomic cross-process reservation via `transactEcosystem()` so concurrent requests CANNOT overspend.
 *  - Honest confidence tracking (`authoritative` | `response-reconciled` | `estimated`).
 */
import { audit } from '../brahma/audit.ts';
import type { BrahmaIdentity } from '../brahma/types.ts';
import { ecoId, readEcosystem, transactEcosystem } from './store.ts';
import type {
  CapabilityKind,
  ProviderAccount,
  QuotaBucket,
  QuotaResourceType,
  QuotaWindowType,
  UsageEvent,
} from './types.ts';

function computeNextReset(windowType: QuotaWindowType, nowMs: number, opts?: { resetDayOfWeek?: number; resetDayOfMonth?: number; windowSeconds?: number }): string | null {
  const d = new Date(nowMs);
  if (windowType === 'lifetime' || windowType === 'credit') return null;
  if (windowType === 'per-minute') return new Date(nowMs + 60_000).toISOString();
  if (windowType === 'per-hour') return new Date(nowMs + 3_600_000).toISOString();
  if (windowType === 'rolling-window') return new Date(nowMs + (opts?.windowSeconds ?? 3600) * 1000).toISOString();
  if (windowType === 'daily') {
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0)).toISOString();
  }
  if (windowType === 'weekly') {
    const targetDow = typeof opts?.resetDayOfWeek === 'number' ? opts.resetDayOfWeek % 7 : 1; // default Monday 00:00 UTC (configurable per provider!)
    const curDow = d.getUTCDay();
    const daysUntil = ((targetDow - curDow + 7) % 7) || 7;
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + daysUntil, 0, 0, 0)).toISOString();
  }
  // monthly
  const targetDom = Math.min(28, Math.max(1, opts?.resetDayOfMonth ?? 1));
  const candidate = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), targetDom, 0, 0, 0);
  if (candidate > nowMs) return new Date(candidate).toISOString();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, targetDom, 0, 0, 0)).toISOString();
}

export function maybeResetBucket(bucket: QuotaBucket, nowMs = Date.now()): boolean {
  if (bucket.windowType === 'rolling-window') {
    const winMs = (bucket.windowSeconds ?? 3600) * 1000;
    const before = bucket.rollingEvents ?? [];
    const kept = before.filter((e) => e.ts > nowMs - winMs);
    if (kept.length !== before.length) {
      bucket.rollingEvents = kept;
      bucket.used = kept.reduce((acc, e) => acc + e.units, 0);
      bucket.remaining = Math.max(0, bucket.limit - bucket.used - bucket.reserved);
      return true;
    }
    return false;
  }
  if (!bucket.resetAt) return false;
  if (nowMs >= Date.parse(bucket.resetAt)) {
    bucket.used = 0;
    bucket.remaining = Math.max(0, bucket.limit - bucket.reserved);
    bucket.resetAt = computeNextReset(bucket.windowType, nowMs, {
      resetDayOfWeek: bucket.resetDayOfWeek,
      resetDayOfMonth: bucket.resetDayOfMonth,
      windowSeconds: bucket.windowSeconds,
    });
    bucket.lastSyncedAt = new Date(nowMs).toISOString();
    return true;
  }
  return false;
}

export function registerProviderAccount(
  identity: BrahmaIdentity,
  input: {
    id?: string;
    providerId: string;
    accountLabel: string;
    credentialReference?: string | null;
    accountType: ProviderAccount['accountType'];
    capabilities: CapabilityKind[];
    priority?: number;
    weight?: number;
    costPer1kUnitsUsd?: number;
    qualityScore?: number;
    avgLatencyMs?: number;
    isLocal?: boolean;
    isFree?: boolean;
    baseUrl?: string;
    defaultModel?: string;
  },
): { ok: true; account: ProviderAccount } | { ok: false; error: string } {
  const providerId = String(input.providerId || '').trim().slice(0, 64);
  if (!providerId) return { ok: false, error: 'providerId is required.' };
  const now = new Date().toISOString();
  const account: ProviderAccount = {
    id: input.id?.trim() || ecoId('acct'),
    providerId,
    accountLabel: String(input.accountLabel || `${providerId} account`).slice(0, 80),
    credentialReference: input.credentialReference ?? null,
    accountType: input.accountType,
    status: 'active',
    capabilities: Array.isArray(input.capabilities) ? input.capabilities : ['chat'],
    priority: typeof input.priority === 'number' ? input.priority : 50,
    weight: typeof input.weight === 'number' && input.weight > 0 ? input.weight : 1,
    costPer1kUnitsUsd: typeof input.costPer1kUnitsUsd === 'number' ? Math.max(0, input.costPer1kUnitsUsd) : 0,
    qualityScore: typeof input.qualityScore === 'number' ? Math.min(100, Math.max(0, input.qualityScore)) : 70,
    avgLatencyMs: typeof input.avgLatencyMs === 'number' ? Math.max(0, input.avgLatencyMs) : 500,
    isLocal: Boolean(input.isLocal),
    isFree: Boolean(input.isFree),
    baseUrl: input.baseUrl,
    defaultModel: input.defaultModel,
    cooldownUntil: null,
    lastErrorCode: null,
    lastError: null,
    createdAt: now,
    verifiedAt: null,
  };
  transactEcosystem((s) => {
    const idx = s.accounts.findIndex((a) => a.id === account.id);
    if (idx >= 0) s.accounts[idx] = account;
    else s.accounts.push(account);
  });
  audit(identity.id, identity.role, 'ecosystem:account:register', 'allowed', `${account.id} (${providerId})`);
  return { ok: true, account };
}

export function createQuotaBucket(
  identity: BrahmaIdentity,
  input: {
    id?: string;
    providerAccountId: string;
    resourceType: QuotaResourceType;
    limit: number;
    used?: number;
    windowType: QuotaWindowType;
    windowSeconds?: number;
    providerTimezone?: string;
    resetDayOfWeek?: number;
    resetDayOfMonth?: number;
    resetAt?: string | null;
    expiresAt?: string | null;
    confidence?: QuotaBucket['confidence'];
  },
): { ok: true; bucket: QuotaBucket } | { ok: false; error: string } {
  if (!Number.isFinite(input.limit) || input.limit < 0) return { ok: false, error: 'limit must be a finite non-negative number.' };
  const nowMs = Date.now();
  const used = Math.max(0, Math.floor(input.used ?? 0));
  const limit = Math.floor(input.limit);
  const bucket: QuotaBucket = {
    id: input.id?.trim() || ecoId('qbk'),
    providerAccountId: input.providerAccountId,
    resourceType: input.resourceType,
    limit,
    used,
    reserved: 0,
    remaining: Math.max(0, limit - used),
    windowType: input.windowType,
    windowSeconds: input.windowSeconds,
    providerTimezone: input.providerTimezone || 'UTC',
    resetDayOfWeek: input.resetDayOfWeek,
    resetDayOfMonth: input.resetDayOfMonth,
    resetAt: input.resetAt !== undefined ? input.resetAt : computeNextReset(input.windowType, nowMs, input),
    expiresAt: input.expiresAt ?? null,
    lastSyncedAt: new Date(nowMs).toISOString(),
    confidence: input.confidence ?? 'estimated',
    rollingEvents: input.windowType === 'rolling-window' ? [] : undefined,
  };
  transactEcosystem((s) => {
    const idx = s.quotaBuckets.findIndex((b) => b.id === bucket.id);
    if (idx >= 0) s.quotaBuckets[idx] = bucket;
    else s.quotaBuckets.push(bucket);
  });
  audit(identity.id, identity.role, 'ecosystem:quota:create', 'allowed', `${bucket.id} acct=${bucket.providerAccountId} limit=${limit} ${bucket.windowType}`);
  return { ok: true, bucket };
}

/**
 * Atomically check & reserve units across all active buckets for an account.
 * Returns `ok: false` if ANY bucket would overspend or has expired.
 */
export function reserveQuota(
  accountId: string,
  resourceType: QuotaResourceType,
  units: number,
  meta: { requestId: string; operation: string; model?: string; apiKeyId?: string; nowMs?: number },
): { ok: true; eventId: string; bucketIds: string[] } | { ok: false; reason: string } {
  const reqUnits = Math.max(1, Math.ceil(units));
  const nowMs = meta.nowMs ?? Date.now();
  return transactEcosystem((store) => {
    const account = store.accounts.find((a) => a.id === accountId);
    if (!account) return { ok: false as const, reason: 'account-not-found' };
    const buckets = store.quotaBuckets.filter((b) => b.providerAccountId === accountId && b.resourceType === resourceType);
    if (buckets.length === 0) {
      // No configured finite bucket — allow (e.g. local self-hosted or unmeasured adapter) and record usage.
      const evId = ecoId('usg');
      store.usageEvents.unshift({
        id: evId,
        requestId: meta.requestId,
        providerId: account.providerId,
        accountId,
        resourceId: accountId,
        apiKeyId: meta.apiKeyId,
        operation: meta.operation,
        model: meta.model || account.defaultModel || 'default',
        unitsRequested: reqUnits,
        unitsConsumed: 0,
        estimatedCost: (reqUnits / 1000) * account.costPer1kUnitsUsd,
        actualCost: null,
        status: 'reserved',
        timestamp: new Date(nowMs).toISOString(),
      });
      if (store.usageEvents.length > 1000) store.usageEvents.length = 1000;
      return { ok: true as const, eventId: evId, bucketIds: [] };
    }
    for (const b of buckets) {
      maybeResetBucket(b, nowMs);
      if (b.expiresAt && nowMs >= Date.parse(b.expiresAt)) {
        return { ok: false as const, reason: `quota-expired:${b.id}` };
      }
      if (b.used + b.reserved + reqUnits > b.limit) {
        return { ok: false as const, reason: `quota-exhausted:${b.windowType}:${b.remaining}` };
      }
    }
    for (const b of buckets) {
      b.reserved += reqUnits;
      b.remaining = Math.max(0, b.limit - b.used - b.reserved);
    }
    const evId = ecoId('usg');
    const ev: UsageEvent = {
      id: evId,
      requestId: meta.requestId,
      providerId: account.providerId,
      accountId,
      resourceId: accountId,
      apiKeyId: meta.apiKeyId,
      operation: meta.operation,
      model: meta.model || account.defaultModel || 'default',
      unitsRequested: reqUnits,
      unitsConsumed: 0,
      estimatedCost: (reqUnits / 1000) * account.costPer1kUnitsUsd,
      actualCost: null,
      status: 'reserved',
      timestamp: new Date(nowMs).toISOString(),
    };
    store.usageEvents.unshift(ev);
    if (store.usageEvents.length > 1000) store.usageEvents.length = 1000;
    return { ok: true as const, eventId: evId, bucketIds: buckets.map((b) => b.id) };
  });
}

/** Reconcile actual consumed units (or release on failure) atomically. */
export function finalizeQuota(
  eventId: string,
  bucketIds: string[],
  outcome: { ok: boolean; actualUnits?: number; actualCost?: number; confidence?: QuotaBucket['confidence']; fallbackReason?: string; nowMs?: number },
): void {
  const nowMs = outcome.nowMs ?? Date.now();
  transactEcosystem((store) => {
    const ev = store.usageEvents.find((e) => e.id === eventId);
    const reserved = ev?.unitsRequested ?? 0;
    const consumed = outcome.ok ? Math.max(0, Math.ceil(outcome.actualUnits ?? reserved)) : 0;
    for (const bid of bucketIds) {
      const b = store.quotaBuckets.find((x) => x.id === bid);
      if (!b) continue;
      b.reserved = Math.max(0, b.reserved - reserved);
      if (outcome.ok) {
        b.used += consumed;
        if (b.windowType === 'rolling-window') {
          b.rollingEvents = [...(b.rollingEvents ?? []), { ts: nowMs, units: consumed }];
        }
        if (outcome.confidence) b.confidence = outcome.confidence;
      }
      b.remaining = Math.max(0, b.limit - b.used - b.reserved);
      b.lastSyncedAt = new Date(nowMs).toISOString();
    }
    if (ev) {
      ev.unitsConsumed = consumed;
      ev.actualCost = outcome.ok ? (outcome.actualCost ?? ev.estimatedCost) : 0;
      ev.status = outcome.ok ? (outcome.actualUnits !== undefined ? 'reconciled' : 'completed') : 'released';
      if (outcome.fallbackReason) ev.fallbackReason = outcome.fallbackReason;
    }
  });
}

export function seedDefaultProviderAccounts(): void {
  const s = readEcosystem();
  if (s.accounts.length > 0) return;
  const now = new Date().toISOString();
  const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  const defaults: ProviderAccount[] = [
    {
      id: 'acct-ollama-local',
      providerId: 'ollama',
      accountLabel: 'Local Ollama (Server A)',
      credentialReference: null,
      accountType: 'local',
      status: 'active',
      capabilities: ['chat', 'responses', 'models', 'coding', 'embeddings'],
      priority: 10,
      weight: 3,
      costPer1kUnitsUsd: 0,
      qualityScore: 72,
      avgLatencyMs: 320,
      isLocal: true,
      isFree: true,
      baseUrl: process.env.OLLAMA_URL || 'http://127.0.0.1:11434',
      defaultModel: 'qwen2.5-coder:7b',
      createdAt: now,
      verifiedAt: null,
    },
    {
      id: 'acct-gemini-primary',
      providerId: 'gemini',
      accountLabel: 'Google Gemini (Server Env)',
      credentialReference: 'env:GEMINI_API_KEY',
      accountType: 'free-tier',
      status: hasGemini ? 'active' : 'disabled',
      capabilities: ['chat', 'responses', 'models', 'coding', 'speech', 'search'],
      priority: 20,
      weight: 2,
      costPer1kUnitsUsd: 0,
      qualityScore: 92,
      avgLatencyMs: 900,
      isLocal: false,
      isFree: true,
      defaultModel: 'gemini-helium',
      createdAt: now,
      verifiedAt: hasGemini ? now : null,
    },
    {
      id: 'acct-openrouter-slot',
      providerId: 'openrouter',
      accountLabel: 'OpenRouter (OpenAI-Compat Slot)',
      credentialReference: 'env:OPENROUTER_API_KEY',
      accountType: 'free-tier',
      status: process.env.OPENROUTER_API_KEY?.trim() ? 'active' : 'disabled',
      capabilities: ['chat', 'models', 'coding'],
      priority: 30,
      weight: 1,
      costPer1kUnitsUsd: 0,
      qualityScore: 80,
      avgLatencyMs: 1100,
      isLocal: false,
      isFree: true,
      baseUrl: process.env.ALO_OPENAI_COMPAT_BASE || 'https://openrouter.ai/api/v1',
      createdAt: now,
      verifiedAt: null,
    },
    {
      id: 'acct-openai-slot',
      providerId: 'openai',
      accountLabel: 'OpenAI (Paid Slot)',
      credentialReference: 'env:OPENAI_API_KEY',
      accountType: 'paid',
      status: process.env.OPENAI_API_KEY?.trim() ? 'active' : 'disabled',
      capabilities: ['chat', 'responses', 'models', 'coding', 'embeddings', 'images', 'audio'],
      priority: 40,
      weight: 1,
      costPer1kUnitsUsd: 0.002,
      qualityScore: 90,
      avgLatencyMs: 850,
      isLocal: false,
      isFree: false,
      createdAt: now,
      verifiedAt: null,
    },
  ];
  transactEcosystem((store) => {
    if (store.accounts.length === 0) store.accounts = defaults;
  });
}

export function getQuotaOverview() {
  seedDefaultProviderAccounts();
  const s = readEcosystem();
  const nowMs = Date.now();
  const buckets = s.quotaBuckets.map((b) => {
    const copy = { ...b };
    maybeResetBucket(copy, nowMs);
    return copy;
  });
  const totalLimit = buckets.reduce((a, b) => a + b.limit, 0);
  const totalUsed = buckets.reduce((a, b) => a + b.used, 0);
  const totalRemaining = buckets.reduce((a, b) => a + b.remaining, 0);
  const upcomingResets = buckets
    .filter((b) => b.resetAt)
    .sort((a, b) => Date.parse(a.resetAt!) - Date.parse(b.resetAt!))
    .slice(0, 10);
  const expiringCredits = buckets.filter((b) => b.expiresAt && Date.parse(b.expiresAt) > nowMs);
  return {
    accounts: s.accounts,
    buckets,
    totals: {
      trackedBuckets: buckets.length,
      totalLimit,
      totalUsed,
      totalRemaining,
      estimatedCostUsd: Math.round(s.usageEvents.reduce((a, e) => a + (e.estimatedCost || 0), 0) * 10000) / 10000,
      actualCostUsd: Math.round(s.usageEvents.reduce((a, e) => a + (e.actualCost ?? 0), 0) * 10000) / 10000,
    },
    upcomingResets,
    expiringCredits,
    recentUsage: s.usageEvents.slice(0, 40),
  };
}
