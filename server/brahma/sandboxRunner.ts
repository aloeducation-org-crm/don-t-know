/**
 * ALO BRAHMA — Crucible sandbox TEST execution (Stage 6).
 * Runs a staged, scan-passed skill's test entry in a temp dir with scrubbed
 * env, timeout kill, output cap. This is the in-process preview runner;
 * on Server A the same manifest maps to rootless Podman (see
 * ubuntu/security/crucible-container.md) — network-off containers there.
 * Locally we cannot enforce network namespaces, so: no env secrets, cwd
 * isolation, allowlisted interpreters, hard timeout. Promotion still
 * requires owner approval. Results are evidence, not claims.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { scanSkill } from './skillCrucible.ts';

export interface SandboxResult { ok: boolean; exitCode: number | null; stdout: string; stderr: string; ms: number; timedOut: boolean; note: string }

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
    const env: Record<string, string> = { PATH: process.env.PATH || '', LANG: 'C.UTF-8', TMPDIR: dir, SKILL_PAYLOAD: payloadJson };
    return await new Promise<SandboxResult>((resolve) => {
      const child = spawn(bin, args, { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
      let out = ''; let err = ''; let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, 5000);
      child.stdout.on('data', (d) => { out += String(d).slice(0, 8000); });
      child.stderr.on('data', (d) => { err += String(d).slice(0, 8000); });
      child.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, exitCode: null, stdout: out, stderr: String(e), ms: Date.now() - started, timedOut, note: 'Interpreter unavailable in this environment.' }); });
      child.on('close', (codeExit) => { clearTimeout(timer); resolve({ ok: codeExit === 0 && !timedOut, exitCode: codeExit, stdout: out.slice(0, 4000), stderr: err.slice(0, 2000), ms: Date.now() - started, timedOut, note: 'Ran in temp-dir scrubbed-env subprocess (5s timeout). Server A: rootless Podman, network none.' }); });
    });
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* ignore */ }
  }
}
