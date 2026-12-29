/**
 * ALO BRAHMA — Backup (Stage 12/13). Two real paths:
 * 1) snapshot: exports store+memory+skills+audit-head into a hashed JSON
 *    bundle under DATA_DIR/backups (works everywhere).
 * 2) restic: only when `restic` binary + RESTIC_REPOSITORY configured —
 *    otherwise BLOCKED with exact reason. Restore drill = snapshot re-read
 *    + hash verification (isolated temp copy, never overwrites live data).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DATA_DIR, getStore, newId, sha256, transactStore, type BackupRecord } from './store.ts';
import { listMemories } from './memoryEngine.ts';
import { audit, auditStats } from './audit.ts';

const run = promisify(execFile);
const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const DEFAULT_RETENTION = 30;

function deriveEncryptionKey(): Buffer | null {
  const raw = (process.env.BACKUP_ENCRYPTION_KEY || '').trim();
  if (!raw) return null;
  return crypto.createHash('sha256').update(raw).digest();
}

function encryptBundle(plaintext: string, key: Buffer): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(plaintext, 'utf-8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    encrypted: true,
    alg: 'aes-256-gcm',
    iv: iv.toString('base64url'),
    tag: tag.toString('base64url'),
    ciphertext: ct.toString('base64url'),
    plaintextSha256: sha256(plaintext),
  });
}

function decryptBundle(envelope: { iv: string; tag: string; ciphertext: string }, key: Buffer): string {
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.iv, 'base64url'));
  decipher.setAuthTag(Buffer.from(envelope.tag, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext, 'base64url')), decipher.final()]).toString('utf-8');
}

function enforceSnapshotRetention(): number {
  const keep = Math.max(1, Number(process.env.BACKUP_RETENTION_COUNT || DEFAULT_RETENTION) || DEFAULT_RETENTION);
  if (!fs.existsSync(BACKUP_DIR)) return 0;
  const files = fs.readdirSync(BACKUP_DIR)
    .filter((n) => n.startsWith('brahma-snapshot-') && n.endsWith('.json'))
    .map((n) => ({ name: n, full: path.join(BACKUP_DIR, n), mtime: fs.statSync(path.join(BACKUP_DIR, n)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  let removed = 0;
  for (const f of files.slice(keep)) {
    try { fs.unlinkSync(f.full); removed++; } catch { /* ignore */ }
  }
  return removed;
}

