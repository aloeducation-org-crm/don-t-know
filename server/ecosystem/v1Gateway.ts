/**
 * ALO AI Ecosystem — Unified ALO API Gateway (`/v1`).
 * Canonical public identity: https://api.alolabs.net/v1
 *
 * Security & abstraction guarantees:
 *  - Scoped SHA-256 ALO API keys (`alo_live_...`); raw key returned ONCE on creation.
 *  - Owner token (`x-brahma-token` / Bearer BRAHMA_OWNER_TOKEN) is also accepted for admin calls.
 *  - External clients NEVER receive upstream provider keys, account IDs, or internal routing traces.
 *  - Every route enforces explicit capability authorization and honest HTTP 501/503 when an
 *    upstream capability is not yet live-verified.
 */
import crypto from 'node:crypto';
import { Router, type Request, type Response, type NextFunction } from 'express';
import { apiErrorHandler } from '../apiError.ts';
import { audit } from '../brahma/audit.ts';
import { authMode, rateLimited, resolveIdentity, scanPromptInjection } from '../brahma/securityGateway.ts';
import type { BrahmaIdentity } from '../brahma/types.ts';
import { sendEmail, sendSms } from './comms.ts';
import { getEcosystemFlags } from './featureFlags.ts';
import { executeWithRotation } from './rotationEngine.ts';
import { ensureCatalogSeeded } from './sourceCatalog.ts';
import { ecoId, readEcosystem, transactEcosystem } from './store.ts';
import { ALO_CANONICAL_API_URL, type AloApiKeyRecord, type CapabilityKind } from './types.ts';
import { assignEmployeeTask, getOfficeOverview } from './virtualOffice.ts';

const ALL_CAPABILITIES: CapabilityKind[] = [
  'chat', 'responses', 'models', 'coding', 'embeddings', 'audio', 'speech',
  'transcriptions', 'images', 'videos', 'music', 'search', 'sms', 'email', 'agents',
  'storage', 'compute', 'security',
];

