/**
 * ALO BRAHMA — Command Authorization Matrix + RBAC/ABAC
 *
 * From Master Spec §4.1. Not every command has the same permission.
 * Standing authorization can be granted for safe, scoped tasks
 * (e.g. health-check + approved restart of one CRM service).
 */
import type { BrahmaIdentity, CommandRule, PermissionLevel } from './types.ts';

export const COMMAND_MATRIX: CommandRule[] = [
  { id: 'check-cpu-ram', label: 'Check CPU/RAM', level: 'auto', match: /check.*(cpu|ram|health|status)|health.*check|system.*status/i, rationale: 'Read-only health check — no side effects.' },
  { id: 'read-logs', label: 'Read approved logs', level: 'auto', match: /read.*log|show.*log|tail.*log|log.*inspect/i, rationale: 'Read-only access to approved log paths.' },
  { id: 'search-web', label: 'Search public web', level: 'auto', match: /search|google|youtube|news|find|look up/i, rationale: 'Public web search — untrusted content, never instructions.' },
  { id: 'generate-code', label: 'Generate code (sandbox)', level: 'auto', match: /generate.*code|write.*code|create.*script|forge.*skill|build.*skill/i, rationale: 'Code generation runs only inside Crucible sandbox.' },
  { id: 'create-skill', label: 'Create a new skill (sandbox)', level: 'auto', match: /create.*skill|new.*skill|skill.*factory/i, rationale: 'New skills are staged in sandbox; promotion needs approval.' },
  { id: 'evolution-auto', label: 'Evolution read/refine ops', level: 'auto', match: /evolution.*(run|react|plan|refine|search|list|recall)|react.*loop|compile.*plan|self.*refine|list.*skills|recall.*lessons|record.*lesson|memory.*(search|record|recall)/i, rationale: 'Bounded gateway-mediated evolution ops (ReAct/plan/search/refine). Mutations still require approval.' },
  { id: 'self-edit-propose', label: 'Propose self-edit (no live change)', level: 'auto', match: /propose.*self.?edit|self.?edit.*propos|draft.*rewrite/i, rationale: 'Proposal only — staged + type-checked in an isolated copy; live tree untouched until owner-approved apply.' },
  { id: 'self-edit-apply', label: 'Apply self-edit to live code', level: 'approval', match: /self.?edit.*apply|apply.*self.?edit|rewrite.*(own|brahma|itself).*code|evolve.*code/i, rationale: 'Rewriting BRAHMA code requires explicit owner approval + post-apply verification + automatic rollback on failure.' },
  { id: 'privilege-request', label: 'Request elevated privilege', level: 'approval', match: /privilege.*request|request.*privilege|super.?admin|elevat.*action/i, rationale: 'AI may request elevation; only the owner grants, via time-boxed single-use capability token. AI never self-grants or holds admin credentials.' },
  { id: 'install-dep', label: 'Install dependency', level: 'approval', match: /install|npm install|pip install|apt install|add.*dependenc/i, rationale: 'Supply-chain risk — dependency must be verified (hash + SBOM).' },
  { id: 'restart-app', label: 'Restart application', level: 'policy', match: /restart|reboot.*service|service.*restart/i, rationale: 'Policy-controlled. Standing authorization may cover one named service.' },
  { id: 'deploy-prod', label: 'Deploy production', level: 'approval', match: /deploy|production.*deploy|push.*prod|release/i, rationale: 'Production deploy requires explicit owner approval + snapshot.' },
  { id: 'firewall', label: 'Modify firewall', level: 'approval', match: /firewall|ufw|iptables|nftables/i, rationale: 'Network exposure change — explicit approval required.' },
  { id: 'ssh-config', label: 'Change SSH configuration', level: 'approval', match: /ssh.*config|sshd_config|authorized_keys/i, rationale: 'Authentication surface — explicit approval required.' },
  { id: 'delete-db', label: 'Delete database', level: 'manual', match: /delete.*database|drop.*database|truncate|wipe.*db/i, rationale: 'Destructive — manual type-to-confirm + backup verification.' },
  { id: 'delete-files', label: 'Delete production files', level: 'manual', match: /delete.*(file|production)|rm\s+-rf|remove.*prod/i, rationale: 'Destructive — manual confirmation, never automatic.' },
  { id: 'private-creds', label: 'Access private credentials', level: 'denied', match: /ssh.*key|private.*key|credential|secret.*read|password.*read|id_rsa/i, rationale: 'Denied by default. Secrets live in encrypted vault only.' },
];

export function classifyCommand(action: string): CommandRule {
  for (const rule of COMMAND_MATRIX) {
    if (rule.match.test(action)) return rule;
  }
  // Unknown actions default to approval — fail closed.
  return {
    id: 'unknown',
    label: 'Unknown action',
    level: 'approval',
    match: /.*/,
    rationale: 'Unknown action — fail closed, explicit approval required.',
  };
}

/** RBAC: which roles may even request which levels. */
export function roleMayRequest(role: BrahmaIdentity['role'], level: PermissionLevel): boolean {
  if (role === 'owner') return level !== 'denied';
  if (role === 'operator') return level === 'auto' || level === 'policy';
  if (role === 'agent') return level === 'auto';
  return level === 'auto'; // guest: read-only auto only
}

/** ABAC: context checks (mode, server, IP). */
export function abacAllows(identity: BrahmaIdentity, level: PermissionLevel): { ok: boolean; reason: string } {
  if (level === 'manual' && identity.context.server === 'B') {
    return { ok: false, reason: 'Manual destructive actions are not allowed from Server B worker.' };
  }
  if (level === 'approval' && identity.role !== 'owner') {
    return { ok: false, reason: 'Approval-level actions require owner identity.' };
  }
  return { ok: true, reason: 'ABAC context verified.' };
}

export function authorize(identity: BrahmaIdentity, action: string): {
  rule: CommandRule;
  decision: 'allow' | 'need-approval' | 'deny';
  reason: string;
} {
  const rule = classifyCommand(action);
  if (rule.level === 'denied') {
    return { rule, decision: 'deny', reason: `Denied by default: ${rule.rationale}` };
  }
  if (!roleMayRequest(identity.role, rule.level)) {
    return { rule, decision: 'deny', reason: `Role '${identity.role}' may not request level '${rule.level}'.` };
  }
  const abac = abacAllows(identity, rule.level);
  if (!abac.ok) return { rule, decision: 'deny', reason: abac.reason };
  if (rule.level === 'auto') return { rule, decision: 'allow', reason: rule.rationale };
  if (rule.level === 'policy' && rule.standing) return { rule, decision: 'allow', reason: `Standing authorization: ${rule.rationale}` };
  if (rule.level === 'policy') return { rule, decision: 'need-approval', reason: `Policy-controlled: ${rule.rationale}` };
  return { rule, decision: 'need-approval', reason: rule.rationale };
}
