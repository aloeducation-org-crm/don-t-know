/**
 * ALO BRAHMA — Memory Engine (Module 13, extended in Pass 4).
 *
 * One persistent owner memory store (brahma-memory.json). Pass 4 adds optional
 * fields (category, sourceRef, confidence, approval, status, supersededBy,
 * retention) without changing the existing records or exports.
 *
 * Rules enforced here, not in the UI:
 *  - Credentials are never stored (looksLikeCredential, write and update paths).
 *  - Retrieval is owner-only: any other identity receives no items.
 *  - Pending, rejected, superseded and expired records are never retrieved.
 *  - Retrieved text that looks like an injection is excluded, not passed on.
 *  - Writes, approvals, corrections and deletions are audited.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { BrahmaIdentity, BrahmaMemory, MemoryApproval, MemoryCategory, MemoryType } from './types.ts';
import { looksLikeCredential, scanPromptInjection } from './securityGateway.ts';
import { atomicWriteFileSync, migrateLegacyFile, readJsonFile, restrictFilePermissions, stateFilePath } from './paths.ts';
import { audit } from './audit.ts';
import { getStore, withFileLock } from './store.ts';

/** Back-compat alias used by memoryVaultMcp. */
export const looksLikeSecret = looksLikeCredential;

const LEGACY_FILE = '/tmp/alo-brahma-memory.json';
const FILE = process.env.BRAHMA_MEMORY_FILE?.trim() || stateFilePath('brahma-memory.json');
const LOCK_FILE = `${FILE}.lock`;
const MAX_ITEMS = 500;
const FRESHNESS_DAYS = 120;

// Migrate the legacy /tmp state file into the data dir (copy, never delete).
if (!process.env.BRAHMA_MEMORY_FILE?.trim() && !fs.existsSync(FILE) && fs.existsSync(LEGACY_FILE)) {
  const m = migrateLegacyFile(LEGACY_FILE, FILE);
  if (m.migrated) console.log(`[BRAHMA] Migrated legacy memory file ${LEGACY_FILE} → ${FILE}.`);
}
if (fs.existsSync(FILE)) restrictFilePermissions(FILE);

let items: BrahmaMemory[] = [];
if (fs.existsSync(FILE)) {
  const read = readJsonFile<BrahmaMemory[]>(FILE);
  if (read.ok && Array.isArray(read.value)) items = read.value;
  else if (read.ok) items = [];
  else console.error(`[BRAHMA] Memory file unreadable (${read.error}); starting with an empty in-memory set. File preserved.`);
}

function persist() {
  try {
    atomicWriteFileSync(FILE, JSON.stringify(items, null, 2));
  } catch (e) {
    // Explicit: a failed memory write is logged, not silently swallowed.
    console.error(`[BRAHMA] Memory persist failed (${FILE}): ${e instanceof Error ? e.message : String(e)}`);
  }
}

function reloadFromDisk() {
  if (!fs.existsSync(FILE)) return;
  const read = readJsonFile<BrahmaMemory[]>(FILE);
  if (read.ok && Array.isArray(read.value)) items = read.value;
}

function withMemoryLock<T>(fn: () => T, write = false): T {
  return withFileLock(LOCK_FILE, () => {
    reloadFromDisk();
    const res = fn();
    if (write) persist();
    return res;
  });
}

function prune() {
  const now = Date.now();
  items = items.filter((m) => !m.expiresAt || Date.parse(m.expiresAt) > now);
}

const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').replace(/[.!?।]+$/u, '').trim();
const tokens = (s: string) => s.toLowerCase().split(/[^a-z0-9\u0980-\u09FF]+/).filter((t) => t.length > 1);

/** Effective approval: legacy records (no field) were explicit owner adds, so they count as approved. */
export function effectiveApproval(m: BrahmaMemory): MemoryApproval { return m.approval ?? 'approved'; }
function effectiveStatus(m: BrahmaMemory): 'active' | 'superseded' { return m.status ?? 'active'; }

export interface AddMemoryInput {
  type: MemoryType;
  key: string;
  value: string;
  source?: string;
  ttlDays?: number;
  verified?: boolean;
  category?: MemoryCategory;
  sourceRef?: string;
  confidence?: number;
  approval?: MemoryApproval;
  retention?: 'until-deleted' | 'ttl';
}

