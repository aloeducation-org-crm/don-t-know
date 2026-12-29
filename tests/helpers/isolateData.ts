/**
 * Side-effect import (must be the FIRST import of a suite): points ALO_DATA_DIR at
 * a fresh temp directory before any server module resolves its state paths, and
 * removes it when the process exits. Keeps test runs out of the real data dir and /tmp.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'alo-test-data-'));
process.env.ALO_DATA_DIR = dir;
process.on('exit', () => {
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* best effort */ }
});
