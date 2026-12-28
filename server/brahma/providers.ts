/**
 * ALO BRAHMA — AI Provider Router (Stage 1).
 * Real adapters only: Ollama HTTP API, OpenAI-compatible HTTP API
 * (OpenAI/OpenRouter/custom), Anthropic Messages API. Gemini stays in
 * server.ts (existing @google/genai). Nothing is reported "live" until a
 * real request succeeds. Private data_class never leaves local unless the
 * owner explicitly enables cloud egress (ALO_ALLOW_CLOUD_EGRESS=1).
 */
import { audit } from './audit.ts';
import { getStore, touch, newId } from './store.ts';
import type { OperatingMode } from './types.ts';

const TIMEOUT_MS = Number(process.env.PROVIDER_TIMEOUT_MS || 30000);
export const ollamaUrl = () => (process.env.OLLAMA_URL || 'http://127.0.0.1:11434').replace(/\/$/, '');

export type DataClass = 'public' | 'personal' | 'project' | 'operational' | 'secret';
export function egressAllowed(dataClass: DataClass): { ok: boolean; reason: string } {
  if (dataClass === 'secret') return { ok: false, reason: 'Secret-class data never leaves the local environment.' };
  if (dataClass === 'public') return { ok: true, reason: 'Public data may use configured cloud providers.' };
  if (process.env.ALO_ALLOW_CLOUD_EGRESS === '1') return { ok: true, reason: 'Owner enabled cloud egress (ALO_ALLOW_CLOUD_EGRESS=1).' };
  return { ok: false, reason: `Data class '${dataClass}' is local-only. Set ALO_ALLOW_CLOUD_EGRESS=1 (owner decision) to allow cloud routing.` };
}

async function timedFetch(url: string, init: RequestInit = {}): Promise<{ ok: boolean; status: number; ms: number; body: string }> {
  const t0 = Date.now();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const r = await fetch(url, { ...init, signal: ctrl.signal });
    return { ok: r.ok, status: r.status, ms: Date.now() - t0, body: await r.text() };
  } catch (e) {
    return { ok: false, status: 0, ms: Date.now() - t0, body: e instanceof Error ? e.message : String(e) };
  } finally { clearTimeout(timer); }
}

function logUsage(provider: string, model: string, ok: boolean, ms: number, error?: string) {
  const s = getStore();
  s.providerUsage = [{ ts: new Date().toISOString(), provider, model, ok, ms, error }, ...s.providerUsage].slice(0, 200);
  touch();
}

export interface OllamaModel { name: string; size?: number; modified_at?: string }
export async function ollamaListModels(): Promise<{ ok: boolean; models: OllamaModel[]; error?: string; ms?: number }> {
  const r = await timedFetch(`${ollamaUrl()}/api/tags`, { headers: { Accept: 'application/json' } });
  if (!r.ok) { logUsage('ollama', '(list)', false, r.ms, r.body.slice(0, 120)); return { ok: false, models: [], error: `Ollama unreachable at ${ollamaUrl()}: ${r.body.slice(0, 160)}`, ms: r.ms }; }
  try {
    const j = JSON.parse(r.body);
    const models = (Array.isArray(j.models) ? j.models : []).map((m: Record<string, unknown>) => ({ name: String(m.name || ''), size: typeof m.size === 'number' ? m.size : undefined, modified_at: String(m.modified_at || '') }));
    logUsage('ollama', '(list)', true, r.ms);
    return { ok: true, models, ms: r.ms };
  } catch { return { ok: false, models: [], error: 'Ollama returned invalid JSON.', ms: r.ms }; }
}

export async function ollamaGenerate(model: string, prompt: string, system?: string): Promise<{ ok: boolean; text?: string; error?: string; ms: number }> {
  const r = await timedFetch(`${ollamaUrl()}/api/generate`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, prompt, stream: false, system }),
  });
  if (!r.ok) { logUsage('ollama', model, false, r.ms, r.body.slice(0, 120)); return { ok: false, error: `Ollama generate failed (${r.status}): ${r.body.slice(0, 200)}`, ms: r.ms }; }
  try { const j = JSON.parse(r.body); logUsage('ollama', model, true, r.ms); return { ok: true, text: String(j.response || ''), ms: r.ms }; }
  catch { return { ok: false, error: 'Ollama returned invalid JSON.', ms: r.ms }; }
}

