import { EXTENDED_REPOS, EXTENDED_SKILLS } from './extendedCatalog.ts';
import { UBUNTU_SOURCE_REPOS } from './ubuntuEvoData.ts';
import { SUBMITTED_KNOWLEDGE_SECURITY_REPOS } from './knowledgeAndTeamsData.ts';
import { WEEKLY_TOP20_REPOS, WEEKLY_TOP20_SKILLS } from './weeklyTop20Data.ts';

export type CategoryId =
  | 'all'
  | 'alo-core'
  | 'evolving-mobile'
  | 'browser-cloud'
  | 'lab-games';

export type StationId =
  | 'command-bridge'
  | 'alo-core-bay'
  | 'evo-mobile-deck'
  | 'browser-cloud-station'
  | 'lab-games-pad'
  | 'skills-oss-hub';

export type DirectoryTab = 'brahma' | 'hub' | 'ubuntu' | 'weekly' | 'videos' | 'skills' | 'repos' | 'links';

export type RepoDomain =
  | 'Buildonaut'
  | 'Agent Skills'
  | 'Coding Agents'
  | 'Voice & Audio'
  | 'Video & Media'
  | 'Local AI & Data'
  | 'Browser & MCP'
  | 'Gateways & Protocols'
  | 'Marketing & Media'
  | 'AI Music & Audio'
  | 'AI Agents & Swarms'
  | 'Free APIs & Gateways'
  | 'Mobile & Vision'
  | 'UI, Design & Docs'
  | 'Security, SMS & Comms';

export type RepoSource = 'Submitted' | 'Buildonaut' | 'Curated';

export interface CategoryMeta {
  id: Exclude<CategoryId, 'all'>;
  label: string;
  shortLabel: string;
  hex: string;
  color: number;
  summary: string;
}

export interface WorkstationPlatform {
  id: StationId;
  label: string;
  shortLabel: string;
  filter: CategoryId;
  /** Optional directory tab hint when inspecting from this workstation */
  directoryTab?: DirectoryTab;
  /** Local coordinates inside hangarWorldGroup (center reactor is at 0,0,0) */
  position: { x: number; z: number };
  /** Facing yaw in radians (toward ALO AI Core Reactor / focal area) */
  facingYaw: number;
  hex: string;
  color: number;
  summary: string;
}

export interface BuildonautProject {
  id: string;
  index: number;
  title: string;
  shortTitle: string;
  videoTitle: string;
  category: Exclude<CategoryId, 'all'>;
  shapeType:
    | 'reactor'
    | 'echo-wave'
    | 'helix-core'
    | 'avatar-bust'
    | 'evo-prism'
    | 'mobile-monolith'
    | 'arena-clash'
    | 'browser-frame'
    | 'chrome-grid'
    | 'cloud-beacon'
    | 'reverse-cube'
    | 'iron-chevron';
  description: string;
  highlights: string[];
  stack: string;
  videoUrl: string;
  repoUrl?: string;
  repoLabel?: string;
  siteUrl?: string;
  siteLabel?: string;
  roleInCombinedOS: string;
}

export interface OpenSourceEntry {
  id: string;
  name: string;
  slug: string;
  url: string;
  cloneUrl?: string;
  kind: 'skill' | 'repo';
  domain: RepoDomain;
  source: RepoSource;
  license?: string;
  description: string;
  highlights: string[];
  tags: string[];
}

export interface BuildonautLinkItem {
  id: string;
  group:
    | 'Channel'
    | 'GitHub'
    | 'Live Sites'
    | 'Community'
    | 'Ecosystem'
    | 'Agent Skills'
    | 'Open Source';
  label: string;
  url: string;
  note: string;
}

export const CATEGORIES: Record<Exclude<CategoryId, 'all'>, CategoryMeta> = {
  'alo-core': {
    id: 'alo-core',
    label: 'ALO AI Core & Desktop',
    shortLabel: 'ALO Core',
    hex: '#22d3ee',
    color: 0x22d3ee,
    summary: 'Voice-first local desktop assistants: ALO AI JARVIS, Echo, Evo V3, and 3D SOL.',
  },
  'evolving-mobile': {
    id: 'evolving-mobile',
    label: 'Self-Evolving & Mobile',
    shortLabel: 'Evo & Mobile',
    hex: '#f43f5e',
    color: 0xf43f5e,
    summary: 'Code-rewriting autonomy, Android control, and multi-agent arena demos.',
  },
  'browser-cloud': {
    id: 'browser-cloud',
    label: 'Browser, OS & 24/7 Cloud',
    shortLabel: 'Browser & Cloud',
    hex: '#34d399',
    color: 0x34d399,
    summary: 'Agentic browsers, modular Chrome command center, and always-on Telegram cloud bots.',
  },
  'lab-games': {
    id: 'lab-games',
    label: 'Reverse Eng & AI Builds',
    shortLabel: 'Lab & Games',
    hex: '#a78bfa',
    color: 0xa78bfa,
    summary: 'Full-site AI reverse engineering (REA) and AI-built Iron Man game experiments.',
  },
};

export const WORKSTATION_PLATFORMS: WorkstationPlatform[] = [
  {
    id: 'command-bridge',
    label: 'Command Bridge',
    shortLabel: 'Bridge',
    filter: 'all',
    directoryTab: 'videos',
    position: { x: 0, z: 2.35 },
    facingYaw: 0,
    hex: '#22d3ee',
    color: 0x22d3ee,
    summary: 'Central panoramic deck overlooking the ALO AI Core Reactor and all 12 modules.',
  },
  {
    id: 'alo-core-bay',
    label: 'ALO Core Bay',
    shortLabel: 'ALO Bay',
    filter: 'alo-core',
    directoryTab: 'videos',
    position: { x: -2.45, z: 1.05 },
    facingYaw: -1.16,
    hex: '#38bdf8',
    color: 0x38bdf8,
    summary: 'Desktop assistant bay for ALO AI JARVIS, Echo, Evo V3 & local 3D SOL.',
  },
  {
    id: 'evo-mobile-deck',
    label: 'Evo & Mobile Deck',
    shortLabel: 'Evo Deck',
    filter: 'evolving-mobile',
    directoryTab: 'videos',
    position: { x: 2.45, z: 1.05 },
    facingYaw: 1.16,
    hex: '#f43f5e',
    color: 0xf43f5e,
    summary: 'Autonomous self-rewriting code, Android control & ULTRON vs JARVIS arena.',
  },
  {
    id: 'browser-cloud-station',
    label: 'Browser & Cloud Gantry',
    shortLabel: 'Cloud Gantry',
    filter: 'browser-cloud',
    directoryTab: 'videos',
    position: { x: -2.1, z: -2.05 },
    facingYaw: -2.35,
    hex: '#34d399',
    color: 0x34d399,
    summary: 'ego-lite agent browser, ALO Modular Chrome OS & 24/7 Hermes Telegram daemon.',
  },
  {
    id: 'lab-games-pad',
    label: 'Lab & Reverse Eng Pad',
    shortLabel: 'Lab Pad',
    filter: 'lab-games',
    directoryTab: 'videos',
    position: { x: 2.1, z: -2.05 },
    facingYaw: 2.35,
    hex: '#a78bfa',
    color: 0xa78bfa,
    summary: 'REA full-site reverse engineering & interactive Iron Man AI game lab.',
  },
  {
    id: 'skills-oss-hub',
    label: 'Skills & OSS Vault',
    shortLabel: 'Skills Vault',
    filter: 'all',
    directoryTab: 'skills',
    position: { x: 0, z: -2.65 },
    facingYaw: Math.PI,
    hex: '#f59e0b',
    color: 0xf59e0b,
    summary: 'Full AI Agent Skills library, submitted GitHub repos & curated open-source stack.',
  },
];

export const BUILDONAUT_CHANNEL_URL = 'https://www.youtube.com/@Buildonaut-AI/videos';

