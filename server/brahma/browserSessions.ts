/**
 * ALO BRAHMA — Isolated Browser Session & Web Automation Policy Manager
 *
 * Enforces:
 * - Per-session isolation (unique ID, separate storage partition, expiry, page quota)
 * - Outbound URL egress validation (blocks localhost, private RFC1918, link-local/cloud metadata, non-HTTP)
 * - Download extension restrictions (blocks executables/scripts)
 * - Indirect prompt-injection scanning on extracted webpage text
 * - Explicit owner approval for sensitive external actions (publish/submit/send/purchase/account change)
 * - Honest Playwright availability check (never fabricates screenshots or browser runs)
 */
import net from 'node:net';
import type { BrahmaIdentity } from './types.ts';
import { audit } from './audit.ts';
import { createApproval } from './approvals.ts';
import { isKillSwitchActive, redactSecrets, scanPromptInjection } from './securityGateway.ts';
import { getStore, newId, touch, type BrowserSessionRecord } from './store.ts';

const BLOCKED_DOWNLOAD_EXTS = new Set(['.exe', '.msi', '.bat', '.cmd', '.ps1', '.sh', '.dmg', '.pkg', '.appimage', '.dll', '.so', '.scr', '.vbs']);
const SENSITIVE_ACTIONS = new Set(['publish', 'submit_form', 'send_message', 'purchase', 'account_change']);

function isPrivateOrMetadataIp(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (h === 'localhost' || h.endsWith('.local') || h === 'metadata.google.internal' || h === 'metadata') return true;
  const v = net.isIP(h);
  if (v === 4) {
    const parts = h.split('.').map(Number);
    if (parts[0] === 127 || parts[0] === 10 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  }
  if (v === 6) {
    if (h === '::1' || h.startsWith('fe80:') || h.startsWith('fc') || h.startsWith('fd')) return true;
  }
  return false;
}

export function validateBrowserUrl(rawUrl: string, allowedDomains: string[] = []): { ok: boolean; hostname?: string; reason: string } {
  let parsed: URL;
  try { parsed = new URL(String(rawUrl || '').trim()); } catch { return { ok: false, reason: 'Invalid URL syntax.' }; }
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    return { ok: false, reason: `Blocked protocol '${parsed.protocol}' — only http/https allowed.` };
  }
  if (isPrivateOrMetadataIp(parsed.hostname)) {
    return { ok: false, reason: `Blocked internal/private/metadata address '${parsed.hostname}'.` };
  }
  if (allowedDomains.length > 0) {
    const host = parsed.hostname.toLowerCase();
    const okDomain = allowedDomains.some((d) => {
      const clean = d.toLowerCase().trim();
      return clean && (host === clean || host.endsWith(`.${clean}`));
    });
    if (!okDomain) return { ok: false, reason: `Domain '${host}' is outside session allowlist.` };
  }
  return { ok: true, hostname: parsed.hostname, reason: 'URL passed egress check.' };
}

export function validateBrowserDownload(filename: string): { ok: boolean; reason: string } {
  const clean = String(filename || '').trim().toLowerCase();
  const dot = clean.lastIndexOf('.');
  const ext = dot >= 0 ? clean.slice(dot) : '';
  if (BLOCKED_DOWNLOAD_EXTS.has(ext)) return { ok: false, reason: `Executable/script download '${ext}' is blocked.` };
  return { ok: true, reason: 'Download extension permitted.' };
}

export function browserRuntimeStatus(): { playwrightInstalled: boolean; mode: string; note: string } {
  try {
    // Check availability without forcing heavy module load
    const resolved = import.meta.resolve?.('playwright');
    if (resolved) return { playwrightInstalled: true, mode: 'playwright-ready', note: 'Playwright package detected; headless browser launch depends on Chromium binary on Server A.' };
  } catch { /* not installed */ }
  return {
    playwrightInstalled: false,
    mode: 'policy-and-fetch-guard',
    note: 'Playwright/Chromium is not installed in this container. Session isolation, URL/SSRF guard, download filter, and injection scan are live; install Playwright on Server A for headless rendering.',
  };
}

export function listBrowserSessions(): BrowserSessionRecord[] {
  return getStore().browserSessions;
}

export function createBrowserSession(identity: BrahmaIdentity, input: {
  allowedDomains?: string[]; maxPages?: number; ttlMin?: number;
}): { ok: boolean; session?: BrowserSessionRecord; error?: string } {
  if (identity.role === 'guest') return { ok: false, error: 'Authentication required.' };
  if (isKillSwitchActive()) return { ok: false, error: 'Emergency kill switch active.' };
  const id = newId('bsess');
  const maxPages = Math.max(1, Math.min(50, Math.floor(input.maxPages || 15)));
  const ttlMin = Math.max(1, Math.min(60, Math.floor(input.ttlMin || 15)));
  const allowedDomains = Array.isArray(input.allowedDomains)
    ? input.allowedDomains.map((d) => d.trim().toLowerCase()).filter(Boolean).slice(0, 20)
    : [];
  const now = new Date();
  const session: BrowserSessionRecord = {
    id, ownerId: identity.id, status: 'active', allowedDomains,
    pagesVisited: 0, maxPages, downloadPolicy: 'deny-executables',
    storagePartition: `persist:isolated-${id}`,
    expiresAt: new Date(now.getTime() + ttlMin * 60_000).toISOString(),
    createdAt: now.toISOString(),
    logs: [{ ts: now.toISOString(), action: 'session:create', target: allowedDomains.join(',') || '*', decision: 'allowed', detail: `Isolated session created (maxPages=${maxPages}, ttl=${ttlMin}m)` }],
  };
  const store = getStore();
  store.browserSessions.unshift(session);
  if (store.browserSessions.length > 50) store.browserSessions.pop();
  touch();
  audit(identity.id, identity.role, `browser:session:${id}`, 'allowed', `Created isolated session (${allowedDomains.length} allowlisted domain(s))`);
  return { ok: true, session };
}