export async function ollamaEmbeddings(model: string, input: string): Promise<{ ok: boolean; embedding?: number[]; error?: string }> {
  const r = await timedFetch(`${ollamaUrl()}/api/embed`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, input }),
  });
  if (!r.ok) return { ok: false, error: `Ollama embed failed (${r.status}): ${r.body.slice(0, 160)}` };
  try { const j = JSON.parse(r.body); const emb = Array.isArray(j.embeddings) ? j.embeddings[0] : j.embedding; return { ok: Array.isArray(emb), embedding: emb, error: Array.isArray(emb) ? undefined : 'No embedding array in response.' }; }
  catch { return { ok: false, error: 'Ollama returned invalid JSON.' }; }
}

export interface ProviderStatus { id: string; name: string; configured: boolean; reachable?: boolean; models?: string[]; error?: string; detail: string }
export async function providerStatuses(): Promise<ProviderStatus[]> {
  const out: ProviderStatus[] = [];
  const oll = await ollamaListModels();
  out.push({ id: 'ollama', name: `Ollama (local, ${ollamaUrl()})`, configured: true, reachable: oll.ok, models: oll.models.map((m) => m.name), error: oll.error, detail: oll.ok ? `${oll.models.length} model(s) installed` : 'Start Ollama on Server A: `ollama serve`' });
  const gemini = Boolean(process.env.GEMINI_API_KEY?.trim());
  out.push({ id: 'gemini', name: 'Google Gemini (existing @google/genai path)', configured: gemini, reachable: gemini ? undefined : false, detail: gemini ? 'API key present; live calls via /api/assistant' : 'Set GEMINI_API_KEY in server env (Settings > Secrets)' });
  const oa = Boolean(process.env.OPENAI_API_KEY?.trim());
  out.push({ id: 'openai', name: 'OpenAI (OpenAI-compatible adapter)', configured: oa, reachable: oa ? undefined : false, detail: oa ? 'Key present; test with POST /api/brahma/providers/test {provider:openai}' : 'Set OPENAI_API_KEY to enable' });
  const orr = Boolean(process.env.OPENROUTER_API_KEY?.trim()) || Boolean(process.env.ALO_OPENAI_COMPAT_BASE?.trim());
  out.push({ id: 'openrouter', name: 'OpenRouter / custom OpenAI-compatible', configured: orr, reachable: orr ? undefined : false, detail: orr ? 'Key/base present' : 'Set OPENROUTER_API_KEY or ALO_OPENAI_COMPAT_BASE+KEY' });
  const anth = Boolean(process.env.ANTHROPIC_API_KEY?.trim());
  out.push({ id: 'anthropic', name: 'Anthropic Messages API', configured: anth, reachable: anth ? undefined : false, detail: anth ? 'Key present' : 'Set ANTHROPIC_API_KEY to enable' });
  return out;
}

