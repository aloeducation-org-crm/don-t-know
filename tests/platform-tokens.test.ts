/**
 * Capability-token regression suite (npm run test:platform:tokens).
 * Exercises the real authoritative gateway: expiry, scope, tamper detection,
 * replay refusal, owner revocation, secret rotation, fail-closed production behaviour,
 * and that secrets never appear in output.
 */
import './helpers/isolateData.ts';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { check, randomHex, REPO, summary } from './helpers/serverHarness.ts';

const SECRET_A = randomHex(32); // 64 chars, valid
const SECRET_B = randomHex(32);

function probe(env: Record<string, string | undefined>, op: string, input?: Record<string, string>): { out: Record<string, unknown>; raw: string } {
  const childEnv: NodeJS.ProcessEnv = { ...process.env, BRAHMA_HMAC_SECRET: undefined, BRAHMA_TOKEN_SECRET: undefined, NODE_ENV: 'development' };
  for (const [k, v] of Object.entries(env)) {
    if (v === undefined) delete childEnv[k]; else childEnv[k] = v;
  }
  const args = ['--import', 'tsx', path.join(REPO, 'tests/helpers/tokenProbe.ts'), op];
  if (input) args.push(JSON.stringify(input));
  const r = spawnSync(process.execPath, args, { cwd: REPO, env: childEnv, encoding: 'utf-8', timeout: 120_000 });
  const raw = `${r.stdout}${r.stderr}`;
  const line = r.stdout.trim().split('\n').pop() ?? '{}';
  return { out: JSON.parse(line) as Record<string, unknown>, raw };
}