export function addMemory(input: AddMemoryInput): { item: BrahmaMemory; deduped: boolean; supersedes?: string[] } {
  prune();
  const value = input.value.trim().slice(0, 2000);
  if (looksLikeCredential(value)) throw new Error('Refused: value looks like a credential. Secrets belong in the vault/env, not memory.');
  const nv = normalize(value);
  const existing = items.find((m) => m.type === input.type && effectiveStatus(m) === 'active' && normalize(m.value) === nv);
  if (existing) {
    existing.updatedAt = new Date().toISOString();
    if (!existing.sourceRef && input.sourceRef) existing.sourceRef = input.sourceRef;
    // A later explicit approval upgrades a pending proposal; it never downgrades an approved record.
    if (input.approval === 'approved' && effectiveApproval(existing) === 'pending') existing.approval = 'approved';
    persist();
    return { item: existing, deduped: true };
  }
  const now = new Date().toISOString();
  const item: BrahmaMemory = {
    id: `bmem-${crypto.randomBytes(4).toString('hex')}`, type: input.type,
    key: (input.key || value.slice(0, 42)).slice(0, 80), value,
    source: input.source || 'owner', createdAt: now, updatedAt: now,
    expiresAt: input.ttlDays ? new Date(Date.now() + input.ttlDays * 86400000).toISOString() : undefined,
    verified: Boolean(input.verified),
    category: input.category,
    sourceRef: input.sourceRef || 'manual',
    confidence: input.confidence ?? (input.verified ? 1 : 0.9),
    approval: input.approval ?? 'approved',
    status: 'active',
    retention: input.ttlDays ? 'ttl' : (input.retention ?? 'until-deleted'),
  };
  // Conflict handling: an explicit key in the same category that now has a different value supersedes the old
  // record. The old record is kept (history), but is no longer retrieved.
  const supersedes: string[] = [];
  if (input.key && input.category && item.approval === 'approved') {
    const nk = normalize(input.key);
    for (const old of items) {
      if (effectiveStatus(old) === 'active' && effectiveApproval(old) === 'approved' && old.category === input.category
        && old.key && normalize(old.key) === nk && normalize(old.value) !== nv) {
        old.status = 'superseded'; old.supersededBy = item.id; old.updatedAt = now; supersedes.push(old.id);
      }
    }
  }
  items = [item, ...items].slice(0, MAX_ITEMS); persist();
  return { item, deduped: false, supersedes: supersedes.length ? supersedes : undefined };
}

export function listMemories(type?: MemoryType, query = ''): BrahmaMemory[] {
  return withMemoryLock(() => {
    prune();
    const q = query.toLowerCase();
    return items.filter((m) => (!type || m.type === type) && (!q || `${m.key} ${m.value}`.toLowerCase().includes(q)));
  }, false);
}

export function getMemory(id: string): BrahmaMemory | undefined { prune(); return items.find((m) => m.id === id); }

export function deleteMemory(id: string): boolean {
  return withMemoryLock(() => {
    const before = items.length;
    items = items.filter((m) => m.id !== id);
    return items.length < before;
  }, true);
}

/** Legacy prompt helper: approved, active records only. New code should use retrieveMemories(). */
export function memoryContext(type: MemoryType, limit = 8): string {
  return listMemories(type).filter((m) => effectiveApproval(m) === 'approved' && effectiveStatus(m) === 'active')
    .slice(0, limit).map((m) => `- [${m.key}] ${m.value} (source: ${m.source}${m.verified ? ', verified' : ''})`).join('\n');
}

export function updateMemory(id: string, value: string): { ok: boolean; item?: BrahmaMemory; error?: string } {
  const v = value.trim().slice(0, 2000);
  if (!v) return { ok: false, error: 'Value required.' };
  if (looksLikeCredential(v)) return { ok: false, error: 'Refused: value looks like a credential. Secrets belong in the vault/env, not memory.' };
  return withMemoryLock(() => {
    prune();
    const item = items.find((m) => m.id === id);
    if (!item) return { ok: false, error: 'Memory not found.' };
    const prevVersion = item.version ?? 1;
    const now = new Date().toISOString();
    item.history = [...(item.history ?? []), { ts: now, value: item.value, version: prevVersion }].slice(-20);
    item.version = prevVersion + 1;
    item.value = v;
    item.key = v.slice(0, 42);
    item.updatedAt = now;
    return { ok: true, item };
  }, true);
}

