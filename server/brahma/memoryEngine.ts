/**
 * ALO BRAHMA — Memory Engine (Module 13)
 * 4 scopes: personal | project | operational | knowledge.
 * Dedup, expiry, source attribution, user-controlled deletion, export.
 * Lightweight JSON persistence (swap for PostgreSQL on Server A).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { BrahmaMemory, MemoryType } from './types.ts';
import { looksLikeCredential } from './securityGateway.ts';
import { atomicWriteFileSync, migrateLegacyFile, readJsonFile, restrictFilePermissions, stateFilePath } from './paths.ts';

const LEGACY_FILE = '/tmp/alo-brahma-memory.json';
const FILE = process.env.BRAHMA_MEMORY_FILE?.trim() || stateFilePath('brahma-memory.json');

// Migrate the legacy /tmp state file into the data dir (copy, never delete).
if (!process.env.BRAHMA_MEMORY_FILE?.trim() && !fs.existsSync(FILE) && fs.existsSync(LEGACY_FILE)) {
  const m = migrateLegacyFile(LEGACY_FILE, FILE);
  if (m.migrated) console.log(`[BRAHMA] Migrated legacy memory file ${LEGACY_FILE} → ${FILE}.`);
}
restrictFilePermissions(FILE);

let items: BrahmaMemory[] = [];
{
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

function prune() {
  const now = Date.now();
  items = items.filter((m) => !m.expiresAt || Date.parse(m.expiresAt) > now);
}

export function addMemory(input: { type: MemoryType; key: string; value: string; source?: string; ttlDays?: number; verified?: boolean }): { item: BrahmaMemory; deduped: boolean } {
  prune();
  const value = input.value.trim().slice(0, 2000);
  if (looksLikeCredential(value)) throw new Error('Refused: value looks like a credential. Secrets belong in the vault/env, not memory.');
  const existing = items.find((m) => m.type === input.type && m.value.toLowerCase() === value.toLowerCase());
  if (existing) { existing.updatedAt = new Date().toISOString(); persist(); return { item: existing, deduped: true }; }
  const now = new Date().toISOString();
  const item: BrahmaMemory = {
    id: `bmem-${crypto.randomBytes(4).toString('hex')}`, type: input.type,
    key: (input.key || value.slice(0, 42)).slice(0, 80), value,
    source: input.source || 'owner', createdAt: now, updatedAt: now,
    expiresAt: input.ttlDays ? new Date(Date.now() + input.ttlDays * 86400000).toISOString() : undefined,
    verified: Boolean(input.verified),
  };
  items = [item, ...items].slice(0, 500); persist();
  return { item, deduped: false };
}

export function listMemories(type?: MemoryType, query = ''): BrahmaMemory[] {
  prune();
  const q = query.toLowerCase();
  return items.filter((m) => (!type || m.type === type) && (!q || `${m.key} ${m.value}`.toLowerCase().includes(q)));
}
export function deleteMemory(id: string): boolean {
  const before = items.length; items = items.filter((m) => m.id !== id); persist();
  return items.length < before;
}
export function memoryContext(type: MemoryType, limit = 8): string {
  return listMemories(type).slice(0, limit).map((m) => `- [${m.key}] ${m.value} (source: ${m.source}${m.verified ? ', verified' : ''})`).join('\n');
}
/** Secret guard: credentials must never be stored as ordinary memory. */

export function updateMemory(id: string, value: string): { ok: boolean; item?: BrahmaMemory; error?: string } {
  prune();
  const item = items.find((m) => m.id === id);
  if (!item) return { ok: false, error: 'Memory not found.' };
  const v = value.trim().slice(0, 2000);
  if (!v) return { ok: false, error: 'Value required.' };
  if (looksLikeCredential(v)) return { ok: false, error: 'Refused: value looks like a credential. Secrets belong in the vault/env, not memory.' };
  item.value = v; item.key = v.slice(0, 42); item.updatedAt = new Date().toISOString(); persist();
  return { ok: true, item };
}

export function exportMemories(): { exportedAt: string; count: number; memories: BrahmaMemory[] } {
  prune();
  return { exportedAt: new Date().toISOString(), count: items.length, memories: items };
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
  prune();
  const byType: Record<string, number> = {};
  for (const m of items) byType[m.type] = (byType[m.type] || 0) + 1;
  return { total: items.length, byType };
}
