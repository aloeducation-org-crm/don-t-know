import type { OpenSourceEntry, RepoDomain } from './buildonautData.ts';

export type WeeklyTopicGroup =
  | 'All'
  | 'Jarvis AI'
  | 'Agent Skills'
  | 'MCP Servers'
  | 'Voice Agents';

export interface WeeklyTop20Item {
  id: string;
  rank: number;
  name: string;
  slug: string;
  url: string;
  cloneUrl?: string;
  kind: 'skill' | 'repo';
  topicGroup: Exclude<WeeklyTopicGroup, 'All'>;
  domain: RepoDomain;
  license?: string;
  stars?: number;
  language?: string;
  updatedAt?: string;
  description: string;
  tags: string[];
}

export interface WeeklyTop20State {
  source: 'curated' | 'live' | 'cache';
  fetchedAt: string;
  items: WeeklyTop20Item[];
  note?: string;
}

export const WEEKLY_TOP20_SNAPSHOT_DATE = '2026-12-28';
const CACHE_KEY = 'alo_weekly_top20_cache_v1';
const CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 6; // 6 days (refreshes weekly)

/**
 * Curated Weekly Top 20 Free Open-Source GitHub Radar
 * Anchored by https://github.com/topics/jarvis-ai with zero overlaps
 * against existing entries in src/data/buildonautData.ts & extendedCatalog.ts.
 */
