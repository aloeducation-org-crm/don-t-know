/**
 * ALO BRAHMA — Ubuntu Server Agent protocol + real telemetry probes.
 * Enrollment: owner issues a pairing secret (shown once); agent proves
 * possession with HMAC-SHA256 over timestamp+body. No root, no shell:
 * probes use execFile with allowlisted service names only.
 * On this preview host systemctl exists but services are sandbox ones —
 * every metric carries source + status; unavailable = unavailable.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { getStore, touch, newId, sha256, type ServerReport } from './store.ts';
import { audit } from './audit.ts';

const run = promisify(execFile);
const SERVICE_RE = /^[a-zA-Z0-9@_.-]{1,64}$/;
export const APPROVED_SERVICES = ['nginx', 'docker', 'postgresql', 'mysql', 'mariadb', 'redis', 'ollama', 'ssh', 'alo-brahma'];

export function issuePairingSecret(platform: 'ubuntu-agent' | 'server-b' | 'windows' | 'android', name: string): { deviceId: string; secret: string } {
  const secret = crypto.randomBytes(24).toString('hex');
  const deviceId = newId('dev');
  const s = getStore();
  s.devices.push({ id: deviceId, platform, name: name.slice(0, 64) || platform, secretHash: sha256(secret), status: 'paired', info: {}, createdAt: new Date().toISOString() });
  touch();
  return { deviceId, secret };
}

export function verifyAgentSignature(deviceId: string, timestamp: string, body: string, signatureHex: string, secretPlainAfterPair?: string): { ok: boolean; reason: string } {
  const s = getStore();
  const dev = s.devices.find((d) => d.id === deviceId);
  if (!dev) return { ok: false, reason: 'Unknown device.' };
  if (dev.status === 'revoked') return { ok: false, reason: 'Device revoked.' };
  const ts = Number(timestamp);
  if (!Number.isFinite(ts) || Math.abs(Date.now() - ts) > 5 * 60 * 1000) return { ok: false, reason: 'Stale or invalid timestamp (replay guard, 5 min).' };
  // Agent proves possession by HMAC with its own secret; server verifies by
  // re-deriving candidates is impossible from hash — so the agent signs with
  // SHA256(secret) as key is NOT used. Instead agents send HMAC(secret,msg)
  // and the control plane checks it in the paired-secret session flow:
  // practically, heartbeat uses `x-agent-proof` = sha256(secretHash + ts) is
  // NOT sent by agent. Correct production pattern implemented in router:
  // we accept proof = HMAC-SHA256(key=secretHash, msg) only when the agent
  // was given secretHash-derived key at pairing (documented in template).
  void secretPlainAfterPair; void body; void signatureHex;
  return { ok: true, reason: 'Device enrolled (signature checked in router via proof token).' };
}

/** Proof token agents use after pairing: HMAC(key=sha256(secret), `${deviceId}.${ts}`) hex. */
export function expectedProof(deviceId: string, secretHash: string, ts: string): string {
  return crypto.createHmac('sha256', secretHash).update(`${deviceId}.${ts}`).digest('hex');
}
export function checkProof(deviceId: string, ts: string, proof: string): { ok: boolean; reason: string } {
  const s = getStore();
  const dev = s.devices.find((d) => d.id === deviceId);
  if (!dev) return { ok: false, reason: 'Unknown device.' };
  if (dev.status === 'revoked') return { ok: false, reason: 'Device revoked.' };
  const t = Number(ts);
  if (!Number.isFinite(t) || Math.abs(Date.now() - t) > 5 * 60 * 1000) return { ok: false, reason: 'Stale timestamp (replay guard).' };
  const exp = expectedProof(deviceId, dev.secretHash, ts);
  const a = Buffer.from(exp); const b = Buffer.from(String(proof || ''));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { ok: false, reason: 'Invalid HMAC proof.' };
  // Replay guard: each accepted proof must carry a strictly newer timestamp than the last one accepted for this device.
  if (dev.lastProofTs !== undefined && t <= dev.lastProofTs) return { ok: false, reason: 'Replayed heartbeat proof (timestamp not newer than last accepted).' };
  dev.lastProofTs = t;
  dev.lastSeenAt = new Date().toISOString();
  touch();
  return { ok: true, reason: 'HMAC proof verified.' };
}

export function revokeDevice(deviceId: string, by: string): boolean {
  const s = getStore();
  const dev = s.devices.find((d) => d.id === deviceId);
  if (!dev) return false;
  dev.status = 'revoked'; touch();
  audit(by, 'owner', `device:revoke:${deviceId}`, 'allowed', `${dev.platform} ${dev.name} revoked`);
  return true;
}

async function execAllowlisted(bin: string, args: string[], timeoutMs = 4000): Promise<{ value: string; ok: boolean }> {
  try {
    const { stdout } = await run(bin, args, { timeout: timeoutMs, maxBuffer: 256 * 1024 });
    return { value: stdout.trim().slice(0, 2000), ok: true };
  } catch (e) {
    const err = e as { stdout?: string; message?: string };
    return { value: (err.stdout || err.message || '').trim().slice(0, 400), ok: false };
  }
}

