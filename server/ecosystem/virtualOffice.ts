/**
 * ALO AI Ecosystem — 2,000 AI Employees Virtual Office.
 *
 * Deterministic compact registry of all 2,000 employees (`EMP-0001` .. `EMP-2000`)
 * across all 16 departments, paired with a workload-scheduled, concurrency-capped
 * priority task queue (NEVER spins 2,000 concurrent loops!).
 */
import { createApproval } from '../brahma/approvals.ts';
import { audit } from '../brahma/audit.ts';
import { isKillSwitchActive, redactSecrets } from '../brahma/securityGateway.ts';
import type { BrahmaIdentity } from '../brahma/types.ts';
import { ecoId, readEcosystem, transactEcosystem } from './store.ts';
import type { AiEmployeeSummary, DepartmentSpec, EmployeeTaskRecord } from './types.ts';

export const DEPARTMENTS: DepartmentSpec[] = [
  { id: 'exec-office', code: 'EXEC', name: 'Executive AI Office', headcount: 40, mission: 'Strategy, cross-department coordination, executive briefings', defaultModelPref: 'gemini-helium', defaultTools: ['read-memory', 'summarize-notes'], memoryScope: 'operational' },
  { id: 'ai-research', code: 'RES', name: 'AI Research Department', headcount: 140, mission: 'Model research, benchmarks, papers & evaluation', defaultModelPref: 'gemini-helium', defaultTools: ['search-web', 'summarize-notes'], memoryScope: 'knowledge' },
  { id: 'provider-discovery', code: 'DISC', name: 'Provider Discovery Department', headcount: 120, mission: 'Discover free/paid APIs, GitHub repos & local inference tools', defaultModelPref: 'ollama-local', defaultTools: ['search-web', 'catalog-ingest'], memoryScope: 'knowledge' },
  { id: 'resource-verification', code: 'VER', name: 'Resource Verification Department', headcount: 110, mission: 'Verify licenses, free-tier quotas, ToS & compatibility', defaultModelPref: 'ollama-local', defaultTools: ['license-check', 'contract-test'], memoryScope: 'operational' },
  { id: 'coding-engineering', code: 'ENG', name: 'Coding and Engineering Department', headcount: 260, mission: 'Full-stack coding, reviews, tests & Tier A–F safety', defaultModelPref: 'qwen2.5-coder:7b', defaultTools: ['repo-read', 'test-run'], memoryScope: 'project' },
  { id: 'ai-infrastructure', code: 'INFRA', name: 'AI Infrastructure Department', headcount: 120, mission: 'Ubuntu Server A/B, Docker, GPU, Ollama/vLLM & scaling', defaultModelPref: 'ollama-local', defaultTools: ['health-check'], memoryScope: 'operational' },
  { id: 'api-gateway', code: 'GW', name: 'API Gateway Department', headcount: 100, mission: 'Unified /v1 contracts, key scoping & backward compatibility', defaultModelPref: 'ollama-local', defaultTools: ['route-check'], memoryScope: 'operational' },
  { id: 'sms-comms', code: 'SMS', name: 'SMS and Communication Department', headcount: 80, mission: 'SMS routing, segment optimization & consent compliance', defaultModelPref: 'ollama-local', defaultTools: ['sms-segment'], memoryScope: 'operational' },
  { id: 'email-ops', code: 'MAIL', name: 'Email Operations Department', headcount: 90, mission: 'Transactional/SMTP health, SPF/DKIM/DMARC & suppression', defaultModelPref: 'ollama-local', defaultTools: ['email-check'], memoryScope: 'operational' },
  { id: 'marketing', code: 'MKT', name: 'Marketing Department', headcount: 160, mission: 'Campaign drafts, education outreach & brand messaging', defaultModelPref: 'gemini-helium', defaultTools: ['draft-doc', 'summarize-notes'], memoryScope: 'project' },
  { id: 'voice-media', code: 'MED', name: 'Voice and Media Department', headcount: 130, mission: 'Bangla/English voice, TTS, transcription, image & video', defaultModelPref: 'gemini-helium', defaultTools: ['voice-check', 'draft-doc'], memoryScope: 'project' },
  { id: 'soc', code: 'SOC', name: 'Security Operations Center', headcount: 150, mission: 'CSPM, runtime security, secret scans, SBOM & IR', defaultModelPref: 'ollama-local', defaultTools: ['secret-scan', 'audit-verify'], memoryScope: 'operational' },
  { id: 'data-knowledge', code: 'DATA', name: 'Data and Knowledge Department', headcount: 160, mission: 'RAG indexing, Memory Vault curation & eval datasets', defaultModelPref: 'ollama-local', defaultTools: ['read-memory', 'rag-search'], memoryScope: 'knowledge' },
  { id: 'qa', code: 'QA', name: 'Testing and Quality Assurance', headcount: 140, mission: 'Unit/integration/security tests & regression triage', defaultModelPref: 'qwen2.5-coder:7b', defaultTools: ['test-run'], memoryScope: 'project' },
  { id: 'finance-quota', code: 'FIN', name: 'Finance and Quota Optimization', headcount: 100, mission: 'Quota conservation, reset tracking & cost minimization', defaultModelPref: 'ollama-local', defaultTools: ['quota-inspect'], memoryScope: 'operational' },
  { id: 'monitoring-ir', code: 'MON', name: 'Monitoring and Incident Response', headcount: 100, mission: 'Uptime probes, circuit breakers & incident playbooks', defaultModelPref: 'ollama-local', defaultTools: ['health-check', 'audit-verify'], memoryScope: 'operational' },
];

