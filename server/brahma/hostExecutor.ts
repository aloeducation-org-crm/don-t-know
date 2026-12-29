/**
 * ALO BRAHMA — Restricted Host Executor (the Privilege Broker's backend).
 *
 * Architecture: AI → Security Gateway → Privilege Broker (owner approval +
 * single-use capability token, consumed there) → THIS executor → result → audit.
 *
 * Hard rules enforced here:
 *  - Allowlisted operations ONLY (fixed registry below). No arbitrary shell:
 *    every host command is `execFile` with an argv array — never a shell string.
 *  - Strict argument validation (service-name regex, host regex, URL origin
 *    allowlist from env). Anything else is refused before execution.
 *  - Per-operation timeouts, capped + secret-redacted output.
 *  - Every attempt (allowed or refused) is audited.
 *  - Missing binaries / unbooted systemd / unreachable hosts return HONEST
 *    failures with the real error — never fabricated success.
 *
 * The executor never grants privilege itself: callers (the broker) must have
 * already verified a consumed single-use token for mutating ops. Read-only
 * verification ops (dns/tls/service-status/health) may run without a token
 * but still validate arguments and audit.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import dns from 'node:dns/promises';
import tls from 'node:tls';
import { audit } from './audit.ts';
import { redactSecrets } from './securityGateway.ts';
import { createSnapshot, verifySnapshotRestore, listBackups } from './backup.ts';
import type { BrahmaIdentity } from './types.ts';

const execFileP = promisify(execFile);

export type HostOp =
  | 'service.status' | 'service.restart'
  | 'dns.verify' | 'tls.verify'
  | 'app.health'
  | 'backup.create' | 'backup.verify';

export interface HostOpDescriptor { op: HostOp; mutating: boolean; requiresToken: boolean; description: string; args: string[] }

export const HOST_OPS: HostOpDescriptor[] = [
  { op: 'service.status', mutating: false, requiresToken: false, description: 'systemctl is-active for an allowlisted service (argv-exec, no shell)', args: ['service'] },
  { op: 'service.restart', mutating: true, requiresToken: true, description: 'systemctl restart for an allowlisted service (broker token required)', args: ['service'] },
  { op: 'dns.verify', mutating: false, requiresToken: false, description: 'Resolve a hostname (A records) with timeout', args: ['host'] },
  { op: 'tls.verify', mutating: false, requiresToken: false, description: 'Inspect TLS certificate (issuer/expiry) for host:port', args: ['host', 'port?'] },
  { op: 'app.health', mutating: false, requiresToken: false, description: 'HTTP GET health check against an env-allowlisted origin', args: ['url'] },
  { op: 'backup.create', mutating: true, requiresToken: true, description: 'Create a hashed BRAHMA store snapshot (local backup backend)', args: [] },
  { op: 'backup.verify', mutating: false, requiresToken: false, description: 'Isolated restore-integrity drill of the latest snapshot (live data untouched)', args: ['file?'] },
];

const SERVICE_RE = /^[a-zA-Z0-9_.@-]{1,64}$/;
const HOST_RE = /^[a-zA-Z0-9]([a-zA-Z0-9.-]{0,251}[a-zA-Z0-9])?$/;
const MAX_OUTPUT = 8000;

function allowedServices(): string[] {
  return (process.env.HOST_EXECUTOR_SERVICES || '').split(',').map((s) => s.trim()).filter(Boolean);
}
function allowedHealthOrigins(): string[] {
  return (process.env.HOST_HEALTH_URLS || '').split(',').map((s) => s.trim()).filter(Boolean);
}

export interface HostExecResult {
  ok: boolean; op: HostOp; refused?: boolean; available?: boolean;
  detail: string; data?: Record<string, unknown>; ms: number;
}

function cap(s: string): string {
  return redactSecrets(s).slice(0, MAX_OUTPUT);
}

async function runArgv(argv: string[], timeoutMs: number): Promise<{ exitCode: number | null; stdout: string; stderr: string; ms: number }> {
  const t0 = Date.now();
  try {
    const r = await execFileP(argv[0], argv.slice(1), { timeout: timeoutMs, maxBuffer: 256 * 1024 });
    return { exitCode: 0, stdout: r.stdout || '', stderr: r.stderr || '', ms: Date.now() - t0 };
  } catch (e) {
    const err = e as { code?: string | number; stdout?: string; stderr?: string; killed?: boolean; message?: string };
    return {
      exitCode: typeof err.code === 'number' ? err.code : null,
      stdout: err.stdout || '', stderr: err.stderr || (err.killed ? 'TIMEOUT' : String(err.message || err.code || 'exec failed')),
      ms: Date.now() - t0,
    };
  }
}

function validateService(identity: BrahmaIdentity, op: HostOp, serviceRaw: unknown): { service?: string; refusal?: string } {
  const service = String(serviceRaw || '').trim();
  if (!SERVICE_RE.test(service)) {
    audit(identity.id, identity.role, 'host-executor', 'denied', `${op} REFUSED: invalid service name '${service.slice(0, 80)}' (strict argv validation).`);
    return { refusal: `Invalid service name '${service.slice(0, 80)}'. Allowed pattern: letters/digits/. _ @ - (max 64). Shell metacharacters are never accepted.` };
  }
  const allow = allowedServices();
  if (!allow.length) {
    audit(identity.id, identity.role, 'host-executor', 'denied', `${op} REFUSED: HOST_EXECUTOR_SERVICES is not configured on this host.`);
    return { refusal: 'No services are allowlisted on this host (HOST_EXECUTOR_SERVICES unset). Owner must configure the env allowlist first — refusing fail-closed.' };
  }
  if (!allow.includes(service)) {
    audit(identity.id, identity.role, 'host-executor', 'denied', `${op} REFUSED: service '${service}' not in HOST_EXECUTOR_SERVICES allowlist.`);
    return { refusal: `Service '${service}' is not in the host allowlist (HOST_EXECUTOR_SERVICES). Refusing — executor never touches unlisted units.` };
  }
  return { service };
}

function validateHost(identity: BrahmaIdentity, op: HostOp, hostRaw: unknown): { host?: string; refusal?: string } {
  const host = String(hostRaw || '').trim();
  if (!HOST_RE.test(host) || host.includes('..')) {
    audit(identity.id, identity.role, 'host-executor', 'denied', `${op} REFUSED: invalid host '${host.slice(0, 120)}'.`);
    return { refusal: `Invalid host '${host.slice(0, 120)}'. Hostnames only (no schemes, paths, or shell characters).` };
  }
  return { host };
}

export async function executeHostOperation(
  identity: BrahmaIdentity, op: HostOp, args: Record<string, unknown> = {},
): Promise<HostExecResult> {
  const t0 = Date.now();
  const desc = HOST_OPS.find((o) => o.op === op);
  if (!desc) {
    audit(identity.id, identity.role, 'host-executor', 'denied', `Unknown op '${String(op)}' refused (allowlist-only executor).`);
    return { ok: false, op, refused: true, detail: `Unknown operation '${String(op)}'. Allowlisted ops: ${HOST_OPS.map((o) => o.op).join(', ')}.`, ms: Date.now() - t0 };
  }
  try {
    switch (op) {
      case 'service.status': {
        const v = validateService(identity, op, args.service);
        if (v.refusal) return { ok: false, op, refused: true, detail: v.refusal, ms: Date.now() - t0 };
        const r = await runArgv(['systemctl', 'is-active', v.service!], 10_000);
        const out = cap((r.stdout + r.stderr).trim());
        const unavailable = /not.*booted|systemd|No such file|Failed to connect|disabled|not found/i.test(out) && r.exitCode === null;
        audit(identity.id, identity.role, 'host-executor', r.exitCode === 0 ? 'executed' : 'info', `${op} ${v.service}: exit=${r.exitCode} ${out.slice(0, 200)}`);
        return {
          ok: r.exitCode === 0, op, available: !unavailable,
          detail: r.exitCode === 0 ? `is-active ${v.service} OK: ${out || 'active'}` : `systemctl is-active ${v.service} failed (exit ${r.exitCode}): ${out || 'no output — systemd may be unavailable in this environment (container without systemd)'}`,
          data: { service: v.service, exitCode: r.exitCode, state: out || 'unknown' }, ms: r.ms,
        };
      }
      case 'service.restart': {
        const v = validateService(identity, op, args.service);
        if (v.refusal) return { ok: false, op, refused: true, detail: v.refusal, ms: Date.now() - t0 };
        const svc = v.service!;
        const pre = await runArgv(['systemctl', 'is-active', svc], 10_000);
        const preState = cap((pre.stdout + pre.stderr).trim()) || 'unknown';
        const restartTimeoutMs = Math.max(5_000, Math.min(120_000, Number(args.timeoutMs || 60_000)));
        const r = await runArgv(['systemctl', 'restart', svc], restartTimeoutMs);
        const out = cap((r.stdout + r.stderr).trim());
        const timedOut = /TIMEOUT/i.test(out) && r.exitCode === null;
        const unavailable = /not.*booted|systemd|No such file|Failed to connect|not found/i.test(out) && r.exitCode === null;

        let postState = 'not-checked';
        let postHealthy = false;
        let httpHealth: { checked: boolean; ok?: boolean; status?: number; detail?: string } = { checked: false };
        let failureClass: 'none' | 'timeout' | 'unavailable' | 'exited-nonzero' | 'post-restart-unhealthy' = 'none';

        if (r.exitCode !== 0) {
          failureClass = timedOut ? 'timeout' : unavailable ? 'unavailable' : 'exited-nonzero';
        } else {
          // Bounded post-restart health verification (up to 3 polls, 1s apart)
          const attempts = Math.max(1, Math.min(5, Number(args.healthAttempts || 3)));
          for (let i = 0; i < attempts; i++) {
            const p = await runArgv(['systemctl', 'is-active', svc], 10_000);
            postState = cap((p.stdout + p.stderr).trim()) || 'unknown';
            if (p.exitCode === 0 && /^active$/i.test(postState)) { postHealthy = true; break; }
            if (i < attempts - 1) await new Promise((res) => setTimeout(res, 1000));
          }
          if (!postHealthy) failureClass = 'post-restart-unhealthy';

          // Optional allowlisted HTTP readiness check
          const healthUrlRaw = String(args.healthUrl || '').trim();
          if (postHealthy && healthUrlRaw) {
            const hRes = await executeHostOperation(identity, 'app.health', { url: healthUrlRaw });
            httpHealth = { checked: true, ok: hRes.ok, status: Number(hRes.data?.status || 0) || undefined, detail: hRes.detail };
            if (!hRes.ok) { postHealthy = false; failureClass = 'post-restart-unhealthy'; }
          }
        }

        // Never auto-rollback a failed service restart (could cause cascading damage).
        const recoveryActions = failureClass === 'none'
          ? ['No recovery required — service verified active after restart.']
          : [
              `Inspect service journal: journalctl -u ${svc} -n 50 --no-pager`,
              `Inspect unit status: systemctl status ${svc} --no-pager`,
              failureClass === 'timeout'
                ? 'Restart timed out — verify whether the process is hanging before retrying.'
                : failureClass === 'unavailable'
                  ? 'systemd is unavailable in this environment — run restart only on Server A.'
                  : 'Automatic rollback is intentionally disabled to prevent cascading damage. Obtain explicit owner approval before reverting config or restoring a release.',
            ];

        const ok = r.exitCode === 0 && postHealthy;
        audit(identity.id, identity.role, 'host-executor', ok ? 'executed' : 'failed',
          `service.restart ${svc}: ok=${ok} failureClass=${failureClass} pre=${preState} post=${postState} exit=${r.exitCode} rollbackEligible=false`);
        return {
          ok, op, available: !unavailable,
          detail: ok
            ? `restart ${svc} OK & verified active (pre=${preState}, post=${postState})`
            : `service.restart ${svc} ${failureClass} (exit ${r.exitCode}, pre=${preState}, post=${postState}): ${out || 'verification failed — manual owner recovery required; no automatic rollback performed'}`,
          data: {
            service: svc, exitCode: r.exitCode, preState, postState, postHealthy,
            failureClass, timedOut, rollbackEligible: false, autoRollbackPerformed: false,
            requiresOwnerApprovalForRecovery: failureClass !== 'none',
            recoveryActions, httpHealth,
          },
          ms: Date.now() - t0,
        };
      }
      case 'dns.verify': {
        const v = validateHost(identity, op, args.host);
        if (v.refusal) return { ok: false, op, refused: true, detail: v.refusal, ms: Date.now() - t0 };
        const withTimeout = <T>(p: Promise<T>): Promise<T> => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error('DNS lookup timeout (8s)')), 8000))]);
        let records: string[];
        try {
          records = await withTimeout(dns.resolve4(v.host!));
        } catch {
          // resolve4 bypasses /etc/hosts (fails for 'localhost' in containers) — fall back to hosts-aware lookup
          const l = await withTimeout(dns.lookup(v.host!));
          records = [l.address];
        }
        audit(identity.id, identity.role, 'host-executor', 'executed', `dns.verify ${v.host} → ${records.join(', ')}`);
        return { ok: true, op, detail: `${v.host} resolves to ${records.join(', ')}`, data: { host: v.host, addresses: records }, ms: Date.now() - t0 };
      }
      case 'tls.verify': {
        const v = validateHost(identity, op, args.host);
        if (v.refusal) return { ok: false, op, refused: true, detail: v.refusal, ms: Date.now() - t0 };
        const port = Math.max(1, Math.min(65535, Math.floor(Number(args.port || 443)) || 443));
        const cert = await new Promise<{ issuer: string; validTo: string; daysLeft: number; authorized: boolean }>((resolve, reject) => {
          const socket = tls.connect({ host: v.host, port, servername: v.host, rejectUnauthorized: false, timeout: 10_000 }, () => {
            const c = socket.getPeerCertificate() as { issuer?: { CN?: string; O?: string }; valid_to?: string };
            const validTo = String(c.valid_to || '');
            const daysLeft = validTo ? Math.floor((new Date(validTo).getTime() - Date.now()) / 86_400_000) : -1;
            const issuer = c.issuer ? String(c.issuer.CN || c.issuer.O || 'unknown') : 'unknown';
            const authorized = socket.authorized;
            socket.end();
            resolve({ issuer, validTo, daysLeft, authorized });
          });
          socket.on('timeout', () => { socket.destroy(); reject(new Error('TLS connect timeout (10s)')); });
          socket.on('error', (e) => reject(e));
        });
        audit(identity.id, identity.role, 'host-executor', 'executed', `tls.verify ${v.host}:${port} issuer=${cert.issuer} expires=${cert.validTo} (${cert.daysLeft}d)`);
        return { ok: true, op, detail: `${v.host}:${port} certificate issuer=${cert.issuer}, valid until ${cert.validTo} (${cert.daysLeft} days left), chainAuthorized=${cert.authorized}`, data: { host: v.host, port, ...cert }, ms: Date.now() - t0 };
      }
      case 'app.health': {
        const rawUrl = String(args.url || '').trim();
        let url: URL;
        try { url = new URL(rawUrl); } catch { audit(identity.id, identity.role, 'host-executor', 'denied', `app.health REFUSED: invalid URL '${rawUrl.slice(0, 120)}'.`); return { ok: false, op, refused: true, detail: 'Invalid URL.', ms: Date.now() - t0 }; }
        if (!['http:', 'https:'].includes(url.protocol)) return { ok: false, op, refused: true, detail: `Scheme '${url.protocol}' refused — http/https only.`, ms: Date.now() - t0 };
        url.hash = '';
        const origin = url.origin;
        const allow = allowedHealthOrigins();
        if (!allow.length || !allow.includes(origin)) {
          audit(identity.id, identity.role, 'host-executor', 'denied', `app.health REFUSED: origin ${origin} not in HOST_HEALTH_URLS allowlist (SSRF guard).`);
          return { ok: false, op, refused: true, detail: `Origin ${origin} is not in the HOST_HEALTH_URLS allowlist — refusing (SSRF guard). Owner configures allowed origins via env.`, ms: Date.now() - t0 };
        }
        const res = await fetch(url.toString(), { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json, text/plain, */*' } });
        const body = cap(await res.text());
        audit(identity.id, identity.role, 'host-executor', 'executed', `app.health ${origin} → HTTP ${res.status}`);
        return { ok: res.status >= 200 && res.status < 400, op, detail: `GET ${origin} → HTTP ${res.status}`, data: { url: origin, status: res.status, bodyPreview: body.slice(0, 500) }, ms: Date.now() - t0 };
      }
      case 'backup.create': {
        const rec = await createSnapshot(`host-executor:${identity.id}`);
        audit(identity.id, identity.role, 'host-executor', 'executed', `backup.create → ${rec.file} sha256=${(rec.sha256 || '').slice(0, 16)}…`);
        return { ok: rec.ok, op, detail: rec.detail, data: { file: rec.file, sha256: rec.sha256 }, ms: Date.now() - t0 };
      }
      case 'backup.verify': {
        const requested = String(args.file || '').trim();
        const file = requested || [...listBackups()].reverse().find((b) => b.file)?.file;
        if (!file) {
          audit(identity.id, identity.role, 'host-executor', 'info', 'backup.verify: no snapshot exists yet — honest empty result.');
          return { ok: false, op, detail: 'No snapshot to verify. Create one first (backup.create via broker, or POST /backup/snapshot). Nothing claimed.', ms: Date.now() - t0 };
        }
        const r = await verifySnapshotRestore(file);
        audit(identity.id, identity.role, 'host-executor', r.ok ? 'executed' : 'info', `backup.verify ${file}: ${r.detail}`);
        return { ok: r.ok, op, detail: r.detail, data: { file, entries: r.entries }, ms: Date.now() - t0 };
      }
      default:
        return { ok: false, op, refused: true, detail: 'Unhandled op (registry bug).', ms: Date.now() - t0 };
    }
  } catch (e) {
    const msg = cap(String((e as Error)?.message || e));
    audit(identity.id, identity.role, 'host-executor', 'info', `${op} failed: ${msg.slice(0, 240)}`);
    return { ok: false, op, detail: `${op} failed honestly: ${msg}`, ms: Date.now() - t0 };
  }
}

export function hostExecutorSummary(): { ops: HostOpDescriptor[]; servicesAllowlisted: number; healthOriginsAllowlisted: number } {
  return { ops: HOST_OPS, servicesAllowlisted: allowedServices().length, healthOriginsAllowlisted: allowedHealthOrigins().length };
}