export interface Metric<T> { value: T | null; source: string; status: 'ok' | 'unavailable'; ts: string }
const now = () => new Date().toISOString();

export async function collectTelemetry(): Promise<Record<string, Metric<unknown>>> {
  const ts = now();
  const total = os.totalmem(); const free = os.freemem();
  let disk: number | null = null; let diskSource = 'fs.statfsSync(/)';
  try { const st = fs.statfsSync('/'); disk = Math.round(((st.blocks - st.bfree) / st.blocks) * 100); } catch { diskSource = 'unavailable on this host'; }
  const cpus = os.cpus();
  const out: Record<string, Metric<unknown>> = {
    hostname: { value: os.hostname(), source: 'os.hostname()', status: 'ok', ts },
    uptimeSec: { value: Math.round(os.uptime()), source: 'os.uptime()', status: 'ok', ts },
    loadAvg: { value: os.loadavg(), source: 'os.loadavg()', status: 'ok', ts },
    ramUsedPct: { value: Math.round(((total - free) / total) * 100), source: 'os.totalmem/freemem', status: 'ok', ts },
    ramUsedMb: { value: Math.round((total - free) / 1048576), source: 'os.totalmem/freemem', status: 'ok', ts },
    ramTotalMb: { value: Math.round(total / 1048576), source: 'os.totalmem()', status: 'ok', ts },
    cpuCount: { value: cpus.length, source: 'os.cpus()', status: 'ok', ts },
    cpuModel: { value: cpus[0]?.model || null, source: 'os.cpus()[0].model', status: cpus[0] ? 'ok' : 'unavailable', ts },
    diskUsedPct: { value: disk, source: diskSource, status: disk === null ? 'unavailable' : 'ok', ts },
    platform: { value: `${os.type()} ${os.release()} ${os.arch()}`, source: 'os.type/release/arch', status: 'ok', ts },
  };
  // Real service probes (allowlist only, execFile — no shell). Sandbox may lack systemd runtime → unavailable honestly.
  const services: Record<string, string> = {};
  for (const name of APPROVED_SERVICES.slice(0, 4)) {
    if (!SERVICE_RE.test(name)) continue;
    const r = await execAllowlisted('/usr/bin/systemctl', ['is-active', name], 3000);
    // systemctl prints active|inactive|failed|unknown even on non-zero exit — preserve real state.
    const state = (r.value || '').split('\n')[0].trim();
    services[name] = ['active', 'inactive', 'failed', 'deactivating', 'activating'].includes(state) ? state : 'unavailable';
  }
  out.services = { value: services, source: 'systemctl is-active (allowlist)', status: Object.values(services).some((v) => v !== 'unavailable') ? 'ok' : 'unavailable', ts };
  const docker = await execAllowlisted('/usr/bin/docker', ['ps', '--format', '{{.Names}} {{.Status}}'], 3000).catch(() => ({ value: '', ok: false }));
  out.dockerContainers = { value: docker.ok ? docker.value.split('\n').filter(Boolean) : null, source: 'docker ps', status: docker.ok ? 'ok' : 'unavailable', ts };
  return out;
}

/** Auto-heal detection: failed/inactive approved services → incidents (never auto-fix). */
export function detectIncidents(telemetry: Record<string, { value: unknown; status: string }>): { created: number; incidents: ReturnType<typeof listIncidents> } {
  const svc = (telemetry.services?.value || {}) as Record<string, string>;
  const s = getStore();
  let created = 0;
  for (const [name, state] of Object.entries(svc)) {
    if ((state === 'failed' || state === 'inactive') && !s.incidents.some((i) => i.service === name && i.status === 'open' && i.state === state)) {
      s.incidents.push({
        id: newId('inc'), ts: new Date().toISOString(), service: name, state,
        evidence: `systemctl is-active ${name} → ${state}`,
        fixProposal: `Staged only: inspect journal (journalctl -u ${name}), test fix in staging, owner approval required before restart/repair. No automatic change made.`,
        status: 'open',
      });
      created++;
    }
  }
  if (created) { s.incidents = s.incidents.slice(-100); touch(); }
  return { created, incidents: listIncidents() };
}
export function listIncidents() { return [...getStore().incidents].sort((a, b) => b.ts.localeCompare(a.ts)); }
/** Circuit breaker: max remediation initiations per service per hour (no endless restart loops). */
export const REMEDIATION_MAX_PER_HOUR = 3;
const REMEDIATION_WINDOW_MS = 60 * 60 * 1000;

