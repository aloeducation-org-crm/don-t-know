/**
 * Unified test runner (`npm test`). Runs every suite as its own process with a
 * fresh temporary ALO_DATA_DIR, so no run touches the real data directory or
 * shared /tmp state. Exits non-zero if any suite fails.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SUITES = [
  'tests/brahma-security.test.ts',
  'tests/brahma.test.ts',
  'tests/brahma-integration.test.ts',
  'tests/brahma-gaps.test.ts',
  'tests/brahma-production.test.ts',
  'tests/brahma-rag.test.ts',
  'tests/brahma-evolution.test.ts',
  'tests/brahma-master.test.ts',
  'tests/brahma-extensions.test.ts',
  'tests/platform-server.test.ts',
  'tests/platform-tokens.test.ts',
  'tests/platform-persistence.test.ts',
  'tests/platform-approvals.test.ts',
  'tests/platform-conversation.test.ts',
  'tests/platform-dashboard-adapters.test.ts',
];

function runSuite(file: string): Promise<{ file: string; code: number | null; ms: number }> {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alo-suite-'));
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ['--import', 'tsx', path.join(REPO, file)], {
      cwd: REPO,
      // OCR models are read-only provisioned assets (ubuntu/install-ocr-data.sh), not state.
      env: { ...process.env, ALO_DATA_DIR: dataDir, OCR_DATA_DIR: process.env.OCR_DATA_DIR || path.join(REPO, 'data', 'ocr-data') },
      stdio: 'inherit',
    });
    child.on('exit', (code) => {
      try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* best effort */ }
      resolve({ file, code, ms: Date.now() - started });
    });
  });
}

async function main() {
  const only = process.argv.slice(2);
  const suites = only.length ? SUITES.filter((s) => only.some((o) => s.includes(o))) : SUITES;
  const results: Array<{ file: string; code: number | null; ms: number }> = [];
  for (const file of suites) {
    console.log(`\n==> ${file}`);
    results.push(await runSuite(file));
  }
  console.log('\n==> Summary');
  for (const r of results) {
    console.log(`${r.code === 0 ? 'PASS' : 'FAIL'}  ${r.file}  (${(r.ms / 1000).toFixed(1)}s, exit ${r.code})`);
  }
  const failed = results.filter((r) => r.code !== 0);
  console.log(`\n${results.length - failed.length}/${results.length} suites passed`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
