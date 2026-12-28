/**
 * ALO BRAHMA — Immutable Audit Trail (hash-chained)
 *
 * Every privileged action is traceable (Acceptance Criteria).
 * Records are append-only, hash-chained and persisted to JSONL.
 * Secret redaction happens BEFORE writing (see securityGateway.redactSecrets).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { AuditEvent, BrahmaRole } from './types.ts';

const AUDIT_FILE = process.env.BRAHMA_AUDIT_FILE || '/tmp/alo-brahma-audit.jsonl';
const MAX_IN_MEMORY = 500;

let seq = 0;
let lastHash = 'GENESIS';
const buffer: AuditEvent[] = [];

// Load chain head from disk (best-effort)
try {
  if (fs.existsSync(AUDIT_FILE)) {
    const lines = fs.readFileSync(AUDIT_FILE, 'utf-8').trim().split('\n').filter(Boolean);
    for (const line of lines.slice(-MAX_IN_MEMORY)) {
      try {
        const ev = JSON.parse(line) as AuditEvent;
        buffer.push(ev);
        seq = Math.max(seq, ev.seq);
        lastHash = ev.hash;
      } catch {
        /* skip corrupt line */
      }
    }
  }
} catch {
  /* ephemeral container fallback */
}

function computeHash(prevHash: string, seq: number, ts: string, action: string, detail: string): string {
  return crypto
    .createHash('sha256')
    .update(`${prevHash}|${seq}|${ts}|${action}|${detail}`)
    .digest('hex')
    .slice(0, 32);
}

export function audit(
  identityId: string,
  role: BrahmaRole,
  action: string,
  result: AuditEvent['result'],
  detail: string,
): AuditEvent {
  seq += 1;
  const ts = new Date().toISOString();
  const hash = computeHash(lastHash, seq, ts, action, detail);
  const ev: AuditEvent = { seq, ts, identityId, role, action, result, detail, prevHash: lastHash, hash };
  lastHash = hash;
  buffer.push(ev);
  if (buffer.length > MAX_IN_MEMORY) buffer.splice(0, buffer.length - MAX_IN_MEMORY);
  try {
    fs.appendFileSync(AUDIT_FILE, `${JSON.stringify(ev)}\n`, 'utf-8');
  } catch {
    /* ignore write error on read-only FS */
  }
  return ev;
}

export function listAudit(limit = 100): AuditEvent[] {
  return buffer.slice(-Math.min(limit, MAX_IN_MEMORY)).reverse();
}

/** Verify the hash chain integrity. Returns { ok, brokenAt? } */
export function verifyChain(): { ok: boolean; brokenAt?: number; count: number } {
  let prev = 'GENESIS';
  for (const ev of buffer) {
    const expected = computeHash(prev, ev.seq, ev.ts, ev.action, ev.detail);
    if (expected !== ev.hash || ev.prevHash !== prev) {
      return { ok: false, brokenAt: ev.seq, count: buffer.length };
    }
    prev = ev.hash;
  }
  return { ok: true, count: buffer.length };
}

export function auditStats() {
  return {
    total: buffer.length,
    lastSeq: seq,
    lastHash,
    file: AUDIT_FILE,
    chainOk: verifyChain().ok,
  };
}
