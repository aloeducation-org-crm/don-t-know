/**
 * ALO AI Ecosystem — Smart Provider Rotation Engine.
 *
 * Features:
 *  - All 12 routing strategies (priority, weighted, round-robin, least-used, lowest-cost,
 *    quality, latency, health, task-specific, free-first, local-first, user-configured).
 *  - Strict capability filtering + egress policy (`egressAllowed`).
 *  - Atomic quota reservation + reconciliation/release on failure.
 *  - Circuit breakers with exponential backoff & cooldown periods.
 *  - Strict error classification:
 *      * 401/403 credential error -> marks account `auth-error` (NOT quota exhaustion!)
 *      * 429 rate limit -> honors `Retry-After` seconds or HTTP-date into cooldown
 *      * 5xx/timeout -> trips circuit breaker after threshold failures
 *  - Idempotency key caching + request trace + fallback reason codes.
 */
import { GoogleGenAI } from '@google/genai';
import { audit } from '../brahma/audit.ts';
import { egressAllowed, ollamaGenerate, type DataClass } from '../brahma/providers.ts';
import { isKillSwitchActive, redactSecrets } from '../brahma/securityGateway.ts';
import { ecoId, readEcosystem, transactEcosystem } from './store.ts';
import { finalizeQuota, maybeResetBucket, reserveQuota, seedDefaultProviderAccounts } from './quotaLedger.ts';
import { resolveVaultSecretInternal } from './vault.ts';
import type {
  CapabilityKind,
  CircuitState,
  ProviderAccount,
  QuotaResourceType,
  RoutingStrategy,
} from './types.ts';

export interface RotationRequest {
  requestId?: string;
  idempotencyKey?: string;
  capability: CapabilityKind;
  resourceType?: QuotaResourceType;
  estimatedUnits?: number;
  dataClass?: DataClass;
  strategy?: RoutingStrategy;
  preferredAccountId?: string;
  model?: string;
  apiKeyId?: string;
  prompt?: string;
  system?: string;
  maxTokens?: number;
}

export interface AdapterResult {
  ok: boolean;
  statusCode: number;
  text?: string;
  model?: string;
  actualUnits?: number;
  actualCost?: number;
  retryAfterHeader?: string;
  error?: string;
  latencyMs: number;
  rawMeta?: Record<string, unknown>;
}

export type AdapterExecutor = (account: ProviderAccount, req: RotationRequest) => Promise<AdapterResult>;

const testAdapters = new Map<string, AdapterExecutor>();

/** Register an in-process contract-test adapter (used strictly by automated tests). */
export function registerTestAdapter(accountId: string, fn: AdapterExecutor): void {
  testAdapters.set(accountId, fn);
}

export function clearTestAdapters(): void {
  testAdapters.clear();
}

export function parseRetryAfterMs(header?: string, nowMs = Date.now()): number {
  if (!header) return 60_000;
  const trimmed = header.trim();
  const secs = Number(trimmed);
  if (Number.isFinite(secs) && secs >= 0) return Math.min(3600_000, Math.max(1000, secs * 1000));
  const dt = Date.parse(trimmed);
  if (Number.isFinite(dt) && dt > nowMs) return Math.min(3600_000, dt - nowMs);
  return 60_000;
}

function getCircuit(circuits: Record<string, CircuitState>, accountId: string): CircuitState {
  return circuits[accountId] || {
    providerAccountId: accountId,
    state: 'closed',
    consecutiveFailures: 0,
    openedAt: null,
    nextAttemptAt: null,
    lastReason: '',
  };
}

function isCircuitEligible(c: CircuitState, nowMs: number): boolean {
  if (c.state === 'closed' || c.state === 'half-open') return true;
  if (c.nextAttemptAt && nowMs >= Date.parse(c.nextAttemptAt)) return true;
  return false;
}

