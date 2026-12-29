/**
 * Real-process harness for the platform regression suites.
 * Starts the actual `server.ts` entrypoint (tsx) on a free port with an isolated
 * data directory and explicit env. No mocks: requests go over HTTP to the live app.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

let pass = 0;
let fail = 0;
export function check(name: string, cond: boolean, extra = ''): void {
  if (cond) {
    pass++;
    console.log(`ok - ${name}`);
  } else {
    fail++;
    console.log(`FAIL - ${name} ${extra}`);
  }
}
export function summary(suite: string): void {
  console.log(`${suite}: ${pass} passed, ${fail} failed`);
  if (fail > 0) process.exit(1);
}

export function randomHex(bytes: number): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function tmpDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), `${prefix}-`));
}

export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const port = (srv.address() as net.AddressInfo).port;
      srv.close(() => resolve(port));
    });
  });
}

export interface RunningServer {
  base: string;
  port: number;
  proc: ChildProcess;
  output: () => string;
  stop: () => Promise<void>;
}

/** Start the real server. Resolves when it logs "Listening on". Rejects on early exit or timeout. */
export async function startServer(env: Record<string, string>, timeoutMs = 150_000): Promise<RunningServer> {
  const port = await freePort();
  const childEnv: NodeJS.ProcessEnv = { ...process.env, ...env, PORT: String(port), NODE_ENV: env.NODE_ENV ?? 'development' };
  delete childEnv.GEMINI_API_KEY; // deterministic: tests opt in explicitly
  if (env.GEMINI_API_KEY) childEnv.GEMINI_API_KEY = env.GEMINI_API_KEY;
  const proc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], { cwd: REPO, env: childEnv, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  proc.stdout?.on('data', (d: Buffer) => { out += d.toString(); });
  proc.stderr?.on('data', (d: Buffer) => { out += d.toString(); });
  const base = `http://127.0.0.1:${port}`;

  await new Promise<void>((resolve, reject) => {
    const started = Date.now();
    const tick = setInterval(() => {
      if (/Listening on http/.test(out)) { clearInterval(tick); resolve(); return; }
      if (proc.exitCode !== null) { clearInterval(tick); reject(new Error(`server exited (${proc.exitCode}) before listening:\n${out.slice(-1500)}`)); return; }
      if (Date.now() - started > timeoutMs) { clearInterval(tick); proc.kill('SIGKILL'); reject(new Error(`server start timeout:\n${out.slice(-1500)}`)); }
    }, 200);
  });

  return {
    base,
    port,
    proc,
    output: () => out,
    stop: () => new Promise<void>((resolve) => {
      if (proc.exitCode !== null) { resolve(); return; }
      const killer = setTimeout(() => proc.kill('SIGKILL'), 5000);
      proc.once('exit', () => { clearTimeout(killer); resolve(); });
      proc.kill('SIGTERM');
    }),
  };
}

/** Wait for a process to exit on its own (used for startup-refusal checks). */
export function waitExit(proc: ChildProcess, timeoutMs = 120_000): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve) => {
    const killer = setTimeout(() => { proc.kill('SIGKILL'); }, timeoutMs);
    proc.once('exit', (code) => { clearTimeout(killer); resolve({ code, output: '' }); });
  });
}

export async function http(base: string, method: string, pathname: string, opts: { token?: string; body?: unknown; bearer?: string } = {}): Promise<{ status: number; json: Record<string, unknown>; text: string }> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.token) headers['x-brahma-token'] = opts.token;
  if (opts.bearer) headers.Authorization = `Bearer ${opts.bearer}`;
  const res = await fetch(base + pathname, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try { json = JSON.parse(text) as Record<string, unknown>; } catch { /* non-JSON response */ }
  return { status: res.status, json, text };
}
