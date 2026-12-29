/**
 * ALO BRAHMA — Knowledge Center (owner-only namespace).
 *
 * Real ingestion/search over owner-provided text with source references,
 * content-hash deduplication, secret refusal, and honest LEXICAL ranking
 * (semantic embeddings are used only when an embedding provider is actually
 * configured — see semanticMemory; this module never claims semantic mode).
 *
 * Isolation: knowledge lives in the owner store only. Customer chat has no
 * route to this module (customer namespace is separate), and every write
 * route is token-gated at the router. Ingested text is treated as data —
 * injection patterns are flagged in evidence, never executed.
 */
import { audit } from './audit.ts';
import { getStore, touch, newId, sha256 } from './store.ts';
import type { KnowledgeItem } from './store.ts';
import { looksLikeCredential } from './securityGateway.ts';
import { scanPromptInjection, redactSecrets } from './securityGateway.ts';
import { extractDocument } from './documents.ts';
import { indexDocument, removeDocumentChunks } from './rag.ts';
import type { BrahmaIdentity } from './types.ts';

const MAX_ITEMS = 200;
const MAX_TEXT_CHARS = 100_000;

function meta(k: KnowledgeItem): Omit<KnowledgeItem, 'text'> & { chars: number } {
  const { text, ...rest } = k;
  return { ...rest, chars: text.length };
}

export function listKnowledge(limit = 50): Array<Omit<KnowledgeItem, 'text'> & { chars: number }> {
  return getStore().knowledgeItems.slice(-Math.max(1, Math.min(MAX_ITEMS, limit))).reverse().map(meta);
}

export function ingestKnowledge(identity: BrahmaIdentity, input: { title: string; source: string; text: string; tags?: string[] }): {
  ok: boolean; error?: string; item?: ReturnType<typeof meta>; deduped?: boolean;
} {
  const text = String(input.text || '').trim();
  const title = redactSecrets(String(input.title || 'Untitled')).slice(0, 160);
  const source = redactSecrets(String(input.source || 'manual')).slice(0, 200);
  if (!text) return { ok: false, error: 'text required' };
  if (text.length > MAX_TEXT_CHARS) return { ok: false, error: `text too large (${text.length} chars; max ${MAX_TEXT_CHARS})` };
  if (looksLikeCredential(text)) {
    audit(identity.id, identity.role, 'knowledge:ingest', 'denied', 'Secret-like knowledge text refused (never stored).');
    return { ok: false, error: 'Refused: text looks like it contains a secret. Secrets are never stored in the knowledge base.' };
  }
  const contentHash = sha256(text);
  const existing = getStore().knowledgeItems.find((k) => k.contentHash === contentHash);
  if (existing) {
    audit(identity.id, identity.role, 'knowledge:ingest', 'allowed', `Duplicate content deduped → ${existing.id} ("${existing.title}").`);
    return { ok: true, deduped: true, item: meta(existing) };
  }
  const inj = scanPromptInjection(text);
  const item: KnowledgeItem = {
    id: newId('kb'), title, source, contentHash, text,
    tags: (input.tags || []).map((t) => String(t).toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 32)).filter(Boolean).slice(0, 10),
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  };
  const store = getStore();
  store.knowledgeItems.push(item);
  if (store.knowledgeItems.length > MAX_ITEMS) {
    const evicted = store.knowledgeItems.splice(0, store.knowledgeItems.length - MAX_ITEMS);
    for (const ev of evicted) removeDocumentChunks('owner', ev.id);
  }
  touch();
  // Production RAG: index chunks into the owner namespace (lexical immediately;
  // embeddings are added by reindex when an embedding provider is configured).
  void indexDocument({ namespace: 'owner', docId: item.id, title, source, text, tags: item.tags, embed: false }).catch(() => undefined);
  audit(identity.id, identity.role, 'knowledge:ingest', 'allowed', `Ingested "${title}" (${text.length} chars, source=${source})${inj.blocked ? ' — injection-like patterns flagged as data' : ''}.`);
  return { ok: true, deduped: false, item: meta(item) };
}

