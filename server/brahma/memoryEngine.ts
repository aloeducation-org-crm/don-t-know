/**
 * ALO BRAHMA — Memory Engine (Module 13)
 * 4 scopes: personal | project | operational | knowledge.
 * Dedup, expiry, source attribution, user-controlled deletion, export.
 * Durable cross-process JSON persistence inside DATA_DIR with exclusive locking
 * and atomic temp+fsync+rename writes (swap for PostgreSQL on Server A).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { BrahmaMemory, MemoryType } from './types.ts';
import { DATA_DIR, withFileLock } from './store.ts';

const FILE = process.env.BRAHMA_MEMORY_FILE || path.join(DATA_DIR, 'brahma-memory.json');
const LOCK_FILE = `${FILE}.lock`;
let items: BrahmaMemory[] = [];

function loadFromDiskUnlocked(): void {
  try {
    if (!fs.existsSync(FILE)) return;
    const parsed = JSON.parse(fs.readFileSync(FILE, 'utf-8'));
    if (Array.isArray(parsed)) items = parsed;
  } catch {
    /* keep in-memory copy on corrupt read; archive separately if needed */
  }
}

function writeAtomicUnlocked(): void {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = `${FILE}.tmp-${process.pid}-${crypto.randomBytes(3).toString('hex')}`;
  const fd = fs.openSync(tmp, 'w', 0o600);
  try {
    fs.writeFileSync(fd, JSON.stringify(items, null, 2), 'utf-8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, FILE);
}

loadFromDiskUnlocked();

function withMemoryLock<T>(fn: () => T, persist = false): T {
  try {
    return withFileLock(LOCK_FILE, () => {
      loadFromDiskUnlocked();
      const res = fn();
      if (persist) writeAtomicUnlocked();
      return res;
    }, { timeoutMs: 4000 });
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code === 'EROFS' || code === 'EACCES') {
      const res = fn();
      if (persist) { try { writeAtomicUnlocked(); } catch { /* read-only */ } }
      return res;
    }
    throw err;
  }
}

function prune() {
  const now = Date.now();
  items = items.filter((m) => !m.expiresAt || Date.parse(m.expiresAt) > now);
}

export function addMemory(input: { type: MemoryType; key: string; value: string; source?: string; ttlDays?: number; verified?: boolean }): { item: BrahmaMemory; deduped: boolean } {
  const value = input.value.trim().slice(0, 2000);
  if (looksLikeSecret(value)) throw new Error('Refused: value looks like a credential. Secrets belong in the vault/env, not memory.');
  return withMemoryLock(() => {
    prune();
    const existing = items.find((m) => m.type === input.type && m.value.toLowerCase() === value.toLowerCase());
    if (existing) { existing.updatedAt = new Date().toISOString(); return { item: { ...existing }, deduped: true }; }
    const now = new Date().toISOString();
    const item: BrahmaMemory = {
      id: `bmem-${crypto.randomBytes(4).toString('hex')}`, type: input.type,
      key: (input.key || value.slice(0, 42)).slice(0, 80), value,
      source: input.source || 'owner', createdAt: now, updatedAt: now,
      expiresAt: input.ttlDays ? new Date(Date.now() + input.ttlDays * 86400000).toISOString() : undefined,
      verified: Boolean(input.verified),
      version: 1,
      history: [],
    };
    items = [item, ...items].slice(0, 500);
    return { item: { ...item }, deduped: false };
  }, true);
}

export function listMemories(type?: MemoryType, query = ''): BrahmaMemory[] {
  return withMemoryLock(() => {
    prune();
    const q = query.toLowerCase();
    return items.filter((m) => (!type || m.type === type) && (!q || `${m.key} ${m.value}`.toLowerCase().includes(q)));
  }, false);
}
export function deleteMemory(id: string): boolean {
  return withMemoryLock(() => {
    const before = items.length;
    items = items.filter((m) => m.id !== id);
    return items.length < before;
  }, true);
}
export function memoryContext(type: MemoryType, limit = 8): string {
  return listMemories(type).slice(0, limit).map((m) => `- [${m.key}] ${m.value} (source: ${m.source}${m.verified ? ', verified' : ''})`).join('\n');
}
/** Secret guard: credentials must never be stored as ordinary memory. */
const SECRET_LIKE_RE = /(api[_-]?key|password|secret|token|private.?key|id_rsa)\s*[:=]\s*\S{6,}|(AIza|ghp_|github_pat_|sk-|xox[baprs]-|glpat-)[A-Za-z0-9\-_]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/i;
export function looksLikeSecret(value: string): boolean { return SECRET_LIKE_RE.test(value); }

export function updateMemory(id: string, value: string): { ok: boolean; item?: BrahmaMemory; error?: string } {
  const v = value.trim().slice(0, 2000);
  if (!v) return { ok: false, error: 'Value required.' };
  if (looksLikeSecret(v)) return { ok: false, error: 'Refused: value looks like a credential. Secrets belong in the vault/env, not memory.' };
  return withMemoryLock(() => {
    prune();
    const item = items.find((m) => m.id === id);
    if (!item) return { ok: false, error: 'Memory not found.' };
    const now = new Date().toISOString();
    const prevHistory = Array.isArray(item.history) ? item.history : [];
    if (item.value !== v) {
      item.history = [{ ts: item.updatedAt || now, value: item.value }, ...prevHistory].slice(0, 5);
      item.version = (item.version || 1) + 1;
    }
    item.value = v;
    item.key = item.key || v.slice(0, 42);
    item.updatedAt = now;
    return { ok: true, item: { ...item } };
  }, true);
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
    if (looksLikeSecret(value)) { rejectedSecrets++; continue; }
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
