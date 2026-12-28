/**
 * ALO BRAHMA — Memory search with embeddings when available (Stage 1/7).
 * Semantic path: Ollama /api/embed (verified per-request). Fallback:
 * deterministic lexical TF scoring — honestly labeled `lexical`, never
 * presented as semantic. Embeddings are cached in-memory per process.
 */
import { listMemories } from './memoryEngine.ts';
import { ollamaEmbeddings, ollamaListModels } from './providers.ts';
import type { BrahmaMemory, MemoryType } from './types.ts';

const cache = new Map<string, number[]>();
const tokens = (s: string) => s.toLowerCase().split(/[^a-z0-9\u0980-\u09FF]+/).filter((t) => t.length > 1);

export function lexicalScore(query: string, item: BrahmaMemory): number {
  const q = new Set(tokens(query));
  const doc = tokens(`${item.key} ${item.value}`);
  if (!q.size || !doc.length) return 0;
  const tf = new Map<string, number>();
  for (const t of doc) tf.set(t, (tf.get(t) || 0) + 1);
  let score = 0;
  for (const t of q) if (tf.has(t)) score += 1 + Math.log(tf.get(t)!);
  return score / Math.max(1, Math.sqrt(doc.length) * Math.sqrt(q.size));
}

function cosine(a: number[], b: number[]): number {
  let dot = 0; let na = 0; let nb = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) { dot += a[i] * b[i]; na += a[i] * a[i]; nb += b[i] * b[i]; }
  const d = Math.sqrt(na) * Math.sqrt(nb);
  return d === 0 ? 0 : dot / d;
}

export interface ScoredMemory { memory: BrahmaMemory; score: number; confidence: 'high' | 'medium' | 'low' }

export async function searchMemories(query: string, opts: { type?: MemoryType; limit?: number; embedModel?: string } = {}): Promise<{ mode: 'semantic-ollama' | 'lexical'; model?: string; results: ScoredMemory[]; note: string }> {
  const items = listMemories(opts.type).slice(0, 200);
  const limit = Math.min(opts.limit || 8, 50);
  void cache;
  // Try semantic only when Ollama actually responds.
  const models = await ollamaListModels().catch(() => ({ ok: false, models: [] as Array<{ name: string }> }));
  const embedModel = opts.embedModel || process.env.OLLAMA_EMBED_MODEL || models.models[0]?.name;
  if (models.ok && embedModel && query.trim()) {
    const qEmb = await ollamaEmbeddings(embedModel, query);
    if (qEmb.ok && qEmb.embedding) {
      const scored: ScoredMemory[] = [];
      for (const item of items) {
        const key = `${item.id}:${item.updatedAt}`;
        let emb = cache.get(key);
        if (!emb) {
          const e = await ollamaEmbeddings(embedModel, `${item.key} ${item.value}`);
          if (e.ok && e.embedding) { emb = e.embedding; cache.set(key, emb); }
        }
        if (emb) {
          const s = cosine(qEmb.embedding, emb);
          scored.push({ memory: item, score: Number(s.toFixed(4)), confidence: s > 0.7 ? 'high' : s > 0.4 ? 'medium' : 'low' });
        }
      }
      if (scored.length) {
        scored.sort((a, b) => b.score - a.score);
        return { mode: 'semantic-ollama', model: embedModel, results: scored.slice(0, limit).filter((x) => x.score > 0.05), note: `Cosine similarity over Ollama embeddings (${embedModel}).` };
      }
    }
  }
  const scored = items.map((memory) => {
    const s = lexicalScore(query, memory);
    return { memory, score: Number(s.toFixed(4)), confidence: (s > 0.5 ? 'high' : s > 0.2 ? 'medium' : 'low') as ScoredMemory['confidence'] };
  }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
  return { mode: 'lexical', results: scored.slice(0, limit), note: 'Ollama embeddings unavailable — deterministic lexical scoring (NOT semantic). Install a model on Server A for semantic search.' };
}
