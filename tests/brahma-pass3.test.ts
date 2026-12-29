/**
 * ALO BRAHMA — Pass 3 Production Acceptance Verification Suite
 * Run: npm run test:brahma:pass3 (tsx)
 *
 * Proves with real child processes, disk corruption, HTTP router requests,
 * encrypted backup round-trips, and stubbed provider error responses:
 *  1. True multi-process race on consuming the SAME single-use capability token (strictly 1 succeeds)
 *  2. True multi-process concurrent approval creation (zero lost updates)
 *  3. True multi-process concurrent audit.jsonl appends (monotonic unique seq, chain intact)
 *  4. Fail-closed store corruption recovery (with backup + FATAL in NODE_ENV=production without backup)
 *  5. Approval persistence across reload, payload tamper rejection & capability payloadHash binding
 *  6. Backup AES-256-GCM encryption, missing/wrong key refusal, checksum tamper detection & retention pruning
 *  7. Privileged service.restart recovery metadata (rollbackEligible=false, autoRollbackPerformed=false, recoveryActions)
 *  8. Router token-mode security (401 guest on owner-private GETs, 200 on 3 unchanged public GETs, /ready storeHealth)
 *  9. AI provider egress default-off & secret redaction on upstream HTTP error responses
 */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';

const BASE_TMP = `/tmp/alo-brahma-pass3-${Date.now()}`;
fs.mkdirSync(BASE_TMP, { recursive: true });
const STORE_DIR = path.join(BASE_TMP, 'main');
const AUDIT_FILE = path.join(STORE_DIR, 'audit.jsonl');
const STORE_FILE = path.join(STORE_DIR, 'brahma-store.json');
const OWNER_TOKEN = 'pass3-owner-token-9876543210-secure';

process.env.ALO_DATA_DIR = STORE_DIR;
process.env.BRAHMA_AUDIT_FILE = AUDIT_FILE;
process.env.BRAHMA_OWNER_TOKEN = OWNER_TOKEN;
delete process.env.ALO_ALLOW_CLOUD_EGRESS;
delete process.env.BACKUP_ENCRYPTION_KEY;
delete process.env.BACKUP_RETENTION_COUNT;

const { reloadStore, getStoreHealth, getStore, transactStore } = await import('../server/brahma/store.ts');
const { createApproval, decideApproval, listApprovals, reloadApprovals } = await import('../server/brahma/approvals.ts');
const { issueCapabilityToken, verifyCapabilityToken } = await import('../server/brahma/securityGateway.ts');
const { verifyChain } = await import('../server/brahma/audit.ts');
const { createSnapshot, verifySnapshotRestore } = await import('../server/brahma/backup.ts');
const { executeHostOperation } = await import('../server/brahma/hostExecutor.ts');
const { egressAllowed, testProvider } = await import('../server/brahma/providers.ts');
const { createBrahmaRouter } = await import('../server/brahma/router.ts');
import type { BrahmaIdentity } from '../server/brahma/types.ts';

const owner: BrahmaIdentity = {
  id: 'owner-pass3',
  role: 'owner',
  source: 'owner-token',
  context: { ip: '127.0.0.1', userAgent: 'pass3-test', server: 'A', mode: 'eco' },
};

const TSX_BIN = path.resolve(process.cwd(), 'node_modules', '.bin', 'tsx');
function runChildScript(code: string, env: Record<string, string>): Promise<{ code: number | null; stdout: string; stderr: string }> {
  const wrapped = `(async () => {\n${code}\n})().catch((e) => { console.error(e); process.exit(1); });`;
  return new Promise((resolve) => {
    const child = spawn(TSX_BIN, ['-e', wrapped], {
      cwd: process.cwd(),
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c) => { stdout += String(c); });
    child.stderr.on('data', (c) => { stderr += String(c); });
    child.on('close', (exitCode) => resolve({ code: exitCode, stdout, stderr }));
  });
}

let passed = 0;
const test = async (name: string, fn: () => void | Promise<void>) => {
  await fn();
  passed++;
  console.log(`ok - ${name}`);
};