async function main() {
  process.env.BRAHMA_HMAC_SECRET = SECRET_A;
  delete process.env.BRAHMA_TOKEN_SECRET;
  process.env.NODE_ENV = 'development';
  const g = await import('../server/brahma/securityGateway.ts');

  // ---- configured secret ----
  check('config: issuance enabled with a 64-char secret', g.capabilityIssuanceEnabled());
  check('config: status reports mode=configured and never the value', g.tokenSecretStatus().mode === 'configured' && !JSON.stringify(g.tokenSecretStatus()).includes(SECRET_A));

  // ---- issue / verify ----
  const t = g.issueCapabilityToken('deploy_production', 'apr-001', 300);
  const ok = g.verifyCapabilityToken(t, 'deploy_production');
  check('token: valid token verifies and carries approvalId', ok.ok === true && ok.approvalId === 'apr-001', JSON.stringify(ok));
  check('token: wrong action is refused (scope)', g.verifyCapabilityToken(t, 'delete_all').reason.includes('scope mismatch'));
  check('token: malformed token refused', g.verifyCapabilityToken('nodot', 'deploy_production').reason.includes('Malformed'));

  const [payload, sig] = t.split('.');
  const forged = Buffer.from(JSON.stringify({ action: 'deploy_production', approvalId: 'apr-evil', exp: Math.floor(Date.now() / 1000) + 300, jti: 'x' })).toString('base64url');
  check('token: tampered payload rejected (signature)', g.verifyCapabilityToken(`${forged}.${sig}`, 'deploy_production').reason.includes('signature invalid'));
  check('token: tampered signature rejected', g.verifyCapabilityToken(`${payload}.${sig.slice(0, -2)}AA`, 'deploy_production').ok === false);

  const expired = g.issueCapabilityToken('deploy_production', 'apr-002', -5);
  check('token: expired token refused', g.verifyCapabilityToken(expired, 'deploy_production').reason.includes('expired'));

  // ---- replay ----
  const once = g.issueCapabilityToken('restart_service', 'apr-003', 300);
  check('replay: non-consuming verify is repeatable', g.verifyCapabilityToken(once, 'restart_service').ok && g.verifyCapabilityToken(once, 'restart_service').ok);
  check('replay: first consuming use succeeds', g.verifyCapabilityToken(once, 'restart_service', { consume: true }).ok === true);
  check('replay: second use refused', g.verifyCapabilityToken(once, 'restart_service', { consume: true }).reason.includes('replay'));

  // ---- revocation ----
  const rev = g.issueCapabilityToken('rollback', 'apr-004', 300);
  const badRevoke = g.revokeCapabilityToken(`${forged}.${sig}`);
  check('revoke: forged token cannot be revoked by anyone', badRevoke.ok === false);
  check('revoke: owner revocation succeeds for a valid token', g.revokeCapabilityToken(rev).ok === true);
  check('revoke: revoked token is refused everywhere', g.verifyCapabilityToken(rev, 'rollback').reason.includes('revoked'));

  // ---- secret rotation invalidates old tokens (separate process = new secret) ----
  const rotated = probe({ BRAHMA_HMAC_SECRET: SECRET_B }, 'verify', { token: t, action: 'deploy_production' });
  check('rotation: token signed with old secret is invalid after rotation', String((rotated.out.result as { reason?: string })?.reason).includes('signature invalid'), JSON.stringify(rotated.out));
  const sameSecret = probe({ BRAHMA_HMAC_SECRET: SECRET_A }, 'verify', { token: t, action: 'deploy_production' });
  check('rotation: same secret in a new process still verifies the token', (sameSecret.out.result as { ok?: boolean })?.ok === true, JSON.stringify(sameSecret.out));

  // ---- fail-closed: short secret ----
  const short = probe({ BRAHMA_HMAC_SECRET: 'too-short-secret' }, 'issue', { action: 'x', approvalId: 'y' });
  check('fail-closed: secret shorter than 32 chars disables issuance', typeof short.out.thrown === 'string' && String(short.out.thrown).includes('disabled'), JSON.stringify(short.out));
  check('fail-closed: short-secret output never echoes the value', !short.raw.includes('too-short-secret'));

  // ---- fail-closed: production without secret ----
  const prodNo = probe({ NODE_ENV: 'production', BRAHMA_HMAC_SECRET: undefined }, 'status');
  const prodStatus = prodNo.out.status as { mode?: string } | undefined;
  check('fail-closed: production without secret -> issuance disabled', prodNo.out.enabled === false && prodStatus?.mode === 'disabled-production', JSON.stringify(prodNo.out));
  const prodIssue = probe({ NODE_ENV: 'production', BRAHMA_HMAC_SECRET: undefined }, 'issue', { action: 'x', approvalId: 'y' });
  check('fail-closed: production issue throws instead of signing', typeof prodIssue.out.thrown === 'string', JSON.stringify(prodIssue.out));
  const prodVerify = probe({ NODE_ENV: 'production', BRAHMA_HMAC_SECRET: undefined }, 'verify', { token: t, action: 'deploy_production' });
  check('fail-closed: production verify refuses every token', (prodVerify.out.result as { ok?: boolean })?.ok === false);

  // ---- dev ephemeral secret: random per process, never a fixed default ----
  const devA = probe({ NODE_ENV: 'development', BRAHMA_HMAC_SECRET: undefined }, 'issue', { action: 'x', approvalId: 'y' });
  const devB = probe({ NODE_ENV: 'development', BRAHMA_HMAC_SECRET: undefined }, 'issue', { action: 'x', approvalId: 'y' });
  const devStatus = probe({ NODE_ENV: 'development', BRAHMA_HMAC_SECRET: undefined }, 'status');
  check('dev: no secret -> ephemeral-dev mode (issuance enabled)', (devStatus.out.status as { mode?: string })?.mode === 'ephemeral-dev');
  check('dev: two processes produce different tokens (random secret, not a constant)', typeof devA.out.token === 'string' && devA.out.token !== devB.out.token);
  const crossCheck = probe({ NODE_ENV: 'development', BRAHMA_HMAC_SECRET: undefined }, 'verify', { token: String(devA.out.token), action: 'x' });
  check('dev: token from one process is not accepted by another', (crossCheck.out.result as { ok?: boolean })?.ok === false);

  summary('platform-tokens');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
