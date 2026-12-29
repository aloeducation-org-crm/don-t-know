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
import { migrateLegacyFile, readTextFile, restrictFilePermissions, stateFilePath } from './paths.ts';
import { withFileLock } from './store.ts';

const LEGACY_AUDIT_FILE = '/tmp/alo-brahma-audit.jsonl';
const AUDIT_FILE = process.env.BRAHMA_AUDIT_FILE?.trim() || stateFilePath('brahma-audit.jsonl');
const AUDIT_LOCK_FILE = `${AUDIT_FILE}.lock`;
const MAX_IN_MEMORY = 500;

let seq = 0;
let lastHash = 'GENESIS';
let fileOffset = 0;
const buffer: AuditEvent[] = [];
let corruptLines = 0;
let failedWrites = 0;
let syncErrors = 0;
let loadedFrom = 'memory';

// Migrate a legacy /tmp audit file into the application data dir. The old
// file is copied, never deleted, so no audit history is lost.
if (!process.env.BRAHMA_AUDIT_FILE?.trim() && !fs.existsSync(AUDIT_FILE) && fs.existsSync(LEGACY_AUDIT_FILE)) {
  const m = migrateLegacyFile(LEGACY_AUDIT_FILE, AUDIT_FILE);
  if (m.migrated) {
    console.log(`[BRAHMA] Migrated legacy audit file ${LEGACY_AUDIT_FILE} → ${AUDIT_FILE} (${m.bytes} bytes).`);
  } else if (m.reason && m.reason !== 'no legacy file') {
    console.error(`[BRAHMA] Legacy audit migration failed: ${m.reason}`);
  }
}
restrictFilePermissions(AUDIT_FILE);

// Load chain head from disk. Corrupt lines are counted and reported, never
// silently discarded without a trace.
if (fs.existsSync(AUDIT_FILE)) {
  const read = readTextFile(AUDIT_FILE);
  if (read.ok) {
    const rawBuf = fs.readFileSync(AUDIT_FILE);
    const lastNl = rawBuf.lastIndexOf(0x0a);
    fileOffset = lastNl >= 0 ? lastNl + 1 : 0;
    const lines = read.text.trim().split('\n').filter(Boolean);
    for (const line of lines.slice(-MAX_IN_MEMORY)) {
      try {
        const ev = JSON.parse(line) as AuditEvent;
        buffer.push(ev);
        if (ev.seq >= seq) { seq = ev.seq; lastHash = ev.hash; }
      } catch {
        corruptLines++;
      }
    }
    loadedFrom = 'file';
    if (corruptLines > 0) {
      console.error(`[BRAHMA] Audit file contains ${corruptLines} corrupt line(s) in the loaded window; they were skipped and are preserved on disk.`);
    }
  } else {
    console.error(`[BRAHMA] Audit file unreadable (${read.error}); continuing from in-memory chain. Corrupt file preserved.`);
  }
}

/**
 * Multi-process safety: before appending, absorb any complete lines other
 * processes added since our last read so seq/lastHash continue from the
 * true file head (prevents chain forks when e.g. tests + a dev server
 * share one audit file). Production runs ONE server process; this is
 * defense-in-depth, and a genuinely simultaneous write can still fork —
 * verifyChain then reports the exact break point honestly.
 */
function syncFromDisk(): void {
  try {
    const size = fs.statSync(AUDIT_FILE).size;
    if (size <= fileOffset) return;
    const fd = fs.openSync(AUDIT_FILE, 'r');
    const len = size - fileOffset;
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, fileOffset);
    fs.closeSync(fd);
    const lastNl = buf.lastIndexOf(0x0a);
    if (lastNl < 0) return; // only a partial line so far — retry next append
    const complete = buf.subarray(0, lastNl + 1);
    fileOffset += complete.length;
    for (const line of complete.toString('utf-8').split('\n').filter(Boolean)) {
      try {
        const ev = JSON.parse(line) as AuditEvent;
        if (!buffer.some((b) => b.seq === ev.seq)) buffer.push(ev);
        if (ev.seq >= seq) { seq = ev.seq; lastHash = ev.hash; }
      } catch { /* skip malformed/partial line */ }
    }
    if (buffer.length > MAX_IN_MEMORY) buffer.splice(0, buffer.length - MAX_IN_MEMORY);
  } catch {
    // File unavailable (read-only FS / raced delete): keep the in-memory
    // head. Counted in auditStats() so the condition is observable.
    syncErrors++;
  }
}