export async function ingestKnowledgeDocument(identity: BrahmaIdentity, input: { title: string; source: string; fileName: string; buffer: Buffer; tags?: string[] }): Promise<{
  ok: boolean; error?: string; item?: ReturnType<typeof meta>; deduped?: boolean; extracted?: { kind: string; engine?: string };
}> {
  const extracted = await extractDocument(input.fileName, input.buffer);
  if (!extracted.ok || !extracted.text?.trim()) {
    return { ok: false, error: extracted.error || 'No extractable text in document (honest failure — nothing ingested).' };
  }
  const r = ingestKnowledge(identity, { title: input.title, source: input.source, text: extracted.text, tags: input.tags });
  return { ...r, extracted: { kind: extracted.kind, engine: extracted.meta?.engine ? String(extracted.meta.engine) : undefined } };
}

export function searchKnowledge(query: string, limit = 10): {
  mode: 'lexical'; note: string; hits: Array<{ id: string; title: string; source: string; score: number; snippet: string }>;
} {
  const tokens = String(query || '').toLowerCase().split(/\W+/).filter((t) => t.length > 2);
  if (!tokens.length) return { mode: 'lexical', note: 'Keyword (lexical) ranking over owner knowledge text — NOT semantic embedding search.', hits: [] };
  const scored = getStore().knowledgeItems.map((k) => {
    const hay = `${k.title} ${k.tags.join(' ')} ${k.text}`.toLowerCase();
    let score = 0;
    for (const t of tokens) {
      if (k.title.toLowerCase().includes(t)) score += 3;
      if (k.tags.some((tag) => tag.includes(t))) score += 2;
      const idx = hay.indexOf(t);
      if (idx >= 0) score += 1;
    }
    const firstIdx = tokens.map((t) => hay.indexOf(t)).filter((i) => i >= 0).sort((a, b) => a - b)[0];
    const snippet = firstIdx === undefined ? k.text.slice(0, 200) : k.text.slice(Math.max(0, firstIdx - 60), firstIdx + 140);
    return { id: k.id, title: k.title, source: k.source, score, snippet: redactSecrets(snippet) };
  }).filter((h) => h.score > 0).sort((a, b) => b.score - a.score).slice(0, Math.max(1, Math.min(25, limit)));
  return { mode: 'lexical', note: 'Keyword (lexical) ranking over owner knowledge text — NOT semantic embedding search.', hits: scored };
}

export function getKnowledgeItem(id: string): KnowledgeItem | undefined {
  return getStore().knowledgeItems.find((k) => k.id === id);
}

export function deleteKnowledgeItem(identity: BrahmaIdentity, id: string): { ok: boolean; error?: string } {
  const store = getStore();
  const idx = store.knowledgeItems.findIndex((k) => k.id === id);
  if (idx < 0) return { ok: false, error: 'Knowledge item not found.' };
  const [removed] = store.knowledgeItems.splice(idx, 1);
  removeDocumentChunks('owner', removed.id);
  touch();
  audit(identity.id, identity.role, 'knowledge:delete', 'allowed', `Deleted knowledge item ${removed.id} ("${removed.title}").`);
  return { ok: true };
}

export function exportKnowledge(): { exportedAt: string; count: number; items: KnowledgeItem[] } {
  return { exportedAt: new Date().toISOString(), count: getStore().knowledgeItems.length, items: getStore().knowledgeItems };
}

export function knowledgeStats(): { items: number; totalChars: number; oldest?: string; newest?: string } {
  const items = getStore().knowledgeItems;
  return {
    items: items.length,
    totalChars: items.reduce((a, k) => a + k.text.length, 0),
    oldest: items[0]?.createdAt, newest: items[items.length - 1]?.createdAt,
  };
}