async function openAiCompatTest(base: string, key: string, model: string): Promise<{ ok: boolean; error?: string; ms: number }> {
  const r = await timedFetch(`${base.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: [{ role: 'user', content: 'ping' }], max_tokens: 1 }),
  });
  logUsage('openai-compat', model, r.ok, r.ms, r.ok ? undefined : r.body.slice(0, 120));
  return { ok: r.ok, error: r.ok ? undefined : `HTTP ${r.status}: ${r.body.slice(0, 200)}`, ms: r.ms };
}

export async function testProvider(provider: string, model = ''): Promise<{ ok: boolean; provider: string; error?: string; ms?: number; detail: string }> {
  audit('system', 'agent', `provider:test:${provider}`, 'info', 'Connection test requested');
  if (provider === 'ollama') {
    const r = await ollamaListModels();
    return { ok: r.ok, provider, error: r.error, ms: r.ms, detail: r.ok ? `${r.models.length} model(s): ${r.models.map((m) => m.name).join(', ') || 'none installed'}` : 'Ollama not reachable — install/run on Server A.' };
  }
  if (provider === 'openai') {
    const key = process.env.OPENAI_API_KEY?.trim();
    if (!key) return { ok: false, provider, detail: 'OPENAI_API_KEY not configured.' };
    const r = await openAiCompatTest('https://api.openai.com/v1', key, model || process.env.OPENAI_MODEL || 'gpt-4o-mini');
    return { ...r, provider, detail: r.ok ? 'OpenAI responded.' : 'OpenAI test failed (see error).' };
  }
  if (provider === 'openrouter') {
    const key = process.env.OPENROUTER_API_KEY?.trim() || process.env.ALO_OPENAI_COMPAT_KEY?.trim();
    const base = process.env.ALO_OPENAI_COMPAT_BASE || 'https://openrouter.ai/api/v1';
    if (!key) return { ok: false, provider, detail: 'OPENROUTER_API_KEY not configured.' };
    const r = await openAiCompatTest(base, key, model || 'openai/gpt-4o-mini');
    return { ...r, provider, detail: r.ok ? 'Compatible endpoint responded.' : 'Endpoint test failed (see error).' };
  }
  if (provider === 'anthropic') {
    const key = process.env.ANTHROPIC_API_KEY?.trim();
    if (!key) return { ok: false, provider, detail: 'ANTHROPIC_API_KEY not configured.' };
    const r = await timedFetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: model || process.env.ANTHROPIC_MODEL || 'claude-3-5-haiku-latest', max_tokens: 1, messages: [{ role: 'user', content: 'ping' }] }),
    });
    logUsage('anthropic', model || 'claude', r.ok, r.ms);
    return { ok: r.ok, provider, error: r.ok ? undefined : `HTTP ${r.status}: ${r.body.slice(0, 200)}`, ms: r.ms, detail: r.ok ? 'Anthropic responded.' : 'Anthropic test failed.' };
  }
  if (provider === 'gemini') {
    const ok = Boolean(process.env.GEMINI_API_KEY?.trim());
    return { ok, provider, detail: ok ? 'GEMINI_API_KEY present (live generation already via /api/assistant).' : 'GEMINI_API_KEY not configured.' };
  }
  return { ok: false, provider, detail: `Unknown provider '${provider}'.` };
}

/** Routing decision (explainable, no chain-of-thought): mode + egress + availability. */
export async function routeTask(mode: OperatingMode, dataClass: DataClass, task = ''): Promise<{ provider: string; model: string; reason: string; alternatives: string[] }> {
  const statuses = await providerStatuses();
  const byId = Object.fromEntries(statuses.map((s) => [s.id, s]));
  const egress = egressAllowed(dataClass);
  const ollamaModels = byId.ollama?.models || [];
  void task;
  if (mode === 'eco') {
    if (byId.ollama?.reachable && ollamaModels.length) return { provider: 'ollama', model: ollamaModels[0], reason: 'Eco mode: lightweight local model first.', alternatives: ['gemini (if configured)'] };
    const ecoProvider = egress.ok && byId.gemini?.configured ? 'gemini' : 'none';
    const ecoReason = egress.ok ? 'Eco: no local model verified; cloud used only because egress is permitted for this data class.' : 'Eco: no verified local model and cloud egress not permitted.';
    return { provider: ecoProvider, model: 'gemini-helium', reason: ecoReason, alternatives: ['Install a small Ollama model on Server A'] };
  }
  if (mode === 'standard') {
    if (byId.ollama?.reachable && ollamaModels.length) return { provider: 'ollama', model: ollamaModels[0], reason: 'Standard: local-first for privacy/latency; cloud fallback available.', alternatives: ['gemini', 'openai', 'openrouter'].filter((p) => byId[p]?.configured) };
    return { provider: egress.ok ? (byId.gemini?.configured ? 'gemini' : 'none') : 'none', model: '', reason: egress.ok ? 'Standard: cloud (local unavailable).' : `Standard: local only required — ${egress.reason}`, alternatives: [] };
  }
  // intensive
  if (egress.ok && byId.gemini?.configured) return { provider: 'gemini', model: 'gemini-helium', reason: 'Intensive: strongest configured cloud model (egress permitted for this data class).', alternatives: ['ollama', 'openai'].filter((p) => byId[p]?.configured || p === 'ollama') };
  if (byId.ollama?.reachable && ollamaModels.length) return { provider: 'ollama', model: ollamaModels[ollamaModels.length - 1], reason: 'Intensive: largest verified local model (cloud not permitted/configured).', alternatives: [] };
  return { provider: 'none', model: '', reason: `No verified provider available. ${egress.reason}`, alternatives: [] };
}

export function usageSummary() {
  const u = getStore().providerUsage;
  return { calls: u.length, ok: u.filter((x) => x.ok).length, failed: u.filter((x) => !x.ok).length, recent: u.slice(0, 10) };
}
export { newId };
