/**
 * ALO BRAHMA — Isolated coding workspace (Stage 5).
 * Clone into data/workspaces/<id> (depth-1), edit only inside it, run only
 * allowlisted npm scripts with scrubbed env, show real git diff.
 * Push: never automatic — requires owner approval capability token, and
 * always pushes a NEW branch alo/brahma/<id> (never main/master).
 * Org allowlist: ALO_GITHUB_ALLOWED_ORGS (default aloeducation-org-crm).
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DATA_DIR, getStore, touch, newId, type WorkspaceRecord } from './store.ts';
import { audit } from './audit.ts';
import { redactSecrets } from './securityGateway.ts';
import { githubCreatePull, type CreatedPull } from './github.ts';

const run = promisify(execFile);
const WS_ROOT = path.join(DATA_DIR, 'workspaces');
const ALLOWED_ORGS = (process.env.ALO_GITHUB_ALLOWED_ORGS || 'aloeducation-org-crm').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const PROTECTED_BRANCHES = new Set(['main', 'master', 'develop', 'production']);
const ALLOWED_SCRIPTS = new Set(['test', 'lint', 'build', 'typecheck', 'check']);

function scrubEnv(extra: Record<string, string> = {}): Record<string, string> {
  return { PATH: process.env.PATH || '', HOME: DATA_DIR, LANG: 'C.UTF-8', CI: '1', NODE_ENV: 'test', npm_config_audit: 'false', ...extra };
}

export function assertRepoAllowed(owner: string, repo: string): { ok: boolean; error?: string } {
  if (!/^[A-Za-z0-9_.-]{1,100}$/.test(owner) || !/^[A-Za-z0-9_.-]{1,100}$/.test(repo)) return { ok: false, error: 'Invalid owner/repo format.' };
  if (!ALLOWED_ORGS.includes(owner.toLowerCase())) return { ok: false, error: `Org '${owner}' not in ALO_GITHUB_ALLOWED_ORGS allowlist (${ALLOWED_ORGS.join(', ')}).` };
  return { ok: true };
}

function gitEnvWithToken(): Record<string, string> {
  const token = (process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '').trim();
  const env = scrubEnv();
  if (token) {
    const basic = Buffer.from(`x-access-token:${token}`).toString('base64');
    env['GIT_CONFIG_COUNT'] = '1';
    env['GIT_CONFIG_KEY_0'] = 'http.extraHeader';
    env['GIT_CONFIG_VALUE_0'] = `AUTHORIZATION: basic ${basic}`;
  }
  return env;
}

async function exec(cmd: string, args: string[], cwd: string, env: Record<string, string>, timeoutMs: number): Promise<{ ok: boolean; stdout: string; stderr: string; ms: number }> {
  const t0 = Date.now();
  try {
    const { stdout, stderr } = await run(cmd, args, { cwd, env, timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 });
    return { ok: true, stdout: redactSecrets(stdout).slice(0, 30000), stderr: redactSecrets(stderr).slice(0, 8000), ms: Date.now() - t0 };
  } catch (e) {
    const err = e as { stdout?: string; stderr?: string; message?: string; killed?: boolean; signal?: string };
    return { ok: false, stdout: redactSecrets(err.stdout || '').slice(0, 30000), stderr: redactSecrets(err.stderr || err.message || '').slice(0, 8000), ms: Date.now() - t0 };
  }
}

export async function cloneWorkspace(owner: string, repo: string, branch?: string): Promise<{ ok: boolean; workspace?: WorkspaceRecord; error?: string }> {
  const gate = assertRepoAllowed(owner, repo);
  if (!gate.ok) return { ok: false, error: gate.error };
  const id = newId('ws');
  fs.mkdirSync(WS_ROOT, { recursive: true });
  const dir = path.join(WS_ROOT, id);
  const url = `https://github.com/${owner}/${repo}.git`;
  const args = ['clone', '--depth', '30'];
  if (branch && /^[A-Za-z0-9_./-]{1,80}$/.test(branch)) args.push('--branch', branch);
  args.push(url, dir);
  const r = await exec('git', args, WS_ROOT, gitEnvWithToken(), 180000);
  if (!r.ok) {
    // Failed-clone cleanup: never leave a partial tree behind.
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
    return { ok: false, error: `Clone failed: ${r.stderr.slice(0, 400)}` };
  }
  const branchOut = await exec('git', ['rev-parse', '--abbrev-ref', 'HEAD'], dir, scrubEnv(), 10000);
  const rec: WorkspaceRecord = { id, owner, repo, branch: branchOut.stdout.trim() || branch || 'HEAD', dir, createdAt: new Date().toISOString(), changes: [] };
  const s = getStore();
  s.workspaces = [rec, ...s.workspaces].slice(0, 20); touch();
  audit('system', 'agent', `coding:clone:${owner}/${repo}`, 'allowed', `workspace ${id} branch=${rec.branch}`);
  return { ok: true, workspace: rec };
}

function findWs(id: string): WorkspaceRecord | null { return getStore().workspaces.find((w) => w.id === id) || null; }
export function listWorkspaces(): WorkspaceRecord[] { return getStore().workspaces; }

function safeJoin(ws: WorkspaceRecord, rel: string): string | null {
  const clean = rel.replace(/^\/+/, '');
  if (clean.split('/').includes('..')) return null;
  const root = path.resolve(ws.dir);
  const abs = path.resolve(root, clean);
  if (abs !== root && !abs.startsWith(root + path.sep)) return null;
  // Symlink-escape guard: lexical checks pass for in-workspace symlinks that
  // point outside. Resolve the real location of the deepest existing
  // ancestor (the path itself when it exists) and require containment.
  let probe = abs;
  while (!fs.existsSync(probe)) {
    const parent = path.dirname(probe);
    if (parent === probe) break;
    probe = parent;
  }
  try {
    const realRoot = fs.realpathSync(root);
    const real = fs.realpathSync(probe);
    if (real !== realRoot && !real.startsWith(realRoot + path.sep)) return null;
  } catch { return null; }
  return abs;
}

/** Owner-initiated cleanup: remove workspace dir (must live under WS_ROOT) + record. */
export function deleteWorkspace(id: string): { ok: boolean; error?: string } {
  const ws = findWs(id);
  if (!ws) return { ok: false, error: 'Workspace not found.' };
  const root = path.resolve(WS_ROOT);
  const dir = path.resolve(ws.dir);
  if (dir !== root && !dir.startsWith(root + path.sep)) return { ok: false, error: 'Refusing to delete: workspace directory is outside the managed workspaces root (safety).' };
  fs.rmSync(dir, { recursive: true, force: true });
  const s = getStore();
  s.workspaces = s.workspaces.filter((w) => w.id !== id);
  touch();
  audit('system', 'agent', `coding:delete:${ws.repo}`, 'allowed', id);
  return { ok: true };
}
const isEnvFile = (rel: string) => /(^|\/)\.env($|\.)/.test(rel) && !rel.endsWith('.env.example');