function computeHash(prevHash: string, seq: number, ts: string, action: string, detail: string): string {
  return crypto
    .createHash('sha256')
    .update(`${prevHash}|${seq}|${ts}|${action}|${detail}`)
    .digest('hex')
    .slice(0, 32);
}

function repairTornTailUnlocked(): void {
  try {
    if (!fs.existsSync(AUDIT_FILE)) return;
    const size = fs.statSync(AUDIT_FILE).size;
    if (size <= fileOffset) return;
    const fd = fs.openSync(AUDIT_FILE, 'r+');
    try {
      const tailLen = size - fileOffset;
      const tailBuf = Buffer.alloc(tailLen);
      fs.readSync(fd, tailBuf, 0, tailLen, fileOffset);
      // Only a torn tail if the final byte is not '\n'
      if (tailBuf[tailBuf.length - 1] === 0x0a) return;
      const lastNl = tailBuf.lastIndexOf(0x0a);
      const tornStart = lastNl >= 0 ? fileOffset + lastNl + 1 : fileOffset;
      const tornBytes = tailBuf.subarray(lastNl >= 0 ? lastNl + 1 : 0);
      if (tornBytes.length > 0) {
        try {
          fs.writeFileSync(`${AUDIT_FILE}.torn-${Date.now()}.bin`, tornBytes, { mode: 0o600 });
        } catch { /* best-effort forensic archive */ }
      }
      fs.ftruncateSync(fd, tornStart);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
  } catch { /* ignore on read-only FS */ }
}

export function audit(
  identityId: string,
  role: BrahmaRole,
  action: string,
  result: AuditEvent['result'],
  detail: string,
): AuditEvent {
  const buildAndWrite = (): AuditEvent => {
    syncFromDisk();
    repairTornTailUnlocked();
    seq += 1;
    const ts = new Date().toISOString();
    const hash = computeHash(lastHash, seq, ts, action, detail);
    const ev: AuditEvent = { seq, ts, identityId, role, action, result, detail, prevHash: lastHash, hash };
    lastHash = hash;
    buffer.push(ev);
    if (buffer.length > MAX_IN_MEMORY) buffer.splice(0, buffer.length - MAX_IN_MEMORY);
    try {
      const line = `${JSON.stringify(ev)}\n`;
      const fd = fs.openSync(AUDIT_FILE, 'a', 0o600);
      try {
        fs.writeFileSync(fd, line, 'utf-8');
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      restrictFilePermissions(AUDIT_FILE);
      fileOffset += Buffer.byteLength(line);
    } catch (e) {
      // Persistence failure is explicit: counted and logged, never silent.
      failedWrites++;
      console.error(`[BRAHMA] Audit write failed (${AUDIT_FILE}): ${e instanceof Error ? e.message : String(e)}`);
    }
    return ev;
  };
  try {
    return withFileLock(AUDIT_LOCK_FILE, buildAndWrite);
  } catch {
    return buildAndWrite();
  }
}

export function listAudit(limit = 100): AuditEvent[] {
  syncFromDisk();
  return buffer.slice(-Math.min(limit, MAX_IN_MEMORY)).reverse();
}

/**
 * Verify hash-chain integrity over the in-memory window.
 * When the window starts at seq 1 it verifies the FULL chain from GENESIS
 * (`fullChain:true`). When the window is a suffix (buffer cap reached), it
 * anchors at the first buffered event's prevHash and verifies every
 * internal link + hash — `fullChain:false` is reported honestly instead of
 * a false break. A real fork/tamper inside the window still fails with the
 * exact `brokenAt` seq.
 */
export function verifyChain(): { ok: boolean; brokenAt?: number; count: number; fullChain: boolean; anchoredFromSeq?: number } {
  syncFromDisk();
  if (!buffer.length) return { ok: true, count: 0, fullChain: true };
  const fullChain = buffer[0].seq === 1 && buffer[0].prevHash === 'GENESIS';
  let prev = buffer[0].prevHash;
  for (const ev of buffer) {
    const expected = computeHash(prev, ev.seq, ev.ts, ev.action, ev.detail);
    if (expected !== ev.hash || ev.prevHash !== prev) {
      return { ok: false, brokenAt: ev.seq, count: buffer.length, fullChain };
    }
    prev = ev.hash;
  }
  return { ok: true, count: buffer.length, fullChain, anchoredFromSeq: buffer[0].seq };
}

export function auditStats() {
  return {
    total: buffer.length,
    lastSeq: seq,
    lastHash,
    file: AUDIT_FILE,
    loadedFrom,
    corruptLines,
    failedWrites,
    syncErrors,
    chainOk: verifyChain().ok,
  };
}