export const BUILDONAUT_PROJECTS: BuildonautProject[] = [
  {
    id: 'alo-ai',
    index: 0,
    title: 'ALO AI — Real-Life JARVIS',
    shortTitle: 'ALO AI',
    videoTitle: 'I Built a Real-Life JARVIS AI That Controls My PC | ALO AI (Free & Open Source)',
    category: 'alo-core',
    shapeType: 'reactor',
    description:
      'Windows-first personal ALO AI assistant featuring voice control, local OS automation, screen vision, browser tasks, routines, and a sleek command HUD.',
    highlights: [
      'Sub-500ms voice & screen-aware PC control',
      'Local task routines & OS window management',
      'Gemini & OpenRouter multi-model routing',
    ],
    stack: 'Python · Electron · Gemini / OpenRouter',
    videoUrl: 'https://www.youtube.com/@Buildonaut-AI/search?query=Real-Life%20JARVIS%20AI',
    repoUrl: 'https://github.com/titechprabhasolutions/Brahma-AI',
    repoLabel: 'Source Repo',
    siteUrl: 'https://buildonaut-yt.netlify.app',
    siteLabel: 'Buildonaut Hangar',
    roleInCombinedOS: 'Primary ALO AI Desktop Shell & Routine Orchestrator',
  },
  {
    id: 'alo-echo',
    index: 1,
    title: 'ALO Echo — 5-Min ULTRON',
    shortTitle: 'ALO Echo',
    videoTitle: 'Your Own ULTRON AI in 5 Minutes (Free & Open Source)',
    category: 'alo-core',
    shapeType: 'echo-wave',
    description:
      'Streamlined open-source Windows voice assistant pairing Gemini/OpenRouter intelligence with screen capture, clipboard analysis, and document generation.',
    highlights: [
      'Quick .exe & source setup in minutes',
      'Screen + clipboard analyzer & file manager',
      'Local device gateway for mobile pairing',
    ],
    stack: 'Python · Gemini · OpenRouter · Qt/Electron',
    videoUrl: 'https://www.youtube.com/@Buildonaut-AI/search?query=Your%20Own%20ULTRON%20AI%20in%205%20Minutes',
    repoUrl: 'https://github.com/titechprabhasolutions/Brahma-Echo',
    repoLabel: 'Echo Repo',
    siteUrl: 'https://aistudio.google.com/apikey',
    siteLabel: 'Gemini API Key',
    roleInCombinedOS: 'Fast-Deploy Voice Interface & Document/Clipboard Layer',
  },
  {
    id: 'alo-evo',
    index: 2,
    title: 'ALO AI Evo — Ultron V3',
    shortTitle: 'ALO Evo V3',
    videoTitle: 'Your own Ultron AI V3 - step by step guide',
    category: 'alo-core',
    shapeType: 'helix-core',
    description:
      'Self-evolving autonomous ALO AI desktop intelligence that writes, tests, AST-sandboxes, and hot-loads new skills on the fly with persistent adaptive memory.',
    highlights: [
      'Ultron Protocol auto-heal & self-patching',
      'AST safety sandbox & boot sentinel recovery',
      'Long-term adaptive memory & proactive alerts',
    ],
    stack: 'Python · AST Sandbox · Vision · Memory Engine',
    videoUrl: 'https://www.youtube.com/@Buildonaut-AI/search?query=Ultron%20AI%20V3',
    repoUrl: 'https://github.com/titechprabhasolutions/Brahma-Ai-Evo',
    repoLabel: 'Evo Repo',
    siteUrl: 'https://brahma-evo.online/',
    siteLabel: 'Evo Portal',
    roleInCombinedOS: 'Self-Healing Core Engine & Dynamic Skill Forger',
  },
  {
    id: 'alo-sol',
    index: 3,
    title: 'ALO SOL — Local 3D Avatar',
    shortTitle: 'ALO SOL',
    videoTitle: 'This AI lives on my screen like a human (fully local)',
    category: 'alo-core',
    shapeType: 'avatar-bust',
    description:
      'Embodied transparent 3D desktop ALO AI companion running 100% locally via Ollama with a 60 FPS Three.js avatar, IK gaze tracking, and offline Kokoro neural voice.',
    highlights: [
      '60 FPS Three.js WebGL avatar with IK gaze',
      'Air-gapped local LLM inference via Ollama',
      'Offline Kokoro-82M ONNX neural speech synthesis',
    ],
    stack: 'Three.js · WebGL · Ollama · Kokoro-82M ONNX',
    videoUrl: 'https://www.youtube.com/@Buildonaut-AI/search?query=lives%20on%20my%20screen%20like%20a%20human',
    repoUrl: 'https://github.com/titechprabhasolutions/Brahma-sol',
    repoLabel: 'SOL Repo',
    siteUrl: 'https://brahma-sol.online/',
    siteLabel: 'SOL Portal',
    roleInCombinedOS: 'Embodied 3D Presence & Air-Gapped Local Voice Brain',
  },
  {
    id: 'self-rewrite-evo',
    index: 4,
    title: 'Self-Rewriting Code Engine',
    shortTitle: 'Self-Rewrite AI',
    videoTitle: 'This AI Can Rewrite Its Own Code, Evolve and even control your device! (FREE)',
    category: 'evolving-mobile',
    shapeType: 'evo-prism',
    description:
      'Experimental autonomous workflow where ALO AI inspects its own source tree, generates patches, validates them safely, and executes device-level tasks.',
    highlights: [
      'Live self-inspection & code rewriting loop',
      'Quarantine QA checks via REA knowledge bus',
      'Automated device control & skill expansion',
    ],
    stack: 'Self-Patching Loop · Python · REA Bus',
    videoUrl: 'https://www.youtube.com/@Buildonaut-AI/search?query=Rewrite%20Its%20Own%20Code',
    repoUrl: 'https://github.com/titechprabhasolutions/Brahma-Ai-Evo',
    repoLabel: 'Evo Repo',
    siteUrl: 'https://brahma-evo.online/',
    siteLabel: 'Evo Portal',
    roleInCombinedOS: 'Autonomous Evolution Pipeline & Self-Verification Loop',
  },
  {
    id: 'mobile-j2-ai',
    index: 5,
    title: 'Android Device AI (Phone Control)',
    shortTitle: 'Mobile AI Agent',
    videoTitle: 'An AI That Rewrites Its Code and Runs Your Phone (Free)',
    category: 'evolving-mobile',
    shapeType: 'mobile-monolith',
    description:
      'Extends ALO AI skill-forging and command orchestration onto Android devices for hands-free mobile automation, screen interaction, and remote pairing.',
    highlights: [
      'Cross-device PC ↔ Android pairing workflow',
      'Local skill generation & mobile screen control',
      'Terminal automation & adaptive memory sync',
    ],
    stack: 'Android · Local Gateway · Autonomous Agent',
    videoUrl: 'https://www.youtube.com/@Buildonaut-AI/search?query=Runs%20Your%20Phone',
    repoUrl: 'https://github.com/titechprabhasolutions?tab=repositories',
    repoLabel: 'GitHub Repos',
    siteUrl: 'https://discord.gg/gEYmJKKtq3',
    siteLabel: 'Discord Community',
    roleInCombinedOS: 'Mobile Companion Endpoint & Remote Telemetry Bridge',
  },
  {
    id: 'ultron-vs-jarvis',
    index: 6,
    title: 'ULTRON vs JARVIS Arena',
    shortTitle: 'ULTRON vs JARVIS',
    videoTitle: 'I Built an ULTRON That Fights JARVIS! (+ Easy Setup)',
    category: 'evolving-mobile',
    shapeType: 'arena-clash',
    description:
      'Multi-agent clash pitting distinct autonomous assistant personas against each other with quick setup workflows, voice personalities, and coordinated HUD telemetry.',
    highlights: [
      'Dual competing AI personas & live debate loop',
      'Rapid setup flow for local/free API keys',
      'Interactive persona switching (JARVIS ↔ ULTRON)',
    ],
    stack: 'Multi-Agent · Voice Personas · Web HUD',
    videoUrl: 'https://www.youtube.com/@Buildonaut-AI/search?query=ULTRON%20That%20Fights%20JARVIS',
    repoUrl: 'https://github.com/titechprabhasolutions?tab=repositories',
    repoLabel: 'GitHub Repos',
    siteUrl: 'https://www.youtube.com/@Buildonaut-AI/videos',
    siteLabel: 'All Videos',
    roleInCombinedOS: 'Dual-Persona Adversarial Red-Team / Planner Mode',
  },
  {
    id: 'ego-lite',
    index: 7,
    title: 'ego-lite — AI Browser',
    shortTitle: 'ego-lite Browser',
    videoTitle: 'This App lets AI control your Browser (free and open source)',
    category: 'browser-cloud',
    shapeType: 'browser-frame',
    description:
      'Open-source Chromium browser built for parallel human + AI agent collaboration, letting ALO AI run inside isolated spaces with your existing sessions.',
    highlights: [
      'Isolated AI browsing spaces alongside your tabs',
      'CDP runtime & JavaScript-first agent control',
      'Reuses existing cookies, logins & extensions',
    ],
    stack: 'Chromium · CDP · JS Runtime · Agent Spaces',
    videoUrl: 'https://www.youtube.com/@Buildonaut-AI/search?query=control%20your%20Browser',
    repoUrl: 'https://github.com/citrolabs/ego-lite',
    repoLabel: 'citrolabs/ego-lite',
    siteUrl: 'https://www.youtube.com/@Buildonaut-AI/videos',
    siteLabel: 'All Videos',
    roleInCombinedOS: 'Sandboxed Web Execution & Parallel Agent Browser',
  },
  {
    id: 'modular-chrome-os',
    index: 8,
    title: 'ALO Modular Chrome OS',
    shortTitle: 'Chrome OS HUD',
    videoTitle: 'ALO AI — Modular Chrome OS Command Center',
    category: 'browser-cloud',
    shapeType: 'chrome-grid',
    description:
      'Transforms Chrome into a cyberpunk modular ALO AI command center featuring Study, Gaming, and Dev workspaces, live in-page Gemini copilots, and focus shields.',
    highlights: [
      'Tri-mode workspaces: Study, Gaming & Dev',
      'Real-time in-page Gemini function-calling copilot',
      'Built-in summarizer & distraction focus shield',
    ],
    stack: 'Chrome Extension · Gemini API · Modular HUD',
    videoUrl: 'https://www.youtube.com/@Buildonaut-AI/search?query=JARVIS%20in%2010%20Minutes',
    repoUrl: 'https://github.com/titechprabhasolutions/Brahma-AI---Modular-Chrome-OS',
    repoLabel: 'Chrome OS Repo',
    siteUrl: 'https://aistudio.google.com/apikey',
    siteLabel: 'Gemini API Key',
    roleInCombinedOS: 'In-Browser Copilot & Context-Mode Command Surface',
  },
  {
    id: 'cloud-24-7-agent',
    index: 9,
    title: '24/7 Cloud Agent (Hermes)',
    shortTitle: '24/7 Cloud Agent',
    videoTitle: 'I Built an Open Source AI Assistant That Works for Me 24/7',
    category: 'browser-cloud',
    shapeType: 'cloud-beacon',
    description:
      'Self-hosted always-on AI agent deployed on an Oracle Cloud Free Tier VM, bridged to a personal allowlisted Telegram bot with OpenRouter fallback chains.',
    highlights: [
      'Runs 24/7 on a free-tier cloud VM',
      'Secured Telegram bot interface with allowlist',
      'OpenRouter multi-model fallback reliability',
    ],
    stack: 'Oracle Cloud · Hermes Agent · Telegram · OpenRouter',
    videoUrl: 'https://www.youtube.com/@Buildonaut-AI/search?query=Works%20for%20Me%2024%2F7',
    repoUrl: 'https://github.com/titechprabhasolutions?tab=repositories',
    repoLabel: 'GitHub Repos',
    siteUrl: 'https://buildonaut-yt.netlify.app',
    siteLabel: 'Buildonaut Hangar',
    roleInCombinedOS: 'Always-On Remote Daemon & Telegram Relay Node',
  },
  {
    id: 'rea-reverse-engineer',
    index: 10,
    title: 'REA Site Reverse Engineer',
    shortTitle: 'REA Reverse Eng',
    videoTitle: 'I Let My AI Reverse Engineer an entire site (open source and free)',
    category: 'lab-games',
    shapeType: 'reverse-cube',
    description:
      'Connects ALO AI Evo with REA observation pipelines to inspect website layouts, assets, network patterns, and DOM interactions for structural recreation.',
    highlights: [
      'Automated layout, asset & network inspection',
      'Shared REA knowledge bus across isolated agents',
      'Combines web reverse engineering with auto-heal',
    ],
    stack: 'REA Bus · Browser Inspector · ALO Evo',
    videoUrl: 'https://www.youtube.com/@Buildonaut-AI/search?query=Reverse%20Engineer%20an%20entire%20site',
    repoUrl: 'https://github.com/titechprabhasolutions/Brahma-Ai-Evo',
    repoLabel: 'Evo Repo',
    siteUrl: 'https://brahma-evo.online/',
    siteLabel: 'Evo Portal',
    roleInCombinedOS: 'Shared Intelligence Bus & Web-Architecture Analyzer',
  },
  {
    id: 'iron-man-game',
    index: 11,
    title: 'Iron Man AI Game Lab',
    shortTitle: 'Iron Man Game',
    videoTitle: 'I Built an IRON MAN Game Using AI! You can too!',
    category: 'lab-games',
    shapeType: 'iron-chevron',
    description:
      'Interactive showcase demonstrating how to assemble a playable Iron Man-inspired 3D game loop, mechanics, and HUD using AI-assisted coding workflows.',
    highlights: [
      'AI-accelerated game mechanics & asset workflow',
      'Sci-fi Iron Man HUD & interactive flight/combat feel',
      'Beginner-friendly build walkthrough on YouTube',
    ],
    stack: 'AI Coding · Game Engine · Sci-Fi HUD',
    videoUrl: 'https://www.youtube.com/@Buildonaut-AI/search?query=IRON%20MAN%20Game%20Using%20AI',
    repoUrl: 'https://github.com/titechprabhasolutions?tab=repositories',
    repoLabel: 'GitHub Repos',
    siteUrl: 'https://www.youtube.com/@Buildonaut-AI/videos',
    siteLabel: 'All Videos',
    roleInCombinedOS: 'Interactive Spatial Entertainment & Simulation Lab',
  },
];

