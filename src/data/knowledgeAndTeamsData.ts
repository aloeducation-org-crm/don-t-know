import type { OpenSourceEntry } from './buildonautData.ts';

/**
 * Newly submitted Knowledge, Open-Source Engineering, and Security Verification repositories.
 * Merged cleanly into OPEN_SOURCE_REPOS with URL deduplication.
 */
export const SUBMITTED_KNOWLEDGE_SECURITY_REPOS: OpenSourceEntry[] = [
  {
    id: 'repo-learn-from-open-source',
    name: 'Learn From Open Source',
    slug: 'elie222/learn-from-open-source',
    url: 'https://github.com/elie222/learn-from-open-source',
    cloneUrl: 'https://github.com/elie222/learn-from-open-source.git',
    kind: 'repo',
    domain: 'UI, Design & Docs',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Curated real-world open-source repositories designed to teach production software architecture, design patterns, and clean engineering by reading real codebases instead of toy tutorials.',
    highlights: [
      'Real-world production architecture case studies',
      'Feeds ALO AI Evo /opt/alo-evo/knowledge/ vault',
      'Keeps engineering patterns isolated from runtime code',
    ],
    tags: ['Knowledge', 'Architecture', 'Learning', 'Production'],
  },
  {
    id: 'repo-bittersecurity-decepticon',
    name: 'Decepticon (BitterSecurity)',
    slug: 'BitterSecurity/Decepticon',
    url: 'https://github.com/BitterSecurity/Decepticon',
    cloneUrl: 'https://github.com/BitterSecurity/Decepticon.git',
    kind: 'repo',
    domain: 'Security, SMS & Comms',
    source: 'Submitted',
    license: 'Apache-2.0',
    description:
      'Autonomous multi-agent security & red-teaming framework mapped to MITRE ATT&CK kill-chain phases. Used defensively as the architectural inspiration for ALO AI Evo Team B independent verification.',
    highlights: [
      'Multi-agent specialized security verification roles',
      'MITRE ATT&CK grounded adversarial check mindset',
      'Apache-2.0 — strictly authorized & defensive staging audits',
    ],
    tags: ['Security', 'Red Team', 'Team B', 'Apache-2.0'],
  },
  {
    id: 'repo-openai-org-hub',
    name: 'OpenAI Official Repositories',
    slug: 'orgs/openai/repositories',
    url: 'https://github.com/orgs/openai/repositories',
    kind: 'repo',
    domain: 'AI Agents & Swarms',
    source: 'Submitted',
    license: 'Open Source Hub',
    description:
      'Official OpenAI GitHub organization hub spanning agent SDKs, coding harnesses, speech/audio models, evaluation suites, and open-weight research tools.',
    highlights: [
      'Agents, Codex, Whisper & eval reference implementations',
      'Multi-provider compatible alongside Gemini & Ollama',
      'Isolated per-plugin reference hub',
    ],
    tags: ['OpenAI', 'Official Hub', 'Agents', 'SDK'],
  },
  {
    id: 'repo-elie222-hub',
    name: 'Elie222 Repositories (Elie Steinbock)',
    slug: 'elie222?tab=repositories',
    url: 'https://github.com/elie222?tab=repositories',
    kind: 'repo',
    domain: 'AI Agents & Swarms',
    source: 'Submitted',
    license: 'Open Source Hub',
    description:
      'Open-source engineering portfolio from Elie Steinbock including production AI apps (Inbox Zero, Rakazo) and curated architecture learning guides.',
    highlights: [
      'Production full-stack AI app blueprints',
      'Real-world email, SaaS & automation patterns',
      'Pairs with learn-from-open-source knowledge vault',
    ],
    tags: ['Elie222', 'Full-Stack', 'AI Apps', 'Hub'],
  },
  {
    id: 'repo-erictechpro-hub',
    name: 'EricTechPro Repositories',
    slug: 'EricTechPro?tab=repositories',
    url: 'https://github.com/EricTechPro?tab=repositories',
    kind: 'repo',
    domain: 'Coding Agents',
    source: 'Submitted',
    license: 'Open Source Hub',
    description:
      'Autonomous multi-lane agent engineering repos (super-board, jarvis, loop-maker, startup-claude-skills) separating builder, QA tester, and reviewer lanes with guard hooks.',
    highlights: [
      'Multi-lane Builder / QA / Reviewer agent loops',
      'Directly inspires ALO Evo Team A → Team B pipeline',
      'Includes local second-brain Jarvis & reusable skills',
    ],
    tags: ['EricTechPro', 'Dual-Team', 'Loops', 'Skills'],
  },
];