export const TOTAL_AI_EMPLOYEES = DEPARTMENTS.reduce((sum, d) => sum + d.headcount, 0); // 2000

const ROLES_BY_INDEX = ['Analyst', 'Specialist', 'Engineer', 'Lead', 'Reviewer', 'Coordinator'];

function synthesizeEmployee(globalIdx: number, overrides: Record<string, { status: 'standby' | 'assigned' | 'paused'; tasksCompleted: number }>): AiEmployeeSummary {
  let cursor = 0;
  let dept = DEPARTMENTS[0];
  let localIdx = 0;
  for (const d of DEPARTMENTS) {
    if (globalIdx < cursor + d.headcount) {
      dept = d;
      localIdx = globalIdx - cursor;
      break;
    }
    cursor += d.headcount;
  }
  const id = `EMP-${String(globalIdx + 1).padStart(4, '0')}`;
  const ov = overrides[id];
  return {
    id,
    departmentId: dept.id,
    team: `${dept.code}-T${(localIdx % 5) + 1}`,
    role: `${dept.name.split(' ')[0]} ${ROLES_BY_INDEX[localIdx % ROLES_BY_INDEX.length]}`,
    skills: [dept.id, dept.memoryScope, 'bangla-english'],
    tools: dept.defaultTools,
    modelPref: dept.defaultModelPref,
    permissions: [`dept:${dept.id}:read`, `memory:${dept.memoryScope}:read`],
    memoryScope: dept.memoryScope,
    status: ov?.status ?? 'standby',
    tasksCompleted: ov?.tasksCompleted ?? 0,
  };
}

export function listEmployees(filter?: { departmentId?: string; page?: number; pageSize?: number }) {
  const s = readEcosystem();
  const pageSize = Math.min(100, Math.max(1, filter?.pageSize ?? 25));
  const page = Math.max(1, filter?.page ?? 1);
  const startDept = filter?.departmentId?.trim();

  let indices: number[] = [];
  if (startDept) {
    let offset = 0;
    for (const d of DEPARTMENTS) {
      if (d.id === startDept) {
        for (let i = 0; i < d.headcount; i++) indices.push(offset + i);
        break;
      }
      offset += d.headcount;
    }
  } else {
    const start = (page - 1) * pageSize;
    for (let i = start; i < Math.min(TOTAL_AI_EMPLOYEES, start + pageSize); i++) indices.push(i);
    return {
      totalEmployees: TOTAL_AI_EMPLOYEES,
      departments: DEPARTMENTS,
      page,
      pageSize,
      employees: indices.map((idx) => synthesizeEmployee(idx, s.employeeOverrides)),
    };
  }

  const totalMatching = indices.length;
  const slice = indices.slice((page - 1) * pageSize, page * pageSize);
  return {
    totalEmployees: TOTAL_AI_EMPLOYEES,
    totalMatching,
    departments: DEPARTMENTS,
    page,
    pageSize,
    employees: slice.map((idx) => synthesizeEmployee(idx, s.employeeOverrides)),
  };
}