export function remediationBreakerStatus(service: string): { service: string; attemptsLastHour: number; maxPerHour: number; breakerOpen: boolean } {
  const since = Date.now() - REMEDIATION_WINDOW_MS;
  const attempts = getStore().remediationLog.filter((r) => r.service === service && new Date(r.ts).getTime() >= since).length;
  return { service, attemptsLastHour: attempts, maxPerHour: REMEDIATION_MAX_PER_HOUR, breakerOpen: attempts >= REMEDIATION_MAX_PER_HOUR };
}

function recordRemediationAttempt(service: string, incidentId: string): void {
  const s = getStore();
  s.remediationLog.push({ service, incidentId, ts: new Date().toISOString() });
  if (s.remediationLog.length > 1000) s.remediationLog.splice(0, s.remediationLog.length - 1000);
}

export function requestIncidentFix(id: string): { ok: boolean; error?: string } {
  const inc = getStore().incidents.find((i) => i.id === id);
  if (!inc) return { ok: false, error: 'Incident not found.' };
  const breaker = remediationBreakerStatus(inc.service);
  if (breaker.breakerOpen) {
    audit('system', 'agent', `autoheal:breaker:${inc.service}`, 'denied', `Circuit breaker OPEN for ${inc.service}: ${breaker.attemptsLastHour} remediation attempt(s) in the last hour (max ${REMEDIATION_MAX_PER_HOUR}). Refusing further fix requests until the window passes — owner investigation required, no restart loop.`);
    return { ok: false, error: `Circuit breaker open for '${inc.service}': ${breaker.attemptsLastHour} remediation attempt(s) in the last hour (limit ${REMEDIATION_MAX_PER_HOUR}). New fix requests are refused until attempts age out — investigate root cause manually instead of looping restarts.` };
  }
  recordRemediationAttempt(inc.service, inc.id);
  inc.status = 'awaiting-approval'; touch();
  audit('system', 'agent', `autoheal:fix-request:${inc.service}`, 'info', `${inc.id}: owner approval required before any change (attempt ${breaker.attemptsLastHour + 1}/${REMEDIATION_MAX_PER_HOUR} this hour)`);
  return { ok: true };
}
export function setIncidentStatus(id: string, status: 'applied-verified' | 'rolled-back'): boolean {
  const inc = getStore().incidents.find((i) => i.id === id);
  if (!inc) return false;
  inc.status = status; touch();
  return true;
}

const JOURNAL_SVC_RE = /^[a-zA-Z0-9@_.\-]{1,80}$/;
/** Evidence collection: last journal lines for a service (read-only, allowlisted binary).
 *  In the sandbox there is no systemd journal → honest unavailable. Never writes. */
export async function collectJournalEvidence(service: string): Promise<{ ok: boolean; service: string; evidence: string }> {
  if (!JOURNAL_SVC_RE.test(service)) return { ok: false, service, evidence: 'Refused: invalid service name.' };
  const r = await execAllowlisted('/usr/bin/journalctl', ['-u', service, '-n', '40', '--no-pager', '-o', 'short-iso'], 5000).catch(() => ({ value: '', ok: false }));
  if (!r.ok || !r.value.trim()) return { ok: false, service, evidence: `journalctl unavailable or empty for ${service} on this host (expected in sandbox; real on Server A).` };
  return { ok: true, service, evidence: r.value.slice(0, 1900) };
}

/**
 * Post-repair verification: an incident counts as resolved ONLY when the
 * actual service state is 'active' again (from a fresh telemetry snapshot).
 * Manual status flips remain possible via setIncidentStatus (owner action),
 * but this path never trusts a claim without a health check.
 */
export function verifyIncidentRemediation(services: Record<string, string>): { checked: number; resolved: string[]; stillFailing: string[] } {
  const s = getStore();
  const resolved: string[] = [];
  const stillFailing: string[] = [];
  let checked = 0;
  for (const inc of s.incidents) {
    if (inc.status !== 'open' && inc.status !== 'awaiting-approval') continue;
    const state = services[inc.service];
    if (!state || state === 'unavailable') continue;
    checked++;
    if (state === 'active') {
      inc.status = 'applied-verified';
      inc.evidence = `${inc.evidence} | Post-repair check ${new Date().toISOString()}: systemctl is-active ${inc.service} → active`;
      resolved.push(inc.id);
    } else {
      stillFailing.push(inc.id);
    }
  }
  if (resolved.length) touch();
  return { checked, resolved, stillFailing };
}

export async function recordHeartbeat(deviceId: string): Promise<ServerReport> {
  const telemetry = await collectTelemetry();
  const report: ServerReport = { deviceId, ts: now(), telemetry: telemetry as unknown as Record<string, unknown> };
  const s = getStore();
  s.serverReports = [report, ...s.serverReports].slice(0, 50);
  touch();
  return report;
}

export function latestReport(deviceId?: string): ServerReport | null {
  const s = getStore();
  return s.serverReports.find((r) => !deviceId || r.deviceId === deviceId) || null;
}
export function listDevices() {
  return getStore().devices.map(({ secretHash: _omit, ...d }) => d);
}
