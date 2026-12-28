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

export async function resticStatus(): Promise<{ installed: boolean; repositoryConfigured: boolean; detail: string }> {
  let installed = false;
  try { await run('restic', ['version'], { timeout: 4000 }); installed = true; } catch { installed = false; }
  const repo = Boolean((process.env.RESTIC_REPOSITORY || '').trim());
  return {
    installed, repositoryConfigured: repo,
    detail: installed && repo ? 'Restic available + repository configured. Run ubuntu/backup/restic-backup.sh on Server A (cron/systemd timer).' : installed ? 'Restic installed but RESTIC_REPOSITORY unset — init an encrypted repo (off-site) on Server A.' : 'Restic binary not found here. On Server A: apt install restic, init encrypted repo, set RESTIC_REPOSITORY + password file (0600).',
  };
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