export function assignEmployeeTask(
  identity: BrahmaIdentity,
  input: { employeeId?: string; departmentId: string; title: string; priority?: EmployeeTaskRecord['priority']; requiresApproval?: boolean },
): { ok: true; task: EmployeeTaskRecord } | { ok: false; error: string } {
  if (isKillSwitchActive()) return { ok: false, error: 'Emergency kill switch is active.' };
  const dept = DEPARTMENTS.find((d) => d.id === input.departmentId);
  if (!dept) return { ok: false, error: `Unknown department '${input.departmentId}'.` };
  const title = redactSecrets(String(input.title || '')).trim().slice(0, 200);
  if (!title) return { ok: false, error: 'Task title is required.' };

  let employeeId = input.employeeId?.trim() || '';
  if (!employeeId) {
    const list = listEmployees({ departmentId: dept.id, page: 1, pageSize: 1 });
    employeeId = list.employees[0]?.id || 'EMP-0001';
  }
  const empNum = Number(employeeId.replace('EMP-', ''));
  if (!/^EMP-\d{4}$/.test(employeeId) || empNum < 1 || empNum > TOTAL_AI_EMPLOYEES) {
    return { ok: false, error: 'Invalid employeeId (expected EMP-0001 .. EMP-2000).' };
  }

  const now = new Date().toISOString();
  const priority = input.priority && ['critical', 'high', 'normal', 'low'].includes(input.priority) ? input.priority : 'normal';
  const requiresApproval = Boolean(input.requiresApproval);
  let approvalId: string | undefined;
  if (requiresApproval) {
    const apr = createApproval(identity, `office:task:${dept.id}`, 'approval', `AI Employee ${employeeId}: ${title}`, { employeeId, departmentId: dept.id, title });
    approvalId = apr.id;
  }

  const task: EmployeeTaskRecord = {
    id: ecoId('etask'),
    employeeId,
    departmentId: dept.id,
    title,
    priority,
    requiresApproval,
    approvalId,
    status: requiresApproval ? 'waiting-approval' : 'queued',
    createdAt: now,
    updatedAt: now,
  };

  transactEcosystem((s) => {
    s.employeeTasks.unshift(task);
    if (s.employeeTasks.length > 500) s.employeeTasks.length = 500;
    s.employeeOverrides[employeeId] = {
      status: requiresApproval ? 'paused' : 'assigned',
      tasksCompleted: s.employeeOverrides[employeeId]?.tasksCompleted ?? 0,
      lastTaskAt: now,
    };
  });
  audit(identity.id, identity.role, `office:task:${dept.id}`, requiresApproval ? 'info' : 'allowed', `${task.id} -> ${employeeId} (${task.status})`);
  return { ok: true, task };
}

const PRIORITY_RANK: Record<EmployeeTaskRecord['priority'], number> = { critical: 0, high: 1, normal: 2, low: 3 };

/** Concurrency-capped task scheduler (respects `officeSettings.maxConcurrent`). */
export function runOfficeSchedulerTick(identity: BrahmaIdentity): { dispatched: number; runningCount: number; maxConcurrent: number; queuedRemaining: number } {
  if (isKillSwitchActive()) return { dispatched: 0, runningCount: 0, maxConcurrent: readEcosystem().officeSettings.maxConcurrent, queuedRemaining: 0 };
  const out = transactEcosystem((s) => {
    const max = Math.max(1, s.officeSettings.maxConcurrent);
    let running = s.employeeTasks.filter((t) => t.status === 'running').length;
    const queued = s.employeeTasks
      .filter((t) => t.status === 'queued')
      .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
    let dispatched = 0;
    for (const t of queued) {
      if (running >= max) break;
      t.status = 'running';
      t.updatedAt = new Date().toISOString();
      running += 1;
      dispatched += 1;
    }
    const job = s.scheduledJobs.find((j) => j.id === 'job-office-sched');
    if (job) {
      job.lastRunAt = new Date().toISOString();
      job.status = 'ok';
      job.detail = `dispatched=${dispatched} running=${running}/${max}`;
    }
    return {
      dispatched,
      runningCount: running,
      maxConcurrent: max,
      queuedRemaining: s.employeeTasks.filter((t) => t.status === 'queued').length,
    };
  });
  audit(identity.id, identity.role, 'office:scheduler:tick', 'executed', `dispatched=${out.dispatched} running=${out.runningCount}/${out.maxConcurrent}`);
  return out;
}

export function completeOfficeTask(identity: BrahmaIdentity, taskId: string, result: string, lesson?: string) {
  const updated = transactEcosystem((s) => {
    const t = s.employeeTasks.find((x) => x.id === taskId);
    if (!t) return null;
    t.status = 'completed';
    t.result = redactSecrets(String(result || '')).slice(0, 600);
    if (lesson) t.lesson = redactSecrets(String(lesson)).slice(0, 300);
    t.updatedAt = new Date().toISOString();
    const cur = s.employeeOverrides[t.employeeId];
    s.employeeOverrides[t.employeeId] = {
      status: 'standby',
      tasksCompleted: (cur?.tasksCompleted ?? 0) + 1,
      lastTaskAt: t.updatedAt,
    };
    return t;
  });
  if (!updated) return { ok: false, error: 'Task not found.' };
  audit(identity.id, identity.role, 'office:task:complete', 'allowed', `${taskId} emp=${updated.employeeId}`);
  return { ok: true, task: updated };
}

export function getOfficeOverview() {
  const s = readEcosystem();
  const counts = {
    queued: s.employeeTasks.filter((t) => t.status === 'queued').length,
    running: s.employeeTasks.filter((t) => t.status === 'running').length,
    waitingApproval: s.employeeTasks.filter((t) => t.status === 'waiting-approval').length,
    completed: s.employeeTasks.filter((t) => t.status === 'completed').length,
  };
  return {
    totalEmployees: TOTAL_AI_EMPLOYEES,
    departmentCount: DEPARTMENTS.length,
    departments: DEPARTMENTS,
    settings: s.officeSettings,
    taskCounts: counts,
    recentTasks: s.employeeTasks.slice(0, 25),
  };
}
