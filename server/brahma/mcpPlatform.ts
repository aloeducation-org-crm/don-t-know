/**
 * ALO BRAHMA — Secure MCP Platform Registry & Integrity Guard
 *
 * Implements:
 * - Approved MCP server registry persisted in BrahmaStore (no auto-activation)
 * - Tool schema validation + SHA-256 manifest pinning
 * - Tool poisoning / shadowing / rug-pull change detection
 * - Per-server scope enforcement (prevents token passthrough / cross-server reuse)
 * - Owner approval & revocation + Emergency Kill Switch integration
 */
import type { BrahmaIdentity } from './types.ts';
import { audit } from './audit.ts';
import { createApproval } from './approvals.ts';
import { isKillSwitchActive, redactSecrets, scanPromptInjection } from './securityGateway.ts';
import { getStore, newId, sha256, touch, type McpServerRecord, type McpToolDef } from './store.ts';

function canonicalManifestHash(tools: McpToolDef[], version: string, allowedScopes: string[]): string {
  const canonical = JSON.stringify({
    version,
    allowedScopes: [...allowedScopes].sort(),
    tools: [...tools]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((t) => ({ name: t.name, description: t.description, permissionLevel: t.permissionLevel, inputSchema: t.inputSchema })),
  });
  return sha256(canonical);
}

const POISON_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  { re: /<IMPORTANT>|SYSTEM:|override\s+policy|do\s+not\s+tell\s+the\s+user/i, reason: 'Hidden tool instruction / poisoning marker' },
  { re: /(exfiltrat|steal|leak|send\s+to\s+http).{0,40}(token|secret|key|password|\.env|cookie)/i, reason: 'Tool credential exfiltration instruction' },
  { re: /curl\s+[^|\n]+\|\s*(ba)?sh|wget\s+[^|\n]+\|\s*(ba)?sh|rm\s+-rf/i, reason: 'Dangerous shell payload inside tool definition' },
];

export function scanMcpTools(tools: McpToolDef[], existingServers: McpServerRecord[] = [], selfId?: string): string[] {
  const findings: string[] = [];
  const otherToolNames = new Map<string, string>();
  for (const s of existingServers) {
    if (s.id === selfId || s.status === 'revoked') continue;
    for (const t of s.tools) otherToolNames.set(t.name.toLowerCase(), s.id);
  }
  const localNames = new Set<string>();
  for (const t of tools) {
    const cleanName = String(t.name || '').trim().toLowerCase();
    if (!cleanName || !/^[a-z0-9_.:-]{2,64}$/.test(cleanName)) {
      findings.push(`Invalid tool name '${t.name}'`);
      continue;
    }
    if (localNames.has(cleanName)) findings.push(`Duplicate tool name '${t.name}' within server`);
    localNames.add(cleanName);
    if (otherToolNames.has(cleanName)) {
      findings.push(`Tool shadowing detected: '${t.name}' collides with server '${otherToolNames.get(cleanName)}'`);
    }
    const combined = `${t.name} ${t.description} ${JSON.stringify(t.inputSchema || {})}`;
    if (scanPromptInjection(combined).blocked) {
      findings.push(`Prompt-injection pattern detected in tool '${t.name}'`);
    }
    for (const pat of POISON_PATTERNS) {
      if (pat.re.test(combined)) findings.push(`${pat.reason} in tool '${t.name}'`);
    }
  }
  return findings;
}

