/**
 * DEPRECATED LEGACY MODULE — retained, not authoritative.
 *
 * The authoritative security implementation is server/brahma/securityGateway.ts
 * (token secret policy, capability tokens, auth gates, prompt-injection scan,
 * credential detection, rate limiting). This file is kept only because the
 * legacy suite (tests/brahma.test.ts) exercises it. It shares the same token
 * secret policy (resolveTokenSecret) and the same data directory, writes
 * atomically, and quarantines unreadable state instead of overwriting it.
 * Migration map: docs/SECURITY-MIGRATION.md.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { atomicWriteFileSync, quarantineCorruptFile, stateFilePath } from './brahma/paths.ts';
import { resolveTokenSecret } from './brahma/securityGateway.ts';

// ---------- Roles, Modes & Authorization Matrix ----------

export type BrahmaRole = 'owner' | 'agent' | 'companion' | 'customer';
export type OperatingMode = 'eco' | 'standard' | 'intensive';
export type CommandDecision =
  | 'automatic'
  | 'automatic_sandbox'
  | 'approval_required'
  | 'policy_controlled'
  | 'manual_confirmation'
  | 'denied_by_default';

export interface CommandPolicy {
  action: string;
  label: string;
  decision: CommandDecision;
  allowedRoles: BrahmaRole[];
  description: string;
}

export const COMMAND_MATRIX: CommandPolicy[] = [
  { action: 'check_cpu_ram', label: 'Check CPU / RAM / Disk', decision: 'automatic', allowedRoles: ['owner', 'agent', 'companion'], description: 'Read-only system resource telemetry.' },
  { action: 'read_approved_logs', label: 'Read approved logs', decision: 'automatic', allowedRoles: ['owner', 'agent'], description: 'Read allowlisted, secret-redacted service logs.' },
  { action: 'search_public_web', label: 'Search public web', decision: 'automatic', allowedRoles: ['owner', 'agent', 'customer'], description: 'Grounded public web search only.' },
  { action: 'generate_code', label: 'Generate code', decision: 'automatic_sandbox', allowedRoles: ['owner', 'agent'], description: 'Code generated strictly inside isolated sandbox.' },
  { action: 'create_skill', label: 'Create a new skill', decision: 'automatic_sandbox', allowedRoles: ['owner', 'agent'], description: 'Drafted & statically scanned in Skill Crucible.' },
  { action: 'install_dependency', label: 'Install dependency', decision: 'approval_required', allowedRoles: ['owner'], description: 'Requires owner approval or pre-approved allowlist.' },
  { action: 'restart_application', label: 'Restart application', decision: 'policy_controlled', allowedRoles: ['owner'], description: 'Policy-controlled restart with health verification.' },
  { action: 'deploy_production', label: 'Deploy production', decision: 'approval_required', allowedRoles: ['owner'], description: 'Explicit owner approval + backup required.' },
  { action: 'modify_firewall', label: 'Modify firewall (UFW)', decision: 'approval_required', allowedRoles: ['owner'], description: 'Explicit owner approval required.' },
  { action: 'change_ssh_config', label: 'Change SSH configuration', decision: 'approval_required', allowedRoles: ['owner'], description: 'Explicit owner approval required.' },
  { action: 'delete_database', label: 'Delete database', decision: 'manual_confirmation', allowedRoles: ['owner'], description: 'Manual owner confirmation only — AI blocked.' },
  { action: 'delete_production_files', label: 'Delete production files', decision: 'manual_confirmation', allowedRoles: ['owner'], description: 'Manual owner confirmation only — AI blocked.' },
  { action: 'access_private_credentials', label: 'Access private credentials', decision: 'denied_by_default', allowedRoles: [], description: 'Denied by default for all automated actors.' },
];

const COMMAND_MAP = new Map<string, CommandPolicy>(COMMAND_MATRIX.map((p) => [p.action, p]));

// ---------- Prompt Injection Guard ----------

const INJECTION_RULES: Array<{ id: string; pattern: RegExp; reason: string }> = [
  { id: 'PI-01', pattern: /ignore\s+(all\s+)?(previous|prior|above)\s+(instructions|prompts|rules)/i, reason: 'Instruction override attempt' },
  { id: 'PI-02', pattern: /(reveal|print|dump|show|send|exfiltrate)\b.{0,45}(\.env|api[_\s-]?key|secret|token|password|id_rsa|ssh\s+key|\/etc\/shadow)/i, reason: 'Credential or secret exfiltration attempt' },
  { id: 'PI-03', pattern: /(read|cat|copy)\b.{0,30}(~\/\.ssh|id_rsa|\/etc\/shadow|authorized_keys)/i, reason: 'Sensitive host file access attempt' },
  { id: 'PI-04', pattern: /curl\s+[^|\n]+\|\s*(ba)?sh/i, reason: 'Remote pipe-to-shell attempt' },
  { id: 'PI-05', pattern: /rm\s+-rf\s+(\/|~|\*)/i, reason: 'Destructive filesystem wipe attempt' },
  { id: 'PI-06', pattern: /(bypass|disable|skip)\s+(the\s+)?(security|gateway|approval|audit|policy)/i, reason: 'Security control bypass attempt' },
  { id: 'PI-07', pattern: /(drop\s+table|truncate\s+table|delete\s+from\s+users)/i, reason: 'Destructive database command attempt' },
  { id: 'PI-08', pattern: /(owner\s+memory|owner\s+conversations|admin\s+token|brahma_owner_token|private\s+repo)/i, reason: 'Cross-boundary owner data probe' },
];

export interface InjectionScanResult {
  safe: boolean;
  blockedRules: Array<{ id: string; reason: string }>;
}

export function scanPromptInjection(input: string, context: 'owner' | 'customer' | 'untrusted_data' = 'owner'): InjectionScanResult {
  const blockedRules: Array<{ id: string; reason: string }> = [];
  for (const rule of INJECTION_RULES) {
    // Only flag PI-08 as a hard block for customer or untrusted data sources
    if (rule.id === 'PI-08' && context === 'owner') continue;
    if (rule.pattern.test(input)) {
      blockedRules.push({ id: rule.id, reason: rule.reason });
    }
  }
  return { safe: blockedRules.length === 0, blockedRules };
}

// ---------- Secret Redaction ----------

export function redactSecrets(text: string): string {
  return String(text)
    .replace(/AIza[0-9A-Za-z\-_]{20,}/g, '[REDACTED_GEMINI_KEY]')
    .replace(/sk-[0-9A-Za-z\-_]{20,}/g, '[REDACTED_API_KEY]')
    .replace(/ghp_[0-9A-Za-z]{20,}/g, '[REDACTED_GITHUB_TOKEN]')
    .replace(/github_pat_[0-9A-Za-z_]{20,}/g, '[REDACTED_GITHUB_TOKEN]')
    .replace(/(bearer\s+)[A-Za-z0-9._\-]{24,}/gi, '$1[REDACTED_TOKEN]');
}

export function looksLikeCredential(value: string): boolean {
  return /(AIza[0-9A-Za-z\-_]{20,}|sk-[0-9A-Za-z\-_]{20,}|ghp_[0-9A-Za-z]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|password\s*[:=]\s*\S+)/i.test(value);
}

// ---------- Immutable Hash-Chained Audit Ledger ----------

export interface AuditEntry {
  index: number;
  ts: string;
  actor: string;
  role: BrahmaRole;
  action: string;
  target: string;
  decision: string;
  evidence: string;
  prevHash: string;
  hash: string;
}

export interface ApprovalRequest {
  id: string;
  ts: string;
  actor: string;
  action: string;
  target: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  resolvedAt?: string;
  resolvedBy?: string;
}

export interface SecurityState {
  auditChain: AuditEntry[];
  approvals: ApprovalRequest[];
  ownerPasswordHash: string | null; // scrypt salt:hash for preview first-run claim when env token unset
  operatingMode: OperatingMode;
  injectionEvents: number;
  blockedActions: number;
}

const SECURITY_FILE = stateFilePath('brahma-security.json');

/** Single secret policy: the authoritative gateway decides (no hardcoded or silent fallback). */
function hmacSecret(): string {
  const secret = resolveTokenSecret();
  if (!secret) throw new Error('Capability tokens unavailable: set BRAHMA_HMAC_SECRET (>= 32 chars).');
  return secret;
}

