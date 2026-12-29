/**
 * ALO BRAHMA — persistent-state locations + safe writes.
 *
 * Production state must never live in /tmp (world-writable, wiped on reboot,
 * readable by unrelated local users). Everything persistent belongs in the
 * application data directory:
 *
 *   1. ALO_DATA_DIR        (preferred; same dir as brahma-store.json)
 *   2. BRAHMA_DATA_DIR     (legacy override)
 *   3. <cwd>/data          (gitignored default)
 *
 * Files are created 0600 and directories 0700. Writes are atomic
 * (temp file + fsync + rename) so an interrupted write can never leave a
 * half-written registry/store behind.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const DEFAULT_DIR_MODE = 0o700;
export const DEFAULT_FILE_MODE = 0o600;

let cachedDir: string | null = null;

/** Resolve (and memoize) the application data directory. */
export function dataDir(): string {
  if (cachedDir) return cachedDir;
  const explicit = (process.env.ALO_DATA_DIR || '').trim();
  const legacy = (process.env.BRAHMA_DATA_DIR || '').trim();
  cachedDir = path.resolve(explicit || legacy || path.join(process.cwd(), 'data'));
  return cachedDir;
}

/** Test hook: forget the memoized directory (call before changing env). */
export function resetDataDirCache(): void {
  cachedDir = null;
}

/** Create the data dir with owner-only permissions (best effort). */
export function ensureDataDir(dir: string = dataDir()): string {
  fs.mkdirSync(dir, { recursive: true, mode: DEFAULT_DIR_MODE });
  try {
    fs.chmodSync(dir, DEFAULT_DIR_MODE);
  } catch {
    /* some filesystems (e.g. certain mounts) reject chmod — non-fatal */
  }
  return dir;
}

/** Absolute path for a named state file inside the data dir. */
export function stateFilePath(name: string): string {
  return path.join(ensureDataDir(), name);
}

/**
 * Atomically write a file: write a unique temp file in the same directory,
 * fsync it, rename over the target, then enforce 0600. The temp name is
 * randomized so concurrent writers never collide.
 */
export function atomicWriteFileSync(file: string, data: string | Buffer, mode: number = DEFAULT_FILE_MODE): void {
  const dir = path.dirname(file);
  // Create the directory if needed, but never chmod an existing caller directory.
  fs.mkdirSync(dir, { recursive: true, mode: DEFAULT_DIR_MODE });
  const tmp = path.join(dir, `.${path.basename(file)}.tmp-${process.pid}-${crypto.randomBytes(6).toString('hex')}`);
  const fd = fs.openSync(tmp, 'wx', mode);
  try {
    fs.writeFileSync(fd, data);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  try {
    fs.chmodSync(tmp, mode);
  } catch {
    /* best effort */
  }
  fs.renameSync(tmp, file);
}

/** Read a UTF-8 file, returning an explicit error instead of throwing. */
export function readTextFile(file: string): { ok: true; text: string } | { ok: false; error: string } {
  try {
    return { ok: true, text: fs.readFileSync(file, 'utf-8') };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Read + parse a JSON state file.
 * Corruption is reported explicitly (`ok:false`) — callers must never
 * silently treat a corrupt file as "empty" and overwrite it.
 */
export function readJsonFile<T>(file: string): { ok: true; value: T } | { ok: false; error: string } {
  const read = readTextFile(file);
  if (!read.ok) return read;
  try {
    return { ok: true, value: JSON.parse(read.text) as T };
  } catch (e) {
    return { ok: false, error: `Invalid JSON in ${file}: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/**
 * Move a legacy state file into the data dir without deleting the original.
 * Used to migrate the old /tmp registry/audit/state files. Returns a
 * structured report so the caller can log/audit it.
 */
export function migrateLegacyFile(legacyPath: string, newPath: string): {
  migrated: boolean;
  reason?: string;
  bytes?: number;
} {
  try {
    if (fs.existsSync(newPath)) return { migrated: false, reason: 'destination already exists' };
    if (!fs.existsSync(legacyPath)) return { migrated: false, reason: 'no legacy file' };
    const text = fs.readFileSync(legacyPath, 'utf-8');
    atomicWriteFileSync(newPath, text);
    let bytes = Buffer.byteLength(text);
    try {
      fs.chmodSync(newPath, DEFAULT_FILE_MODE);
    } catch {
      /* best effort */
    }
    return { migrated: true, bytes };
  } catch (e) {
    return { migrated: false, reason: e instanceof Error ? e.message : String(e) };
  }
}

/** Best-effort tightening of permissions on an existing state file. */
export function restrictFilePermissions(file: string, mode: number = DEFAULT_FILE_MODE): void {
  try {
    if (fs.existsSync(file)) fs.chmodSync(file, mode);
  } catch {
    /* best effort */
  }
}

/** Rename a corrupt file aside so it is preserved for forensics, never deleted. */
export function quarantineCorruptFile(file: string): { ok: boolean; quarantinedTo?: string; error?: string } {
  try {
    if (!fs.existsSync(file)) return { ok: false, error: 'file does not exist' };
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dest = `${file}.corrupt-${stamp}`;
    fs.renameSync(file, dest);
    restrictFilePermissions(dest);
    return { ok: true, quarantinedTo: dest };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