export const CURATED_WEEKLY_TOP20: WeeklyTop20Item[] = [
  {
    id: 'w20-topic-jarvis-ai',
    rank: 1,
    name: 'GitHub Topic: Jarvis AI',
    slug: 'topics/jarvis-ai',
    url: 'https://github.com/topics/jarvis-ai',
    kind: 'repo',
    topicGroup: 'Jarvis AI',
    domain: 'AI Agents & Swarms',
    license: 'Topic Hub',
    description:
      'Live GitHub discovery hub indexing free open-source Jarvis AI voice assistants, desktop agents, HUDs, and autonomous automation frameworks.',
    tags: ['Jarvis AI', 'Topic Hub', 'Live Index'],
  },
  {
    id: 'w20-microsoft-jarvis',
    rank: 2,
    name: 'Microsoft JARVIS (HuggingGPT)',
    slug: 'microsoft/JARVIS',
    url: 'https://github.com/microsoft/JARVIS',
    cloneUrl: 'https://github.com/microsoft/JARVIS.git',
    kind: 'repo',
    topicGroup: 'Jarvis AI',
    domain: 'AI Agents & Swarms',
    license: 'MIT',
    language: 'Python',
    description:
      'Canonical LLM-as-controller architecture that plans complex tasks, selects specialized AI models from Hugging Face, executes them, and synthesizes results.',
    tags: ['Jarvis AI', 'Orchestrator', 'MIT'],
  },
  {
    id: 'w20-openjarvis',
    rank: 3,
    name: 'OpenJarvis',
    slug: 'open-jarvis/OpenJarvis',
    url: 'https://github.com/open-jarvis/OpenJarvis',
    cloneUrl: 'https://github.com/open-jarvis/OpenJarvis.git',
    kind: 'repo',
    topicGroup: 'Jarvis AI',
    domain: 'Local AI & Data',
    license: 'Apache-2.0',
    language: 'Python',
    description:
      'Local-first personal AI agent framework supporting Ollama, llama.cpp, and vLLM backends with modular Skills, persistent memory, and tool routing.',
    tags: ['Local First', 'Skills', 'Apache-2.0'],
  },
  {
    id: 'w20-kalliope',
    rank: 4,
    name: 'Kalliope Voice Framework',
    slug: 'Kalliope-project/Kalliope',
    url: 'https://github.com/Kalliope-project/Kalliope',
    cloneUrl: 'https://github.com/Kalliope-project/Kalliope.git',
    kind: 'repo',
    topicGroup: 'Jarvis AI',
    domain: 'Voice & Audio',
    license: 'MIT',
    language: 'Python',
    description:
      'Modular always-on voice-activated personal assistant framework designed for self-hosted Linux servers, custom neurons, STT/TTS engines, and triggers.',
    tags: ['Linux', 'Voice', 'Modular'],
  },
  {
    id: 'w20-javis-os',
    rank: 5,
    name: 'Javis OS',
    slug: 'blogminhquy/javis-os',
    url: 'https://github.com/blogminhquy/javis-os',
    cloneUrl: 'https://github.com/blogminhquy/javis-os.git',
    kind: 'repo',
    topicGroup: 'Jarvis AI',
    domain: 'AI Agents & Swarms',
    license: 'Open Source',
    language: 'TypeScript',
    description:
      'AI agent operating system combining MCP tool servers, WebSocket event buses, and real-time multi-step task orchestration.',
    tags: ['Agent OS', 'MCP', 'WebSocket'],
  },
  {
    id: 'w20-jarvis-desktop-voice',
    rank: 6,
    name: 'Jarvis Desktop Voice Assistant',
    slug: 'kishanrajput23/Jarvis-Desktop-Voice-Assistant',
    url: 'https://github.com/kishanrajput23/Jarvis-Desktop-Voice-Assistant',
    cloneUrl: 'https://github.com/kishanrajput23/Jarvis-Desktop-Voice-Assistant.git',
    kind: 'repo',
    topicGroup: 'Jarvis AI',
    domain: 'Voice & Audio',
    license: 'Open Source',
    language: 'Python',
    description:
      'Python speech-recognition and system automation assistant covering command dispatch, media playback, web queries, and desktop control workflows.',
    tags: ['Python', 'Speech', 'Automation'],
  },
  {
    id: 'w20-akshay-jarvis',
    rank: 7,
    name: 'Jarvis AI Assistant (Vision + Voice)',
    slug: 'akshayaggarwal99/jarvis-ai-assistant',
    url: 'https://github.com/akshayaggarwal99/jarvis-ai-assistant',
    cloneUrl: 'https://github.com/akshayaggarwal99/jarvis-ai-assistant.git',
    kind: 'repo',
    topicGroup: 'Jarvis AI',
    domain: 'Mobile & Vision',
    license: 'Open Source',
    language: 'Python',
    description:
      'Multi-modal Python Jarvis assistant combining OpenCV computer vision, speech recognition, email handling, and system automation routines.',
    tags: ['OpenCV', 'Speech', 'Email'],
  },
  {
    id: 'w20-avinash-jarvis',
    rank: 8,
    name: 'Jarvis AI (Face Auth + Web HUD)',
    slug: 'Avinashb722/jarvis-ai-assistant',
    url: 'https://github.com/Avinashb722/jarvis-ai-assistant',
    cloneUrl: 'https://github.com/Avinashb722/jarvis-ai-assistant.git',
    kind: 'repo',
    topicGroup: 'Jarvis AI',
    domain: 'Voice & Audio',
    license: 'Open Source',
    language: 'Python',
    description:
      'Voice assistant pairing biometric face unlock, Gemini/Groq LLM backends, and an interactive futuristic web HUD dashboard.',
    tags: ['Face Auth', 'HUD', 'Gemini'],
  },
  {
    id: 'w20-isair-jarvis',
    rank: 9,
    name: 'Isair Jarvis (Offline Memory)',
    slug: 'isair/jarvis',
    url: 'https://github.com/isair/jarvis',
    cloneUrl: 'https://github.com/isair/jarvis.git',
    kind: 'repo',
    topicGroup: 'Jarvis AI',
    domain: 'Local AI & Data',
    license: 'Open Source',
    language: 'Python',
    description:
      'Privacy-focused offline voice assistant featuring local persistent memory inspection, custom wake phrases, and modular plugin actions.',
    tags: ['Offline', 'Memory', 'Privacy'],
  },
  {
    id: 'w20-rustamov-jarvis',
    rank: 10,
    name: 'RustamovAkrom JARVIS',
    slug: 'RustamovAkrom/JARVIS',
    url: 'https://github.com/RustamovAkrom/JARVIS',
    cloneUrl: 'https://github.com/RustamovAkrom/JARVIS.git',
    kind: 'repo',
    topicGroup: 'Jarvis AI',
    domain: 'Coding Agents',
    license: 'Open Source',
    language: 'Python',
    description:
      'Cross-platform desktop AI assistant focused on screen perception, structured file automation, and natural-language execution.',
    tags: ['Cross-Platform', 'Files', 'Screen'],
  },
  {
    id: 'w20-everything-claude-code',
    rank: 11,
    name: 'Everything Claude Code (ECC)',
    slug: 'affaan-m/everything-claude-code',
    url: 'https://github.com/affaan-m/everything-claude-code',
    cloneUrl: 'https://github.com/affaan-m/everything-claude-code.git',
    kind: 'skill',
    topicGroup: 'Agent Skills',
    domain: 'Agent Skills',
    license: 'MIT',
    language: 'TypeScript',
    description:
      'High-signal agent harness system bundling specialized agents, TDD/security/architecture skills, hooks, commands, and AgentShield security rules.',
    tags: ['Skill Pack', 'Hooks', 'AgentShield'],
  },
  {
    id: 'w20-ponytail-skill',
    rank: 12,
    name: 'Ponytail Minimal Dev Skill',
    slug: 'DietrichGebert/ponytail',
    url: 'https://github.com/DietrichGebert/ponytail',
    cloneUrl: 'https://github.com/DietrichGebert/ponytail.git',
    kind: 'skill',
    topicGroup: 'Agent Skills',
    domain: 'Agent Skills',
    license: 'Open Source',
    description:
      'Focused senior-engineer coding skill enforcing minimal, secure, well-tested changes without unnecessary abstractions or code bloat.',
    tags: ['SKILL.md', 'Minimal', 'Security'],
  },
  {
    id: 'w20-ui-ux-pro-max',
    rank: 13,
    name: 'UI/UX Pro Max Skill',
    slug: 'nextlevelbuilder/ui-ux-pro-max-skill',
    url: 'https://github.com/nextlevelbuilder/ui-ux-pro-max-skill',
    cloneUrl: 'https://github.com/nextlevelbuilder/ui-ux-pro-max-skill.git',
    kind: 'skill',
    topicGroup: 'Agent Skills',
    domain: 'Agent Skills',
    license: 'MIT',
    language: 'TypeScript',
    description:
      'Design-intelligence agent skill providing searchable palettes, typography pairings, accessibility standards, and layout direction rules.',
    tags: ['UI/UX', 'Design', 'SKILL.md'],
  },
  {
    id: 'w20-fastmcp',
    rank: 14,
    name: 'FastMCP (PrefectHQ)',
    slug: 'PrefectHQ/fastmcp',
    url: 'https://github.com/PrefectHQ/fastmcp',
    cloneUrl: 'https://github.com/PrefectHQ/fastmcp.git',
    kind: 'repo',
    topicGroup: 'MCP Servers',
    domain: 'Browser & MCP',
    license: 'Apache-2.0',
    language: 'Python',
    description:
      'High-level Pythonic framework for rapidly building, testing, and deploying production Model Context Protocol (MCP) servers and clients.',
    tags: ['MCP', 'Python', 'Apache-2.0'],
  },
  {
    id: 'w20-github-mcp-server',
    rank: 15,
    name: 'GitHub Official MCP Server',
    slug: 'github/github-mcp-server',
    url: 'https://github.com/github/github-mcp-server',
    cloneUrl: 'https://github.com/github/github-mcp-server.git',
    kind: 'repo',
    topicGroup: 'MCP Servers',
    domain: 'Browser & MCP',
    license: 'MIT',
    language: 'Go',
    description:
      'Official GitHub MCP server letting AI agents read repositories, inspect PRs, triage issues, and monitor Actions workflows securely.',
    tags: ['MCP', 'Official', 'GitHub'],
  },
  {
    id: 'w20-portkey-gateway',
    rank: 16,
    name: 'Portkey AI Gateway',
    slug: 'Portkey-AI/gateway',
    url: 'https://github.com/Portkey-AI/gateway',
    cloneUrl: 'https://github.com/Portkey-AI/gateway.git',
    kind: 'repo',
    topicGroup: 'MCP Servers',
    domain: 'Free APIs & Gateways',
    license: 'MIT',
    language: 'TypeScript',
    description:
      'Fast open-source AI gateway with automatic retries, fallbacks, guardrails, semantic caching, and unified routing across 1,600+ LLMs.',
    tags: ['Gateway', 'Guardrails', 'Fallback'],
  },
  {
    id: 'w20-fastapi-mcp',
    rank: 17,
    name: 'FastAPI MCP',
    slug: 'tadata-org/fastapi_mcp',
    url: 'https://github.com/tadata-org/fastapi_mcp',
    cloneUrl: 'https://github.com/tadata-org/fastapi_mcp.git',
    kind: 'repo',
    topicGroup: 'MCP Servers',
    domain: 'Browser & MCP',
    license: 'MIT',
    language: 'Python',
    description:
      'Zero-boilerplate FastAPI extension that turns ALO Evo FastAPI routes directly into authenticated MCP tools preserving native schemas.',
    tags: ['FastAPI', 'MCP', 'Auth'],
  },
  {
    id: 'w20-pipecat',
    rank: 18,
    name: 'Pipecat Voice AI Framework',
    slug: 'pipecat-ai/pipecat',
    url: 'https://github.com/pipecat-ai/pipecat',
    cloneUrl: 'https://github.com/pipecat-ai/pipecat.git',
    kind: 'repo',
    topicGroup: 'Voice Agents',
    domain: 'Voice & Audio',
    license: 'BSD-2-Clause',
    language: 'Python',
    description:
      'Modular real-time voice and multimodal pipeline framework supporting 150+ STT, TTS, LLM, VAD, and MCP integrations with ultra-low latency.',
    tags: ['Real-Time', 'Voice AI', 'Pipeline'],
  },
  {
    id: 'w20-livekit-agents',
    rank: 19,
    name: 'LiveKit Agents',
    slug: 'livekit/agents',
    url: 'https://github.com/livekit/agents',
    cloneUrl: 'https://github.com/livekit/agents.git',
    kind: 'repo',
    topicGroup: 'Voice Agents',
    domain: 'Voice & Audio',
    license: 'Apache-2.0',
    language: 'Python',
    description:
      'WebRTC and SIP real-time voice/video agent framework with built-in turn detection, barge-in interruption, and Python + Node.js SDKs.',
    tags: ['WebRTC', 'Barge-In', 'Telephony'],
  },
  {
    id: 'w20-topic-mcp-server',
    rank: 20,
    name: 'GitHub Topic: MCP Server',
    slug: 'topics/mcp-server',
    url: 'https://github.com/topics/mcp-server',
    kind: 'repo',
    topicGroup: 'MCP Servers',
    domain: 'Browser & MCP',
    license: 'Topic Hub',
    description:
      'Live GitHub leaderboard for open-source Model Context Protocol (MCP) tool servers connecting agents to databases, browsers, and APIs.',
    tags: ['MCP', 'Topic Hub', 'Leaderboard'],
  },
];

