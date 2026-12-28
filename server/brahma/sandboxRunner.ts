/**
 * ALO BRAHMA — Crucible sandbox TEST execution (Stage 6 / production hardening).
 * Backends (SANDBOX_MODE=auto|podman|subprocess, default auto):
 * - podman: rootless container — read-only rootfs, network none (allowlist only
 *   via explicit env on Server A), memory/CPU/pids limits, cap-drop ALL,
 *   no-new-privileges, payload bind-mounted read-only at /work, no host socket,
 *   no host env. Preferred on Server A.
 * - subprocess: temp-dir scrubbed-env host subprocess (dev/sandbox fallback).
 *   Labeled honestly — on Server A set SANDBOX_MODE=podman (fail-closed when
 *   podman is absent) instead of silently falling back.
 * Scan always runs first; blocked code never executes in either backend.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { scanSkill } from './skillCrucible.ts';

const run = promisify(execFile);
export interface SandboxResult { ok: boolean; exitCode: number | null; stdout: string; stderr: string; ms: number; timedOut: boolean; note: string; backend?: string }

export function podmanBin(): string { return (process.env.PODMAN_BIN || 'podman').trim(); }
export function sandboxMode(): 'auto' | 'podman' | 'subprocess' {
  const m = (process.env.SANDBOX_MODE || 'auto').toLowerCase();
  return m === 'podman' || m === 'subprocess' ? m : 'auto';
}

export async function podmanAvailable(): Promise<{ available: boolean; version?: string; bin: string }> {
  const bin = podmanBin();
  try {
    const { stdout } = await run(bin, ['--version'], { timeout: 4000 });
    return { available: true, version: stdout.trim().split('\n')[0], bin };
  } catch { return { available: false, bin }; }
}

/** Deterministic container spec — unit-testable without a container runtime. */
export function buildPodmanArgs(opts: { image?: string; workDir: string; memoryMb?: number; cpus?: number; pidsLimit?: number; network?: string; timeoutSec?: number }): string[] {
  const image = opts.image || process.env.CRUCIBLE_IMAGE || 'python:3.12-alpine';
  const network = opts.network || 'none';
  return [
    'run', '--rm', '-i',
    '--read-only',
    '--network', network,
    '--memory', `${opts.memoryMb || 256}m`,
    '--cpus', String(opts.cpus || 1),
    '--pids-limit', String(opts.pidsLimit || 64),
    '--cap-drop', 'ALL',
    '--security-opt', 'no-new-privileges',
    '--tmpfs', '/tmp:rw,noexec,nosuid,size=64m',
    '--mount', `type=bind,src=${opts.workDir},dst=/work,readonly`,
    '--workdir', '/work',
    '--env', 'HOME=/tmp',
    '--env', 'LANG=C.UTF-8',
    image, 'python3', 'skill.py',
  ];
}

async function runPodmanPython(dir: string, payloadJson: string): Promise<SandboxResult> {
  const started = Date.now();
  const args = buildPodmanArgs({ workDir: dir });
  args.splice(args.indexOf('skill.py') + 1, 0, payloadJson);
  return await new Promise<SandboxResult>((resolve) => {
    const child = spawn(podmanBin(), args, { cwd: dir, env: { PATH: process.env.PATH || '' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = ''; let err = ''; let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, 15000);
    child.stdout.on('data', (d) => { out += String(d).slice(0, 8000); });
    child.stderr.on('data', (d) => { err += String(d).slice(0, 8000); });
    child.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, exitCode: null, stdout: out, stderr: String(e), ms: Date.now() - started, timedOut, backend: 'podman', note: 'Podman spawn failed — check rootless podman on Server A.' }); });
    child.on('close', (codeExit) => { clearTimeout(timer); resolve({ ok: codeExit === 0 && !timedOut, exitCode: codeExit, stdout: out.slice(0, 4000), stderr: err.slice(0, 2000), ms: Date.now() - started, timedOut, backend: 'podman', note: 'Ran in rootless Podman container (read-only, network none, cap-drop ALL, memory/pids limits). No host env, no host socket.' }); });
  });
}

export async function runSkillTest(code: string, language: string, payloadJson = '{"ok":true}'): Promise<SandboxResult> {
  const scan = scanSkill(code, language);
  if (!scan.passed) return { ok: false, exitCode: null, stdout: '', stderr: `Scan blocked: ${scan.findings.join('; ')}`, ms: 0, timedOut: false, note: 'Blocked by Crucible scanner before execution.' };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'brahma-crucible-'));
  const started = Date.now();
  try {
    let file = ''; let bin = ''; let args: string[] = [];
    if (language === 'python') { file = path.join(dir, 'skill.py'); bin = process.env.PYTHON_BIN || 'python3'; args = [file, payloadJson]; }
    else if (language === 'bash') { file = path.join(dir, 'skill.sh'); bin = 'bash'; args = [file]; }
    else if (language === 'typescript' || language === 'go') {
      return { ok: false, exitCode: null, stdout: '', stderr: '', ms: Date.now() - started, timedOut: false, note: `${language} sandbox runner not installed in this build — use Python/TS via Node on Server A crucible. Scan passed; execution NOT claimed.` };
    } else return { ok: false, exitCode: null, stdout: '', stderr: '', ms: 0, timedOut: false, note: `Unsupported language '${language}'.` };
    fs.writeFileSync(file, code, 'utf-8');

    const mode = sandboxMode();
    if (language === 'python' && mode !== 'subprocess') {
      const pod = await podmanAvailable();
      if (pod.available) return await runPodmanPython(dir, payloadJson);
      if (mode === 'podman') {
        return { ok: false, exitCode: null, stdout: '', stderr: `SANDBOX_MODE=podman but '${pod.bin}' not available on this host. Install rootless Podman on Server A (see ubuntu/install-runtime.sh) — refusing host-subprocess fallback (fail-closed).`, ms: Date.now() - started, timedOut: false, backend: 'podman', note: 'Fail-closed: podman required but missing.' };
      }
      // auto: honest subprocess fallback, labeled in note.
    }

    const env: Record<string, string> = { PATH: process.env.PATH || '', LANG: 'C.UTF-8', TMPDIR: dir, SKILL_PAYLOAD: payloadJson };
    return await new Promise<SandboxResult>((resolve) => {
      const child = spawn(bin, args, { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
      let out = ''; let err = ''; let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, 5000);
      child.stdout.on('data', (d) => { out += String(d).slice(0, 8000); });
      child.stderr.on('data', (d) => { err += String(d).slice(0, 8000); });
      child.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, exitCode: null, stdout: out, stderr: String(e), ms: Date.now() - started, timedOut, backend: 'subprocess', note: 'Interpreter unavailable in this environment.' }); });
      child.on('close', (codeExit) => { clearTimeout(timer); resolve({ ok: codeExit === 0 && !timedOut, exitCode: codeExit, stdout: out.slice(0, 4000), stderr: err.slice(0, 2000), ms: Date.now() - started, timedOut, backend: 'subprocess', note: 'Ran in temp-dir scrubbed-env subprocess (5s timeout). Podman not present here — Server A: SANDBOX_MODE=podman (rootless, network none).' }); });
    });
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}