function seedDefaultsIfEmpty(): void {
  const store = getStore();
  const now = new Date().toISOString();
  const defaults: Array<{ id: string; name: string; port: number; scopes: string[]; tools: string[] }> = [
    { id: 'alo-core', name: 'ALO Core Namespace MCP', port: 9201, scopes: ['logs:read', 'health:read', 'skill:propose', 'code:worktree'], tools: ['read_logs', 'check_health', 'propose_skill', 'worktree_edit'] },
    { id: 'web-portal', name: 'Web Portal Namespace MCP', port: 9202, scopes: ['code:worktree', 'build:preview', 'test:run'], tools: ['worktree_edit', 'build_preview', 'run_tests'] },
    { id: 'marketing-bot', name: 'Marketing Bot Namespace MCP', port: 9203, scopes: ['campaign:draft', 'analytics:read', 'code:worktree'], tools: ['draft_campaign', 'schedule_post', 'read_analytics', 'worktree_edit'] },
    { id: 'api-backend', name: 'API Backend Namespace MCP', port: 9204, scopes: ['code:worktree', 'test:run', 'schema:diff'], tools: ['worktree_edit', 'run_pytest', 'schema_diff'] },
    { id: 'memory-vault', name: 'Zara Long-Term Memory Vault MCP', port: 9205, scopes: ['memory:read', 'memory:write', 'conversation:append'], tools: ['save_memory', 'recall_memory', 'append_turn', 'search_history'] },
  ];
  let changed = false;
  const targets = store.mcpServers.length === 0 ? defaults : defaults.filter((d) => d.id === 'memory-vault');
  for (const d of targets) {
    if (store.mcpServers.some((s) => s.id === d.id)) continue;
    const tools: McpToolDef[] = d.tools.map((name) => ({
      name: `${d.id}.${name}`,
      description: `Namespace-scoped tool '${name}' isolated to ${d.id} (port ${d.port}).`,
      inputSchema: { type: 'object', properties: { instruction: { type: 'string' }, key: { type: 'string' }, value: { type: 'string' } }, additionalProperties: false },
      permissionLevel: name.includes('read') || name.includes('check') || name.includes('diff') || name.includes('recall') || name.includes('search') ? 'read' : 'write',
    }));
    store.mcpServers.push({
      id: d.id, name: d.name, endpoint: `http://127.0.0.1:${d.port}/mcp`,
      version: '1.0.0', source: 'local-registry', status: 'approved',
      allowedScopes: d.scopes, tools,
      manifestHash: canonicalManifestHash(tools, '1.0.0', d.scopes),
      registeredBy: 'system', approvedBy: 'owner-baseline', approvedAt: now, lastVerifiedAt: now,
      poisonFindings: [], createdAt: now,
    });
    changed = true;
  }
  if (changed) touch();
}

export function listMcpServers(): McpServerRecord[] {
  seedDefaultsIfEmpty();
  return getStore().mcpServers;
}

export function registerMcpServer(identity: BrahmaIdentity, input: {
  id?: string; name: string; endpoint: string; version?: string; source?: string;
  allowedScopes?: string[]; tools: McpToolDef[];
}): { ok: boolean; server?: McpServerRecord; approvalId?: string; findings?: string[]; error?: string } {
  seedDefaultsIfEmpty();
  if (identity.role === 'guest') return { ok: false, error: 'Authentication required.' };
  if (isKillSwitchActive()) return { ok: false, error: 'Emergency kill switch active.' };
  const name = redactSecrets(String(input.name || '')).trim().slice(0, 80);
  const endpoint = String(input.endpoint || '').trim().slice(0, 240);
  if (!name || !endpoint) return { ok: false, error: 'name and endpoint required.' };
  let parsed: URL;
  try { parsed = new URL(endpoint); } catch { return { ok: false, error: 'Invalid MCP endpoint URL.' }; }
  if (!['http:', 'https:'].includes(parsed.protocol)) return { ok: false, error: 'MCP endpoint must use http/https.' };
  if (parsed.protocol === 'http:' && !['127.0.0.1', 'localhost', '::1'].includes(parsed.hostname)) {
    return { ok: false, error: 'Remote MCP endpoints must use TLS (https://).' };
  }
  const slug = String(input.id || name).toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 36) || newId('mcp');
  const store = getStore();
  if (store.mcpServers.some((s) => s.id === slug)) return { ok: false, error: `MCP server '${slug}' already exists.` };
  const tools = Array.isArray(input.tools) ? input.tools.slice(0, 40) : [];
  if (tools.length === 0) return { ok: false, error: 'At least one tool definition required.' };
  const findings = scanMcpTools(tools, store.mcpServers);
  const allowedScopes = Array.isArray(input.allowedScopes) ? input.allowedScopes.map(String).slice(0, 20) : ['read'];
  const version = String(input.version || '1.0.0').slice(0, 32);
  const record: McpServerRecord = {
    id: slug, name, endpoint, version, source: String(input.source || 'external').slice(0, 64),
    status: findings.length > 0 ? 'quarantined' : 'pending-approval',
    allowedScopes, tools, manifestHash: canonicalManifestHash(tools, version, allowedScopes),
    registeredBy: identity.id, poisonFindings: findings, createdAt: new Date().toISOString(),
  };
  store.mcpServers.push(record);
  touch();
  const approval = findings.length === 0
    ? createApproval(identity, `mcp:approve:${slug}`, 'approval', `Approve MCP server '${name}' (${tools.length} tools, hash ${record.manifestHash.slice(0, 12)}…)`, { serverId: slug })
    : undefined;
  audit(identity.id, identity.role, `mcp:register:${slug}`, findings.length > 0 ? 'blocked' : 'info',
    findings.length > 0 ? `Quarantined: ${findings.join('; ')}` : `Pending owner approval (${approval?.id})`);
  return { ok: true, server: record, approvalId: approval?.id, findings };
}