export async function createSnapshot(by: string): Promise<BackupRecord> {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const aStats = auditStats();
  const memories = listMemories();
  const payload = {
    createdAt: new Date().toISOString(),
    storeVersion: getStore().version,
    auditHead: { lastSeq: aStats.lastSeq, lastHash: aStats.lastHash, chainOk: aStats.chainOk },
    store: getStore(),
    memories,
    note: 'Snapshot bundle includes BrahmaStore (conversations, approvals, tasks, MCP registry) and Memory Vault entries.',
  };
  const plaintext = JSON.stringify(payload);
  const checksum = sha256(plaintext);
  const encKey = deriveEncryptionKey();
  const onDisk = encKey
    ? encryptBundle(plaintext, encKey)
    : JSON.stringify({ encrypted: false, sha256: checksum, payload });
  const file = `brahma-snapshot-${Date.now()}-${crypto.randomBytes(2).toString('hex')}.json`;
  const target = path.join(BACKUP_DIR, file);
  const tmp = `${target}.tmp-${process.pid}`;
  const fd = fs.openSync(tmp, 'w', 0o600);
  try {
    fs.writeFileSync(fd, onDisk, 'utf-8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, target);
  const pruned = enforceSnapshotRetention();
  const rec: BackupRecord = {
    id: newId('bak'), ts: payload.createdAt, kind: 'snapshot', ok: true, file, sha256: checksum,
    detail: `Snapshot ${file} (${onDisk.length} bytes, encrypted=${Boolean(encKey)}, auditSeq=${aStats.lastSeq}, pruned=${pruned})`,
  };
  transactStore((s) => { s.backups = [rec, ...s.backups].slice(0, 50); });
  audit(by, 'owner', 'backup:snapshot', 'allowed', rec.detail);
  return rec;
}

/** Restic binary: RESTIC_BIN override (e.g. /tmp/restic-bin/restic in sandbox drills), else PATH. */
export function resticBin(): string { return (process.env.RESTIC_BIN || 'restic').trim(); }

function resticConfig(): { ok: boolean; error?: string; repo: string; hasPassword: boolean } {
  const repo = (process.env.RESTIC_REPOSITORY || '').trim();
  const hasPassword = Boolean((process.env.RESTIC_PASSWORD || '').trim()) || Boolean((process.env.RESTIC_PASSWORD_FILE || '').trim());
  if (!repo) return { ok: false, error: 'RESTIC_REPOSITORY not set (e.g. /path/to/encrypted-repo or sftp:host:repo).', repo, hasPassword };
  if (!hasPassword) return { ok: false, error: 'Neither RESTIC_PASSWORD nor RESTIC_PASSWORD_FILE set. Restic repo password must come from server env/secret store (0600 file), never committed.', repo, hasPassword };
  return { ok: true, repo, hasPassword };
}

async function resticRun(args: string[], timeoutMs = 180000): Promise<{ ok: boolean; stdout: string; stderr: string; ms: number }> {
  const t0 = Date.now();
  const env: Record<string, string> = {};
  for (const k of ['PATH', 'HOME', 'LANG', 'RESTIC_REPOSITORY', 'RESTIC_PASSWORD', 'RESTIC_PASSWORD_FILE']) {
    if (process.env[k]) env[k] = process.env[k] as string;
  }
  try {
    const { stdout, stderr } = await run(resticBin(), args, { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, env });
    return { ok: true, stdout: stdout.slice(0, 20000), stderr: stderr.slice(0, 4000), ms: Date.now() - t0 };
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message?: string };
    return { ok: false, stdout: (err.stdout || '').slice(0, 20000), stderr: (err.stderr || err.message || '').slice(0, 4000), ms: Date.now() - t0 };
  }
}

export async function resticStatus(): Promise<{ installed: boolean; version?: string; repositoryConfigured: boolean; detail: string }> {
  let installed = false; let version: string | undefined;
  try { const r = await resticRun(['version'], 4000); installed = r.ok; version = r.stdout.split('\n')[0]?.trim(); } catch { installed = false; }
  const repo = Boolean((process.env.RESTIC_REPOSITORY || '').trim());
  return {
    installed, version, repositoryConfigured: repo,
    detail: installed && repo ? `Restic ${version || ''} available + repository configured.` : installed ? 'Restic installed but RESTIC_REPOSITORY unset — init an encrypted repo (off-site) on Server A.' : 'Restic binary not found here (RESTIC_BIN). On Server A: apt install restic, init encrypted repo, set RESTIC_REPOSITORY + password file (0600).',
  };
}

export async function resticInit(): Promise<{ ok: boolean; detail: string }> {
  const cfg = resticConfig();
  if (!cfg.ok) return { ok: false, detail: cfg.error || 'Restic not configured.' };
  const r = await resticRun(['init'], 60000);
  const text = r.stdout + r.stderr;
  if (r.ok || /already initialized/i.test(text)) return { ok: true, detail: `Encrypted restic repository ready at ${cfg.repo}.` };
  return { ok: false, detail: `restic init failed: ${r.stderr.slice(0, 300)}` };
}

const RESTIC_EXCLUDE_DIRS = ['workspaces', 'restores', 'node_modules'];
export async function resticBackup(by: string, paths?: string[]): Promise<{ ok: boolean; record?: BackupRecord; detail: string }> {
  const cfg = resticConfig();
  if (!cfg.ok) return { ok: false, detail: cfg.error || 'Restic not configured.' };
  const targets: string[] = [];
  if (paths && paths.length) {
    for (const p of paths.slice(0, 20)) {
      const abs = path.resolve(p);
      const dataRoot = path.resolve(DATA_DIR);
      if (abs !== dataRoot && !abs.startsWith(dataRoot + path.sep)) return { ok: false, detail: `Refused: backup path '${p}' is outside the BRAHMA data dir. Only owner data under DATA_DIR is backed up by this endpoint.` };
      if (!fs.existsSync(abs)) return { ok: false, detail: `Backup path not found: ${p}` };
      targets.push(abs);
    }
  } else {
    targets.push(DATA_DIR);
  }
  const args = ['backup', '--tag', 'brahma', ...RESTIC_EXCLUDE_DIRS.map((d) => `--exclude=${d}`), ...targets];
  const r = await resticRun(args, 600000);
  if (!r.ok) return { ok: false, detail: `restic backup failed: ${r.stderr.slice(0, 400)}` };
  const idMatch = r.stdout.match(/snapshot\s+([0-9a-f]{8,})/i) || r.stderr.match(/saved.*snapshot|snapshot\s+([0-9a-f]{8,})/i);
  const rec: BackupRecord = { id: newId('bak'), ts: new Date().toISOString(), kind: 'restic', ok: true, detail: `Restic snapshot ${idMatch?.[1] || '(see snapshots)'} of ${targets.join(', ')} (${r.ms}ms)` };
  transactStore((s) => { s.backups = [rec, ...s.backups].slice(0, 50); });
  audit(by, 'owner', 'backup:restic', 'allowed', rec.detail);
  return { ok: true, record: rec, detail: rec.detail };
}

export async function resticSnapshots(): Promise<{ ok: boolean; count: number; latest?: { id: string; time: string }; detail: string }> {
  const cfg = resticConfig();
  if (!cfg.ok) return { ok: false, count: 0, detail: cfg.error || 'Restic not configured.' };
  const r = await resticRun(['snapshots', '--json'], 60000);
  if (!r.ok) return { ok: false, count: 0, detail: `restic snapshots failed: ${r.stderr.slice(0, 300)}` };
  try {
    const arr = JSON.parse(r.stdout) as Array<{ id: string; time: string }>;
    const latest = arr.length ? arr[arr.length - 1] : undefined;
    return { ok: true, count: arr.length, latest: latest ? { id: latest.id.slice(0, 12), time: latest.time } : undefined, detail: `${arr.length} snapshot(s) in repository.` };
  } catch { return { ok: false, count: 0, detail: 'Could not parse restic snapshots output.' }; }
}

/** Restore to an ISOLATED directory under DATA_DIR/restores — never over live data. */
export async function resticRestore(snapshotId?: string): Promise<{ ok: boolean; targetDir?: string; restoredFile?: string; sections?: number; bytes?: number; detail: string }> {
  const cfg = resticConfig();
  if (!cfg.ok) return { ok: false, detail: cfg.error || 'Restic not configured.' };
  const id = snapshotId && /^[0-9a-f]{8,64}$/i.test(snapshotId) ? snapshotId : 'latest';
  const restoreRoot = path.resolve(DATA_DIR, 'restores');
  const targetDir = path.join(restoreRoot, `restic-${Date.now()}`);
  const resolvedTarget = path.resolve(targetDir);
  if (!resolvedTarget.startsWith(restoreRoot + path.sep)) return { ok: false, detail: 'Refused: restore target escapes the isolated restores directory.' };
  fs.mkdirSync(resolvedTarget, { recursive: true });
  const r = await resticRun(['restore', id, '--target', resolvedTarget], 600000);
  if (!r.ok) return { ok: false, detail: `restic restore failed: ${r.stderr.slice(0, 400)}` };
  // Integrity: locate the store file in the restored tree and parse it.
  let found: string | null = null;
  const walk = (d: string, depth: number) => {
    if (found || depth > 8) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (e.name === 'brahma-store.json') { found = p; return; }
      if (found) return;
    }
  };
  try { walk(resolvedTarget, 0); } catch { /* ignore */ }
  if (!found) return { ok: false, targetDir: resolvedTarget, detail: 'Restore completed but brahma-store.json not found in restored tree — integrity check FAILED. Live data untouched.' };
  try {
    const json = fs.readFileSync(found as string, 'utf-8');
    const parsed = JSON.parse(json);
    const sections = Object.keys(parsed).length;
    const bytes = Buffer.byteLength(json);
    return { ok: true, targetDir: resolvedTarget, restoredFile: found as string, sections, bytes, detail: `Restore drill PASS: snapshot ${id} → isolated ${resolvedTarget}. brahma-store.json parsed (${sections} sections, ${bytes} bytes, sha256 ${sha256(json).slice(0, 12)}…). Live data untouched — diff the isolated copy before any manual promotion.` };
  } catch (e) {
    return { ok: false, targetDir: resolvedTarget, detail: `Restored store file FAILED integrity parse: ${e instanceof Error ? e.message : String(e)}. Live data untouched.` };
  }
}

