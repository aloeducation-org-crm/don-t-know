/** ALO BRAHMA client — personal AI twin foundation (Phase 1). Relative URLs only. */
export interface BrahmaStatus { ok: boolean; product?: string; authMode?: string; tokenConfigured?: boolean; identity?: { id?: string; role?: string; source?: string }; health?: { status?: string; memUsedPct?: number; mode?: string; geminiConfigured?: boolean }; approvals?: { pending?: number }; error?: string }
export interface BrahmaExecution { id: string; command: string; status: string; decisionSummary: string; result: string; durationMs: number; steps: Array<{ id: string; title: string; status: string; summary: string; durationMs?: number; permission?: string }> }
export interface BrahmaApproval { id: string; action: string; level: string; rationale: string; status: string; createdAt: string }
export interface BrahmaSkill { id: string; manifest: { name: string; version: number; language: string; hash: string; sbom: string[] }; status: string; safetyPassed: boolean; safetyFindings: string[] }
export interface BrahmaMemory { id: string; type: string; key: string; value: string; source: string; verified?: boolean }

function token(): string { try { return localStorage.getItem('brahma-owner-token') || ''; } catch { return ''; } }
function headers(json = false): HeadersInit {
  const h: Record<string, string> = {};
  if (json) h['Content-Type'] = 'application/json';
  const t = token(); if (t) h['x-brahma-token'] = t;
  return h;
}
async function j<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `HTTP ${res.status}`);
  return data as T;
}
export function setBrahmaToken(t: string) { try { t ? localStorage.setItem('brahma-owner-token', t) : localStorage.removeItem('brahma-owner-token'); } catch { /* private mode */ } }
export function getBrahmaToken(): string { return token(); }

export const brahmaStatus = () => j<BrahmaStatus>('/api/brahma/status', { headers: headers() });
export const brahmaCatalog = () => j<{ modules: Array<{ n: number; name: string; phase: number; status: string; note: string }>; securityLayers: string[]; roadmap: Array<{ phase: number; name: string; items: string }>; agents: Array<{ id: string; name: string; role: string; tools: string[] }> }>('/api/brahma/catalog');
export const brahmaHealth = () => j<{ status: string; memUsedPct: number; loadAvg: number[]; mode: string }>('/api/brahma/health');
export const brahmaSetMode = (mode: string) => j('/api/brahma/mode', { method: 'POST', headers: headers(true), body: JSON.stringify({ mode }) });
export const brahmaAudit = () => j<{ events: Array<{ seq: number; ts: string; action: string; result: string; detail: string; hash: string }>; chain: { ok: boolean; count: number } }>('/api/brahma/audit?limit=30', { headers: headers() });
export const brahmaApprovals = () => j<{ approvals: BrahmaApproval[] }>('/api/brahma/approvals', { headers: headers() });
export const brahmaDecide = (id: string, approve: boolean) => j<{ capabilityToken?: string }>(`/api/brahma/approvals/${id}/decide`, { method: 'POST', headers: headers(true), body: JSON.stringify({ approve }) });
export const brahmaExecute = (command: string, dryRun = false) => j<{ execution?: BrahmaExecution; preview?: unknown }>(`/api/brahma/execute`, { method: 'POST', headers: headers(true), body: JSON.stringify({ command, dryRun }) });
export const brahmaExecutions = () => j<{ executions: BrahmaExecution[] }>('/api/brahma/executions');
export const brahmaSelfAudit = () => j<{ ok: boolean; auditChainOk?: boolean; authMode?: string }>(`/api/brahma/security-audit`, { headers: headers() });
export const brahmaScan = (text: string) => j<{ blocked: boolean; findings: string[] }>('/api/brahma/security/scan', { method: 'POST', headers: headers(true), body: JSON.stringify({ text }) });
export const brahmaMemories = () => j<{ memories: BrahmaMemory[] }>('/api/brahma/memory', { headers: headers() });
export const brahmaAddMemory = (value: string, type = 'personal') => j('/api/brahma/memory', { method: 'POST', headers: headers(true), body: JSON.stringify({ value, type }) });
export const brahmaDeleteMemory = (id: string) => j(`/api/brahma/memory/${id}`, { method: 'DELETE', headers: headers() });
export const brahmaSkills = () => j<{ skills: BrahmaSkill[] }>('/api/brahma/skills');
export const brahmaStageSkill = (name: string, code: string, language = 'python') => j<{ skill: BrahmaSkill }>('/api/brahma/skills/stage', { method: 'POST', headers: headers(true), body: JSON.stringify({ name, code, language, description: `Staged from BRAHMA dashboard` }) });
export const brahmaPromoteSkill = (id: string) => j(`/api/brahma/skills/${id}/promote`, { method: 'POST', headers: headers() });
export const brahmaRollbackSkill = (id: string) => j(`/api/brahma/skills/${id}/rollback`, { method: 'POST', headers: headers() });
export const brahmaHardwareCheck = (board: string, sensor: string, useDivider: boolean, pins: string[] = []) => j<{ check: { level: string; issues: string[] }; pinConflicts: string[]; guidance: string }>('/api/brahma/hardware/check', { method: 'POST', headers: headers(true), body: JSON.stringify({ board, sensor, useDivider, pins }) });
export const brahmaComponents = () => j<{ components: Array<{ id: string; name: string; voltage: string; verified: boolean }> }>('/api/brahma/hardware/components');