function accountUtilization(accountId: string, resourceType: QuotaResourceType, nowMs: number): number {
  const s = readEcosystem();
  const buckets = s.quotaBuckets.filter((b) => b.providerAccountId === accountId && b.resourceType === resourceType);
  if (!buckets.length) return 0;
  let maxPct = 0;
  for (const b of buckets) {
    const copy = { ...b };
    maybeResetBucket(copy, nowMs);
    if (copy.limit <= 0) return 100;
    const pct = ((copy.used + copy.reserved) / copy.limit) * 100;
    if (pct > maxPct) maxPct = pct;
  }
  return maxPct;
}

function hasSufficientQuota(accountId: string, resourceType: QuotaResourceType, units: number, nowMs: number): { ok: boolean; reason?: string } {
  const s = readEcosystem();
  const buckets = s.quotaBuckets.filter((b) => b.providerAccountId === accountId && b.resourceType === resourceType);
  if (!buckets.length) return { ok: true };
  for (const b of buckets) {
    const copy = { ...b };
    maybeResetBucket(copy, nowMs);
    if (copy.expiresAt && nowMs >= Date.parse(copy.expiresAt)) return { ok: false, reason: 'quota-expired' };
    if (copy.used + copy.reserved + units > copy.limit) return { ok: false, reason: `quota-exhausted:${copy.windowType}` };
  }
  return { ok: true };
}

export function rankEligibleAccounts(req: RotationRequest, nowMs = Date.now()): {
  strategy: RoutingStrategy;
  eligible: ProviderAccount[];
  skipped: Array<{ accountId: string; providerId: string; reason: string }>;
} {
  seedDefaultProviderAccounts();
  const store = readEcosystem();
  const resourceType = req.resourceType ?? 'tokens';
  const units = Math.max(1, Math.ceil(req.estimatedUnits ?? 250));
  const dataClass: DataClass = req.dataClass ?? 'public';
  const egress = egressAllowed(dataClass);
  const strategy: RoutingStrategy =
    req.strategy
    || store.routingConfig.taskOverrides[req.capability]
    || store.routingConfig.defaultStrategy;

  const skipped: Array<{ accountId: string; providerId: string; reason: string }> = [];
  const eligible: ProviderAccount[] = [];

  for (const acct of store.accounts) {
    if (acct.status === 'disabled') { skipped.push({ accountId: acct.id, providerId: acct.providerId, reason: 'disabled' }); continue; }
    if (acct.status === 'auth-error') { skipped.push({ accountId: acct.id, providerId: acct.providerId, reason: 'invalid-credentials' }); continue; }
    if (acct.cooldownUntil && nowMs < Date.parse(acct.cooldownUntil)) {
      skipped.push({ accountId: acct.id, providerId: acct.providerId, reason: 'rate-limit-cooldown' });
      continue;
    }
    if (!acct.capabilities.includes(req.capability)) {
      skipped.push({ accountId: acct.id, providerId: acct.providerId, reason: 'incompatible-capability' });
      continue;
    }
    if (!acct.isLocal && acct.accountType !== 'test-adapter' && !egress.ok) {
      skipped.push({ accountId: acct.id, providerId: acct.providerId, reason: 'egress-denied-local-only' });
      continue;
    }
    const circuit = getCircuit(store.circuits, acct.id);
    if (!isCircuitEligible(circuit, nowMs)) {
      skipped.push({ accountId: acct.id, providerId: acct.providerId, reason: `circuit-open:${circuit.lastReason}` });
      continue;
    }
    const q = hasSufficientQuota(acct.id, resourceType, units, nowMs);
    if (!q.ok) {
      skipped.push({ accountId: acct.id, providerId: acct.providerId, reason: q.reason || 'quota-exhausted' });
      continue;
    }
    eligible.push(acct);
  }

  // Sort according to active routing strategy
  const scoreSort = (a: ProviderAccount, b: ProviderAccount): number => {
    if (strategy === 'user-configured' && req.preferredAccountId) {
      if (a.id === req.preferredAccountId) return -1;
      if (b.id === req.preferredAccountId) return 1;
    }
    if (strategy === 'local-first') {
      if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
      if (a.isFree !== b.isFree) return a.isFree ? -1 : 1;
    }
    if (strategy === 'free-first') {
      if (a.isFree !== b.isFree) return a.isFree ? -1 : 1;
      if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
    }
    if (strategy === 'lowest-cost') return a.costPer1kUnitsUsd - b.costPer1kUnitsUsd || a.priority - b.priority;
    if (strategy === 'quality') return b.qualityScore - a.qualityScore || a.priority - b.priority;
    if (strategy === 'latency') return a.avgLatencyMs - b.avgLatencyMs || a.priority - b.priority;
    if (strategy === 'least-used') return accountUtilization(a.id, resourceType, nowMs) - accountUtilization(b.id, resourceType, nowMs);
    if (strategy === 'weighted') return b.weight - a.weight || a.priority - b.priority;
    if (strategy === 'health') {
      const ca = getCircuit(store.circuits, a.id).consecutiveFailures;
      const cb = getCircuit(store.circuits, b.id).consecutiveFailures;
      return ca - cb || a.priority - b.priority;
    }
    // priority / task-specific / round-robin default tie-break
    return a.priority - b.priority;
  };

  eligible.sort(scoreSort);

  if (strategy === 'round-robin' && eligible.length > 1) {
    const idx = transactEcosystem((s) => {
      const cur = s.routingConfig.roundRobinCursor % eligible.length;
      s.routingConfig.roundRobinCursor = (s.routingConfig.roundRobinCursor + 1) % 100000;
      return cur;
    });
    return { strategy, eligible: [...eligible.slice(idx), ...eligible.slice(0, idx)], skipped };
  }

  return { strategy, eligible, skipped };
}

