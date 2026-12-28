/**
 * ALO BRAHMA — Memory Engine (Module 13)
 * 4 scopes: personal | project | operational | knowledge.
 * Dedup, expiry, source attribution, user-controlled deletion, export.
 * Lightweight JSON persistence (swap for PostgreSQL on Server A).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { BrahmaMemory, MemoryType } from './types.ts';

const FILE = process.env.BRAHMA_MEMORY_FILE || '/tmp/alo-brahma-memory.json';
let items: BrahmaMemory[] = [];
try { if (fs.existsSync(FILE)) items = JSON.parse(fs.readFileSync(FILE, 'utf-8')); } catch { items = []; }
function persist() { try { fs.writeFileSync(FILE, JSON.stringify(items, null, 2), 'utf-8'); } catch { /* ephemeral */ } }

function prune() {
  const now = Date.now();
  items = items.filter((m) => !m.expiresAt || Date.parse(m.expiresAt) > now);
}

export function addMemory(input: { type: MemoryType; key: string; value: string; source?: string; ttlDays?: number; verified?: boolean }): { item: BrahmaMemory; deduped: boolean } {
  prune();
  const value = input.value.trim().slice(0, 2000);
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
export function memoryStats() {
  prune();
  const byType: Record<string, number> = {};
  for (const m of items) byType[m.type] = (byType[m.type] || 0) + 1;
  return { total: items.length, byType };
}