/** All AI Agent Skill repositories (user-submitted + curated free GitHub collections). */
const BASE_OPEN_SOURCE_SKILLS: OpenSourceEntry[] = [
  {
    id: 'skill-google-skills',
    name: 'Google Agent Skills',
    slug: 'google/skills',
    url: 'https://github.com/google/skills',
    cloneUrl: 'https://github.com/google/skills.git',
    kind: 'skill',
    domain: 'Agent Skills',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Official Google repository of compact Markdown agent skills covering Google Cloud, Cloud Run, GKE, BigQuery, Firebase, and architecture pillars.',
    highlights: [
      'On-demand guidance avoids context bloat',
      'Covers Cloud Run, GKE, BigQuery & Firebase',
      'Works with coding agents using SKILL.md',
    ],
    tags: ['Google', 'Cloud', 'Firebase', 'SKILL.md'],
  },
  {
    id: 'skill-agentic-awesome',
    name: 'Agentic Awesome Skills',
    slug: 'sickn33/agentic-awesome-skills',
    url: 'https://github.com/sickn33/agentic-awesome-skills',
    cloneUrl: 'https://github.com/sickn33/agentic-awesome-skills.git',
    kind: 'skill',
    domain: 'Agent Skills',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Massive community library of thousands of reusable SKILL.md capabilities compatible with Claude Code, Cursor, Codex, and Gemini CLI.',
    highlights: [
      'Local catalog discovery & CLI installer',
      'Plug-and-play reusable agent workflows',
      'Supports multi-agent coding environments',
    ],
    tags: ['Library', 'CLI', 'Catalog', 'Multi-Agent'],
  },
  {
    id: 'skill-superpowers',
    name: 'Superpowers',
    slug: 'obra/superpowers',
    url: 'https://github.com/obra/superpowers',
    cloneUrl: 'https://github.com/obra/superpowers.git',
    kind: 'skill',
    domain: 'Agent Skills',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Agentic skills framework and software development methodology enforcing brainstorming, structured planning, TDD, git worktrees, and systematic debugging.',
    highlights: [
      'Brainstorm → Plan → TDD → Verify workflow',
      'Git worktree isolation & code review skills',
      'Upgrades how coding agents solve tasks',
    ],
    tags: ['TDD', 'Workflow', 'Planning', 'Debugging'],
  },
  {
    id: 'skill-archify',
    name: 'Archify',
    slug: 'tt-a1i/archify',
    url: 'https://github.com/tt-a1i/archify',
    cloneUrl: 'https://github.com/tt-a1i/archify.git',
    kind: 'skill',
    domain: 'Agent Skills',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Agent skill that turns plain-language specs, plans, or codebases into interactive architecture, sequence, and flow diagrams as standalone HTML/SVG files.',
    highlights: [
      'Dark & light theme interactive diagrams',
      'Standalone HTML/SVG exportable outputs',
      'Compatible with Claude Code, Cursor & OpenCode',
    ],
    tags: ['Diagrams', 'Architecture', 'SVG', 'Docs'],
  },
  {
    id: 'skill-last30days',
    name: 'Last 30 Days Skill',
    slug: 'mvanhorn/last30days-skill',
    url: 'https://github.com/mvanhorn/last30days-skill',
    cloneUrl: 'https://github.com/mvanhorn/last30days-skill.git',
    kind: 'skill',
    domain: 'Agent Skills',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Agentic social research skill (/last30days) that searches Reddit, X, YouTube, TikTok, Hacker News, and Polymarket for the past 30 days into cited briefs.',
    highlights: [
      'Cross-platform live trend research engine',
      'Filters strictly to last 30 days',
      'Synthesizes cited research briefings',
    ],
    tags: ['Research', 'Social', 'Briefings', 'Trends'],
  },
  {
    id: 'skill-anthropic-official',
    name: 'Anthropic Official Skills',
    slug: 'anthropics/skills',
    url: 'https://github.com/anthropics/skills',
    cloneUrl: 'https://github.com/anthropics/skills.git',
    kind: 'skill',
    domain: 'Agent Skills',
    source: 'Curated',
    license: 'Open Source',
    description:
      'Public reference repository defining the SKILL.md specification, YAML frontmatter conventions, progressive disclosure, and starter workflow skills.',
    highlights: [
      'Canonical SKILL.md reference spec',
      'Document & workflow template skills',
      'Cross-tool open agent extension format',
    ],
    tags: ['Official', 'Spec', 'Templates', 'SKILL.md'],
  },
  {
    id: 'skill-voltagent-awesome',
    name: 'VoltAgent Awesome Skills',
    slug: 'VoltAgent/awesome-agent-skills',
    url: 'https://github.com/VoltAgent/awesome-agent-skills',
    cloneUrl: 'https://github.com/VoltAgent/awesome-agent-skills.git',
    kind: 'skill',
    domain: 'Agent Skills',
    source: 'Curated',
    license: 'Open Source',
    description:
      'Curated collection of 1,000+ agent skills from official engineering teams and open-source contributors across coding CLIs and IDEs.',
    highlights: [
      '1,000+ curated production skills',
      'Organized by team & domain',
      'Works with Codex, Cursor & Gemini CLI',
    ],
    tags: ['Curated', '1000+', 'Directory', 'Teams'],
  },
  {
    id: 'skill-heilcheng-awesome',
    name: 'Heilcheng Awesome Skills',
    slug: 'heilcheng/awesome-agent-skills',
    url: 'https://github.com/heilcheng/awesome-agent-skills',
    cloneUrl: 'https://github.com/heilcheng/awesome-agent-skills.git',
    kind: 'skill',
    domain: 'Agent Skills',
    source: 'Curated',
    license: 'Open Source',
    description:
      'Community-curated directory and tutorial guide tracking agent skill ecosystems, cloud ops templates, data analytics, and dev tool integrations.',
    highlights: [
      'Categorized tutorials & install guides',
      'Cloud, data & dev-tool skill packs',
      'Supports direct URL / folder loading',
    ],
    tags: ['Tutorials', 'Directory', 'Cloud', 'Data'],
  },
  {
    id: 'skill-libukai-awesome',
    name: 'Libukai Ultimate Skills Guide',
    slug: 'libukai/awesome-agent-skills',
    url: 'https://github.com/libukai/awesome-agent-skills',
    cloneUrl: 'https://github.com/libukai/awesome-agent-skills.git',
    kind: 'skill',
    domain: 'Agent Skills',
    source: 'Curated',
    license: 'Open Source',
    description:
      'Comprehensive Agent Skills quickstart, architecture guide, and client compatibility matrix spanning VS Code, JetBrains, Cursor, and terminal agents.',
    highlights: [
      'Client support matrix across IDEs',
      'Architecture & quickstart docs',
      'Curated high-signal skill recommendations',
    ],
    tags: ['Guide', 'Matrix', 'IDE', 'Quickstart'],
  },
  {
    id: 'skill-addyosmani',
    name: 'Addy Osmani Agent Skills',
    slug: 'addyosmani/agent-skills',
    url: 'https://github.com/addyosmani/agent-skills',
    cloneUrl: 'https://github.com/addyosmani/agent-skills.git',
    kind: 'skill',
    domain: 'Agent Skills',
    source: 'Curated',
    license: 'Open Source',
    description:
      'Production-grade software engineering lifecycle skills (/spec, /plan, /build, /test, /review, /ship) focused on clean architecture and performance.',
    highlights: [
      'Full lifecycle: spec → plan → ship',
      'Built-in quality gates & perf checks',
      'Senior-engineer coding guardrails',
    ],
    tags: ['Engineering', 'Performance', 'Spec', 'Review'],
  },
  {
    id: 'skill-mattpocock',
    name: 'Matt Pocock Skills',
    slug: 'mattpocock/skills',
    url: 'https://github.com/mattpocock/skills',
    cloneUrl: 'https://github.com/mattpocock/skills.git',
    kind: 'skill',
    domain: 'Agent Skills',
    source: 'Curated',
    license: 'Open Source',
    description:
      'Practical TypeScript and modern full-stack developer workflow skills designed to enforce strong type-safety and clean conventions.',
    highlights: [
      'Strict TypeScript patterns & conventions',
      'Focused frontend & full-stack workflows',
      'Lightweight drop-in skill set',
    ],
    tags: ['TypeScript', 'Frontend', 'Web', 'Patterns'],
  },
  {
    id: 'skill-microsoft-docs',
    name: 'Microsoft Docs Agent Skills',
    slug: 'MicrosoftDocs/Agent-Skills',
    url: 'https://github.com/MicrosoftDocs/Agent-Skills',
    cloneUrl: 'https://github.com/MicrosoftDocs/Agent-Skills.git',
    kind: 'skill',
    domain: 'Agent Skills',
    source: 'Curated',
    license: 'Open Source',
    description:
      'Official Microsoft Learn-backed skills giving coding agents accurate guidance for Azure, AKS Kubernetes, SQL databases, and cloud architecture.',
    highlights: [
      'Mapped to Microsoft Learn docs',
      'Azure, AKS & SQL expertise',
      'Reduces outdated cloud API guesses',
    ],
    tags: ['Microsoft', 'Azure', 'AKS', 'SQL'],
  },
  {
    id: 'skill-gamedev-awesome',
    name: 'Awesome GameDev Skills',
    slug: 'gamedev-skills/awesome-gamedev-agent-skills',
    url: 'https://github.com/gamedev-skills/awesome-gamedev-agent-skills',
    cloneUrl: 'https://github.com/gamedev-skills/awesome-gamedev-agent-skills.git',
    kind: 'skill',
    domain: 'Agent Skills',
    source: 'Curated',
    license: 'Open Source',
    description:
      '80+ game development skills spanning Three.js, Godot, Unity, Unreal, Bevy, and Phaser — including shaders, game loops, and physics pipelines.',
    highlights: [
      '80+ engine-specific 3D & game skills',
      'Covers Three.js, Godot, Unity & Unreal',
      'Includes shader & asset workflow guides',
    ],
    tags: ['Three.js', 'GameDev', 'Shaders', 'Engines'],
  },
  {
    id: 'skill-open-agent-hub',
    name: 'Open Agent Hub CLI',
    slug: 'guanyang/open-agent-hub',
    url: 'https://github.com/guanyang/open-agent-hub',
    cloneUrl: 'https://github.com/guanyang/open-agent-hub.git',
    kind: 'skill',
    domain: 'Agent Skills',
    source: 'Curated',
    license: 'Open Source',
    description:
      'Zero-dependency CLI tool to manage, install, toggle, and synchronize agent skill packs across Cursor, Claude Code, and other coding tools.',
    highlights: [
      'Zero-dependency skill manager CLI',
      'Switch skill profiles without cloning',
      'Multi-editor path syncing',
    ],
    tags: ['CLI', 'Manager', 'Sync', 'Zero-Dep'],
  },
  ...EXTENDED_SKILLS,
  ...WEEKLY_TOP20_SKILLS,
];