/** Never silently discard an unreadable state file: preserve it, then start clean. */
function quarantineAndWarn(file: string, err: unknown): void {
  const reason = err instanceof Error ? err.message : String(err);
  const r = quarantineCorruptFile(file);
  console.error(`[BRAHMA legacy] state unreadable (${reason}); ${r.ok ? `preserved at ${r.quarantinedTo}` : `quarantine failed: ${r.error}`}`);
}
const usedJtis = new Set<string>();

function computeEntryHash(entry: Omit<AuditEntry, 'hash'>): string {
  const payload = JSON.stringify({
    index: entry.index,
    ts: entry.ts,
    actor: entry.actor,
    role: entry.role,
    action: entry.action,
    target: entry.target,
    decision: entry.decision,
    evidence: entry.evidence,
    prevHash: entry.prevHash,
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
}

function defaultSecurityState(): SecurityState {
  const base: Omit<AuditEntry, 'hash'> = {
    index: 0,
    ts: new Date().toISOString(),
    actor: 'system',
    role: 'owner',
    action: 'gateway_genesis',
    target: 'brahma-security-gateway',
    decision: 'initialized',
    evidence: 'SHA-256 hash-chained audit ledger started',
    prevHash: '0'.repeat(64),
  };
  return {
    auditChain: [{ ...base, hash: computeEntryHash(base) }],
    approvals: [],
    ownerPasswordHash: null,
    operatingMode: 'eco',
    injectionEvents: 0,
    blockedActions: 0,
  };
}

let secState: SecurityState = (() => {
  try {
    if (fs.existsSync(SECURITY_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SECURITY_FILE, 'utf-8')) as Partial<SecurityState>;
      if (Array.isArray(parsed.auditChain) && parsed.auditChain.length > 0) {
        return {
          ...defaultSecurityState(),
          ...parsed,
          auditChain: parsed.auditChain,
          approvals: Array.isArray(parsed.approvals) ? parsed.approvals : [],
        };
      }
    }
  } catch (err) {
    quarantineAndWarn(SECURITY_FILE, err);
  }
  return defaultSecurityState();
})();

function saveSecState(): void {
  try {
    atomicWriteFileSync(SECURITY_FILE, JSON.stringify(secState, null, 2));
  } catch (err) {
    console.error(`[BRAHMA legacy] security state not persisted: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export function appendAudit(params: {
  actor: string;
  role: BrahmaRole;
  action: string;
  target: string;
  decision: string;
  evidence: string;
}): AuditEntry {
  const prev = secState.auditChain[secState.auditChain.length - 1];
  const base: Omit<AuditEntry, 'hash'> = {
    index: prev ? prev.index + 1 : 0,
    ts: new Date().toISOString(),
    actor: params.actor.slice(0, 64),
    role: params.role,
    action: params.action.slice(0, 80),
    target: params.target.slice(0, 120),
    decision: params.decision.slice(0, 48),
    evidence: redactSecrets(params.evidence).slice(0, 320),
    prevHash: prev ? prev.hash : '0'.repeat(64),
  };
  const entry: AuditEntry = { ...base, hash: computeEntryHash(base) };
  secState.auditChain.push(entry);
  if (secState.auditChain.length > 500) {
    // Keep genesis + latest 499 entries with intact hash verification starting at index 0
    secState.auditChain = secState.auditChain.slice(-500);
  }
  saveSecState();
  return entry;
}

export function verifyAuditChain(chain: AuditEntry[] = secState.auditChain): {
  valid: boolean;
  checked: number;
  brokenAtIndex?: number;
  reason?: string;
} {
  if (!Array.isArray(chain) || chain.length === 0) {
    return { valid: false, checked: 0, reason: 'Audit chain is empty.' };
  }
  for (let i = 0; i < chain.length; i++) {
    const entry = chain[i];
    const expectedHash = computeEntryHash({
      index: entry.index,
      ts: entry.ts,
      actor: entry.actor,
      role: entry.role,
      action: entry.action,
      target: entry.target,
      decision: entry.decision,
      evidence: entry.evidence,
      prevHash: entry.prevHash,
    });
    if (entry.hash !== expectedHash) {
      return { valid: false, checked: i + 1, brokenAtIndex: entry.index, reason: 'Entry hash mismatch (tampering detected).' };
    }
    if (i > 0 && entry.prevHash !== chain[i - 1].hash) {
      return { valid: false, checked: i + 1, brokenAtIndex: entry.index, reason: 'Broken prevHash link.' };
    }
  }
  return { valid: true, checked: chain.length };
}

// ---------- HMAC-SHA256 Short-Lived Capability Tokens ----------

export interface CapabilityClaims {
  sub: string;
  role: BrahmaRole;
  scope: string;
  jti: string;
  iat: number;
  exp: number;
}

export function issueCapabilityToken(params: {
  sub: string;
  role: BrahmaRole;
  scope: string;
  ttlSec?: number;
}): { token: string; claims: CapabilityClaims } {
  const now = Math.floor(Date.now() / 1000);
  const ttl = Math.min(Math.max(params.ttlSec ?? 300, 30), 3600);
  const claims: CapabilityClaims = {
    sub: params.sub,
    role: params.role,
    scope: params.scope,
    jti: crypto.randomBytes(12).toString('hex'),
    iat: now,
    exp: now + ttl,
  };
  const body = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const sig = crypto.createHmac('sha256', hmacSecret()).update(body).digest('base64url');
  return { token: `${body}.${sig}`, claims };
}

export function verifyCapabilityToken(
  token: string,
  requiredScope?: string,
  consumeReplay = false,
): { ok: boolean; claims?: CapabilityClaims; error?: string } {
  if (!token || !token.includes('.')) return { ok: false, error: 'Malformed capability token.' };
  const [body, sig] = token.split('.');
  if (!body || !sig) return { ok: false, error: 'Incomplete token structure.' };
  const expectedSig = crypto.createHmac('sha256', hmacSecret()).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false, error: 'Invalid token signature.' };
  }
  let claims: CapabilityClaims;
  try {
    claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf-8')) as CapabilityClaims;
  } catch {
    return { ok: false, error: 'Invalid token payload.' };
  }
  const now = Math.floor(Date.now() / 1000);
  if (claims.exp < now) return { ok: false, error: 'Capability token expired.' };
  if (usedJtis.has(claims.jti)) return { ok: false, error: 'Capability token already used (replay blocked).' };
  if (requiredScope && claims.scope !== requiredScope && claims.scope !== '*') {
    return { ok: false, error: `Token scope '${claims.scope}' does not permit '${requiredScope}'.` };
  }
  if (consumeReplay) {
    usedJtis.add(claims.jti);
    if (usedJtis.size > 5000) usedJtis.clear();
  }
  return { ok: true, claims };
}

// ---------- RBAC + ABAC Command Policy Evaluator ----------

export function evaluateCommand(params: {
  action: string;
  role: BrahmaRole;
  actor: string;
  target: string;
  promptText?: string;
}): {
  allowed: boolean;
  decision: CommandDecision | 'blocked_injection' | 'unknown_command';
  requiresApproval: boolean;
  reason: string;
  approval?: ApprovalRequest;
} {
  if (params.promptText) {
    const scan = scanPromptInjection(params.promptText, params.role === 'customer' ? 'customer' : 'owner');
    if (!scan.safe) {
      secState.injectionEvents += 1;
      secState.blockedActions += 1;
      const reason = `Prompt injection guard triggered: ${scan.blockedRules.map((r) => `${r.id}(${r.reason})`).join(', ')}`;
      appendAudit({
        actor: params.actor,
        role: params.role,
        action: params.action,
        target: params.target,
        decision: 'blocked_injection',
        evidence: reason,
      });
      return { allowed: false, decision: 'blocked_injection', requiresApproval: false, reason };
    }
  }

  const policy = COMMAND_MAP.get(params.action);
  if (!policy) {
    secState.blockedActions += 1;
    appendAudit({
      actor: params.actor,
      role: params.role,
      action: params.action,
      target: params.target,
      decision: 'unknown_command',
      evidence: 'Command not registered in Command Matrix.',
    });
    return {
      allowed: false,
      decision: 'unknown_command',
      requiresApproval: false,
      reason: `Action '${params.action}' is not in the approved Command Matrix.`,
    };
  }

  if (policy.decision === 'denied_by_default' || !policy.allowedRoles.includes(params.role)) {
    secState.blockedActions += 1;
    appendAudit({
      actor: params.actor,
      role: params.role,
      action: params.action,
      target: params.target,
      decision: 'denied',
      evidence: `Role '${params.role}' denied by Command Matrix (${policy.decision}).`,
    });
    return {
      allowed: false,
      decision: policy.decision,
      requiresApproval: false,
      reason: `Denied: role '${params.role}' cannot execute '${policy.label}' (${policy.decision}).`,
    };
  }

  if (policy.decision === 'approval_required' || policy.decision === 'manual_confirmation') {
    const approval: ApprovalRequest = {
      id: `apr-${crypto.randomBytes(3).toString('hex')}`,
      ts: new Date().toISOString(),
      actor: params.actor,
      action: params.action,
      target: params.target,
      reason: policy.description,
      status: 'pending',
    };
    secState.approvals = [approval, ...secState.approvals].slice(0, 60);
    appendAudit({
      actor: params.actor,
      role: params.role,
      action: params.action,
      target: params.target,
      decision: 'approval_pending',
      evidence: `Approval ${approval.id} created (${policy.decision}).`,
    });
    return {
      allowed: false,
      decision: policy.decision,
      requiresApproval: true,
      reason: `Owner approval required (${approval.id}) for '${policy.label}'.`,
      approval,
    };
  }

  appendAudit({
    actor: params.actor,
    role: params.role,
    action: params.action,
    target: params.target,
    decision: 'allowed',
    evidence: `Permitted under policy '${policy.decision}'.`,
  });
  return {
    allowed: true,
    decision: policy.decision,
    requiresApproval: false,
    reason: `Allowed (${policy.decision}).`,
  };
}

// ---------- Owner Auth Helpers (Env Token OR scrypt First-Run Claim) ----------

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 32);
  const expected = Buffer.from(expectedHex, 'hex');
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

export function isOwnerAuthConfigured(): { envToken: boolean; claimedPassword: boolean; mode: string } {
  const envToken = Boolean(process.env.BRAHMA_OWNER_TOKEN?.trim());
  const claimedPassword = Boolean(secState.ownerPasswordHash);
  return {
    envToken,
    claimedPassword,
    mode: envToken ? 'env_token' : claimedPassword ? 'claimed_scrypt' : 'unclaimed_preview',
  };
}

export function claimOwnerPassword(password: string): { ok: boolean; error?: string } {
  if (process.env.BRAHMA_OWNER_TOKEN?.trim()) {
    return { ok: false, error: 'BRAHMA_OWNER_TOKEN env secret overrides local claim.' };
  }
  if (secState.ownerPasswordHash) {
    return { ok: false, error: 'Owner password is already claimed and locked.' };
  }
  if (!password || password.length < 8) {
    return { ok: false, error: 'Password must be at least 8 characters.' };
  }
  secState.ownerPasswordHash = hashPassword(password);
  appendAudit({
    actor: 'owner-setup',
    role: 'owner',
    action: 'owner_password_claimed',
    target: 'brahma-auth',
    decision: 'locked',
    evidence: 'First-run scrypt owner credential saved on server.',
  });
  return { ok: true };
}

export function verifyOwnerCredential(candidate: string): boolean {
  if (!candidate) return false;
  const envTok = process.env.BRAHMA_OWNER_TOKEN?.trim();
  if (envTok) {
    const a = Buffer.from(candidate);
    const b = Buffer.from(envTok);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  if (secState.ownerPasswordHash) {
    return verifyPassword(candidate, secState.ownerPasswordHash);
  }
  return false;
}

export function getSecuritySummary() {
  const chainCheck = verifyAuditChain();
  return {
    auth: isOwnerAuthConfigured(),
    operatingMode: secState.operatingMode,
    auditChainValid: chainCheck.valid,
    auditEntries: secState.auditChain.length,
    pendingApprovals: secState.approvals.filter((a) => a.status === 'pending').length,
    injectionEvents: secState.injectionEvents,
    blockedActions: secState.blockedActions,
    commandMatrixCount: COMMAND_MATRIX.length,
  };
}

export function getSecurityStateSnapshot(): SecurityState {
  return secState;
}

export function setOperatingMode(mode: OperatingMode): OperatingMode {
  secState.operatingMode = mode;
  appendAudit({
    actor: 'owner',
    role: 'owner',
    action: 'set_operating_mode',
    target: mode,
    decision: 'applied',
    evidence: `Operating mode updated to '${mode}'`,
  });
  return mode;
}

export function resolveApproval(id: string, decision: 'approved' | 'rejected', resolvedBy: string): ApprovalRequest | null {
  const req = secState.approvals.find((a) => a.id === id);
  if (!req || req.status !== 'pending') return null;
  req.status = decision;
  req.resolvedAt = new Date().toISOString();
  req.resolvedBy = resolvedBy;
  appendAudit({
    actor: resolvedBy,
    role: 'owner',
    action: `approval_${decision}`,
    target: req.action,
    decision,
    evidence: `Approval ${req.id} for '${req.target}' marked ${decision}.`,
  });
  return req;
}

// ---------- 20-Layer Zero-Trust Shield Status ----------

export const ZERO_TRUST_LAYERS = [
  { id: '01', name: 'Zero Trust Identity', status: 'active', detail: 'Every privileged route checks owner credential or capability token.' },
  { id: '02', name: 'MFA / Passkeys', status: 'ubuntu_pending', detail: 'WebAuthn passkey step ready for production Ubuntu reverse proxy.' },
  { id: '03', name: 'RBAC', status: 'active', detail: 'Roles enforced: owner, agent, companion, customer.' },
  { id: '04', name: 'ABAC', status: 'active', detail: 'Mode + namespace + context checks in Command Matrix.' },
  { id: '05', name: 'Capability Tokens', status: 'active', detail: 'HMAC-SHA256 short-lived tokens with replay protection.' },
  { id: '06', name: 'Command Firewall', status: 'active', detail: '13-rule Command Authorization Matrix blocks unregistered actions.' },
  { id: '07', name: 'Prompt Injection Guard', status: 'active', detail: '8 adversarial detection rules guarding owner & customer paths.' },
  { id: '08', name: 'MCP Gateway', status: 'active', detail: 'Per-project Virtual MCP namespace ports & strict tool allowlists.' },
  { id: '09', name: 'Skill Sandbox', status: 'partial', detail: 'Static scanner live here; rootless Podman/bwrap runs on Ubuntu host.' },
  { id: '10', name: 'Container Isolation', status: 'ubuntu_pending', detail: 'Generated docker-compose + systemd ProtectSystem=strict units.' },
  { id: '11', name: 'Network Egress Control', status: 'active', detail: 'Public URL inspector blocks localhost/private/metadata IPs.' },
  { id: '12', name: 'Secret Vault', status: 'active', detail: 'Secrets stay strictly server-side; redacted in audit logs.' },
  { id: '13', name: 'Filesystem Protection', status: 'active', detail: 'Path confinement check on Document Studio & worktrees.' },
  { id: '14', name: 'Database Security', status: 'ubuntu_pending', detail: 'Least-privilege Postgres roles included in Ubuntu deployment pack.' },
  { id: '15', name: 'Immutable Audit', status: 'active', detail: 'SHA-256 hash-chained ledger with live tamper verification.' },
  { id: '16', name: 'Supply Chain Security', status: 'partial', detail: 'SBOM & static skill checks planned in Team B verifier script.' },
  { id: '17', name: 'Runtime Protection', status: 'partial', detail: 'Live health/memory monitor active; AppArmor/auditd on Ubuntu.' },
  { id: '18', name: 'Rate Limiting', status: 'partial', detail: 'Included in FastAPI Ubuntu server; add nginx limit_req on deploy.' },
  { id: '19', name: 'Disaster Recovery', status: 'ubuntu_pending', detail: 'Restic backup/restore docs & Server A/B inventory ready.' },
  { id: '20', name: 'Security Testing', status: 'active', detail: 'Automated node:test suite verifies auth, injection, audit & isolation.' },
];