export function listWorkspaceFiles(id: string, sub = ''): { ok: boolean; files?: string[]; error?: string } {
  const ws = findWs(id); if (!ws) return { ok: false, error: 'Workspace not found.' };
  const base = safeJoin(ws, sub); if (!base) return { ok: false, error: 'Path traversal blocked.' };
  const out: string[] = [];
  const walk = (d: string, prefix: string, depth: number) => {
    if (depth > 4 || out.length > 400) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === '.git' || e.name === 'node_modules') continue;
      const rel = prefix ? `${prefix}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(d, e.name), rel, depth + 1);
      else out.push(rel);
    }
  };
  try { walk(base, sub, 0); } catch (e) { return { ok: false, error: e instanceof Error ? e.message : 'Read failed.' }; }
  return { ok: true, files: out };
}

export function readWorkspaceFile(id: string, rel: string): { ok: boolean; content?: string; size?: number; error?: string } {
  const ws = findWs(id); if (!ws) return { ok: false, error: 'Workspace not found.' };
  if (isEnvFile(rel)) return { ok: false, error: 'Refused: .env files are never read/displayed (values are secrets).' };
  const abs = safeJoin(ws, rel); if (!abs) return { ok: false, error: 'Path traversal blocked.' };
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return { ok: false, error: 'File not found.' };
  const size = fs.statSync(abs).size;
  if (size > 512 * 1024) return { ok: false, error: `File too large (${size} bytes, cap 512 KB).` };
  return { ok: true, content: fs.readFileSync(abs, 'utf-8'), size };
}

export function writeWorkspaceFile(id: string, rel: string, content: string): { ok: boolean; error?: string } {
  const ws = findWs(id); if (!ws) return { ok: false, error: 'Workspace not found.' };
  if (isEnvFile(rel)) return { ok: false, error: 'Refused: cannot write .env files from workspace.' };
  const abs = safeJoin(ws, rel); if (!abs) return { ok: false, error: 'Path traversal blocked.' };
  if (content.length > 512 * 1024) return { ok: false, error: 'Content exceeds 512 KB cap.' };
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf-8');
  ws.changes.push({ ts: new Date().toISOString(), path: rel, action: 'write' });
  touch();
  audit('system', 'agent', `coding:write:${ws.repo}`, 'info', `${rel} (${content.length} bytes)`);
  return { ok: true };
}

export async function runWorkspaceCheck(id: string, script: string): Promise<{ ok: boolean; script: string; stdout: string; stderr: string; ms: number; note: string }> {
  const ws = findWs(id);
  if (!ws) return { ok: false, script, stdout: '', stderr: 'Workspace not found.', ms: 0, note: '' };
  if (!ALLOWED_SCRIPTS.has(script)) return { ok: false, script, stdout: '', stderr: `Script '${script}' not allowlisted. Allowed: ${[...ALLOWED_SCRIPTS].join(', ')}.`, ms: 0, note: 'Allowlist enforced.' };
  const pkgPath = path.join(ws.dir, 'package.json');
  if (!fs.existsSync(pkgPath)) return { ok: false, script, stdout: '', stderr: 'No package.json — no npm checks available for this repo.', ms: 0, note: 'Detected: non-Node repo or missing manifest.' };
  let scripts: Record<string, string> = {};
  try { scripts = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')).scripts || {}; } catch { /* ignore */ }
  if (!scripts[script]) return { ok: false, script, stdout: '', stderr: `package.json has no "${script}" script. Available: ${Object.keys(scripts).join(', ') || 'none'}.`, ms: 0, note: 'Honest: script absent — not claimed as passing.' };
  // Install deps only if node_modules missing (test/lint need them); scrubbed env, audit off.
  if (!fs.existsSync(path.join(ws.dir, 'node_modules'))) {
    const inst = await exec('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund'], ws.dir, scrubEnv(), 300000);
    if (!inst.ok) return { ok: false, script, stdout: inst.stdout, stderr: `npm install failed: ${inst.stderr.slice(0, 600)}`, ms: inst.ms, note: 'Dependencies could not be installed in workspace.' };
  }
  const r = await exec('npm', ['run', script], ws.dir, scrubEnv(), 300000);
  audit('system', 'agent', `coding:check:${ws.repo}:${script}`, r.ok ? 'executed' : 'failed', `exit ok=${r.ok} ${r.ms}ms`);
  return { ok: r.ok, script, stdout: r.stdout, stderr: r.stderr, ms: r.ms, note: r.ok ? `npm run ${script} passed in isolated workspace ${ws.id}.` : `npm run ${script} FAILED (see stderr).` };
}

export async function workspaceDiff(id: string): Promise<{ ok: boolean; stat?: string; diff?: string; status?: string; error?: string }> {
  const ws = findWs(id); if (!ws) return { ok: false, error: 'Workspace not found.' };
  const status = await exec('git', ['status', '--porcelain'], ws.dir, scrubEnv(), 30000);
  const stat = await exec('git', ['diff', '--stat'], ws.dir, scrubEnv(), 30000);
  const diff = await exec('git', ['diff'], ws.dir, scrubEnv(), 30000);
  return { ok: status.ok, status: status.stdout, stat: stat.stdout, diff: diff.stdout.slice(0, 30000) };
}

export async function pushWorkspace(id: string, message: string, capabilityToken: string, verify: (t: string, a: string) => { ok: boolean; reason: string }): Promise<{ ok: boolean; needsApproval?: boolean; error?: string; detail?: string }> {
  const ws = findWs(id); if (!ws) return { ok: false, error: 'Workspace not found.' };
  const action = `push:${ws.owner}/${ws.repo}`;
  const v = verify(capabilityToken, action);
  if (!v.ok) return { ok: false, needsApproval: true, detail: `Push requires owner approval. ${v.reason} Approve via BRAHMA Approvals for action "${action}", then retry with the capability token.` };
  if (PROTECTED_BRANCHES.has(ws.branch)) return { ok: false, error: `Refusing to push protected branch '${ws.branch}' even with approval — BRAHMA pushes only alo/brahma/* branches.` };
  const newBranch = `alo/brahma/${ws.id}`;
  await exec('git', ['checkout', '-b', newBranch], ws.dir, scrubEnv(), 30000);
  await exec('git', ['add', '-A'], ws.dir, scrubEnv(), 60000);
  const commit = await exec('git', ['-c', 'user.name=ALO BRAHMA', '-c', 'user.email=brahma@alo.local', 'commit', '-m', message.slice(0, 200) || `BRAHMA workspace ${ws.id} changes`], ws.dir, scrubEnv(), 60000);
  if (!commit.ok && !/nothing to commit/i.test(commit.stdout + commit.stderr)) return { ok: false, error: `Commit failed: ${commit.stderr.slice(0, 400)}` };
  const push = await exec('git', ['push', 'origin', newBranch], ws.dir, gitEnvWithToken(), 120000);
  if (!push.ok) return { ok: false, error: `Push failed: ${push.stderr.slice(0, 500)}` };
  audit('system', 'agent', `coding:push:${ws.repo}`, 'allowed', `branch ${newBranch} (approval token verified)`);
  return { ok: true, detail: `Pushed branch ${newBranch} to ${ws.owner}/${ws.repo}. Create the PR via POST /coding/${ws.id}/pull-request (owner approval) or the GitHub UI — production merge still needs owner review.` };
}

/**
 * Create a GitHub PR from the pushed `alo/brahma/{wsid}` branch.
 * Same approval discipline as push: caller previews the capability token,
 * this function verifies+consumes it (single-use) before any API write.
 * Merge itself is NEVER performed here — owner reviews/merges on GitHub.
 */
export async function createWorkspacePullRequest(id: string, input: { title: string; body?: string; base?: string }, capabilityToken: string, verify: (t: string, a: string) => { ok: boolean; reason: string }): Promise<{ ok: boolean; needsApproval?: boolean; error?: string; detail?: string; pull?: CreatedPull }> {
  const ws = findWs(id);
  if (!ws) return { ok: false, error: 'Workspace not found.' };
  const action = `pull-request:${ws.owner}/${ws.repo}`;
  const v = verify(capabilityToken, action);
  if (!v.ok) return { ok: false, needsApproval: true, detail: `PR creation requires owner approval. ${v.reason} Approve via BRAHMA Approvals for action "${action}", then retry with the capability token.` };
  const head = `alo/brahma/${ws.id}`;
  const base = String(input.base || ws.branch || 'main').trim();
  const r = await githubCreatePull(ws.owner, ws.repo, { title: input.title, head, base, body: input.body });
  if (!r.ok) {
    audit('system', 'agent', `coding:pr:${ws.repo}`, 'denied', `PR create failed (head ${head} → ${base}): ${(r.error || '').slice(0, 240)}`);
    return { ok: false, error: r.error };
  }
  audit('system', 'agent', `coding:pr:${ws.repo}`, 'allowed', `PR #${r.pull!.number} ${head} → ${base} created (approval token verified; merge remains owner-only on GitHub).`);
  return { ok: true, detail: `Pull request #${r.pull!.number} created: ${r.pull!.url}`, pull: r.pull };
}