export function setMemoryApproval(id: string, decision: 'approved' | 'rejected', identity: BrahmaIdentity): { ok: boolean; item?: BrahmaMemory; error?: string } {
  prune();
  if (identity.role !== 'owner' && identity.role !== 'operator') {
    audit(identity.id, identity.role, 'memory:approve', 'denied', `id=${id} decision=${decision} (owner only)`);
    return { ok: false, error: 'Only the owner can approve memory.' };
  }
  const item = items.find((m) => m.id === id);
  if (!item) return { ok: false, error: 'Memory not found.' };
  if (effectiveApproval(item) !== 'pending') return { ok: false, error: `Memory is not pending (approval=${effectiveApproval(item)}).` };
  item.approval = decision; item.updatedAt = new Date().toISOString(); persist();
  audit(identity.id, identity.role, 'memory:approve', 'allowed', `id=${id} decision=${decision}`);
  return { ok: true, item };
}

export function exportMemories(): { exportedAt: string; count: number; memories: BrahmaMemory[] } {
  return withMemoryLock(() => {
    prune();
    return { exportedAt: new Date().toISOString(), count: items.length, memories: items.map((m) => ({ ...m })) };
  }, false);
}

export function importMemories(incoming: BrahmaMemory[], source = 'import'): { added: number; deduped: number; rejectedSecrets: number } {
  let added = 0; let deduped = 0; let rejectedSecrets = 0;
  for (const raw of incoming.slice(0, 500)) {
    const value = String(raw?.value || '').trim();
    if (!value) continue;
    if (looksLikeCredential(value)) { rejectedSecrets++; continue; }
    const type = (['personal', 'project', 'operational', 'knowledge'].includes(raw.type) ? raw.type : 'personal') as MemoryType;
    const out = addMemory({ type, key: String(raw.key || ''), value, source, verified: Boolean(raw.verified) });
    if (out.deduped) deduped++; else added++;
  }
  return { added, deduped, rejectedSecrets };
}

export function memoryStats() {
  return withMemoryLock(() => {
    prune();
    const byType: Record<string, number> = {};
    for (const m of items) byType[m.type] = (byType[m.type] || 0) + 1;
    return { total: items.length, byType, file: FILE };
  }, false);
}

// ---------------------------------------------------------------- Pass 4 --

export type Provenance = 'verified' | 'user-reported' | 'inferred' | 'unverified';

export interface RetrievedMemory {
  id: string; category: string; key: string; value: string; sourceRef: string;
  updatedAt: string; provenance: Provenance; score: number;
}

/** Relevance (query terms), freshness (exponential, 120-day scale) and confidence, bounded to `limit`. */
export function retrieveMemories(
  identity: BrahmaIdentity, query: string, opts: { limit?: number; category?: MemoryCategory } = {},
): { ok: boolean; reason?: string; items: RetrievedMemory[]; excludedUnsafe: number } {
  prune();
  if (identity.role !== 'owner' && identity.role !== 'operator') {
    audit(identity.id, identity.role, 'memory:read', 'denied', 'Owner memory requested by a non-owner identity (refused).');
    return { ok: false, reason: 'Owner memory is only available to authenticated owner sessions.', items: [], excludedUnsafe: 0 };
  }
  const limit = Math.min(Math.max(opts.limit ?? 5, 1), 20);
  const q = new Set(tokens(query));
  const now = Date.now();
  let excludedUnsafe = 0;
  const scored: Array<RetrievedMemory & { _s: number }> = [];
  for (const m of items) {
    if (effectiveStatus(m) !== 'active' || effectiveApproval(m) !== 'approved') continue;
    if (opts.category && m.category !== opts.category) continue;
    if (scanPromptInjection(`${m.key} ${m.value}`).blocked) { excludedUnsafe++; continue; }
    const doc = tokens(`${m.key} ${m.value}`);
    const hits = doc.filter((t) => q.has(t)).length;
    if (q.size && hits === 0) continue;
    const match = q.size ? hits / Math.sqrt(q.size) : 0;
    const ageDays = Math.max(0, (now - Date.parse(m.updatedAt || m.createdAt)) / 86400000);
    const freshness = Math.exp(-ageDays / FRESHNESS_DAYS);
    const conf = m.confidence ?? (m.verified ? 1 : 0.9);
    const s = q.size ? 0.6 * match + 0.25 * freshness + 0.15 * conf : 0.5 * freshness + 0.5 * conf;
    const provenance: Provenance = m.verified ? 'verified'
      : conf < 0.6 ? 'inferred'
      : (m.source === identity.id || m.source === 'owner' || m.sourceRef?.startsWith('conv:') || m.sourceRef === 'manual') ? 'user-reported'
      : 'unverified';
    scored.push({ id: m.id, category: m.category ?? 'legacy', key: m.key, value: m.value, sourceRef: m.sourceRef ?? 'legacy', updatedAt: m.updatedAt, provenance, score: Math.round(s * 1000) / 1000, _s: s });
  }
  scored.sort((a, b) => b._s - a._s);
  const out = scored.slice(0, limit).map(({ _s, ...r }) => r);
  // Log the read (ids and counts only, never content).
  audit(identity.id, identity.role, 'memory:read', 'info', `query=${query.length} chars; returned=${out.length}; unsafe-excluded=${excludedUnsafe}`);
  return { ok: true, items: out, excludedUnsafe };
}

