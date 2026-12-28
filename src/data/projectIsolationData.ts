/**
 * Enterprise Multi-Project Isolation & Variant Routing Blueprint
 * Grounded in production patterns used by Docker MCP Gateway, Stacklok ToolHive,
 * MetaMCP, Git Worktree sandboxing, Ubuntu systemd cgroups v2 slices, gVisor & Firecracker.
 */

export interface IsolationTierSpec {
  id: string;
  step: string;
  accent: string;
  title: string;
  industryPattern: string;
  ubuntuMechanism: string;
  summary: string;
  protections: string[];
}

export interface UbuntuProjectProfile {
  id: string;
  name: string;
  repoPath: string;
  mcpPort: number;
  cpuQuota: string;
  memoryMax: string;
  aliases: string[];
  allowedTools: string[];
  sandboxMode: 'bwrap-slice' | 'rootless-podman' | 'gvisor-runsc';
  activeVariants: ProjectVariantTask[];
}

export interface ProjectVariantTask {
  variantId: string;
  branch: string;
  worktreePath: string;
  instruction: string;
  createdAt: string;
  verdict: 'STAGED' | 'VERIFIED' | 'LOCKED';
}

export const ENTERPRISE_ISOLATION_TIERS: IsolationTierSpec[] = [
  {
    id: 'virtual-mcp-gateway',
    step: 'LAYER 01',
    accent: '#22d3ee',
    title: 'Virtual MCP Gateway & Namespaces',
    industryPattern: 'Stacklok ToolHive · Docker MCP Gateway · MetaMCP',
    ubuntuMechanism: '/mcp/<project-slug>/ (ports 9200–9299)',
    summary:
      'Instead of one giant mixed tool list, every live Ubuntu project receives its own isolated MCP endpoint exposing only that project’s scoped tools and paths.',
    protections: [
      'Zero cross-project tool calls or context leakage',
      'Per-project localhost port binding (127.0.0.1)',
      'Up to 85% smaller tool context per voice task',
    ],
  },
  {
    id: 'git-worktree-variants',
    step: 'LAYER 02',
    accent: '#34d399',
    title: 'Small Isolated Git Worktree Variants',
    industryPattern: 'Git Worktree Sandboxing · Parallel Coding Agents',
    ubuntuMechanism: '/opt/alo-evo/worktrees/<project>/<task-id>/',
    summary:
      'Voice instructions never edit your live production folder directly. Each task spawns a tiny detached branch & folder variant that runs and tests in isolation.',
    protections: [
      'Live main branch stays 100% untouched while working',
      'Parallel tasks cannot overwrite each other’s files',
      'One-command teardown (`alo-project cleanup`)',
    ],
  },
  {
    id: 'runtime-sandbox-slices',
    step: 'LAYER 03',
    accent: '#a78bfa',
    title: 'Ubuntu Sandbox & Resource Slices',
    industryPattern: 'systemd cgroups v2 · Rootless Podman · gVisor / Firecracker',
    ubuntuMechanism: 'alo-proj-<slug>.slice + bwrap / rootless container',
    summary:
      'Each project gets strict Linux CPU, RAM, and process caps so a runaway build or loop in one project can never slow down or crash another live service.',
    protections: [
      'Hard CPUQuota, MemoryMax & TasksMax per project',
      'NoNewPrivileges + unprivileged user isolation',
      'Optional gVisor (`runsc`) or Firecracker MicroVM upgrade',
    ],
  },
  {
    id: 'scoped-secrets-audit',
    step: 'LAYER 04',
    accent: '#f59e0b',
    title: 'Project Lock, Scoped Secrets & Audit Chain',
    industryPattern: 'OWASP Agentic Security · Delegation Trace Attribution',
    ubuntuMechanism: '/opt/alo-evo/projects/<slug>/.env + project_audit.jsonl',
    summary:
      'Each voice command strictly locks onto one project ID (asks you if ambiguous), reads only that project’s scoped `.env`, and waits for Team B PASS before live merge.',
    protections: [
      'Refuses to guess when project name is unclear',
      'Separate chmod 600 .env secret vault per project',
      'Tamper-evident audit log with variant SHA-256',
    ],
  },
];

