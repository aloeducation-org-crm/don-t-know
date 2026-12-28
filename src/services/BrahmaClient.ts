export interface SecurityOverview {
  summary: {
    auth: { envToken: boolean; claimedPassword: boolean; mode: string };
    operatingMode: 'eco' | 'standard' | 'intensive';
    auditChainValid: boolean;
    auditEntries: number;
    pendingApprovals: number;
    injectionEvents: number;
    blockedActions: number;
    commandMatrixCount: number;
  };
  layers: Array<{ id: string; name: string; status: string; detail: string }>;
  commandMatrix: Array<{ action: string; label: string; decision: string; allowedRoles: string[]; description: string }>;
  approvals: Array<{ id: string; ts: string; actor: string; action: string; target: string; reason: string; status: string }>;
  auditTail: Array<{ index: number; ts: string; actor: string; action: string; target: string; decision: string; hash: string }>;
}

export async function fetchSecurityOverview(): Promise<SecurityOverview | null> {
  try {
    const res = await fetch('/api/security/overview');
    if (!res.ok) return null;
    return (await res.json()) as SecurityOverview;
  } catch {
    return null;
  }
}

export async function verifyAuditIntegrity() {
  const res = await fetch('/api/security/audit/verify');
  return res.json() as Promise<{ ok: boolean; valid: boolean; checked: number; reason?: string }>;
}

export async function evaluateSecurityPolicy(payload: {
  action: string;
  role: 'owner' | 'agent' | 'companion' | 'customer';
  target: string;
  promptText?: string;
}) {
  const res = await fetch('/api/security/evaluate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json() as Promise<{ ok: boolean; allowed: boolean; decision: string; requiresApproval: boolean; reason: string }>;
}

export async function resolveApprovalRequest(id: string, decision: 'approved' | 'rejected', bearerToken?: string) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`;
  const res = await fetch(`/api/security/approvals/${encodeURIComponent(id)}/resolve`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ decision }),
  });
  return res.json() as Promise<{ ok: boolean; error?: string }>;
}

export async function claimOwnerAuth(password: string) {
  const res = await fetch('/api/security/claim-owner', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  return res.json() as Promise<{ ok: boolean; error?: string }>;
}

export async function verifyOwnerAuth(credential: string) {
  const res = await fetch('/api/security/verify-owner', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential }),
  });
  return res.json() as Promise<{ ok: boolean; token?: string; error?: string }>;
}

export async function fetchSystemMode() {
  const res = await fetch('/api/system/mode');
  return res.json() as Promise<{
    ok: boolean;
    mode: 'eco' | 'standard' | 'intensive';
    runtime: { platform: string; cpuCount: number; memoryUsedPct: number; uptimeSec: number };
  }>;
}

export async function updateSystemMode(mode: 'eco' | 'standard' | 'intensive') {
  const res = await fetch('/api/system/mode', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode }),
  });
  return res.json() as Promise<{ ok: boolean; mode?: string }>;
}

export async function fetchModuleCatalog() {
  const res = await fetch('/api/modules/catalog');
  return res.json() as Promise<{
    ok: boolean;
    counts: { PASS: number; PARTIAL: number; BLOCKED: number };
    modules: Array<{ id: number; name: string; status: string; note: string }>;
  }>;
}

export async function fetchAgentsAndTraces() {
  const res = await fetch('/api/agents');
  return res.json() as Promise<{
    ok: boolean;
    agents: Array<{ id: string; name: string; role: string; allowedTools: string[]; memoryScope: string[]; status: string }>;
    traces: Array<{ id: string; ts: string; command: string; agentId: string; status: string; totalMs: number; steps: Array<{ step: number; label: string; status: string; durationMs: number; summary: string }> }>;
  }>;
}

export async function runAgentAction(agentId: string, action: string, task: string) {
  const res = await fetch(`/api/agents/${encodeURIComponent(agentId)}/run`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, task }),
  });
  return res.json() as Promise<{ ok: boolean; error?: string }>;
}

export async function validateHardwareSafety(payload: {
  boardId: string;
  sensorId: string;
  gpioPin?: number;
  hasVoltageDivider: boolean;
}) {
  const res = await fetch('/api/hardware/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return res.json() as Promise<{
    ok: boolean;
    safe: boolean;
    classification: string;
    warnings: string[];
    pinConflicts: string[];
    svg: string;
    firmware: { arduinoCpp: string; microPython: string; espIdf: string };
  }>;
}

export async function fetchDocuments() {
  const res = await fetch('/api/documents');
  return res.json() as Promise<{
    ok: boolean;
    documents: Array<{ id: string; title: string; format: string; filename: string; sizeBytes: number; validated: boolean }>;
    binaryNote: string;
  }>;
}

export async function generateDocument(title: string, format: 'md' | 'csv' | 'html' | 'txt' | 'json', content: string) {
  const res = await fetch('/api/documents', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, format, content }),
  });
  return res.json() as Promise<{
    ok: boolean;
    document?: { id: string; title: string; format: string; filename: string; sizeBytes: number };
    downloadUrl?: string;
    error?: string;
  }>;
}

export async function fetchServerInventory() {
  const res = await fetch('/api/servers/inventory');
  return res.json() as Promise<{
    ok: boolean;
    autoFailoverEnabled: boolean;
    note: string;
    servers: Array<{ id: string; name: string; role: string; status: string; reportedSpec?: string; cpuCores?: number; ramTotalGb?: number; ramUsedPct?: number; note?: string }>;
  }>;
}

export async function fetchApiHub() {
  const res = await fetch('/api/apihub');
  return res.json() as Promise<{
    ok: boolean;
    categories: Array<{ id: string; category: string; status: string; keys: Array<{ envVar: string; configured: boolean }> }>;
  }>;
}

export async function testApiHubConnection(id: string) {
  const res = await fetch(`/api/apihub/test/${encodeURIComponent(id)}`, { method: 'POST' });
  return res.json() as Promise<{ ok: boolean; status: string; detail: string }>;
}

export async function sendCustomerChatTest(message: string) {
  const res = await fetch('/api/customer-chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sessionId: 'dashboard-test', message }),
  });
  return res.json() as Promise<{ ok: boolean; allowed: boolean; reply: string; blockedReason?: string }>;
}

export async function fetchBrahmaMemories(tier = '') {
  const res = await fetch(`/api/brahma/memory${tier ? `?tier=${encodeURIComponent(tier)}` : ''}`);
  return res.json() as Promise<{
    ok: boolean;
    memories: Array<{ id: string; tier: string; key: string; value: string; source: string; confidence: number }>;
  }>;
}

export async function createBrahmaMemory(tier: 'personal' | 'project' | 'operational' | 'knowledge', value: string) {
  const res = await fetch('/api/brahma/memory', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tier, value }),
  });
  return res.json() as Promise<{ ok: boolean; error?: string }>;
}