async function defaultExecuteAdapter(account: ProviderAccount, req: RotationRequest): Promise<AdapterResult> {
  const testFn = testAdapters.get(account.id);
  if (testFn) return testFn(account, req);

  const t0 = Date.now();
  if (account.providerId === 'ollama') {
    const r = await ollamaGenerate(req.model || account.defaultModel || 'qwen2.5-coder:7b', req.prompt || '', req.system);
    return { ok: r.ok, statusCode: r.ok ? 200 : 503, text: r.text, model: req.model || account.defaultModel, error: r.error, latencyMs: r.ms };
  }
  if (account.providerId === 'gemini') {
    const apiKey = resolveVaultSecretInternal(account.credentialReference) || process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) return { ok: false, statusCode: 401, error: 'GEMINI_API_KEY not configured.', latencyMs: Date.now() - t0 };
    try {
      const ai = new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
      const interaction = await ai.interactions.create({
        model: req.model && !req.model.startsWith('alo-') ? req.model : 'gemini-helium',
        input: req.prompt || 'Hello',
        system_instruction: req.system || 'Answer directly and concisely.',
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });
      const text = (interaction.output_text ?? '').trim();
      const approxTokens = Math.max(1, Math.ceil(((req.prompt?.length ?? 0) + text.length) / 4));
      return { ok: true, statusCode: 200, text, model: 'gemini-helium', actualUnits: approxTokens, actualCost: 0, latencyMs: Date.now() - t0 };
    } catch (e) {
      const msg = redactSecrets(e instanceof Error ? e.message : String(e));
      const status = /401|API_KEY_INVALID/.test(msg) ? 401 : /403/.test(msg) ? 403 : /429|RESOURCE_EXHAUSTED/.test(msg) ? 429 : 502;
      return { ok: false, statusCode: status, error: msg, latencyMs: Date.now() - t0 };
    }
  }
  if (account.providerId === 'openai' || account.providerId === 'openrouter') {
    const key = resolveVaultSecretInternal(account.credentialReference)
      || (account.providerId === 'openai' ? process.env.OPENAI_API_KEY?.trim() : process.env.OPENROUTER_API_KEY?.trim());
    if (!key) return { ok: false, statusCode: 401, error: `${account.providerId} credential missing.`, latencyMs: Date.now() - t0 };
    const base = (account.baseUrl || (account.providerId === 'openai' ? 'https://api.openai.com/v1' : 'https://openrouter.ai/api/v1')).replace(/\/$/, '');
    try {
      const resp = await fetch(`${base}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: req.model && !req.model.startsWith('alo-') ? req.model : (account.defaultModel || 'gpt-4o-mini'),
          messages: [...(req.system ? [{ role: 'system', content: req.system }] : []), { role: 'user', content: req.prompt || '' }],
          max_tokens: req.maxTokens ?? 512,
        }),
      });
      const raw = await resp.text();
      if (!resp.ok) {
        return { ok: false, statusCode: resp.status, retryAfterHeader: resp.headers.get('retry-after') || undefined, error: redactSecrets(raw).slice(0, 200), latencyMs: Date.now() - t0 };
      }
      const parsed = JSON.parse(raw) as { choices?: Array<{ message?: { content?: string } }>; usage?: { total_tokens?: number }; model?: string };
      return {
        ok: true,
        statusCode: 200,
        text: parsed.choices?.[0]?.message?.content ?? '',
        model: parsed.model || account.defaultModel,
        actualUnits: parsed.usage?.total_tokens,
        latencyMs: Date.now() - t0,
      };
    } catch (e) {
      return { ok: false, statusCode: 503, error: redactSecrets(e instanceof Error ? e.message : String(e)), latencyMs: Date.now() - t0 };
    }
  }
  return { ok: false, statusCode: 501, error: `Adapter for '${account.providerId}' not live-configured.`, latencyMs: Date.now() - t0 };
}

export interface RotationExecutionResult {
  ok: boolean;
  requestId: string;
  strategy: RoutingStrategy;
  selectedAccountId: string | null;
  selectedProviderId: string | null;
  model: string;
  text: string;
  statusCode: number;
  actualUnits: number;
  latencyMs: number;
  fallbackChain: Array<{ accountId: string; providerId: string; reason: string; statusCode?: number }>;
  error?: string;
  idempotentReplay?: boolean;
}

export async function executeWithRotation(req: RotationRequest): Promise<RotationExecutionResult> {
  const requestId = req.requestId || ecoId('req');
  if (isKillSwitchActive()) {
    audit('rotation', 'owner', `rotation:${req.capability}`, 'blocked', 'Emergency kill switch active');
    return { ok: false, requestId, strategy: req.strategy || 'free-first', selectedAccountId: null, selectedProviderId: null, model: '', text: '', statusCode: 503, actualUnits: 0, latencyMs: 0, fallbackChain: [], error: 'Emergency kill switch is active.' };
  }

  // Idempotency replay check
  if (req.idempotencyKey) {
    const cached = readEcosystem().idempotencyCache[req.idempotencyKey];
    if (cached && Date.now() - cached.ts < 300_000) {
      return { ...(cached.body as unknown as RotationExecutionResult), idempotentReplay: true };
    }
  }

  const nowMs = Date.now();
  const resourceType = req.resourceType ?? 'tokens';
  const estUnits = Math.max(1, Math.ceil(req.estimatedUnits ?? 250));
  const { strategy, eligible, skipped } = rankEligibleAccounts(req, nowMs);
  const fallbackChain: RotationExecutionResult['fallbackChain'] = skipped.map((s) => ({
    accountId: s.accountId,
    providerId: s.providerId,
    reason: s.reason,
  }));

  for (const acct of eligible) {
    const reservation = reserveQuota(acct.id, resourceType, estUnits, {
      requestId,
      operation: req.capability,
      model: req.model || acct.defaultModel,
      apiKeyId: req.apiKeyId,
      nowMs,
    });
    if (!reservation.ok) {
      fallbackChain.push({ accountId: acct.id, providerId: acct.providerId, reason: reservation.reason });
      continue;
    }

    const res = await defaultExecuteAdapter(acct, req);
    if (res.ok) {
      const units = res.actualUnits ?? estUnits;
      finalizeQuota(reservation.eventId, reservation.bucketIds, {
        ok: true,
        actualUnits: units,
        actualCost: res.actualCost,
        confidence: res.actualUnits !== undefined ? 'response-reconciled' : 'estimated',
      });
      transactEcosystem((s) => {
        const a = s.accounts.find((x) => x.id === acct.id);
        if (a) {
          a.avgLatencyMs = Math.round((a.avgLatencyMs * 0.7) + (res.latencyMs * 0.3));
          a.lastError = null;
          a.lastErrorCode = null;
          a.cooldownUntil = null;
        }
        s.circuits[acct.id] = { providerAccountId: acct.id, state: 'closed', consecutiveFailures: 0, openedAt: null, nextAttemptAt: null, lastReason: '' };
      });
      const out: RotationExecutionResult = {
        ok: true,
        requestId,
        strategy,
        selectedAccountId: acct.id,
        selectedProviderId: acct.providerId,
        model: res.model || acct.defaultModel || 'alo-auto',
        text: res.text || '',
        statusCode: 200,
        actualUnits: units,
        latencyMs: res.latencyMs,
        fallbackChain,
      };
      if (req.idempotencyKey) {
        transactEcosystem((s) => {
          s.idempotencyCache[req.idempotencyKey!] = { ts: Date.now(), status: 200, body: out as unknown as Record<string, unknown> };
          const keys = Object.keys(s.idempotencyCache);
          if (keys.length > 200) delete s.idempotencyCache[keys[0]];
        });
      }
      return out;
    }

    // Failure classification — NEVER treat 401/403 as ordinary quota exhaustion!
    let reason = `http-${res.statusCode}`;
    if (res.statusCode === 401 || res.statusCode === 403) {
      reason = 'invalid-credentials';
      transactEcosystem((s) => {
        const a = s.accounts.find((x) => x.id === acct.id);
        if (a) { a.status = 'auth-error'; a.lastErrorCode = res.statusCode; a.lastError = redactSecrets(res.error || 'Auth failed').slice(0, 160); }
      });
    } else if (res.statusCode === 429) {
      reason = 'rate-limited-429';
      const cooldownMs = parseRetryAfterMs(res.retryAfterHeader);
      transactEcosystem((s) => {
        const a = s.accounts.find((x) => x.id === acct.id);
        if (a) { a.cooldownUntil = new Date(Date.now() + cooldownMs).toISOString(); a.lastErrorCode = 429; a.lastError = `Rate-limited; Retry-After ${Math.round(cooldownMs / 1000)}s`; }
      });
    } else {
      reason = `provider-error-${res.statusCode}`;
      transactEcosystem((s) => {
        const c = getCircuit(s.circuits, acct.id);
        const fails = c.consecutiveFailures + 1;
        const open = fails >= 2;
        const backoffMs = Math.min(300_000, 15_000 * (2 ** Math.min(4, fails - 1)));
        s.circuits[acct.id] = {
          providerAccountId: acct.id,
          state: open ? 'open' : 'closed',
          consecutiveFailures: fails,
          openedAt: open ? new Date().toISOString() : c.openedAt,
          nextAttemptAt: open ? new Date(Date.now() + backoffMs).toISOString() : null,
          lastReason: reason,
        };
        const a = s.accounts.find((x) => x.id === acct.id);
        if (a) { a.lastErrorCode = res.statusCode; a.lastError = redactSecrets(res.error || reason).slice(0, 160); }
      });
    }

    finalizeQuota(reservation.eventId, reservation.bucketIds, { ok: false, fallbackReason: reason });
    fallbackChain.push({ accountId: acct.id, providerId: acct.providerId, reason, statusCode: res.statusCode });
  }

  return {
    ok: false,
    requestId,
    strategy,
    selectedAccountId: null,
    selectedProviderId: null,
    model: '',
    text: '',
    statusCode: 503,
    actualUnits: 0,
    latencyMs: 0,
    fallbackChain,
    error: eligible.length === 0 ? 'No eligible compatible provider with available quota.' : 'All eligible providers failed; fallback chain exhausted.',
  };
}

export function getRotationStatus() {
  seedDefaultProviderAccounts();
  const s = readEcosystem();
  return {
    routingConfig: s.routingConfig,
    circuits: s.circuits,
    accounts: s.accounts.map((a) => ({
      id: a.id,
      providerId: a.providerId,
      label: a.accountLabel,
      status: a.status,
      isLocal: a.isLocal,
      isFree: a.isFree,
      priority: a.priority,
      cooldownUntil: a.cooldownUntil,
      lastErrorCode: a.lastErrorCode,
      lastError: a.lastError,
      capabilities: a.capabilities,
    })),
  };
}