export async function resticCheck(): Promise<{ ok: boolean; detail: string }> {
  const cfg = resticConfig();
  if (!cfg.ok) return { ok: false, detail: cfg.error || 'Restic not configured.' };
  const r = await resticRun(['check'], 300000);
  return { ok: r.ok, detail: r.ok ? 'restic check: repository structure verified OK.' : `restic check FAILED: ${r.stderr.slice(0, 400)}` };
}

export async function verifySnapshotRestore(file: string): Promise<{ ok: boolean; detail: string; entries?: number; memoryCount?: number; encrypted?: boolean; checksumMatch?: boolean; auditSeq?: number }> {
  const base = path.basename(file);
  const p = path.join(BACKUP_DIR, base);
  if (!fs.existsSync(p)) return { ok: false, detail: 'Snapshot file not found.' };
  try {
    const raw = fs.readFileSync(p, 'utf-8');
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    let payload: Record<string, unknown>;
    let actualSha = '';
    let expectedSha = '';
    let encrypted = false;

    if (parsed.encrypted === true) {
      encrypted = true;
      const key = deriveEncryptionKey();
      if (!key) return { ok: false, encrypted: true, detail: 'Snapshot is AES-256-GCM encrypted, but BACKUP_ENCRYPTION_KEY is not set.' };
      const plaintext = decryptBundle(parsed as { iv: string; tag: string; ciphertext: string }, key);
      actualSha = sha256(plaintext);
      expectedSha = String(parsed.plaintextSha256 || '');
      payload = JSON.parse(plaintext) as Record<string, unknown>;
    } else if (parsed.encrypted === false && parsed.payload && typeof parsed.payload === 'object') {
      payload = parsed.payload as Record<string, unknown>;
      actualSha = sha256(JSON.stringify(payload));
      expectedSha = String(parsed.sha256 || '');
    } else {
      // Legacy un-enveloped snapshot
      payload = parsed;
      actualSha = sha256(raw);
      const rec = getStore().backups.find((b) => b.file === base);
      expectedSha = rec?.sha256 || actualSha;
    }

    const storeObj = (payload.store && typeof payload.store === 'object' ? payload.store : {}) as Record<string, unknown>;
    const entries = Object.keys(storeObj).length;
    const memoryCount = Array.isArray(payload.memories) ? payload.memories.length : 0;
    const checksumMatch = Boolean(expectedSha) && actualSha === expectedSha;
    const auditHead = payload.auditHead as { lastSeq?: number } | undefined;
    const ok = checksumMatch && entries > 0;
    return {
      ok, entries, memoryCount, encrypted, checksumMatch, auditSeq: auditHead?.lastSeq,
      detail: ok
        ? `Restore drill (isolated read): checksumMatch=true, encrypted=${encrypted}, store sections=${entries}, memories=${memoryCount}, auditSeq=${auditHead?.lastSeq ?? 'n/a'}, sha256=${actualSha.slice(0, 12)}…. Live data untouched.`
        : `Restore drill FAILED: checksumMatch=${checksumMatch}, entries=${entries}. Live data untouched.`,
    };
  } catch (e) { return { ok: false, detail: `Restore drill FAILED (parse/decrypt): ${e instanceof Error ? e.message : String(e)}` }; }
}

export function listBackups() { return getStore().backups; }
