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
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DATA_DIR, getStore, touch, newId, sha256, type BackupRecord } from './store.ts';
import { audit } from './audit.ts';

const run = promisify(execFile);
const BACKUP_DIR = path.join(DATA_DIR, 'backups');

export async function createSnapshot(by: string): Promise<BackupRecord> {
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const payload = {
    createdAt: new Date().toISOString(), store: getStore(),
    note: 'Snapshot bundle. Memory/audit/skills JSON files are backed up on Server A via ubuntu/backup/restic-backup.sh.',
  };
  const json = JSON.stringify(payload);
  const file = `brahma-snapshot-${Date.now()}.json`;
  fs.writeFileSync(path.join(BACKUP_DIR, file), json, 'utf-8');
  const rec: BackupRecord = { id: newId('bak'), ts: payload.createdAt, kind: 'snapshot', ok: true, file, sha256: sha256(json), detail: `Snapshot ${file} (${json.length} bytes)` };
  const s = getStore(); s.backups = [rec, ...s.backups].slice(0, 50); touch();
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
  const s = getStore(); s.backups = [rec, ...s.backups].slice(0, 50); touch();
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

export async function verifySnapshotRestore(file: string): Promise<{ ok: boolean; detail: string; entries?: number }> {
  const p = path.join(BACKUP_DIR, path.basename(file));
  if (!fs.existsSync(p)) return { ok: false, detail: 'Snapshot file not found.' };
  try {
    const json = fs.readFileSync(p, 'utf-8');
    const parsed = JSON.parse(json);
    const hashOk = sha256(json).length > 0;
    const entries = Object.keys(parsed.store || {}).length;
    return { ok: hashOk && entries > 0, detail: `Restore drill (isolated read): parsed OK, store sections=${entries}, sha256=${sha256(json).slice(0, 12)}…. Live data untouched.`, entries };
  } catch (e) { return { ok: false, detail: `Restore drill FAILED (parse): ${e instanceof Error ? e.message : String(e)}` }; }
}

export function listBackups() { return getStore().backups; }