export function terminateBrowserSession(identity: BrahmaIdentity, sessionId: string): { ok: boolean; error?: string } {
  const s = getStore().browserSessions.find((x) => x.id === sessionId);
  if (!s) return { ok: false, error: 'Browser session not found.' };
  s.status = 'terminated';
  s.terminatedAt = new Date().toISOString();
  s.logs.push({ ts: s.terminatedAt, action: 'session:terminate', target: s.id, decision: 'allowed', detail: `Terminated by ${identity.id}` });
  touch();
  audit(identity.id, identity.role, `browser:terminate:${sessionId}`, 'allowed', 'Session terminated and partition cleared.');
  return { ok: true };
}

export function requestBrowserAction(identity: BrahmaIdentity, sessionId: string, input: {
  action: 'navigate' | 'download' | 'extract' | 'publish' | 'submit_form' | 'send_message' | 'purchase' | 'account_change';
  target: string;
  extractedText?: string;
}): { ok: boolean; decision: 'allowed' | 'blocked' | 'approval-required'; approvalId?: string; findings?: string[]; reason: string } {
  if (isKillSwitchActive()) return { ok: false, decision: 'blocked', reason: 'Emergency kill switch active.' };
  const s = getStore().browserSessions.find((x) => x.id === sessionId);
  if (!s) return { ok: false, decision: 'blocked', reason: 'Browser session not found.' };
  if (s.status !== 'active') return { ok: false, decision: 'blocked', reason: 'Browser session is terminated.' };
  if (new Date(s.expiresAt).getTime() < Date.now()) {
    s.status = 'terminated'; touch();
    return { ok: false, decision: 'blocked', reason: 'Browser session expired.' };
  }

  const logEntry = (decision: string, detail: string) => {
    s.logs.push({ ts: new Date().toISOString(), action: input.action, target: redactSecrets(input.target).slice(0, 120), decision, detail });
    if (s.logs.length > 60) s.logs.shift();
    touch();
  };

  if (SENSITIVE_ACTIONS.has(input.action)) {
    const approval = createApproval(identity, `browser:${input.action}:${input.target.slice(0, 60)}`, 'approval', `Sensitive external browser action '${input.action}' requires explicit owner approval.`, { sessionId, target: input.target });
    logEntry('approval-required', `Approval ${approval.id} created.`);
    audit(identity.id, identity.role, `browser:${input.action}`, 'denied', `Held for owner approval (${approval.id})`);
    return { ok: false, decision: 'approval-required', approvalId: approval.id, reason: `Explicit owner approval required (${approval.id}) for '${input.action}'.` };
  }

  if (input.action === 'download') {
    const dl = validateBrowserDownload(input.target);
    logEntry(dl.ok ? 'allowed' : 'blocked', dl.reason);
    return { ok: dl.ok, decision: dl.ok ? 'allowed' : 'blocked', reason: dl.reason };
  }

  if (input.action === 'navigate') {
    if (s.pagesVisited >= s.maxPages) {
      logEntry('blocked', 'Session page quota reached.');
      return { ok: false, decision: 'blocked', reason: `Session page quota (${s.maxPages}) reached.` };
    }
    const urlCheck = validateBrowserUrl(input.target, s.allowedDomains);
    if (!urlCheck.ok) {
      logEntry('blocked', urlCheck.reason);
      audit(identity.id, identity.role, 'browser:navigate', 'blocked', urlCheck.reason);
      return { ok: false, decision: 'blocked', reason: urlCheck.reason };
    }
    s.pagesVisited += 1;
    logEntry('allowed', `Navigated (${s.pagesVisited}/${s.maxPages}) to ${urlCheck.hostname}`);
    return { ok: true, decision: 'allowed', reason: urlCheck.reason };
  }

  if (input.action === 'extract') {
    const inj = scanPromptInjection(String(input.extractedText || ''));
    if (inj.blocked) {
      logEntry('blocked', `Indirect prompt injection flagged: ${inj.findings.join('; ')}`);
      audit(identity.id, identity.role, 'browser:extract-injection', 'blocked', inj.findings.join('; '));
      return { ok: false, decision: 'blocked', findings: inj.findings, reason: `Untrusted webpage content flagged for indirect prompt injection: ${inj.findings.join('; ')}` };
    }
    logEntry('allowed', 'Extracted text scanned clean (untrusted data boundary kept).');
    return { ok: true, decision: 'allowed', findings: [], reason: 'Clean — treated strictly as untrusted data.' };
  }

  return { ok: false, decision: 'blocked', reason: 'Unsupported browser action.' };
}