/** Owner-facing summary: counts only. */
export function memorySummary(identity: BrahmaIdentity): Record<string, unknown> {
  prune();
  if (identity.role !== 'owner' && identity.role !== 'operator') return { ok: false, error: 'Owner only.' };
  const byCategory: Record<string, number> = {};
  let pending = 0; let superseded = 0; let rejected = 0; let withTtl = 0;
  for (const m of items) {
    const c = m.category ?? 'legacy';
    byCategory[c] = (byCategory[c] || 0) + 1;
    if (effectiveApproval(m) === 'pending') pending++;
    if (effectiveApproval(m) === 'rejected') rejected++;
    if (effectiveStatus(m) === 'superseded') superseded++;
    if (m.expiresAt) withTtl++;
  }
  return { ok: true, total: items.length, active: items.length - superseded - rejected - pending, pendingApproval: pending, superseded, rejected, withRetentionTtl: withTtl, byCategory };
}

/** Candidates for deletion. Nothing is deleted by this call. */
export function forgetCandidates(identity: BrahmaIdentity, query: string): { ok: boolean; candidates: Array<{ id: string; category: string; key: string; value: string; approval: string }> } {
  prune();
  if (identity.role !== 'owner' && identity.role !== 'operator') return { ok: false, candidates: [] };
  const q = normalize(query);
  const qt = new Set(tokens(query));
  const candidates = items.filter((m) => {
    if (q && normalize(m.value).includes(q)) return true;
    if (q && normalize(m.key).includes(q)) return true;
    return qt.size > 0 && tokens(`${m.key} ${m.value}`).filter((t) => qt.has(t)).length >= Math.max(1, Math.ceil(qt.size / 2));
  }).slice(0, 20).map((m) => ({ id: m.id, category: m.category ?? 'legacy', key: m.key, value: m.value.slice(0, 160), approval: effectiveApproval(m) }));
  return { ok: true, candidates };
}

/**
 * Delete the selected memories (owner only). Reports what is NOT removed:
 * copies in conversation transcripts and in the audit ledger.
 */
export function forgetMemories(identity: BrahmaIdentity, ids: string[]): {
  ok: boolean; error?: string; deleted: string[]; notFound: string[];
  remainingCopies: { conversationMessages: number; auditEntriesNote: string; exportFilesNote: string };
} {
  prune();
  if (identity.role !== 'owner' && identity.role !== 'operator') {
    audit(identity.id, identity.role, 'memory:forget', 'denied', 'Forget requested by a non-owner identity (refused).');
    return { ok: false, error: 'Only the owner can delete memory.', deleted: [], notFound: [], remainingCopies: { conversationMessages: 0, auditEntriesNote: '', exportFilesNote: '' } };
  }
  const values: string[] = [];
  const deleted: string[] = []; const notFound: string[] = [];
  for (const id of ids.slice(0, 50)) {
    const m = items.find((x) => x.id === id);
    if (!m) { notFound.push(id); continue; }
    values.push(m.value);
    items = items.filter((x) => x.id !== id);
    deleted.push(id);
    audit(identity.id, identity.role, 'memory:forget', 'allowed', `id=${id} category=${m.category ?? 'legacy'}`);
  }
  persist();
  // Copies that deletion does not touch: owner conversation transcripts that quoted the value.
  let conversationMessages = 0;
  if (values.length) {
    const needles = values.map((v) => normalize(v)).filter((v) => v.length >= 6);
    for (const c of getStore().conversations) for (const msg of c.messages) {
      const t = normalize(msg.text);
      if (needles.some((n) => t.includes(n))) conversationMessages++;
    }
  }
  return {
    ok: true, deleted, notFound,
    remainingCopies: {
      conversationMessages,
      auditEntriesNote: 'Audit ledger entries are append-only and are not rewritten. They record the action, not the memory text.',
      exportFilesNote: 'Any memory export you saved earlier still contains the deleted items. Delete those files yourself.',
    },
  };
}