function toOpenSourceEntry(item: WeeklyTop20Item): OpenSourceEntry {
  return {
    id: item.id,
    name: item.name,
    slug: item.slug,
    url: item.url,
    cloneUrl: item.cloneUrl,
    kind: item.kind,
    domain: item.domain,
    source: 'Curated',
    license: item.license,
    description: item.description,
    highlights: [
      `Weekly Top 20 Radar #${item.rank} (${item.topicGroup})`,
      item.language ? `Primary stack: ${item.language}` : 'Live GitHub topic & ecosystem feed',
      'Free open-source companion for ALO AI Evo v2',
    ],
    tags: [...item.tags, 'Weekly Top 20'],
  };
}

export const WEEKLY_TOP20_SKILLS: OpenSourceEntry[] = CURATED_WEEKLY_TOP20.filter(
  (i) => i.kind === 'skill',
).map(toOpenSourceEntry);

export const WEEKLY_TOP20_REPOS: OpenSourceEntry[] = CURATED_WEEKLY_TOP20.filter(
  (i) => i.kind === 'repo',
).map(toOpenSourceEntry);

export function loadWeeklyTop20State(): WeeklyTop20State {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as WeeklyTop20State;
      if (Array.isArray(parsed.items) && parsed.items.length > 0) {
        const ageMs = Date.now() - Date.parse(parsed.fetchedAt || '');
        if (!Number.isNaN(ageMs) && ageMs >= 0 && ageMs < CACHE_TTL_MS) {
          return { ...parsed, source: 'cache' };
        }
      }
    }
  } catch {
    // Ignore storage read errors in restricted iframes
  }
  return {
    source: 'curated',
    fetchedAt: WEEKLY_TOP20_SNAPSHOT_DATE,
    items: CURATED_WEEKLY_TOP20,
    note: 'Verified snapshot incl. github.com/topics/jarvis-ai',
  };
}

