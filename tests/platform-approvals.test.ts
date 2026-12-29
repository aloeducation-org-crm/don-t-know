/**
 * Approval-integrity suite (npm run test:platform:approvals).
 * Exercises the real approvals + capability gateway against a temp data dir:
 * side-effect-free policy evaluation, owner-only decisions, payload-hash binding,
 * single-use tokens, time-limited approvals, rejection, cross-process survival
 * (restart simulation) and fail-closed behaviour on a corrupted approval store.
 */
import './helpers/isolateData.ts';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { check, randomHex, REPO, summary } from './helpers/serverHarness.ts';

const SECRET = randomHex(32);
const dataDir = process.env.ALO_DATA_DIR as string;
process.env.BRAHMA_HMAC_SECRET = SECRET;
delete process.env.BRAHMA_TOKEN_SECRET;
process.env.NODE_ENV = 'development';
process.env.BRAHMA_APPROVALS_FILE = path.join(dataDir, 'approvals.json');
process.env.BRAHMA_CAPABILITY_FILE = path.join(dataDir, 'capability.json');

const ctx = { ip: '127.0.0.1', userAgent: 'suite', server: 'A' as const, mode: 'standard' as const };
const owner = { id: 'owner', role: 'owner', source: 'owner-token', context: ctx } as const;
const agent = { id: 'agent:developer-ai', role: 'agent', source: 'agent:developer-ai', context: ctx } as const;