export const DEFAULT_UBUNTU_PROJECTS: UbuntuProjectProfile[] = [
  {
    id: 'alo-core',
    name: 'ALO AI Core Daemon',
    repoPath: '/opt/alo-evo/app',
    mcpPort: 9201,
    cpuQuota: '120%',
    memoryMax: '1536M',
    aliases: ['alo core', 'core', 'daemon', 'main', 'কোর', 'মেইন', 'সার্ভার কোর'],
    allowedTools: ['read_logs', 'check_health', 'propose_skill'],
    sandboxMode: 'bwrap-slice',
    activeVariants: [],
  },
  {
    id: 'web-portal',
    name: 'Web Portal Frontend',
    repoPath: '/srv/projects/web-portal',
    mcpPort: 9202,
    cpuQuota: '100%',
    memoryMax: '1024M',
    aliases: ['web portal', 'website', 'frontend', 'web', 'ওয়েব', 'ওয়েব', 'পোর্টাল', 'সাইট'],
    allowedTools: ['worktree_edit', 'build_preview', 'run_tests'],
    sandboxMode: 'rootless-podman',
    activeVariants: [],
  },
  {
    id: 'marketing-bot',
    name: 'Marketing & Video Bot',
    repoPath: '/srv/projects/marketing-bot',
    mcpPort: 9203,
    cpuQuota: '80%',
    memoryMax: '1024M',
    aliases: ['marketing', 'youtube', 'video', 'social', 'মার্কেটিং', 'ভিডিও', 'ইউটিউব'],
    allowedTools: ['draft_campaign', 'schedule_post', 'read_analytics'],
    sandboxMode: 'rootless-podman',
    activeVariants: [],
  },
  {
    id: 'api-backend',
    name: 'API & Database Service',
    repoPath: '/srv/projects/api-backend',
    mcpPort: 9204,
    cpuQuota: '150%',
    memoryMax: '2048M',
    aliases: ['api', 'backend', 'database', 'db', 'এপিআই', 'ব্যাকএন্ড', 'ডাটাবেজ'],
    allowedTools: ['worktree_edit', 'run_pytest', 'schema_diff'],
    sandboxMode: 'gvisor-runsc',
    activeVariants: [],
  },
];

const PROJECTS_STORAGE_KEY = 'alo_ubuntu_projects_v1';

export function sanitizeProjectSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}

export function loadUbuntuProjects(): UbuntuProjectProfile[] {
  try {
    const raw = window.localStorage.getItem(PROJECTS_STORAGE_KEY);
    if (!raw) return DEFAULT_UBUNTU_PROJECTS.map((p) => ({ ...p, activeVariants: [] }));
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return DEFAULT_UBUNTU_PROJECTS.map((p) => ({ ...p, activeVariants: [] }));
    }
    return parsed as UbuntuProjectProfile[];
  } catch {
    return DEFAULT_UBUNTU_PROJECTS.map((p) => ({ ...p, activeVariants: [] }));
  }
}

export function saveUbuntuProjects(projects: UbuntuProjectProfile[]): void {
  try {
    window.localStorage.setItem(PROJECTS_STORAGE_KEY, JSON.stringify(projects));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function nextProjectMcpPort(projects: UbuntuProjectProfile[]): number {
  const used = new Set(projects.map((p) => p.mcpPort));
  for (let port = 9201; port <= 9299; port++) {
    if (!used.has(port)) return port;
  }
  return 9299;
}

export function createVariantTask(
  project: UbuntuProjectProfile,
  instruction: string,
): ProjectVariantTask {
  const suffix = Math.random().toString(36).slice(2, 6);
  const variantId = `var-${suffix}`;
  return {
    variantId,
    branch: `alo/${project.id}/${variantId}`,
    worktreePath: `/opt/alo-evo/worktrees/${project.id}/${variantId}`,
    instruction: instruction.slice(0, 140),
    createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    verdict: 'STAGED',
  };
}

/**
 * Strict anti-mixup matcher for bilingual (Bangla + English) voice commands.
 * Returns a single project ONLY when unambiguously matched; returns `null` otherwise.
 */
export function detectProjectFromVoice(
  rawText: string,
  projects: UbuntuProjectProfile[],
): { match: UbuntuProjectProfile | null; ambiguous: UbuntuProjectProfile[] } {
  const q = rawText.toLowerCase();
  const hits: UbuntuProjectProfile[] = [];

  for (const proj of projects) {
    const idSpaced = proj.id.replace(/[-_]+/g, ' ');
    const candidates = [
      proj.id.toLowerCase(),
      idSpaced,
      proj.name.toLowerCase(),
      ...proj.aliases.map((a) => a.toLowerCase()),
    ];
    if (candidates.some((c) => c.length >= 2 && q.includes(c))) {
      hits.push(proj);
    }
  }

  if (hits.length === 1) {
    return { match: hits[0], ambiguous: [] };
  }
  return { match: null, ambiguous: hits };
}

/** True when a voice command sounds like a project modification/work instruction. */
export function looksLikeProjectWork(rawText: string): boolean {
  const q = rawText.toLowerCase();
  const keywords = [
    'fix',
    'update',
    'build',
    'add',
    'change',
    'edit',
    'refactor',
    'deploy',
    'create variant',
    'worktree',
    'variant',
    'task',
    'ভেরিয়েন্ট',
    'ভেরিয়েন্ট',
    'কাজ',
    'আপডেট',
    'ফিক্স',
    'বানাও',
    'পরিবর্তন',
    'যোগ কর',
    'সঠিক কর',
  ];
  return keywords.some((k) => q.includes(k));
}