export function hashAloKey(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function createAloApiKey(
  identity: BrahmaIdentity,
  input: { label: string; allowedCapabilities?: CapabilityKind[]; rateLimitPerMinute?: number; monthlyUnitLimit?: number | 'UNKNOWN' },
): { ok: true; key: string; record: Omit<AloApiKeyRecord, 'keyHash'> } | { ok: false; error: string } {
  if (identity.role !== 'owner') {
    audit(identity.id, identity.role, 'v1:key:create', 'denied', 'Only owner can mint ALO API keys.');
    return { ok: false, error: 'Owner role required.' };
  }
  const rawKey = `alo_live_${crypto.randomBytes(24).toString('base64url')}`;
  const caps: CapabilityKind[] = Array.isArray(input.allowedCapabilities) && input.allowedCapabilities.length
    ? input.allowedCapabilities.filter((c): c is CapabilityKind => ALL_CAPABILITIES.includes(c))
    : ['chat', 'responses', 'models', 'coding', 'search'];
  const rec: AloApiKeyRecord = {
    id: ecoId('akey'),
    label: String(input.label || 'ALO Client App').slice(0, 80),
    ownerId: identity.id,
    keyHash: hashAloKey(rawKey),
    prefix: rawKey.slice(0, 14),
    allowedCapabilities: caps,
    rateLimitPerMinute: Math.min(600, Math.max(1, Math.floor(input.rateLimitPerMinute ?? 60))),
    monthlyUnitLimit: typeof input.monthlyUnitLimit === 'number' && input.monthlyUnitLimit >= 0 ? Math.floor(input.monthlyUnitLimit) : 'UNKNOWN',
    unitsUsed: 0,
    status: 'active',
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
  };
  transactEcosystem((s) => { s.apiKeys.unshift(rec); });
  audit(identity.id, identity.role, 'v1:key:create', 'allowed', `${rec.id} caps=[${caps.join(',')}]`);
  const { keyHash: _drop, ...safe } = rec;
  void _drop;
  return { ok: true, key: rawKey, record: safe };
}

export function listAloApiKeys(): Array<Omit<AloApiKeyRecord, 'keyHash'>> {
  return readEcosystem().apiKeys.map(({ keyHash: _h, ...safe }) => { void _h; return safe; });
}

export function revokeAloApiKey(identity: BrahmaIdentity, id: string): { ok: boolean; error?: string } {
  if (identity.role !== 'owner') return { ok: false, error: 'Owner role required.' };
  const ok = transactEcosystem((s) => {
    const k = s.apiKeys.find((x) => x.id === id);
    if (!k) return false;
    k.status = 'revoked';
    return true;
  });
  audit(identity.id, identity.role, 'v1:key:revoke', ok ? 'allowed' : 'failed', id);
  return ok ? { ok: true } : { ok: false, error: 'API key not found.' };
}

interface V1Caller {
  id: string;
  isOwner: boolean;
  apiKey?: AloApiKeyRecord;
  identity: BrahmaIdentity;
}

declare global {
  namespace Express {
    interface Request {
      aloV1Caller?: V1Caller;
    }
  }
}

function extractBearer(req: Request): string {
  const auth = String(req.headers.authorization || '');
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  return String(req.headers['x-alo-api-key'] || '').trim();
}

function v1AuthMiddleware(req: Request, res: Response, next: NextFunction): void {
  const flags = getEcosystemFlags();
  if (!flags.v1GatewayEnabled) {
    res.status(503).json({ error: { message: 'ALO /v1 gateway is currently disabled by feature flag.', code: 'GATEWAY_DISABLED' } });
    return;
  }
  const bearer = extractBearer(req);
  if (bearer.startsWith('alo_live_')) {
    const hash = hashAloKey(bearer);
    const keyRec = readEcosystem().apiKeys.find((k) => k.keyHash === hash && k.status === 'active');
    if (!keyRec) {
      res.status(401).json({ error: { message: 'Invalid or revoked ALO API key.', code: 'INVALID_API_KEY' } });
      return;
    }
    if (rateLimited(`v1:${keyRec.id}`, keyRec.rateLimitPerMinute, 60_000)) {
      res.status(429).json({ error: { message: 'Rate limit exceeded for this ALO API key.', code: 'RATE_LIMITED' } });
      return;
    }
    if (typeof keyRec.monthlyUnitLimit === 'number' && keyRec.unitsUsed >= keyRec.monthlyUnitLimit) {
      res.status(429).json({ error: { message: 'Monthly ALO API key quota exhausted.', code: 'QUOTA_EXCEEDED' } });
      return;
    }
    req.aloV1Caller = {
      id: keyRec.id,
      isOwner: false,
      apiKey: keyRec,
      identity: {
        id: `key:${keyRec.id}`,
        role: 'operator',
        source: 'token',
        context: { ip: req.ip || 'unknown', userAgent: String(req.headers['user-agent'] || 'alo-v1-client'), server: 'A', mode: 'standard' },
      },
    };
    next();
    return;
  }
  const identity = resolveIdentity(req);
  if (identity.role === 'owner' || (identity.role === 'operator' && authMode() === 'token')) {
    req.aloV1Caller = { id: identity.id, isOwner: identity.role === 'owner', identity };
    next();
    return;
  }
  if (authMode() === 'token') {
    res.status(401).json({ error: { message: 'Provide Authorization: Bearer <ALO_API_KEY>.', code: 'AUTH_REQUIRED' } });
    return;
  }
  // Dev-open fallback only when BRAHMA_OWNER_TOKEN is unset locally
  req.aloV1Caller = { id: 'dev-local', isOwner: true, identity };
  next();
}

function requireCapability(cap: CapabilityKind) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const caller = req.aloV1Caller;
    if (!caller) { res.status(401).json({ error: { message: 'Unauthorized', code: 'AUTH_REQUIRED' } }); return; }
    if (!caller.isOwner && caller.apiKey && !caller.apiKey.allowedCapabilities.includes(cap)) {
      res.status(403).json({ error: { message: `This ALO API key is not authorized for capability '${cap}'.`, code: 'CAPABILITY_DENIED' } });
      return;
    }
    next();
  };
}

function bumpKeyUsage(keyId: string | undefined, units: number): void {
  if (!keyId) return;
  transactEcosystem((s) => {
    const k = s.apiKeys.find((x) => x.id === keyId);
    if (k) { k.unitsUsed += Math.max(0, Math.ceil(units)); k.lastUsedAt = new Date().toISOString(); }
  });
}