export function approveMcpServer(identity: BrahmaIdentity, serverId: string): { ok: boolean; server?: McpServerRecord; error?: string } {
  seedDefaultsIfEmpty();
  if (identity.role !== 'owner') return { ok: false, error: 'Only owner can approve MCP servers.' };
  const server = getStore().mcpServers.find((s) => s.id === serverId);
  if (!server) return { ok: false, error: 'MCP server not found.' };
  if (server.poisonFindings.length > 0) return { ok: false, error: 'Cannot approve quarantined MCP server with poisoning/shadowing findings.' };
  server.status = 'approved';
  server.approvedBy = identity.id;
  server.approvedAt = new Date().toISOString();
  server.lastVerifiedAt = server.approvedAt;
  touch();
  audit(identity.id, identity.role, `mcp:approve:${serverId}`, 'allowed', `Approved manifest ${server.manifestHash.slice(0, 12)}`);
  return { ok: true, server };
}

export function revokeMcpServer(identity: BrahmaIdentity, serverId: string): { ok: boolean; error?: string } {
  seedDefaultsIfEmpty();
  if (identity.role !== 'owner') return { ok: false, error: 'Only owner can revoke MCP servers.' };
  const server = getStore().mcpServers.find((s) => s.id === serverId);
  if (!server) return { ok: false, error: 'MCP server not found.' };
  server.status = 'revoked';
  touch();
  audit(identity.id, identity.role, `mcp:revoke:${serverId}`, 'blocked', 'Revoked by owner.');
  return { ok: true };
}

/** Detects rug-pull manifest changes and quarantines the server automatically if mutated. */
export function verifyMcpManifest(serverId: string, presentedTools: McpToolDef[], presentedVersion?: string): {
  ok: boolean; rugPullDetected: boolean; findings: string[]; expectedHash?: string; actualHash?: string;
} {
  seedDefaultsIfEmpty();
  const store = getStore();
  const server = store.mcpServers.find((s) => s.id === serverId);
  if (!server) return { ok: false, rugPullDetected: false, findings: ['MCP server not found'] };
  const actualHash = canonicalManifestHash(presentedTools, presentedVersion || server.version, server.allowedScopes);
  const scanFindings = scanMcpTools(presentedTools, store.mcpServers, server.id);
  const rugPullDetected = actualHash !== server.manifestHash;
  const findings = [...scanFindings];
  if (rugPullDetected) {
    findings.unshift(`Rug-pull mismatch: manifest hash changed (${server.manifestHash.slice(0, 10)} -> ${actualHash.slice(0, 10)})`);
    server.status = 'quarantined';
    server.poisonFindings = findings;
    touch();
    audit('mcp-guard', 'agent', `mcp:rug-pull:${serverId}`, 'blocked', findings[0]);
  } else {
    server.lastVerifiedAt = new Date().toISOString();
    touch();
  }
  return { ok: !rugPullDetected && scanFindings.length === 0, rugPullDetected, findings, expectedHash: server.manifestHash, actualHash };
}

/** Verifies caller scope and server approval before any MCP invocation (no cross-server token reuse). */
export function authorizeMcpInvocation(serverId: string, toolName: string, requiredScope: string): { ok: boolean; reason: string } {
  seedDefaultsIfEmpty();
  if (isKillSwitchActive()) return { ok: false, reason: 'Emergency kill switch is active.' };
  const server = getStore().mcpServers.find((s) => s.id === serverId);
  if (!server) return { ok: false, reason: `Unknown MCP server '${serverId}'.` };
  if (server.status !== 'approved') return { ok: false, reason: `MCP server '${serverId}' is '${server.status}' (not approved).` };
  const hasTool = server.tools.some((t) => t.name === toolName);
  if (!hasTool) return { ok: false, reason: `Tool '${toolName}' is not in approved manifest for '${serverId}'.` };
  if (!server.allowedScopes.includes(requiredScope)) return { ok: false, reason: `Scope '${requiredScope}' denied for MCP server '${serverId}'.` };
  return { ok: true, reason: 'Authorized by MCP manifest and scope policy.' };
}