interface GitHubRepoRaw {
  id: number;
  name: string;
  full_name: string;
  html_url: string;
  clone_url?: string;
  description: string | null;
  stargazers_count: number;
  language: string | null;
  pushed_at?: string;
  license?: { spdx_id?: string | null } | null;
  topics?: string[];
}

function classifyLiveRepo(repo: GitHubRepoRaw): {
  kind: 'skill' | 'repo';
  topicGroup: Exclude<WeeklyTopicGroup, 'All'>;
  domain: RepoDomain;
} {
  const hay = `${repo.full_name} ${repo.description ?? ''} ${(repo.topics ?? []).join(' ')}`.toLowerCase();
  if (hay.includes('skill') || hay.includes('claude-code') || hay.includes('agent-skills')) {
    return { kind: 'skill', topicGroup: 'Agent Skills', domain: 'Agent Skills' };
  }
  if (hay.includes('mcp') || hay.includes('model-context-protocol')) {
    return { kind: 'repo', topicGroup: 'MCP Servers', domain: 'Browser & MCP' };
  }
  if (hay.includes('voice') || hay.includes('webrtc') || hay.includes('whisper') || hay.includes('speech')) {
    return { kind: 'repo', topicGroup: 'Voice Agents', domain: 'Voice & Audio' };
  }
  return { kind: 'repo', topicGroup: 'Jarvis AI', domain: 'AI Agents & Swarms' };
}

