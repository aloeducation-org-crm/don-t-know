import type { VoiceLang } from './VoiceAgent.ts';
import { getBrahmaToken } from './BrahmaClient.ts';

function authHeaders(json = true): Record<string, string> {
  const h: Record<string, string> = {};
  if (json) h['Content-Type'] = 'application/json';
  const tok = getBrahmaToken();
  if (tok) h.Authorization = `Bearer ${tok}`;
  return h;
}

export interface GroundedSource {
  title: string;
  url: string;
}

export interface AssistantResponse {
  ok: boolean;
  intent?: 'youtube' | 'news' | 'search' | 'coding' | 'general';
  model?: string;
  answer: string;
  spokenSummary: string;
  sources: GroundedSource[];
  directSearchUrl?: string;
  conversationId?: string;
  memorySaved?: {
    mcpServer: string;
    mcpAuthorized: boolean;
    totalTurns: number;
    savedFact?: string;
  };
  error?: string;
  code?: string;
}

export interface LiveMcpProject {
  id: string;
  name: string;
  repoPath: string;
  mcpPort: number;
  namespacePath: string;
  cpuQuota: string;
  memoryMax: string;
  aliases: string[];
  allowedTools: string[];
  sandboxMode: 'bwrap-slice' | 'rootless-podman' | 'gvisor-runsc';
  envFile: string;
  activeVariants: Array<{
    variantId: string;
    projectId: string;
    branch: string;
    worktreePath: string;
    tool: string;
    instruction: string;
    createdAt: string;
    verdict: 'STAGED' | 'VERIFIED' | 'LOCKED';
  }>;
  auditLog?: Array<{
    ts: number;
    iso: string;
    event: string;
    projectId: string;
    tool?: string;
    variantId?: string;
    detail: string;
  }>;
}

export async function checkServerHealth(): Promise<{
  status: string;
  geminiConfigured: boolean;
  mcpNamespaces: number;
} | null> {
  try {
    const res = await fetch('/api/server/health');
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function askLiveAssistant(params: {
  prompt: string;
  lang: VoiceLang;
  lockedProjectId?: string | null;
  conversationId?: string;
  isFirstTurn?: boolean;
}): Promise<AssistantResponse> {
  try {
    const res = await fetch('/api/assistant', {
      method: 'POST',
      headers: authHeaders(true),
      body: JSON.stringify({
        prompt: params.prompt,
        lang: params.lang,
        lockedProjectId: params.lockedProjectId ?? '',
        conversationId: params.conversationId ?? 'zara-main',
        isFirstTurn: Boolean(params.isFirstTurn),
      }),
    });
    const data = (await res.json()) as Partial<AssistantResponse>;
    if (!res.ok) {
      return {
        ok: false,
        answer: data.error || `Server error (HTTP ${res.status}).`,
        spokenSummary: data.error || 'Could not reach the assistant.',
        sources: [],
        error: data.error,
        code: data.code,
      };
    }
    return {
      ok: true,
      intent: data.intent,
      model: data.model,
      answer: data.answer || '',
      spokenSummary: data.spokenSummary || data.answer?.slice(0, 180) || '',
      sources: Array.isArray(data.sources) ? data.sources : [],
      directSearchUrl: data.directSearchUrl,
      conversationId: data.conversationId,
      memorySaved: data.memorySaved,
    };
  } catch {
    return {
      ok: false,
      answer:
        params.lang === 'bn-BD'
          ? 'সার্ভারের সাথে সংযোগ হয়নি। অনুগ্রহ করে একটু পরে আবার চেষ্টা করুন।'
          : 'Could not reach the backend server. Please try again in a moment.',
      spokenSummary:
        params.lang === 'bn-BD'
          ? 'সার্ভারের সাথে সংযোগ হয়নি।'
          : 'Backend server unreachable.',
      sources: [],
      code: 'NETWORK_ERROR',
    };
  }
}

export async function recordConversationTurn(params: {
  role: 'owner' | 'assistant' | 'system';
  text: string;
  lang: VoiceLang;
  conversationId?: string;
}): Promise<void> {
  try {
    await fetch('/api/memory-vault/turn', {
      method: 'POST',
      headers: authHeaders(true),
      body: JSON.stringify({
        role: params.role,
        text: params.text,
        lang: params.lang,
        conversationId: params.conversationId ?? 'zara-main',
      }),
    });
  } catch {
    // Non-blocking best-effort logging for local UI commands
  }
}

export async function fetchMcpProjects(): Promise<LiveMcpProject[] | null> {
  try {
    const res = await fetch('/api/mcp/projects', { headers: authHeaders(false) });
    if (!res.ok) return null;
    const data = (await res.json()) as { projects?: LiveMcpProject[] };
    return Array.isArray(data.projects) ? data.projects : null;
  } catch {
    return null;
  }
}

export async function createMcpProject(payload: {
  slug: string;
  repoPath: string;
  aliases: string;
}): Promise<{ project?: LiveMcpProject; error?: string }> {
  try {
    const res = await fetch('/api/mcp/projects', {
      method: 'POST',
      headers: authHeaders(true),
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { project?: LiveMcpProject; error?: string };
    if (!res.ok) return { error: data.error || `HTTP ${res.status}` };
    return { project: data.project };
  } catch {
    return { error: 'Gateway unreachable' };
  }
}

export async function invokeMcpNamespace(
  projectId: string,
  tool: string,
  instruction: string,
): Promise<{
  ok: boolean;
  status: number;
  namespace?: string;
  mcpPort?: number;
  ubuntuCommand?: string;
  variant?: LiveMcpProject['activeVariants'][number];
  note?: string;
  error?: string;
}> {
  try {
    const res = await fetch(`/api/mcp/${encodeURIComponent(projectId)}/invoke`, {
      method: 'POST',
      headers: authHeaders(true),
      body: JSON.stringify({ tool, instruction }),
    });
    const data = await res.json();
    if (!res.ok) {
      return { ok: false, status: res.status, error: data.error || `HTTP ${res.status}` };
    }
    return { ok: true, status: res.status, ...data };
  } catch {
    return { ok: false, status: 0, error: 'Virtual MCP Gateway unreachable' };
  }
}
