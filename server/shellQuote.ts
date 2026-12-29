/**
 * ALO AI Assistant — MCP namespace task command construction.
 *
 * The generated command is for the owner to run manually on the Ubuntu host.
 * It is NEVER executed by this server. Untrusted values (project id, tool
 * instruction) must be passed as structured argv wherever possible; when a
 * printable POSIX command is required we use correct single-quote escaping
 * so the argument survives shell parsing byte-for-byte.
 */

/** POSIX single-quote escaping: wrap in '…' and replace ' with '\''. */
export function shellQuote(arg: string): string {
  return `'${String(arg).replace(/'/g, `'\\''`)}'`;
}

/** Project ids are lowercase slugs: start alphanumeric, then [a-z0-9_-], max 32. */
export const PROJECT_ID_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;

export function isValidProjectId(id: string): boolean {
  return PROJECT_ID_RE.test(String(id || ''));
}

/** Tool names come from a server-side allowlist; validate defensively anyway. */
export const TOOL_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/;

export function isValidToolName(tool: string): boolean {
  return TOOL_NAME_RE.test(String(tool || ''));
}

/** Structured argv for the Ubuntu `alo-project task` invocation. */
export function buildUbuntuTaskArgv(projectId: string, instruction: string): string[] {
  return ['sudo', 'alo-project', 'task', projectId, instruction];
}

/** Printable POSIX command for manual terminal use (never auto-executed). */
export function formatUbuntuTaskCommand(projectId: string, instruction: string): string {
  return buildUbuntuTaskArgv(projectId, instruction)
    .map((part, idx) => (idx < 3 ? part : shellQuote(part)))
    .join(' ');
}