/**
 * Fetches live Top 20 free open-source repositories across jarvis-ai, agent-skills,
 * and mcp-server using the public unauthenticated GitHub Search REST API.
 * Gracefully falls back to cached/curated Top 20 snapshot when offline or rate-limited.
 */
export async function fetchLiveWeeklyTop20(): Promise<WeeklyTop20State> {
  const endpoints = [
    'https://api.github.com/search/repositories?q=topic:jarvis-ai&sort=stars&order=desc&per_page=10',
    'https://api.github.com/search/repositories?q=topic:mcp-server+OR+topic:agent-skills&sort=stars&order=desc&per_page=12',
  ];

  try {
    const responses = await Promise.all(
      endpoints.map((url) =>
        fetch(url, {
          headers: { Accept: 'application/vnd.github+json' },
        }),
      ),
    );

    const collected: GitHubRepoRaw[] = [];
    for (const res of responses) {
      if (!res.ok) continue;
      const json = (await res.json()) as { items?: GitHubRepoRaw[] };
      if (Array.isArray(json.items)) {
        collected.push(...json.items);
      }
    }

    if (collected.length === 0) {
      throw new Error('GitHub API rate limit or empty response');
    }

    const seen = new Set<string>();
    const unique: GitHubRepoRaw[] = [];
    for (const repo of collected) {
      const key = repo.html_url.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      unique.push(repo);
    }

    unique.sort((a, b) => (b.stargazers_count || 0) - (a.stargazers_count || 0));

    // Always keep the user's primary discovery hub pinned at #1
    const hub = CURATED_WEEKLY_TOP20[0];
    const liveEntries: WeeklyTop20Item[] = unique.slice(0, 19).map((repo, idx) => {
      const cls = classifyLiveRepo(repo);
      const lic =
        repo.license?.spdx_id && repo.license.spdx_id !== 'NOASSERTION'
          ? repo.license.spdx_id
          : 'Open Source';
      return {
        id: `w20-live-${repo.id}`,
        rank: idx + 2,
        name: repo.name,
        slug: repo.full_name,
        url: repo.html_url,
        cloneUrl: repo.clone_url,
        kind: cls.kind,
        topicGroup: cls.topicGroup,
        domain: cls.domain,
        license: lic,
        stars: repo.stargazers_count,
        language: repo.language ?? undefined,
        updatedAt: repo.pushed_at ? repo.pushed_at.slice(0, 10) : undefined,
        description: repo.description || 'Open-source repository ranked in this week’s GitHub radar.',
        tags: [
          cls.topicGroup,
          ...(repo.language ? [repo.language] : []),
          ...(repo.topics ? repo.topics.slice(0, 2) : []),
        ],
      };
    });

    const state: WeeklyTop20State = {
      source: 'live',
      fetchedAt: new Date().toISOString().slice(0, 10),
      items: [hub, ...liveEntries],
      note: 'Live GitHub Search API (no key required)',
    };

    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }

    return state;
  } catch {
    return {
      source: 'curated',
      fetchedAt: WEEKLY_TOP20_SNAPSHOT_DATE,
      items: CURATED_WEEKLY_TOP20,
      note: 'Offline or GitHub API rate-limited — showing curated Top 20 snapshot.',
    };
  }
}

export function isWeeklyCacheStale(state: WeeklyTop20State): boolean {
  const ts = Date.parse(state.fetchedAt);
  if (Number.isNaN(ts)) return true;
  return Date.now() - ts >= CACHE_TTL_MS;
}

export function buildWeeklyTop20Markdown(state: WeeklyTop20State): string {
  const lines: string[] = [
    `# ALO AI Weekly Top 20 Open-Source GitHub Radar (${state.fetchedAt})`,
    `Source: ${state.source === 'live' ? 'Live GitHub API' : state.source === 'cache' ? 'Cached Live Snapshot' : 'Curated Snapshot'}`,
    '',
  ];
  for (const item of state.items) {
    const stars = item.stars ? ` · ★ ${item.stars.toLocaleString()}` : '';
    const lang = item.language ? ` · ${item.language}` : '';
    lines.push(
      `${item.rank}. **${item.name}** (${item.topicGroup}${lang}${stars}) — ${item.url}`,
    );
    lines.push(`   ${item.description}`);
  }
  return lines.join('\n');
}