export interface TeamLaneSpec {
  id: string;
  team: 'Team A — Builder' | 'Team B — Independent Verifier' | 'Isolated Runtime';
  accent: string;
  title: string;
  inspiredBy: string;
  workspace: string;
  responsibilities: string[];
  hardGate: string;
}

export const DUAL_TEAM_BLUEPRINT: TeamLaneSpec[] = [
  {
    id: 'team-a-builders',
    team: 'Team A — Builder',
    accent: '#22d3ee',
    title: 'Builder & Integration Squad',
    inspiredBy: 'EricTechPro/super-board · OpenAI Agents · Suparagent',
    workspace: '/opt/alo-evo/staging/<job-id>/',
    responsibilities: [
      'Drafts new skills, MCP adapters, workflows & automation configs',
      'Ingests docs/patterns from learn-from-open-source into /knowledge/',
      'Produces explicit plugin.json manifest (port, env keys, domains)',
      'Zero write access to live /plugins/, /skills/, or systemd units',
    ],
    hardGate: 'Submits signed proposal packet — cannot self-approve or promote.',
  },
  {
    id: 'team-b-verifier',
    team: 'Team B — Independent Verifier',
    accent: '#f43f5e',
    title: 'Higher-Tech Security & Red-Team Gate',
    inspiredBy: 'BitterSecurity/Decepticon (defensive) · AST Sandbox · bwrap',
    workspace: '/opt/alo-evo/quarantine/<job-id>/',
    responsibilities: [
      'Independently runs AST policy scan blocking eval/exec/shell=True/ctypes',
      'Scans every staged file for leaked API keys, tokens, or path traversal',
      'Validates isolated plugin port & venv separation (zero mixing check)',
      'Performs dry-run adversarial safety checks & computes SHA-256 hash',
    ],
    hardGate: 'Issues PASS / BLOCKED / NEEDS_HITL verdict in /logs/verdicts.jsonl.',
  },
  {
    id: 'isolated-runtime',
    team: 'Isolated Runtime',
    accent: '#34d399',
    title: 'Zero-Mixing Plugin Namespaces',
    inspiredBy: 'Bubblewrap · Docker cap_drop · systemd ProtectSystem',
    workspace: '/opt/alo-evo/plugins/<plugin-name>/',
    responsibilities: [
      'Each MCP server or new tech gets its own folder, venv & scoped .env',
      'Dedicated non-overlapping localhost port (auto-assigned 9100–9199)',
      'Atomic snapshot saved before any update for 1-command rollback',
      'Core OS stays completely clean even if a plugin fails or is removed',
    ],
    hardGate: 'Controlled easily via `alo-ctl add-mcp`, `verify`, & `rollback`.',
  },
];

export interface EasyCommandStep {
  step: string;
  label: string;
  command: string;
  note: string;
}

export const EASY_UBUNTU_COMMANDS: EasyCommandStep[] = [
  {
    step: '01',
    label: 'Extract & One-Command Install',
    command: 'bash alo-evo-ubuntu-bundle.sh && cd alo-evo-bundle && sudo bash alo-daemon-install.sh',
    note: 'Installs isolated user, hardened systemd daemon, 60s watchdog, logrotate & alo-ctl CLI.',
  },
  {
    step: '02',
    label: 'Add Any New MCP (Zero Mixing)',
    command: 'sudo alo-ctl add-mcp my-mcp https://github.com/org/repo.git',
    note: 'Clones into /opt/alo-evo/plugins/my-mcp/ with its own venv, port & Team B scan.',
  },
  {
    step: '03',
    label: 'Team B Security Check & Live Status',
    command: 'sudo alo-ctl verify my-mcp && alo-ctl status',
    note: 'Runs independent AST/secret/isolation audit & prints live /health + /api/metrics.',
  },
];