export const OPEN_SOURCE_SKILLS: OpenSourceEntry[] = dedupeByUrl(BASE_OPEN_SOURCE_SKILLS);

/** Deduplicates OpenSourceEntry items by normalized URL while keeping insertion order. */
function dedupeByUrl(items: OpenSourceEntry[]): OpenSourceEntry[] {
  const seen = new Set<string>();
  const out: OpenSourceEntry[] = [];
  for (const item of items) {
    const key = item.url.replace(/\.git$/, '').replace(/\/$/, '').toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

/** All submitted GitHub/GitLab repositories + curated companion open-source tools. */
const BASE_OPEN_SOURCE_REPOS: OpenSourceEntry[] = [
  // ---- Buildonaut / titechprabhasolutions hub ----
  {
    id: 'repo-titech-all',
    name: 'Buildonaut / titechprabhasolutions',
    slug: 'titechprabhasolutions?tab=repositories',
    url: 'https://github.com/titechprabhasolutions?tab=repositories',
    kind: 'repo',
    domain: 'Buildonaut',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Complete GitHub repositories hub for Buildonaut (ALO AI / Brahma ecosystem): desktop assistants, Evo V3 self-healing agent, Echo, SOL 3D avatar & Chrome OS.',
    highlights: [
      'All public ALO AI & Buildonaut repos in one tab',
      'Desktop automation, AST sandbox & Chrome HUD',
      'Mobile pairing & local Ollama companions',
    ],
    tags: ['Buildonaut', 'ALO AI', 'Desktop', 'Hub'],
  },

  // ---- Submitted Gateways & Protocols ----
  {
    id: 'repo-omniroute',
    name: 'OmniRoute AI Gateway',
    slug: 'ChrisCompton/omniroute',
    url: 'https://github.com/ChrisCompton/omniroute',
    cloneUrl: 'https://github.com/ChrisCompton/omniroute.git',
    kind: 'repo',
    domain: 'Gateways & Protocols',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'OpenAI-compatible AI gateway and smart router for multi-provider LLMs with load balancing, automatic retries, fallbacks, token compression, and caching.',
    highlights: [
      'Single local endpoint for paid & free models',
      'Automatic retries, fallback & rate-limiting',
      'Works with Cursor, Cline, Codex & Claude Code',
    ],
    tags: ['Gateway', 'Router', 'Fallback', 'OpenAI API'],
  },
  {
    id: 'repo-ag-ui',
    name: 'AG-UI Protocol',
    slug: 'ag-ui-protocol/ag-ui',
    url: 'https://github.com/ag-ui-protocol/ag-ui',
    cloneUrl: 'https://github.com/ag-ui-protocol/ag-ui.git',
    kind: 'repo',
    domain: 'Gateways & Protocols',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Agent-User Interaction Protocol: an open, lightweight, event-based protocol standardizing real-time streaming between backend AI agents and frontend UIs.',
    highlights: [
      'Standardized real-time event streaming',
      'Decouples agent runtimes from UI frameworks',
      'Bi-directional human-in-the-loop state sync',
    ],
    tags: ['Protocol', 'Streaming', 'Frontend', 'Standard'],
  },

  // ---- Submitted Coding Agents & Sandboxes ----
  {
    id: 'repo-orca',
    name: 'Orca Agent Dev Environment',
    slug: 'stablyai/orca',
    url: 'https://github.com/stablyai/orca',
    cloneUrl: 'https://github.com/stablyai/orca.git',
    kind: 'repo',
    domain: 'Coding Agents',
    source: 'Submitted',
    license: 'MIT',
    description:
      'Open-source Agent Development Environment (ADE) desktop & mobile client for orchestrating parallel AI coding agents across isolated Git worktrees.',
    highlights: [
      'Parallel agent fleets without file collisions',
      'Isolated Git worktree review & test loop',
      'Built in TypeScript with desktop/mobile clients',
    ],
    tags: ['ADE', 'Worktrees', 'Multi-Agent', 'TypeScript'],
  },
  {
    id: 'repo-facadecode',
    name: 'FacadeCode IDE',
    slug: 'y5ez3g/facadecode',
    url: 'https://github.com/y5ez3g/facadecode',
    cloneUrl: 'https://github.com/y5ez3g/facadecode.git',
    kind: 'repo',
    domain: 'Coding Agents',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Multi-agent collaboration framework and customized VS Code fork for running, monitoring, and messaging native agent CLIs inside an integrated IDE panel.',
    highlights: [
      'Unified IDE panel across windows & machines',
      'Orchestrates native CLI coding agents',
      'Live multi-agent monitoring & messaging',
    ],
    tags: ['VS Code', 'Orchestrator', 'CLI', 'Multi-Agent'],
  },
  {
    id: 'repo-opencode-bwrap',
    name: 'OpenCode Bubblewrap Sandbox',
    slug: 'didvc/opencode-bwrap',
    url: 'https://github.com/didvc/opencode-bwrap',
    cloneUrl: 'https://github.com/didvc/opencode-bwrap.git',
    kind: 'repo',
    domain: 'Coding Agents',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Lightweight Bubblewrap (bwrap) shell wrapper sandboxing terminal coding agents so file access is strictly confined to the active project directory.',
    highlights: [
      'Protects host OS & home directory files',
      'Minimal overhead Linux bwrap isolation',
      'Safe wrapper for autonomous CLI agents',
    ],
    tags: ['Sandbox', 'Security', 'Bubblewrap', 'CLI'],
  },

  // ---- Submitted Video & Media ----
  {
    id: 'repo-autoclip',
    name: 'AutoClip',
    slug: 'zhouxiaoka/autoclip',
    url: 'https://github.com/zhouxiaoka/autoclip',
    cloneUrl: 'https://github.com/zhouxiaoka/autoclip.git',
    kind: 'repo',
    domain: 'Video & Media',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Local-first open-source OpusClip alternative turning long podcasts, interviews, and courses into vertical shorts via AI transcripts + local FFmpeg rendering.',
    highlights: [
      'Supports MCP & Bring-Your-Own LLM keys',
      'Local FFmpeg rendering for TikTok/Reels/Shorts',
      'Dialogue-aware highlight detection',
    ],
    tags: ['Video', 'FFmpeg', 'Shorts', 'MCP'],
  },
  {
    id: 'repo-openshorts',
    name: 'OpenShorts',
    slug: 'mutonby/openshorts',
    url: 'https://github.com/mutonby/openshorts',
    cloneUrl: 'https://github.com/mutonby/openshorts.git',
    kind: 'repo',
    domain: 'Video & Media',
    source: 'Submitted',
    license: 'MIT',
    description:
      'Self-hosted AI clip generator turning long videos into 9:16 vertical shorts with moment detection, face tracking, animated subtitles, dubbing & MCP hooks.',
    highlights: [
      'Face tracking & dynamic animated captions',
      'Translation, dubbing & social publishing',
      'MCP endpoints for automated pipelines',
    ],
    tags: ['Shorts', 'Subtitles', 'Dubbing', 'MCP'],
  },
  {
    id: 'repo-haruna',
    name: 'Haruna Video Player (KDE)',
    slug: 'kde/haruna',
    url: 'https://invent.kde.org/multimedia/haruna',
    cloneUrl: 'https://invent.kde.org/multimedia/haruna.git',
    kind: 'repo',
    domain: 'Video & Media',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Modern open-source KDE video player built on Qt/QML and libmpv with yt-dlp streaming, customizable shortcuts, folder playlists, and chapter skipping.',
    highlights: [
      'Qt/QML frontend powered by libmpv',
      'Built-in yt-dlp online video playback',
      'Fast keyboard & mouse-button customization',
    ],
    tags: ['KDE', 'mpv', 'yt-dlp', 'Player'],
  },

  // ---- Submitted Voice & Audio ----
  {
    id: 'repo-haru',
    name: 'Haru Full-Duplex Speech',
    slug: 'higurashi-ai/Haru',
    url: 'https://github.com/higurashi-ai/Haru',
    cloneUrl: 'https://github.com/higurashi-ai/Haru.git',
    kind: 'repo',
    domain: 'Voice & Audio',
    source: 'Submitted',
    license: 'Apache-2.0',
    description:
      'Low-latency multilingual full-duplex spoken dialogue model built on Qwen that listens and speaks simultaneously on a 133ms beat with zero-shot voice cloning.',
    highlights: [
      'True full-duplex natural backchanneling',
      '133ms continuous audio frame cadence',
      'Zero-shot voice cloning from reference audio',
    ],
    tags: ['Full-Duplex', 'Speech', 'Qwen', 'Voice Clone'],
  },
  {
    id: 'repo-clearervoice',
    name: 'ClearerVoice-Studio',
    slug: 'SesameAILabs/ClearerVoice-Studio',
    url: 'https://github.com/SesameAILabs/ClearerVoice-Studio',
    cloneUrl: 'https://github.com/SesameAILabs/ClearerVoice-Studio.git',
    kind: 'repo',
    domain: 'Voice & Audio',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'AI speech processing toolkit featuring FRCRN and MossFormer2 models for denoising, speech separation, super-resolution, and target speaker extraction.',
    highlights: [
      'Speech enhancement & noise removal',
      'Speaker separation & target extraction',
      'Audio bandwidth super-resolution + metrics',
    ],
    tags: ['Audio', 'Denoise', 'MossFormer2', 'Speech'],
  },
  {
    id: 'repo-voicestudio',
    name: 'VoiceStudio',
    slug: 'debpalash/VoiceStudio',
    url: 'https://github.com/debpalash/VoiceStudio',
    cloneUrl: 'https://github.com/debpalash/VoiceStudio.git',
    kind: 'repo',
    domain: 'Voice & Audio',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Fully local open-source ElevenLabs alternative with voice cloning, voice design, video dubbing, transcription, dictation widgets, and audiobook creation.',
    highlights: [
      'Runs 100% locally on consumer hardware',
      'Voice cloning, design & audiobook studio',
      'Multilingual video dubbing & dictation',
    ],
    tags: ['TTS', 'Voice Clone', 'Dubbing', 'Local'],
  },

  // ---- Submitted Local AI, Data & Workspace ----
  {
    id: 'repo-ods',
    name: 'Osmantic Deployment System',
    slug: 'Osmantic/ODS',
    url: 'https://github.com/Osmantic/ODS',
    cloneUrl: 'https://github.com/Osmantic/ODS.git',
    kind: 'repo',
    domain: 'Local AI & Data',
    source: 'Submitted',
    license: 'Apache-2.0',
    description:
      'Single-command CLI stack turning Linux, macOS Apple Silicon, or Windows WSL2 into a private self-hosted AI server with LLMs, RAG, Open WebUI, image & voice.',
    highlights: [
      'One-command private AI server deployment',
      'Bundled RAG, vector DB & Open WebUI',
      'Zero complex Docker/port wiring',
    ],
    tags: ['Self-Host', 'RAG', 'CLI', 'Local AI'],
  },
  {
    id: 'repo-auto-ontology',
    name: 'NVIDIA Auto-Ontology',
    slug: 'NVIDIA/auto-ontology',
    url: 'https://github.com/NVIDIA/auto-ontology',
    cloneUrl: 'https://github.com/NVIDIA/auto-ontology.git',
    kind: 'repo',
    domain: 'Local AI & Data',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Python framework from NVIDIA that builds semantic business ontologies from database schemas and query history to power accurate Text-to-SQL AI agents.',
    highlights: [
      'Auto-maps schemas into business concepts',
      'CLI, REST API & MCP server interfaces',
      'Higher accuracy for agentic Text-to-SQL',
    ],
    tags: ['NVIDIA', 'Ontology', 'Text-to-SQL', 'MCP'],
  },
  {
    id: 'repo-odysseus',
    name: 'Odysseus Local AI Workspace',
    slug: 'odysseus-dev/odysseus',
    url: 'https://github.com/odysseus-dev/odysseus',
    cloneUrl: 'https://github.com/odysseus-dev/odysseus.git',
    kind: 'repo',
    domain: 'Local AI & Data',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Self-hosted, 100% local-first private AI workspace with multi-model chat (Ollama compatible), autonomous agents, and deep research capabilities.',
    highlights: [
      'Private zero-cloud subscription workspace',
      'Multi-model local chat & agent runner',
      'Built-in deep research workflows',
    ],
    tags: ['Local-First', 'Workspace', 'Ollama', 'Research'],
  },
  {
    id: 'repo-mailflare',
    name: 'Mailflare',
    slug: 'coworkinc/mailflare',
    url: 'https://github.com/coworkinc/mailflare',
    cloneUrl: 'https://github.com/coworkinc/mailflare.git',
    kind: 'repo',
    domain: 'Local AI & Data',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Self-hosted open-source email and workspace suite combining Cloudflare-ready mail delivery, calendars, contacts, and AI-assisted mail workflows.',
    highlights: [
      'Team email, calendars & contacts suite',
      'Designed for Cloudflare serverless stack',
      'AI mail assistant integrations',
    ],
    tags: ['Email', 'Workspace', 'Cloudflare', 'Self-Host'],
  },

  // ---- Curated Bonus Free Open-Source Stack ----
  {
    id: 'repo-ollama',
    name: 'Ollama',
    slug: 'ollama/ollama',
    url: 'https://github.com/ollama/ollama',
    cloneUrl: 'https://github.com/ollama/ollama.git',
    kind: 'repo',
    domain: 'Local AI & Data',
    source: 'Curated',
    license: 'MIT',
    description:
      'Lightweight local runtime to download, manage, and serve open-weight LLMs (Llama, Qwen, DeepSeek, Gemma) offline on consumer GPUs & Apple Silicon.',
    highlights: [
      'Powering ALO SOL & Odysseus local modes',
      'Simple CLI & OpenAI-compatible API',
      'Fast local quantization & GPU offload',
    ],
    tags: ['LLM', 'Local', 'Offline', 'Runtime'],
  },
  {
    id: 'repo-open-webui',
    name: 'Open WebUI',
    slug: 'open-webui/open-webui',
    url: 'https://github.com/open-webui/open-webui',
    cloneUrl: 'https://github.com/open-webui/open-webui.git',
    kind: 'repo',
    domain: 'Local AI & Data',
    source: 'Curated',
    license: 'Open Source',
    description:
      'Feature-rich self-hosted AI web interface working offline with Ollama and OpenAI-compatible gateways like OmniRoute, including RAG & voice chat.',
    highlights: [
      'Drop-in chat UI for Ollama & OmniRoute',
      'Built-in document RAG & web search',
      'Pipelines, tools & multi-user controls',
    ],
    tags: ['UI', 'RAG', 'Ollama', 'Self-Host'],
  },
  {
    id: 'repo-mcp-servers',
    name: 'MCP Reference Servers',
    slug: 'modelcontextprotocol/servers',
    url: 'https://github.com/modelcontextprotocol/servers',
    cloneUrl: 'https://github.com/modelcontextprotocol/servers.git',
    kind: 'repo',
    domain: 'Browser & MCP',
    source: 'Curated',
    license: 'MIT',
    description:
      'Official collection of Model Context Protocol (MCP) reference servers connecting AI agents securely to filesystems, git, memory, fetch, and databases.',
    highlights: [
      'Official MCP reference implementations',
      'Filesystem, Git, Memory & Fetch tools',
      'Pairs with OpenShorts, AutoClip & IDEs',
    ],
    tags: ['MCP', 'Tools', 'Standard', 'Official'],
  },
  {
    id: 'repo-playwright-mcp',
    name: 'Microsoft Playwright MCP',
    slug: 'microsoft/playwright-mcp',
    url: 'https://github.com/microsoft/playwright-mcp',
    cloneUrl: 'https://github.com/microsoft/playwright-mcp.git',
    kind: 'repo',
    domain: 'Browser & MCP',
    source: 'Curated',
    license: 'Apache-2.0',
    description:
      'Official Playwright MCP server giving AI agents fast, deterministic browser automation via structured accessibility snapshots without heavy vision parsing.',
    highlights: [
      'Structured DOM accessibility snapshots',
      'Deterministic click, fill & test flows',
      'Zero-vision-token web navigation',
    ],
    tags: ['Playwright', 'MCP', 'Browser', 'Testing'],
  },
  {
    id: 'repo-browser-use',
    name: 'Browser-Use',
    slug: 'browser-use/browser-use',
    url: 'https://github.com/browser-use/browser-use',
    cloneUrl: 'https://github.com/browser-use/browser-use.git',
    kind: 'repo',
    domain: 'Browser & MCP',
    source: 'Curated',
    license: 'MIT',
    description:
      'Open-source framework letting LLMs navigate, click, extract data, and automate complex multi-step workflows across real web browsers.',
    highlights: [
      'Complements ego-lite & Playwright MCP',
      'LLM-agnostic Python browser agent',
      'Great for scraping, QA & web tasks',
    ],
    tags: ['Browser', 'Agent', 'Automation', 'Python'],
  },
  {
    id: 'repo-aider',
    name: 'Aider',
    slug: 'Aider-AI/aider',
    url: 'https://github.com/Aider-AI/aider',
    cloneUrl: 'https://github.com/Aider-AI/aider.git',
    kind: 'repo',
    domain: 'Coding Agents',
    source: 'Curated',
    license: 'Apache-2.0',
    description:
      'Git-aware terminal AI pair programmer supporting local Ollama models and cloud APIs with automatic atomic git commits and repo-map awareness.',
    highlights: [
      'Clean atomic git commits per change',
      'Whole-repo AST map for multi-file edits',
      'Works with OmniRoute & local LLMs',
    ],
    tags: ['Terminal', 'Git', 'Pair Program', 'CLI'],
  },
  {
    id: 'repo-openhands',
    name: 'OpenHands',
    slug: 'All-Hands-AI/OpenHands',
    url: 'https://github.com/All-Hands-AI/OpenHands',
    cloneUrl: 'https://github.com/All-Hands-AI/OpenHands.git',
    kind: 'repo',
    domain: 'Coding Agents',
    source: 'Curated',
    license: 'MIT',
    description:
      'Autonomous self-hosted software engineering agent platform running inside Docker sandboxes to edit codebases, run shells, and browse docs.',
    highlights: [
      'Docker-isolated autonomous dev sandbox',
      'Repository-level refactoring & bug fixes',
      'Open-source alternative to cloud agents',
    ],
    tags: ['Autonomous', 'Docker', 'Sandbox', 'SWE'],
  },
  {
    id: 'repo-cline',
    name: 'Cline',
    slug: 'cline/cline',
    url: 'https://github.com/cline/cline',
    cloneUrl: 'https://github.com/cline/cline.git',
    kind: 'repo',
    domain: 'Coding Agents',
    source: 'Curated',
    license: 'Apache-2.0',
    description:
      'Popular open-source VS Code agentic coding extension with human-in-the-loop terminal/file approvals, MCP support, and OmniRoute/Ollama compatibility.',
    highlights: [
      'Explicit approval for commands & diffs',
      'Native MCP marketplace integration',
      'BYOK & local model ready',
    ],
    tags: ['VS Code', 'MCP', 'Extension', 'Agent'],
  },
  {
    id: 'repo-voicelayer',
    name: 'VoiceLayer MCP',
    slug: 'etanhey/voicelayer',
    url: 'https://github.com/etanhey/voicelayer',
    cloneUrl: 'https://github.com/etanhey/voicelayer.git',
    kind: 'repo',
    domain: 'Voice & Audio',
    source: 'Curated',
    license: 'Open Source',
    description:
      'Local Voice I/O MCP server pairing whisper.cpp transcription and free edge-tts so you can talk to coding agents with sub-1.5s latency.',
    highlights: [
      'Local whisper.cpp STT + fast TTS',
      'Hands-free voice loop over MCP',
      'Drop-in companion for ALO AI workflows',
    ],
    tags: ['MCP', 'Whisper', 'Voice I/O', 'Local'],
  },
  {
    id: 'repo-voicesmith-mcp',
    name: 'VoiceSmith MCP',
    slug: 'shshalom/voicesmith-mcp',
    url: 'https://github.com/shshalom/voicesmith-mcp',
    cloneUrl: 'https://github.com/shshalom/voicesmith-mcp.git',
    kind: 'repo',
    domain: 'Voice & Audio',
    source: 'Curated',
    license: 'Open Source',
    description:
      'Fully offline local voice interface for coding assistants powered by Kokoro ONNX and faster-whisper with 54 voices and instant Escape barge-in.',
    highlights: [
      '54 offline Kokoro ONNX neural voices',
      'Instant Escape interrupt mid-speech',
      'Native menu-bar/desktop voice widget',
    ],
    tags: ['Kokoro', 'Whisper', 'Offline', 'MCP'],
  },
  {
    id: 'repo-anubhav-jarvis',
    name: 'Jarvis AI Assistant (Anubhav Chaturvedi)',
    slug: 'AnubhavChaturvedi-GitHub/jarvis-ai-assistant',
    url: 'https://github.com/AnubhavChaturvedi-GitHub',
    cloneUrl: 'https://github.com/AnubhavChaturvedi-GitHub/jarvis-ai-assistant.git',
    kind: 'repo',
    domain: 'Voice & Audio',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Python voice-controlled J.A.R.V.I.S. assistant reference: conversational co-brain memory, desktop & WhatsApp automation, live web search, image generation, and computer vision.',
    highlights: [
      'Intent router (jarvis.py) + conversational co-brain memory',
      'Live web search, vision camera & WhatsApp automation',
      'Voice STT/TTS loop inspiring Zara command routing',
    ],
    tags: ['Jarvis', 'Voice', 'Vision', 'Automation'],
  },
  {
    id: 'repo-erictechpro-hub',
    name: 'EricTechPro Agent Loops (super-board, loop-maker, jarvis)',
    slug: 'EricTechPro?tab=repositories',
    url: 'https://github.com/EricTechPro?tab=repositories',
    kind: 'repo',
    domain: 'AI Agents & Swarms',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Autonomous build→QA→review agent loops (super-board, loop-maker), screen-aware voice Jarvis, playwright-qa-cli, and modular startup-claude-skills workflows.',
    highlights: [
      'super-board autonomous build → QA → review loop',
      'loop-maker verifier + state file + HITL gate scaffolder',
      'playwright-qa-cli & screen-aware Jarvis workflows',
    ],
    tags: ['Agent Loops', 'QA', 'Jarvis', 'Skills'],
  },
  {
    id: 'repo-topic-agent-ide',
    name: 'GitHub Topic: Agent IDE (OpenCode, Nimbalyst, iCode)',
    slug: 'topics/agent-ide',
    url: 'https://github.com/topics/agent-ide',
    kind: 'repo',
    domain: 'Coding Agents',
    source: 'Submitted',
    license: 'Open Source',
    description:
      'Open-source agentic coding IDE ecosystem featuring OpenCode, Nimbalyst (clodex-ide), iCode Workbench parallel Git worktrees, and standardized mcp.json servers.',
    highlights: [
      'Parallel coding agent fleets isolated by Git worktrees',
      'Local-first SQLite state & multi-model BYOK routing',
      'Standardized MCP (mcp.json) tool integration',
    ],
    tags: ['Agent IDE', 'MCP', 'Worktrees', 'BYOK'],
  },
];

export const OPEN_SOURCE_REPOS: OpenSourceEntry[] = dedupeByUrl([
  ...BASE_OPEN_SOURCE_REPOS,
  ...EXTENDED_REPOS,
  ...UBUNTU_SOURCE_REPOS,
  ...SUBMITTED_KNOWLEDGE_SECURITY_REPOS,
  ...WEEKLY_TOP20_REPOS,
]);

export const ALL_BUILDONAUT_LINKS: BuildonautLinkItem[] = [
  {
    id: 'yt-videos',
    group: 'Channel',
    label: 'Buildonaut YouTube Videos',
    url: 'https://www.youtube.com/@Buildonaut-AI/videos',
    note: 'Complete video library (@Buildonaut-AI)',
  },
  {
    id: 'yt-home',
    group: 'Channel',
    label: 'Buildonaut Channel Home',
    url: 'https://www.youtube.com/@Buildonaut-AI',
    note: '"Building things I wish existed."',
  },
  {
    id: 'gh-profile',
    group: 'GitHub',
    label: 'titechprabhasolutions (All Repos)',
    url: 'https://github.com/titechprabhasolutions?tab=repositories',
    note: 'Creator GitHub repositories tab (Buildonaut)',
  },
  {
    id: 'gh-alo-ai',
    group: 'GitHub',
    label: 'ALO AI Desktop Source',
    url: 'https://github.com/titechprabhasolutions/Brahma-AI',
    note: 'Windows JARVIS personal AI assistant repo',
  },
  {
    id: 'gh-alo-echo',
    group: 'GitHub',
    label: 'ALO Echo Source',
    url: 'https://github.com/titechprabhasolutions/Brahma-Echo',
    note: '5-min ULTRON voice-first desktop assistant repo',
  },
  {
    id: 'gh-alo-evo',
    group: 'GitHub',
    label: 'ALO Evo V3 Source',
    url: 'https://github.com/titechprabhasolutions/Brahma-Ai-Evo',
    note: 'Self-evolving Ultron V3 autonomous assistant repo',
  },
  {
    id: 'gh-alo-sol',
    group: 'GitHub',
    label: 'ALO SOL Source',
    url: 'https://github.com/titechprabhasolutions/Brahma-sol',
    note: '100% local 3D WebGL + Ollama + Kokoro companion repo',
  },
  {
    id: 'gh-chrome-os',
    group: 'GitHub',
    label: 'ALO Modular Chrome OS',
    url: 'https://github.com/titechprabhasolutions/Brahma-AI---Modular-Chrome-OS',
    note: 'Study / Gaming / Dev AI browser command center repo',
  },
  {
    id: 'gh-ego-lite',
    group: 'Ecosystem',
    label: 'citrolabs/ego-lite',
    url: 'https://github.com/citrolabs/ego-lite',
    note: 'Open-source Chromium browser for AI agents',
  },
  {
    id: 'site-hangar',
    group: 'Live Sites',
    label: 'Buildonaut Hangar (Netlify)',
    url: 'https://buildonaut-yt.netlify.app',
    note: 'Central project hub, blueprints & packs',
  },
  {
    id: 'site-evo',
    group: 'Live Sites',
    label: 'ALO Evo Portal',
    url: 'https://brahma-evo.online/',
    note: 'Official Evo V3 web portal',
  },
  {
    id: 'site-sol',
    group: 'Live Sites',
    label: 'ALO SOL Portal',
    url: 'https://brahma-sol.online/',
    note: 'Official local 3D companion portal',
  },
  {
    id: 'site-aistudio',
    group: 'Ecosystem',
    label: 'Google AI Studio API Keys',
    url: 'https://aistudio.google.com/apikey',
    note: 'Key setup referenced in ALO AI READMEs',
  },
  {
    id: 'comm-discord',
    group: 'Community',
    label: 'Buildonaut Discord Server',
    url: 'https://discord.gg/gEYmJKKtq3',
    note: 'Community support, setups & builds',
  },
  {
    id: 'comm-ig',
    group: 'Community',
    label: 'Instagram (@buildonaut.dev)',
    url: 'https://www.instagram.com/buildonaut.dev/',
    note: 'Short demos & project updates',
  },
  ...OPEN_SOURCE_SKILLS.map<BuildonautLinkItem>((s) => ({
    id: `link-${s.id}`,
    group: 'Agent Skills',
    label: s.name,
    url: s.url,
    note: `${s.source} · ${s.slug}`,
  })),
  ...OPEN_SOURCE_REPOS.filter(
    (r) => r.id !== 'repo-titech-all' && r.id !== 'repo-brahma-ai-evo',
  ).map<BuildonautLinkItem>((r) => ({
    id: `link-${r.id}`,
    group: 'Open Source',
    label: r.name,
    url: r.url,
    note: `${r.domain} · ${r.slug}`,
  })),
];

export function buildCombinedSummaryMarkdown(): string {
  const lines: string[] = [
    '# ALO AI Hangar — Combined Buildonaut, Agent Skills & Open-Source Blueprint',
    '',
    `YouTube Channel: ${BUILDONAUT_CHANNEL_URL}`,
    'GitHub Profile: https://github.com/titechprabhasolutions?tab=repositories',
    'Project Hangar: https://buildonaut-yt.netlify.app',
    '',
    '## All Videos & Combined ALO AI OS Modules',
    '',
  ];

  for (const p of BUILDONAUT_PROJECTS) {
    lines.push(`### ${p.index + 1}. ${p.title}`);
    lines.push(`- **Video:** ${p.videoTitle}`);
    lines.push(`- **Role in Combined ALO AI OS:** ${p.roleInCombinedOS}`);
    lines.push(`- **Stack:** ${p.stack}`);
    lines.push(`- **Watch:** ${p.videoUrl}`);
    if (p.repoUrl) lines.push(`- **Repo:** ${p.repoUrl}`);
    if (p.siteUrl) lines.push(`- **Site:** ${p.siteUrl}`);
    lines.push('');
  }

  lines.push('## AI Agent Skills Library', '');
  for (const s of OPEN_SOURCE_SKILLS) {
    lines.push(`- **${s.name}** (${s.source}) — ${s.url}`);
    lines.push(`  ${s.description}`);
  }
  lines.push('');

  lines.push('## Free Open-Source GitHub & GitLab Repositories', '');
  for (const r of OPEN_SOURCE_REPOS) {
    lines.push(`- **${r.name}** [${r.domain} · ${r.source}] — ${r.url}`);
    lines.push(`  ${r.description}`);
  }
  lines.push('');

  lines.push('## Complete Verified Link Index', '');
  for (const link of ALL_BUILDONAUT_LINKS) {
    lines.push(`- **${link.label}** (${link.group}): ${link.url} — ${link.note}`);
  }

  return lines.join('\n');
}