async function main() {
  const approvals = await import('../server/brahma/approvals.ts');
  const { classifyPreview } = await import('../server/brahma/orchestrator.ts');
  const { payloadDigest, canonicalJson, createApproval, decideApproval, authorizeApprovedExecution, listApprovals, getApproval } = approvals;

  // ---- canonical hashing ----
  check('hash: canonical JSON ignores key order', canonicalJson({ b: 1, a: { d: 2, c: 3 } }) === canonicalJson({ a: { c: 3, d: 2 }, b: 1 }));
  check('hash: payload digest changes with any payload byte', payloadDigest('x', { a: 1 }) !== payloadDigest('x', { a: 2 }) && payloadDigest('x', { a: 1 }) !== payloadDigest('y', { a: 1 }));

  // ---- side-effect-free evaluation ----
  const before = listApprovals().length;
  for (let i = 0; i < 5; i++) classifyPreview('restart service brahma-testsvc');
  check('evaluate: classifyPreview creates no approval', listApprovals().length === before);

  // ---- creation is explicit; AI/agent cannot approve ----
  const req = createApproval(agent as never, 'restart service brahma-testsvc', 'approval', 'suite', { service: 'brahma-testsvc' });
  check('create: approval pending with payloadHash and expiry', req.status === 'pending' && req.payloadHash.length === 64 && Date.parse(req.expiresAt) > Date.now());
  const selfApprove = decideApproval(req.id, agent as never, true, 'self');
  check('agent: cannot self-approve (owner-only)', selfApprove.ok === false && selfApprove.code === 'OWNER_REQUIRED');
  check('agent: refused approval leaves request pending', getApproval(req.id)?.status === 'pending');

  // ---- owner approval issues one bound token ----
  const dec = decideApproval(req.id, owner as never, true, 'approved');
  check('owner: approval issues a capability token', dec.ok === true && typeof dec.capabilityToken === 'string' && dec.capabilityToken.length > 20);
  const token = dec.capabilityToken as string;
  const decideAgain = decideApproval(req.id, owner as never, true, 'twice');
  check('owner: an approval cannot be decided twice', decideAgain.ok === false && decideAgain.code === 'NOT_PENDING');

  // ---- payload-hash binding: changed payload refused and token NOT consumed ----
  const action = 'restart service brahma-testsvc';
  const tampered = authorizeApprovedExecution(token, action, { service: 'other-svc' });
  check('bind: changed payload refused before execution', tampered.ok === false && /payload/i.test(tampered.reason));
  check('bind: refused payload does not consume the token', getApproval(req.id)?.status === 'approved');
  const wrongAction = authorizeApprovedExecution(token, 'restart service evil', { service: 'brahma-testsvc' });
  check('bind: wrong action refused', wrongAction.ok === false);

  // ---- single-use execution with the approved payload ----
  const run1 = authorizeApprovedExecution(token, action, { service: 'brahma-testsvc' });
  check('execute: approved payload authorized once', run1.ok === true && run1.approvalId === req.id);
  check('execute: approval marked executed', getApproval(req.id)?.status === 'executed');
  const run2 = authorizeApprovedExecution(token, action, { service: 'brahma-testsvc' });
  check('execute: replay of the same token refused', run2.ok === false);

  // ---- unbound (legacy) tokens: the execution gate must never accept them ----
  const { issueCapabilityToken, verifyCapabilityToken } = await import('../server/brahma/securityGateway.ts');
  const unboundAction = 'restart service brahma-testsvc';
  const unboundPayload = { service: 'brahma-testsvc' };
  const unbound = issueCapabilityToken(unboundAction, 'apr-unbound', 300); // no payloadHash => unbound
  const unboundRun = authorizeApprovedExecution(unbound, unboundAction, unboundPayload);
  check('unbound: execution gate refuses a token with no payload binding', unboundRun.ok === false, unboundRun.reason);
  const bound = issueCapabilityToken(unboundAction, 'apr-bound', 300, { payloadHash: payloadDigest(unboundAction, unboundPayload) });
  const boundNoHash = verifyCapabilityToken(bound, unboundAction);
  check('bound: payload-bound token presented without a payload hash is refused', boundNoHash.ok === false && /must be presented/.test(boundNoHash.reason), boundNoHash.reason);
  const boundOk = verifyCapabilityToken(bound, unboundAction, { payloadHash: payloadDigest(unboundAction, unboundPayload) });
  check('bound: the same token verifies with the matching payload hash', boundOk.ok === true, boundOk.reason);

  // ---- rejection ----
  const rej = createApproval(agent as never, 'deploy production release now', 'approval', 'suite reject', {});
  const rd = decideApproval(rej.id, owner as never, false, 'no');
  check('reject: owner rejection recorded, no token', rd.ok === true && rd.capabilityToken === undefined && getApproval(rej.id)?.status === 'rejected');
  const rejExec = authorizeApprovedExecution(rd.capabilityToken || 'x.y', 'deploy production release now', {});
  check('reject: rejected request cannot execute', rejExec.ok === false);

  // ---- time limits: expired pending request cannot be approved ----
  const exp = createApproval(agent as never, 'backup snapshot now', 'approval', 'suite expiry', {});
  const storeFile = process.env.BRAHMA_APPROVALS_FILE as string;
  const raw = JSON.parse(fs.readFileSync(storeFile, 'utf-8')) as { approvals: Record<string, { expiresAt: string }> };
  raw.approvals[exp.id].expiresAt = new Date(Date.now() - 1000).toISOString();
  fs.writeFileSync(storeFile, JSON.stringify(raw, null, 2));
  check('expiry: stale pending request reads as expired', getApproval(exp.id)?.status === 'expired');
  const lateDecision = decideApproval(exp.id, owner as never, true, 'late');
  check('expiry: expired request cannot be approved', lateDecision.ok === false && lateDecision.code === 'NOT_PENDING');

  // ---- restart survival: approval and token made in another process ----
  const childScript = [
    `const a = await import(${JSON.stringify('file://' + path.join(REPO, 'server/brahma/approvals.ts'))});`,
    `const owner = ${JSON.stringify(owner)};`,
    `const agent = ${JSON.stringify(agent)};`,
    "const r = a.createApproval(agent, 'restart service brahma-testsvc', 'approval', 'cross-process', { service: 'brahma-testsvc' });",
    "const d = a.decideApproval(r.id, owner, true, 'cross-process');",
    "console.log('XPROC::' + JSON.stringify({ id: r.id, token: d.capabilityToken }));",
  ].join('\n');
  const scriptPath = path.join(REPO, 'data', `approvals-xproc-${Date.now()}.ts`);
  fs.writeFileSync(scriptPath, childScript, 'utf-8');
  const child = spawnSync(process.execPath, ['--import', 'tsx', scriptPath], { cwd: REPO, encoding: 'utf-8', timeout: 120_000, env: { ...process.env } });
  try { fs.unlinkSync(scriptPath); } catch { /* best effort */ }
  const line = (child.stdout || '').split('\n').find((l) => l.startsWith('XPROC::'));
  const xp = line ? (JSON.parse(line.slice('XPROC::'.length)) as { id: string; token: string }) : { id: '', token: '' };
  check('restart: child process created and approved a request', Boolean(xp.id && xp.token), (child.stderr || '').slice(0, 200));
  const xpRun = authorizeApprovedExecution(xp.token, 'restart service brahma-testsvc', { service: 'brahma-testsvc' });
  check('restart: parent process authorizes the child-issued token (durable state)', xpRun.ok === true, xpRun.reason);
  check('restart: child-issued token is single-use across processes', authorizeApprovedExecution(xp.token, 'restart service brahma-testsvc', { service: 'brahma-testsvc' }).ok === false);

  // ---- corruption: fail closed, never silently overwritten ----
  const corrupt = '{ "version": 1, "approvals": { broken';
  fs.writeFileSync(storeFile, corrupt, 'utf-8');
  let threw = false;
  try { createApproval(agent as never, 'backup snapshot now', 'approval', 'should fail', {}); } catch { threw = true; }
  check('corruption: approval creation refused on an unreadable store', threw);
  check('corruption: corrupt file preserved, not overwritten', fs.readFileSync(storeFile, 'utf-8') === corrupt);
  check('corruption: decision refused, store untouched', (() => { try { decideApproval('apr-none', owner as never, true, ''); return false; } catch { return fs.readFileSync(storeFile, 'utf-8') === corrupt; } })());

  summary('platform-approvals');
}

main().catch((e) => { console.error(e); process.exit(1); });