try {
  // 1. Multi-process race: 6 processes simultaneously consume the SAME single-use capability token
  await test('multi-process: exactly 1 of 6 racing processes consumes a single-use token', async () => {
    const token = issueCapabilityToken('race:restart:nginx', 'apr-race-1', 300);
    const workers = 6;
    const childCode = `
      const { verifyCapabilityToken } = await import('./server/brahma/securityGateway.ts');
      const res = verifyCapabilityToken(${JSON.stringify(token)}, 'race:restart:nginx', { consume: true });
      console.log(JSON.stringify(res));
    `;
    const results = await Promise.all(
      Array.from({ length: workers }, () =>
        runChildScript(childCode, {
          ALO_DATA_DIR: STORE_DIR,
          BRAHMA_AUDIT_FILE: AUDIT_FILE,
          BRAHMA_OWNER_TOKEN: OWNER_TOKEN,
        }),
      ),
    );
    const parsed = results.map((r) => {
      assert.equal(r.code, 0, `Worker failed: ${r.stderr}`);
      return JSON.parse(r.stdout.trim().split('\n').pop() || '{}') as { ok: boolean; reason?: string };
    });
    const winners = parsed.filter((p) => p.ok).length;
    const losers = parsed.filter((p) => !p.ok).length;
    assert.equal(winners, 1, `Expected strictly 1 token winner, got ${winners}: ${JSON.stringify(parsed)}`);
    assert.equal(losers, workers - 1);
  });

  // 2. Multi-process concurrent approvals: zero lost updates
  await test('multi-process: 6 concurrent approval writers produce zero lost updates', async () => {
    const before = reloadApprovals().length;
    const workers = 6;
    const results = await Promise.all(
      Array.from({ length: workers }, (_, i) =>
        runChildScript(
          `
          const { createApproval } = await import('./server/brahma/approvals.ts');
          const id = { id: 'mp-${i}', role: 'owner', source: 'owner-token', context: { ip: '127.0.0.1', userAgent: 'mp', server: 'A', mode: 'eco' } };
          const a = createApproval(id, 'mp:action:${i}', 'approval', 'Concurrent approval ${i}', { idx: ${i} });
          console.log(JSON.stringify({ id: a.id }));
          `,
          {
            ALO_DATA_DIR: STORE_DIR,
            BRAHMA_AUDIT_FILE: AUDIT_FILE,
            BRAHMA_OWNER_TOKEN: OWNER_TOKEN,
          },
        ),
      ),
    );
    const createdIds = results.map((r) => {
      assert.equal(r.code, 0, `Approval worker failed: ${r.stderr}`);
      return (JSON.parse(r.stdout.trim().split('\n').pop() || '{}') as { id: string }).id;
    });
    const afterList = reloadApprovals();
    assert.equal(afterList.length, before + workers, 'Lost update detected across concurrent approval writers!');
    for (const cid of createdIds) {
      assert.ok(afterList.some((a) => a.id === cid), `Missing approval ${cid} after concurrent writes`);
    }
  });

  // 3. Multi-process concurrent audit appends: monotonic unique seq + valid hash chain
  await test('multi-process: concurrent audit appends keep unique monotonic seq & valid SHA-256 chain', async () => {
    const auditDir = path.join(BASE_TMP, 'audit-mp');
    fs.mkdirSync(auditDir, { recursive: true });
    const mpAudit = path.join(auditDir, 'audit.jsonl');
    const workers = 5;
    const perWorker = 4;
    const results = await Promise.all(
      Array.from({ length: workers }, (_, w) =>
        runChildScript(
          `
          const { audit } = await import('./server/brahma/audit.ts');
          for (let j = 0; j < ${perWorker}; j++) {
            audit('worker-${w}', 'owner', 'mp:audit', 'info', 'w=${w} j=' + j);
          }
          console.log('DONE');
          `,
          { ALO_DATA_DIR: auditDir, BRAHMA_AUDIT_FILE: mpAudit },
        ),
      ),
    );
    for (const r of results) assert.equal(r.code, 0, `Audit worker failed: ${r.stderr}`);
    const check = await runChildScript(
      `
      const { verifyChain } = await import('./server/brahma/audit.ts');
      const fs = await import('node:fs');
      const lines = fs.readFileSync(${JSON.stringify(mpAudit)}, 'utf-8').trim().split('\\n').map(l => JSON.parse(l));
      const seqs = lines.map(l => l.seq);
      const unique = new Set(seqs).size;
      console.log(JSON.stringify({ count: lines.length, unique, min: Math.min(...seqs), max: Math.max(...seqs), chain: verifyChain() }));
      `,
      { ALO_DATA_DIR: auditDir, BRAHMA_AUDIT_FILE: mpAudit },
    );
    assert.equal(check.code, 0, check.stderr);
    const out = JSON.parse(check.stdout.trim().split('\n').pop() || '{}') as {
      count: number; unique: number; min: number; max: number; chain: { ok: boolean; fullChain: boolean };
    };
    assert.equal(out.count, workers * perWorker);
    assert.equal(out.unique, workers * perWorker);
    assert.equal(out.min, 1);
    assert.equal(out.max, workers * perWorker);
    assert.equal(out.chain.ok, true);
    assert.equal(out.chain.fullChain, true);
  });

  // 4. Corruption recovery: valid last-good recovers & archives corrupt; production without backup throws FATAL
  await test('corruption: recovers from last-good backup and preserves corrupt archive', async () => {
    const recDir = path.join(BASE_TMP, 'corrupt-recover');
    fs.mkdirSync(recDir, { recursive: true });
    const seed = await runChildScript(
      `
      const { transactStore } = await import('./server/brahma/store.ts');
      transactStore((s) => { s.customerKb.push({ id: 'kb-seed', question: 'Q', answer: 'A', updatedAt: new Date().toISOString() }); });
      console.log('SEEDED');
      `,
      { ALO_DATA_DIR: recDir, BRAHMA_AUDIT_FILE: path.join(recDir, 'audit.jsonl') },
    );
    assert.equal(seed.code, 0, seed.stderr);

    // Corrupt primary store file
    fs.writeFileSync(path.join(recDir, 'brahma-store.json'), '{broken-json!!!', 'utf-8');
    const recover = await runChildScript(
      `
      const { getStoreHealth, getStore } = await import('./server/brahma/store.ts');
      console.log(JSON.stringify({ health: getStoreHealth(), kbCount: getStore().customerKb.length }));
      `,
      { ALO_DATA_DIR: recDir, BRAHMA_AUDIT_FILE: path.join(recDir, 'audit.jsonl'), NODE_ENV: 'production' },
    );
    assert.equal(recover.code, 0, recover.stderr);
    const rOut = JSON.parse(recover.stdout.trim().split('\n').pop() || '{}') as { health: { status: string; corruptArchive?: string }; kbCount: number };
    assert.equal(rOut.health.status, 'recovered-from-backup');
    assert.equal(rOut.kbCount, 1);
    assert.ok(rOut.health.corruptArchive && fs.existsSync(rOut.health.corruptArchive));
  });

  await test('corruption: NODE_ENV=production throws FATAL when no valid backup exists', async () => {
    const fatalDir = path.join(BASE_TMP, 'corrupt-fatal');
    fs.mkdirSync(fatalDir, { recursive: true });
    fs.writeFileSync(path.join(fatalDir, 'brahma-store.json'), '{corrupted-no-backup', 'utf-8');
    const fatal = await runChildScript(
      `await import('./server/brahma/store.ts');`,
      { ALO_DATA_DIR: fatalDir, BRAHMA_AUDIT_FILE: path.join(fatalDir, 'audit.jsonl'), NODE_ENV: 'production' },
    );
    assert.notEqual(fatal.code, 0, 'Expected production startup to fail closed on corrupt store with no backup');
    assert.match(fatal.stderr, /FATAL:.*corrupted/i);
    const archived = fs.readdirSync(fatalDir).some((n) => n.startsWith('brahma-store.corrupt-'));
    assert.equal(archived, true, 'Expected corrupt file archive to be preserved');
  });

  // 5. Approval payload tamper rejection + capability payloadHash binding
  await test('approvals: tampered payload is rejected fail-closed and payloadHash is enforced on token', () => {
    const apr = createApproval(owner, 'service.restart', 'approval', 'Restart nginx safely', { service: 'nginx' });
    // Tamper payload directly on disk
    const raw = JSON.parse(fs.readFileSync(STORE_FILE, 'utf-8')) as { approvals: Array<{ id: string; payload: Record<string, unknown> }> };
    const hit = raw.approvals.find((a) => a.id === apr.id);
    assert.ok(hit);
    hit.payload.service = 'sshd'; // silent privilege swap attempt
    fs.writeFileSync(STORE_FILE, JSON.stringify(raw, null, 2), 'utf-8');
    reloadStore();

    const decided = decideApproval(apr.id, owner, true, 'looks fine');
    assert.equal(decided.ok, false);
    assert.match(decided.error || '', /integrity|tamper/i);
    const storedAfter = listApprovals().find((a) => a.id === apr.id);
    assert.equal(storedAfter?.status, 'rejected');

    // Legitimate approval binds payloadHash into capability token
    const goodApr = createApproval(owner, 'service.restart', 'approval', 'Restart caddy', { service: 'caddy' });
    const goodDecided = decideApproval(goodApr.id, owner, true, 'approved');
    assert.equal(goodDecided.ok, true);
    const boundHash = goodDecided.request?.payloadHash;
    assert.ok(boundHash);
    const cap = issueCapabilityToken('service.restart', goodApr.id, 300, { payloadHash: boundHash });
    assert.equal(verifyCapabilityToken(cap, 'service.restart', { payloadHash: 'wrong-hash' }).ok, false);
    assert.equal(verifyCapabilityToken(cap, 'service.restart', { payloadHash: boundHash, consume: true }).ok, true);
  });

  // 6. Backup AES-256-GCM encryption, checksum tamper detection & retention pruning
  await test('backup: encrypted snapshot, missing/wrong key refusal, checksum tamper fail & retention', async () => {
    process.env.BACKUP_ENCRYPTION_KEY = 'pass3-super-secret-backup-key';
    const encRec = await createSnapshot('pass3-owner');
    assert.equal(encRec.ok, true);
    assert.match(encRec.detail, /encrypted=true/);

    const encPath = path.join(STORE_DIR, 'backups', encRec.file!);
    const diskJson = JSON.parse(fs.readFileSync(encPath, 'utf-8')) as { encrypted: boolean; ciphertext?: string };
    assert.equal(diskJson.encrypted, true);
    assert.ok(diskJson.ciphertext && diskJson.ciphertext.length > 20);

    // Valid key passes
    const okRes = await verifySnapshotRestore(encRec.file!);
    assert.equal(okRes.ok, true);
    assert.equal(okRes.encrypted, true);
    assert.equal(okRes.checksumMatch, true);

    // Wrong key fails
    process.env.BACKUP_ENCRYPTION_KEY = 'wrong-key';
    assert.equal((await verifySnapshotRestore(encRec.file!)).ok, false);

    // Missing key fails
    delete process.env.BACKUP_ENCRYPTION_KEY;
    assert.equal((await verifySnapshotRestore(encRec.file!)).ok, false);

    // Plaintext checksum tamper fails
    process.env.BACKUP_RETENTION_COUNT = '2';
    const plain1 = await createSnapshot('pass3-owner');
    const plain2 = await createSnapshot('pass3-owner');
    const plain3 = await createSnapshot('pass3-owner');
    assert.ok(plain1.file && plain2.file && plain3.file);
    const snapFiles = fs.readdirSync(path.join(STORE_DIR, 'backups')).filter((n) => n.startsWith('brahma-snapshot-') && n.endsWith('.json'));
    assert.equal(snapFiles.length, 2, `Expected retention=2 to prune older snapshots, found ${snapFiles.length}`);

    const tamperFile = path.join(STORE_DIR, 'backups', plain3.file);
    const tamperObj = JSON.parse(fs.readFileSync(tamperFile, 'utf-8')) as { payload: { note: string } };
    tamperObj.payload.note = 'TAMPERED!';
    fs.writeFileSync(tamperFile, JSON.stringify(tamperObj), 'utf-8');
    const tamperRes = await verifySnapshotRestore(plain3.file);
    assert.equal(tamperRes.ok, false);
    assert.equal(tamperRes.checksumMatch, false);
    delete process.env.BACKUP_RETENTION_COUNT;
  });

  // 7. Privileged service.restart recovery metadata
  await test('hostExecutor: service.restart reports rollbackEligible=false, failureClass & recoveryActions', async () => {
    process.env.HOST_EXECUTOR_SERVICES = 'alo-test-svc';
    try {
      const res = await executeHostOperation(owner, 'service.restart', { service: 'alo-test-svc', timeoutMs: 5000 });
      assert.equal(res.ok, false);
      assert.equal(res.data?.rollbackEligible, false);
      assert.equal(res.data?.autoRollbackPerformed, false);
      assert.equal(res.data?.requiresOwnerApprovalForRecovery, true);
      assert.ok(['timeout', 'unavailable', 'exited-nonzero', 'post-restart-unhealthy'].includes(String(res.data?.failureClass)));
      assert.ok(Array.isArray(res.data?.recoveryActions) && (res.data?.recoveryActions as unknown[]).length >= 2);
    } finally {
      delete process.env.HOST_EXECUTOR_SERVICES;
    }
  });

  // 8. Router token-mode security & unchanged 3 public GET routes
  await test('router: token mode blocks guest reads on owner-private GETs and keeps 3 public GETs open', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/brahma', createBrahmaRouter());
    const server = app.listen(0);
    await new Promise<void>((res) => server.once('listening', () => res()));
    const port = (server.address() as { port: number }).port;
    const base = `http://127.0.0.1:${port}/api/brahma`;

    try {
      const privatePaths = [
        '/executions', '/approvals', '/audit', '/audit/verify', '/memory',
        '/agent-tasks', '/servers/telemetry', '/servers/devices',
        '/providers', '/documents', '/backup/status',
        '/evolution/self-edit/proposals', '/privilege/requests', '/a2a/messages',
      ];
      for (const p of privatePaths) {
        const guestRes = await fetch(base + p);
        assert.equal(guestRes.status, 401, `Expected 401 for guest GET ${p}, got ${guestRes.status}`);
        const ownerRes = await fetch(base + p, { headers: { Authorization: `Bearer ${OWNER_TOKEN}` } });
        assert.equal(ownerRes.status, 200, `Expected 200 for owner GET ${p}, got ${ownerRes.status}`);
      }

      // 3 public GET routes left untouched per owner instruction
      for (const pub of ['/agent-card', '/host/executor/ops', '/evolution/metrics']) {
        const r = await fetch(base + pub);
        assert.equal(r.status, 200, `Expected 200 for unchanged public GET ${pub}, got ${r.status}`);
      }

      const readyRes = await fetch(`${base}/ready`);
      assert.equal(readyRes.status, 200);
      const readyJson = await readyRes.json() as { ok: boolean; storeHealth?: { status: string } };
      assert.equal(readyJson.ok, true);
      assert.ok(readyJson.storeHealth?.status);
    } finally {
      await new Promise<void>((res) => server.close(() => res()));
    }
  });

  // 9. AI Provider egress default-off & secret redaction on upstream HTTP errors
  await test('providers: ALO_ALLOW_CLOUD_EGRESS defaults off and upstream HTTP errors redact secrets', async () => {
    assert.equal(egressAllowed('personal').ok, false);
    assert.equal(egressAllowed('project').ok, false);
    assert.equal(egressAllowed('secret').ok, false);
    assert.equal(egressAllowed('public').ok, true);

    const leakedSecret = 'sk-proj-THISISALEAKEDTESTSECRETKEY1234567890';
    const stub = http.createServer((_req, res) => {
      res.statusCode = 401;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: `Invalid API key ${leakedSecret}` }));
    });
    stub.listen(0, '127.0.0.1');
    await new Promise<void>((res) => stub.once('listening', () => res()));
    const stubPort = (stub.address() as { port: number }).port;
    const prevBase = process.env.LITELLM_BASE_URL;
    const prevKey = process.env.LITELLM_API_KEY;
    process.env.LITELLM_BASE_URL = `http://127.0.0.1:${stubPort}`;
    process.env.LITELLM_API_KEY = leakedSecret;
    try {
      const out = await testProvider('litellm', 'test-model');
      assert.equal(out.ok, false);
      assert.equal((out.error || '').includes(leakedSecret), false, 'Secret leaked in provider test error!');
      const logged = getStore().providerUsage.find((u) => u.provider === 'openai-compat');
      assert.ok(logged);
      assert.equal((logged.error || '').includes(leakedSecret), false, 'Secret leaked in persisted providerUsage!');
    } finally {
      if (prevBase === undefined) delete process.env.LITELLM_BASE_URL; else process.env.LITELLM_BASE_URL = prevBase;
      if (prevKey === undefined) delete process.env.LITELLM_API_KEY; else process.env.LITELLM_API_KEY = prevKey;
      await new Promise<void>((res) => stub.close(() => res()));
    }

    assert.equal(getStoreHealth().status, 'ok');
    assert.equal(verifyChain().ok, true);
    transactStore(() => undefined, { persist: false });
  });

  console.log(`\nBRAHMA pass3 checks: ${passed} passed, 0 failed`);
} finally {
  fs.rmSync(BASE_TMP, { recursive: true, force: true });
}
