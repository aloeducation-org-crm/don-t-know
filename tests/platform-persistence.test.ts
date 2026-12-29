/**
 * Persistence regression suite (npm run test:platform:persistence).
 * Covers atomic writes, interrupted-write safety, corrupt-state quarantine,
 * non-destructive legacy migration, owner-only file modes, and an end-to-end
 * MCP registry round trip across two real server restarts.
 */
import './helpers/isolateData.ts';
import fs from 'node:fs';
import path from 'node:path';
import { atomicWriteFileSync, migrateLegacyFile, quarantineCorruptFile, readJsonFile, dataDir } from '../server/brahma/paths.ts';
import { check, http, randomHex, startServer, summary, tmpDir } from './helpers/serverHarness.ts';

const mode = (f: string) => (fs.statSync(f).mode & 0o777).toString(8);

async function main() {
  const work = tmpDir('alo-persist');

  // ---------- atomic write primitives ----------
  const f = path.join(work, 'state.json');
  atomicWriteFileSync(f, '{"v":1}');
  check('atomic: content written exactly', fs.readFileSync(f, 'utf-8') === '{"v":1}');
  check('atomic: file mode is 0600', mode(f) === '600', mode(f));
  atomicWriteFileSync(f, '{"v":2}');
  check('atomic: overwrite replaces content', fs.readFileSync(f, 'utf-8') === '{"v":2}');
  check('atomic: no temp files left behind after success', fs.readdirSync(work).every((n) => !n.includes('.tmp-')));

  // Interrupted write: the target directory refuses new files, so the write fails mid-protocol.
  // The previously committed content must survive untouched (never a half-written file).
  const dirRO = path.join(work, 'ro');
  fs.mkdirSync(dirRO, { mode: 0o700 });
  const guarded = path.join(dirRO, 'guarded.json');
  atomicWriteFileSync(guarded, '{"committed":true}');
  fs.chmodSync(dirRO, 0o500);
  let threw = false;
  try { atomicWriteFileSync(guarded, '{"committed":false,"partial":'); } catch { threw = true; }
  fs.chmodSync(dirRO, 0o700);
  check('interrupted: failing write reports an error', threw);
  check('interrupted: previous committed content is intact', fs.readFileSync(guarded, 'utf-8') === '{"committed":true}');

  // ---------- corruption handling ----------
  const corrupt = path.join(work, 'corrupt.json');
  const corruptBytes = '{"truncated": [1, 2, ';
  fs.writeFileSync(corrupt, corruptBytes, { mode: 0o644 });
  const read = readJsonFile<unknown>(corrupt);
  check('corrupt: readJsonFile returns an explicit error (no throw)', read.ok === false && typeof read.error === 'string');
  const q = quarantineCorruptFile(corrupt);
  check('corrupt: quarantine moves the bad file aside', q.ok === true && !fs.existsSync(corrupt) && !!q.quarantinedTo && fs.existsSync(q.quarantinedTo));
  check('corrupt: quarantined bytes are preserved exactly', q.quarantinedTo ? fs.readFileSync(q.quarantinedTo, 'utf-8') === corruptBytes : false);
  check('corrupt: quarantined copy is owner-only (0600)', q.quarantinedTo ? mode(q.quarantinedTo) === '600' : false);

  // ---------- legacy migration is copy-only and never overwrites ----------
  const legacy = path.join(work, 'legacy.json');
  const dest = path.join(work, 'migrated.json');
  fs.writeFileSync(legacy, '{"legacy":true}');
  const m1 = migrateLegacyFile(legacy, dest);
  check('migrate: legacy content copied to new location', m1.migrated === true && fs.readFileSync(dest, 'utf-8') === '{"legacy":true}');
  check('migrate: legacy original is kept (copy, not move)', fs.existsSync(legacy));
  fs.writeFileSync(dest, '{"newer":true}');
  const m2 = migrateLegacyFile(legacy, dest);
  check('migrate: existing destination is never overwritten', m2.migrated === false && fs.readFileSync(dest, 'utf-8') === '{"newer":true}');

  // ---------- data directory ----------
  const dd = dataDir();
  check('datadir: resolves to the isolated ALO_DATA_DIR', dd === path.resolve(String(process.env.ALO_DATA_DIR)));
  check('datadir: directory is owner-only (0700)', mode(dd) === '700', mode(dd));

  // ---------- end-to-end: MCP registry survives restarts; corrupt registry is preserved ----------
  const OWNER = `persist-${randomHex(12)}`;
  const regDir = tmpDir('alo-registry');
  const registry = path.join(regDir, 'mcp-registry.json');
  const env = { ALO_DATA_DIR: regDir, ALO_MCP_REGISTRY_FILE: registry, BRAHMA_OWNER_TOKEN: OWNER, BRAHMA_HMAC_SECRET: randomHex(32) };
  const projectId = `persist-${randomHex(3)}`;

  const s1 = await startServer(env);
  const created = await http(s1.base, 'POST', '/api/mcp/projects', { token: OWNER, body: { id: projectId, name: 'Persistence Probe' } });
  check('registry: owner can create a project (2xx)', created.status === 200 || created.status === 201, `got ${created.status} ${created.text.slice(0, 120)}`);
  check('registry: file written with owner-only mode (0600)', fs.existsSync(registry) && mode(registry) === '600', fs.existsSync(registry) ? mode(registry) : 'missing');
  await s1.stop();

  const s2 = await startServer(env);
  const listed = await http(s2.base, 'GET', '/api/mcp/projects', { token: OWNER });
  const ids = ((listed.json.projects as Array<{ id: string }>) ?? []).map((p) => p.id);
  check('registry: project persists across a full server restart', ids.includes(projectId), `ids=${ids.join(',')}`);
  await s2.stop();

  fs.writeFileSync(registry, '{"projects": [ {"id": "alo-core"'); // interrupted/corrupt write
  const s3 = await startServer(env);
  const afterCorrupt = await http(s3.base, 'GET', '/api/mcp/projects', { token: OWNER });
  const ids3 = ((afterCorrupt.json.projects as Array<{ id: string }>) ?? []).map((p) => p.id);
  check('registry: corrupt file -> server still starts with defaults', afterCorrupt.status === 200 && ids3.includes('alo-core'));
  check('registry: corrupt file is preserved, not overwritten', fs.readdirSync(regDir).some((n) => n.startsWith('mcp-registry.json.corrupt-')));
  check('registry: startup log names the preserved file', /MCP registry corrupt .*Preserved as/.test(s3.output()));
  await s3.stop();

  // ---------- zara state: corrupt file is preserved and defaults load ----------
  const zaraDir = tmpDir('alo-zara');
  const zaraFile = path.join(zaraDir, 'zara-state.json');
  const zaraBytes = '{"memories": [';
  fs.writeFileSync(zaraFile, zaraBytes);
  const s4 = await startServer({ ...env, ALO_ZARA_STATE_FILE: zaraFile, ALO_MCP_REGISTRY_FILE: path.join(regDir, 'other-registry.json') });
  const zara = await http(s4.base, 'GET', '/api/capabilities/summary', { token: OWNER });
  check('zara: corrupt state -> capabilities endpoint still answers', zara.status === 200, `got ${zara.status}`);
  const zaraPreserved = fs.readdirSync(zaraDir).some((n) => fs.readFileSync(path.join(zaraDir, n), 'utf-8') === zaraBytes);
  check('zara: corrupt state bytes preserved on disk', zaraPreserved);
  await s4.stop();

  summary('platform-persistence');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