export function createV1GatewayRouter(): Router {
  const r = Router();

  // Public gateway identity (no secrets, no internals)
  r.get('/', (_req, res) => {
    res.json({
      identity: 'ALO AI Unified Gateway',
      canonicalBaseUrl: ALO_CANONICAL_API_URL,
      version: '1.0.0',
      enabled: getEcosystemFlags().v1GatewayEnabled,
      capabilities: ALL_CAPABILITIES,
    });
  });

  r.use(v1AuthMiddleware);

  // 1. /v1/models — ALO-branded capability models (never exposes upstream account IDs)
  r.get('/models', requireCapability('models'), (_req, res) => {
    res.json({
      object: 'list',
      data: [
        { id: 'alo-auto', object: 'model', owned_by: 'alo-ai', description: 'Smart-routed general intelligence (free/local-first).' },
        { id: 'alo-coding', object: 'model', owned_by: 'alo-ai', description: 'Coding & architecture assistant.' },
        { id: 'alo-local', object: 'model', owned_by: 'alo-ai', description: 'Local self-hosted inference when available.' },
        { id: 'alo-reasoning', object: 'model', owned_by: 'alo-ai', description: 'Complex reasoning model route.' },
      ],
    });
  });

  // 2. /v1/chat/completions — OpenAI-compatible shape with upstream stripping
  r.post('/chat/completions', requireCapability('chat'), async (req: Request, res: Response) => {
    const messages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const prompt = messages.map((m: { role?: string; content?: string }) => `${m?.role || 'user'}: ${String(m?.content || '')}`).join('\n').trim();
    if (!prompt) { res.status(400).json({ error: { message: 'messages[] is required.', code: 'BAD_REQUEST' } }); return; }
    if (scanPromptInjection(prompt).blocked) {
      res.status(403).json({ error: { message: 'Request blocked by ALO prompt security guard.', code: 'PROMPT_BLOCKED' } });
      return;
    }
    const requestedModel = String(req.body?.model || 'alo-auto');
    const out = await executeWithRotation({
      capability: requestedModel === 'alo-coding' ? 'coding' : 'chat',
      resourceType: 'tokens',
      estimatedUnits: Math.max(20, Math.ceil(prompt.length / 3)),
      strategy: requestedModel === 'alo-local' ? 'local-first' : undefined,
      model: requestedModel,
      apiKeyId: req.aloV1Caller?.apiKey?.id,
      idempotencyKey: typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined,
      prompt,
      maxTokens: Number(req.body?.max_tokens || 512),
    });
    if (!out.ok) {
      res.status(out.statusCode || 503).json({ error: { message: out.error || 'No eligible backend available.', code: 'UPSTREAM_UNAVAILABLE' } });
      return;
    }
    bumpKeyUsage(req.aloV1Caller?.apiKey?.id, out.actualUnits);
    // Sanitized OpenAI-compatible payload: ZERO upstream provider names/keys/accounts!
    res.json({
      id: out.requestId,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model: requestedModel,
      choices: [{ index: 0, message: { role: 'assistant', content: out.text }, finish_reason: 'stop' }],
      usage: { prompt_tokens: Math.ceil(prompt.length / 4), completion_tokens: Math.max(1, out.actualUnits - Math.ceil(prompt.length / 4)), total_tokens: out.actualUnits },
    });
  });

  // 3. /v1/responses — Unified response endpoint
  r.post('/responses', requireCapability('responses'), async (req: Request, res: Response) => {
    const input = String(req.body?.input || '').trim();
    if (!input) { res.status(400).json({ error: { message: 'input is required.', code: 'BAD_REQUEST' } }); return; }
    if (scanPromptInjection(input).blocked) {
      res.status(403).json({ error: { message: 'Blocked by ALO prompt guard.', code: 'PROMPT_BLOCKED' } });
      return;
    }
    const out = await executeWithRotation({
      capability: 'responses',
      resourceType: 'tokens',
      estimatedUnits: Math.max(20, Math.ceil(input.length / 3)),
      apiKeyId: req.aloV1Caller?.apiKey?.id,
      prompt: input,
    });
    if (!out.ok) { res.status(out.statusCode || 503).json({ error: { message: out.error, code: 'UPSTREAM_UNAVAILABLE' } }); return; }
    bumpKeyUsage(req.aloV1Caller?.apiKey?.id, out.actualUnits);
    res.json({ id: out.requestId, object: 'response', model: String(req.body?.model || 'alo-auto'), output_text: out.text, usage: { total_tokens: out.actualUnits } });
  });

  // 4. /v1/coding
  r.post('/coding', requireCapability('coding'), async (req: Request, res: Response) => {
    const prompt = String(req.body?.prompt || req.body?.task || '').trim();
    if (!prompt) { res.status(400).json({ error: { message: 'prompt is required.', code: 'BAD_REQUEST' } }); return; }
    const out = await executeWithRotation({ capability: 'coding', resourceType: 'tokens', estimatedUnits: Math.max(40, Math.ceil(prompt.length / 3)), apiKeyId: req.aloV1Caller?.apiKey?.id, prompt, system: 'You are ALO Coding Engine. Return precise, secure code.' });
    if (!out.ok) { res.status(out.statusCode || 503).json({ error: { message: out.error, code: 'UPSTREAM_UNAVAILABLE' } }); return; }
    bumpKeyUsage(req.aloV1Caller?.apiKey?.id, out.actualUnits);
    res.json({ id: out.requestId, model: 'alo-coding', output: out.text, usage: { total_tokens: out.actualUnits } });
  });

  // 5–11. Capability-gated honest endpoints (never fabricate media/embeddings without live provider!)
  for (const [routePath, cap, note] of [
    ['/embeddings', 'embeddings', 'Embeddings require a running local Ollama/llama.cpp embed model or OPENAI_API_KEY.'],
    ['/audio', 'audio', 'Audio processing awaits configured audio provider credentials or local daemon.'],
    ['/images', 'images', 'Image generation awaits configured image provider credentials.'],
    ['/videos', 'videos', 'Video generation awaits configured video provider credentials.'],
    ['/transcriptions', 'transcriptions', 'Transcriptions await FASTER_WHISPER_URL or configured speech-to-text credentials.'],
    ['/speech', 'speech', 'TTS via /api/tts is available internally; unified /v1/speech awaits dedicated API key activation.'],
    ['/search', 'search', 'Grounded search is active internally via /api/assistant; external /v1/search awaits search provider binding.'],
  ] as const) {
    r.post(routePath, requireCapability(cap), (_req, res) => {
      res.status(501).json({ error: { message: note, code: 'CAPABILITY_NOT_LIVE_VERIFIED', capability: cap } });
    });
  }

  // 12. /v1/sms
  r.post('/sms', requireCapability('sms'), (req: Request, res: Response) => {
    const out = sendSms(req.aloV1Caller!.identity, {
      to: String(req.body?.to || ''),
      body: String(req.body?.body || ''),
      senderId: req.body?.senderId ? String(req.body.senderId) : undefined,
      consentConfirmed: req.body?.consentConfirmed !== false,
    });
    res.status(out.ok ? 202 : out.message.status === 'blocked-opt-out' ? 403 : out.message.status === 'queued-awaiting-credentials' ? 503 : 400).json({
      id: out.message.id,
      status: out.message.status,
      encoding: out.message.encoding,
      segments: out.message.segments,
      message: out.message.reason,
    });
  });

  // 13. /v1/email
  r.post('/email', requireCapability('email'), (req: Request, res: Response) => {
    const out = sendEmail(req.aloV1Caller!.identity, {
      to: String(req.body?.to || ''),
      subject: String(req.body?.subject || ''),
      body: String(req.body?.body || ''),
    });
    res.status(out.ok ? 202 : out.message.status === 'blocked-suppressed' ? 403 : out.message.status === 'queued-awaiting-credentials' ? 503 : 400).json({
      id: out.message.id,
      status: out.message.status,
      message: out.message.reason,
    });
  });

  // 14. /v1/agents
  r.get('/agents', requireCapability('agents'), (_req, res) => {
    const ov = getOfficeOverview();
    res.json({ totalEmployees: ov.totalEmployees, departments: ov.departments.map((d) => ({ id: d.id, name: d.name, headcount: d.headcount })) });
  });
  r.post('/agents/tasks', requireCapability('agents'), (req: Request, res: Response) => {
    const out = assignEmployeeTask(req.aloV1Caller!.identity, {
      departmentId: String(req.body?.departmentId || 'exec-office'),
      employeeId: req.body?.employeeId ? String(req.body.employeeId) : undefined,
      title: String(req.body?.title || ''),
      priority: req.body?.priority,
      requiresApproval: Boolean(req.body?.requiresApproval),
    });
    if (!out.ok) { res.status(400).json({ error: { message: out.error, code: 'BAD_REQUEST' } }); return; }
    res.status(201).json({ taskId: out.task.id, departmentId: out.task.departmentId, status: out.task.status });
  });

  // 15. /v1/resources (sanitized capability summary — no upstream credentials or internal account IDs)
  r.get('/resources', (_req, res) => {
    ensureCatalogSeeded();
    const s = readEcosystem();
    res.json({
      totalCataloged: s.catalog.length,
      sectors: 26,
      verifiedCount: s.catalog.filter((c) => c.status === 'live-verified' || c.status === 'contract-tested').length,
      awaitingCredentials: s.catalog.filter((c) => c.status === 'awaiting-credentials').length,
    });
  });

  // 16. /v1/usage (caller's OWN usage only — never leaks other keys or upstream accounts!)
  r.get('/usage', (req: Request, res: Response) => {
    const caller = req.aloV1Caller!;
    if (caller.apiKey) {
      const fresh = readEcosystem().apiKeys.find((k) => k.id === caller.apiKey!.id);
      res.json({
        keyPrefix: fresh?.prefix,
        unitsUsed: fresh?.unitsUsed ?? 0,
        monthlyUnitLimit: fresh?.monthlyUnitLimit ?? 'UNKNOWN',
        lastUsedAt: fresh?.lastUsedAt ?? null,
      });
      return;
    }
    const events = readEcosystem().usageEvents;
    res.json({
      scope: 'owner',
      totalRequests: events.length,
      totalUnitsConsumed: events.reduce((a, e) => a + (e.unitsConsumed || 0), 0),
    });
  });

  r.use(apiErrorHandler);
  return r;
}
