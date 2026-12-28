import {
  ALL_BUILDONAUT_LINKS,
  BUILDONAUT_CHANNEL_URL,
  BUILDONAUT_PROJECTS,
  BuildonautProject,
  CATEGORIES,
  CategoryId,
  DirectoryTab,
  OPEN_SOURCE_REPOS,
  OPEN_SOURCE_SKILLS,
  OpenSourceEntry,
  RepoDomain,
  RepoSource,
  StationId,
  WORKSTATION_PLATFORMS,
  buildCombinedSummaryMarkdown,
} from '../data/buildonautData.ts';
import {
  ALO_EVO_UBUNTU_PILLARS,
  EVO_COMPARISON_MATRIX,
  UBUNTU_ARTIFACTS,
  UBUNTU_SOURCE_REPOS,
  UbuntuArtifactId,
  UbuntuEvoOptions,
  buildSelfExtractingBundle,
  generateUbuntuArtifact,
} from '../data/ubuntuEvoData.ts';
import {
  DUAL_TEAM_BLUEPRINT,
  EASY_UBUNTU_COMMANDS,
  SUBMITTED_KNOWLEDGE_SECURITY_REPOS,
} from '../data/knowledgeAndTeamsData.ts';
import {
  ENTERPRISE_ISOLATION_TIERS,
  ProjectVariantTask,
  UbuntuProjectProfile,
  createVariantTask,
  loadUbuntuProjects,
  nextProjectMcpPort,
  sanitizeProjectSlug,
  saveUbuntuProjects,
} from '../data/projectIsolationData.ts';
import {
  WeeklyTop20State,
  WeeklyTopicGroup,
  buildWeeklyTop20Markdown,
  fetchLiveWeeklyTop20,
  isWeeklyCacheStale,
  loadWeeklyTop20State,
} from '../data/weeklyTop20Data.ts';
import type { AmbientMode } from '../procedural/audio.ts';
import {
  TelemetryService,
  TelemetrySnapshot,
  formatUptime,
} from '../services/TelemetryService.ts';
import {
  GroundedSource,
  createMcpProject,
  fetchMcpProjects,
  invokeMcpNamespace,
} from '../services/AssistantClient.ts';
import type { VoiceLang, VoiceStatus } from '../services/VoiceAgent.ts';
import { renderBrahmaDashboard } from './BrahmaDashboardView.ts';
import { renderCommandHub } from './CommandHubView.ts';
import { renderBrahmaView } from './BrahmaView.ts';
import { TelemetryChartsMount } from './TelemetryCharts.ts';

export interface HudOverlayCallbacks {
  onPrev: () => void;
  onNext: () => void;
  onSelectProject: (id: string) => void;
  onFilterChange: (category: CategoryId) => void;
  onTeleportStation: (stationId: StationId) => void;
  onCycleStation: () => void;
  onPulseCore: () => void;
  onToggleMute: () => boolean;
  onCycleAmbient: () => AmbientMode;
  onToggleMic: () => void;
  onToggleLang: () => void;
  onSubmitCommand: (text: string) => void;
  onToggleSpeak: () => void;
  onMenuClick: () => void;
  onScreenCapture: () => void;
  onFileUpload: (file: File) => void;
}

/**
 * Viewport-first 2D HTML overlay HUD for ALO AI Hangar XR:
 * - Minimal top-left ALO AI badge with live catalog counts
 * - Collapsible unified bottom dock (solid/rgba, zero backdrop-filter over WebGL)
 * - Tabbed Combined Directory modal covering Videos, Agent Skills, Open-Source Repos & All Links
 */
export class HudOverlay {
  private readonly root: HTMLDivElement;
  private readonly dockWrapper: HTMLDivElement;
  private readonly dockToggleBtn: HTMLButtonElement;
  private readonly activeCatEl: HTMLDivElement;
  private readonly activeNameEl: HTMLDivElement;
  private readonly teleportBtn: HTMLButtonElement;
  private readonly videoLinkEl: HTMLAnchorElement;
  private readonly repoLinkEl: HTMLAnchorElement;
  private readonly siteLinkEl: HTMLAnchorElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly ambientBtn: HTMLButtonElement;
  private readonly micBtn: HTMLButtonElement;
  private readonly langBtn: HTMLButtonElement;
  private readonly statusSubEl: HTMLDivElement;
  private readonly commandInput: HTMLInputElement;
  private readonly speakBtn: HTMLButtonElement;
  private readonly aiCard: HTMLDivElement;
  private readonly aiCardLabel: HTMLSpanElement;
  private readonly aiCardBody: HTMLDivElement;
  private readonly aiCardSources: HTMLDivElement;
  private readonly modalBackdrop: HTMLDivElement;
  private readonly dirTabsContainer: HTMLDivElement;
  private readonly searchInput: HTMLInputElement;
  private readonly filterTabsContainer: HTMLDivElement;
  private readonly modalBody: HTMLDivElement;
  private readonly toastEl: HTMLDivElement;
  private voiceLang: VoiceLang = 'bn-BD';
  private voiceStatus: VoiceStatus = 'idle';

  private readonly callbacks: HudOverlayCallbacks;
  private currentProject: BuildonautProject = BUILDONAUT_PROJECTS[0];
  private currentStationId: StationId = WORKSTATION_PLATFORMS[0].id;
  private activeTab: DirectoryTab = 'videos';
  private modalCategory: CategoryId = 'all';
  private repoSourceFilter: 'all' | RepoSource = 'all';
  private repoDomainFilter: 'all' | RepoDomain = 'all';
  private linkGroupFilter = 'all';
  private activeUbuntuArtifact: UbuntuArtifactId = 'install';
  private ubuntuOptions: UbuntuEvoOptions = {
    includeVoiceStack: true,
    includeBrowserMcp: true,
    includeOllama: true,
    includeVectorQueue: true,
    includeTelegramBridge: true,
    strictSandbox: true,
  };
  private weeklyState: WeeklyTop20State = loadWeeklyTop20State();
  private weeklyTopicFilter: WeeklyTopicGroup = 'All';
  private isRefreshingWeekly = false;
  private readonly telemetry: TelemetryService;
  private readonly chartsMount = new TelemetryChartsMount();
  private telemetryUnsub: (() => void) | null = null;
  private healthModeBadgeEl: HTMLSpanElement | null = null;
  private healthErrorEl: HTMLDivElement | null = null;
  private healthKpiEls: Record<string, HTMLSpanElement> = {};
  private healthServiceGridEl: HTMLDivElement | null = null;
  private liveUrlDraft = '';
  private liveTokenDraft = '';
  private projects: UbuntuProjectProfile[] = loadUbuntuProjects();
  private lockedProjectId: string | null = null;
  private isCollapsed = true;
  private isModalOpen = false;
  private toastTimer = 0;

  constructor(callbacks: HudOverlayCallbacks, telemetry?: TelemetryService) {
    this.callbacks = callbacks;
    this.telemetry = telemetry ?? new TelemetryService();

    this.root = document.createElement('div');
    this.root.id = 'bh-hud-root';

    // Top-left ultra-minimal ALO AI live badge (zero clutter)
    const badge = document.createElement('div');
    badge.className = 'bh-top-badge';
    const mark = document.createElement('div');
    mark.className = 'bh-brand-mark';
    mark.textContent = 'Z';
    const brandText = document.createElement('div');
    const brandTitle = document.createElement('div');
    brandTitle.className = 'bh-brand-title';
    brandTitle.textContent = 'Zara · ALO AI';
    this.statusSubEl = document.createElement('div');
    this.statusSubEl.className = 'bh-brand-sub';
    this.statusSubEl.textContent = 'আলামিন অ্যাসিস্ট্যান্ট জারা · Live';
    brandText.append(brandTitle, this.statusSubEl);
    badge.append(mark, brandText);
    this.root.appendChild(badge);

    // Sleek minimal bottom Voice Bar (full dock hidden by default to keep scene clean)
    this.dockWrapper = document.createElement('div');
    this.dockWrapper.className = 'bh-dock-wrapper is-minimal';

    this.dockToggleBtn = document.createElement('button');
    this.dockToggleBtn.className = 'bh-dock-toggle is-hidden';
    this.dockToggleBtn.type = 'button';
    this.dockToggleBtn.textContent = '▴ More (H)';
    this.dockToggleBtn.addEventListener('click', () => {
      this.callbacks.onMenuClick();
      this.toggleCollapse();
    });

    // Primary calm live voice bar (Bangla + English hands-free)
    const voiceBar = document.createElement('form');
    voiceBar.className = 'bh-voice-bar';
    voiceBar.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.commandInput.value.trim();
      if (!text) return;
      this.commandInput.value = '';
      this.callbacks.onMenuClick();
      this.callbacks.onSubmitCommand(text);
    });

    this.langBtn = this.makeBtn(
      'বাংলা',
      'Switch live voice language between বাংলা and English',
      'bh-btn bh-lang-btn',
      () => {
        this.callbacks.onMenuClick();
        this.callbacks.onToggleLang();
      },
    );

    this.micBtn = this.makeBtn(
      'বলুন',
      'Start / pause continuous hands-free live voice (V)',
      'bh-btn bh-mic-btn',
      () => {
        this.callbacks.onMenuClick();
        this.callbacks.onToggleMic();
      },
    );

    this.commandInput = document.createElement('input');
    this.commandInput.type = 'text';
    this.commandInput.className = 'bh-voice-input';
    this.commandInput.placeholder = 'বাংলা বা ইংরেজিতে বলুন... (e.g. "পালস", "উবুন্টু দেখাও", "hello")';
    this.commandInput.setAttribute('aria-label', 'ALO AI live voice command');

    const menuBtn = this.makeBtn(
      '⋯ Menu',
      'Open full ALO AI menu, Ubuntu Evo server, Skills & Repos (M / L)',
      'bh-btn bh-menu-pill',
      () => {
        this.callbacks.onMenuClick();
        this.openDirectory('ubuntu');
      },
    );

    this.speakBtn = this.makeBtn(
      '🔊',
      'Toggle Zara spoken verbal confirmation',
      'bh-btn bh-tool-icon',
      () => {
        this.callbacks.onMenuClick();
        this.callbacks.onToggleSpeak();
      },
    );
    this.speakBtn.setAttribute('aria-label', 'Toggle spoken replies');

    // Sleek minimal AI Response Card (hidden when idle so main screen stays clutter-free)
    this.aiCard = document.createElement('div');
    this.aiCard.className = 'bh-ai-card';
    const aiHead = document.createElement('div');
    aiHead.className = 'bh-ai-card-head';
    this.aiCardLabel = document.createElement('span');
    this.aiCardLabel.className = 'bh-ai-card-label';
    this.aiCardLabel.textContent = 'Zara · ALO AI';
    const aiClose = document.createElement('button');
    aiClose.type = 'button';
    aiClose.className = 'bh-ai-close';
    aiClose.textContent = '×';
    aiClose.title = 'Hide response card';
    aiClose.addEventListener('click', () => this.hideAssistantCard());
    aiHead.append(this.aiCardLabel, aiClose);
    this.aiCardBody = document.createElement('div');
    this.aiCardBody.className = 'bh-ai-body';
    this.aiCardSources = document.createElement('div');
    this.aiCardSources.className = 'bh-ai-sources';
    this.aiCard.append(aiHead, this.aiCardBody, this.aiCardSources);

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*,.txt,.md,.json,.py,.ts,.tsx,.js,.jsx,.css,.html,.csv,.log,.yml,.yaml,.sh,.ino';
    fileInput.style.display = 'none';
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (file) this.callbacks.onFileUpload(file);
      fileInput.value = '';
    });

    const screenBtn = this.makeBtn(
      '👁',
      'Screen Intelligence — capture & analyze your screen with Zara',
      'bh-btn bh-tool-icon',
      () => {
        this.callbacks.onMenuClick();
        this.callbacks.onScreenCapture();
      },
    );
    const fileBtn = this.makeBtn(
      '📎',
      'File Handling — upload image, code, or log for Zara to analyze',
      'bh-btn bh-tool-icon',
      () => {
        this.callbacks.onMenuClick();
        fileInput.click();
      },
    );

    voiceBar.append(this.langBtn, this.micBtn, this.commandInput, this.speakBtn, screenBtn, fileBtn, menuBtn, fileInput);
    this.dockWrapper.append(this.dockToggleBtn, this.aiCard, voiceBar);

    const dock = document.createElement('div');
    dock.className = 'bh-dock is-hidden';

    // Section 1: Navigation & Active Module
    const navSec = document.createElement('div');
    navSec.className = 'bh-dock-section';

    const prevBtn = this.makeBtn('‹', 'Previous module (←)', 'bh-btn is-icon', () => {
      this.callbacks.onMenuClick();
      this.callbacks.onPrev();
    });
    const nextBtn = this.makeBtn('›', 'Next module (→)', 'bh-btn is-icon', () => {
      this.callbacks.onMenuClick();
      this.callbacks.onNext();
    });

    const meta = document.createElement('div');
    meta.className = 'bh-active-meta';
    this.activeCatEl = document.createElement('div');
    this.activeCatEl.className = 'bh-active-cat';
    this.activeNameEl = document.createElement('div');
    this.activeNameEl.className = 'bh-active-name';
    meta.append(this.activeCatEl, this.activeNameEl);

    navSec.append(prevBtn, meta, nextBtn);

    // Section 2: Direct Real Hyperlinks (safe <a> tags, never window.open)
    const linkSec = document.createElement('div');
    linkSec.className = 'bh-dock-section';

    this.videoLinkEl = this.makeAnchor('Watch Video', BUILDONAUT_CHANNEL_URL);
    this.repoLinkEl = this.makeAnchor(
      'Source Repo',
      'https://github.com/titechprabhasolutions?tab=repositories',
    );
    this.siteLinkEl = this.makeAnchor('Live Site', 'https://buildonaut-yt.netlify.app');
    linkSec.append(this.videoLinkEl, this.repoLinkEl, this.siteLinkEl);

    // Section 3: Teleportation, Pulse, Skills & Directory, Audio
    const actionSec = document.createElement('div');
    actionSec.className = 'bh-dock-section';

    this.teleportBtn = this.makeBtn(
      'Pad: Bridge',
      'Teleport to next workstation platform (T)',
      'bh-btn',
      () => {
        this.callbacks.onMenuClick();
        this.callbacks.onCycleStation();
      },
    );
    const pulseBtn = this.makeBtn('Pulse ALO', 'Trigger ALO AI Core pulse (Space)', 'bh-btn', () =>
      this.callbacks.onPulseCore(),
    );
    const skillsBtn = this.makeBtn(
      `Skills (${OPEN_SOURCE_SKILLS.length})`,
      'Open Agent Skills Library (S)',
      'bh-btn',
      () => {
        this.callbacks.onMenuClick();
        this.openDirectory('skills');
      },
    );
    const ubuntuBtn = this.makeBtn(
      'Ubuntu Evo',
      'Open ALO AI Evo Ubuntu Server OS builder & deployment kit (E)',
      'bh-btn is-primary',
      () => {
        this.callbacks.onMenuClick();
        this.openDirectory('ubuntu');
      },
    );
    const dirBtn = this.makeBtn(
      'All Repos',
      'Open full combined ALO AI, Skills & GitHub directory (L)',
      'bh-btn',
      () => {
        this.callbacks.onMenuClick();
        this.openDirectory('repos');
      },
    );
    const weeklyBtn = this.makeBtn(
      'Top 20',
      'Open Weekly Top 20 free open-source GitHub Radar (W)',
      'bh-btn',
      () => {
        this.callbacks.onMenuClick();
        this.openDirectory('weekly');
      },
    );
    this.ambientBtn = this.makeBtn(
      'Hum: On',
      'Cycle ambient hangar hums: On / Deep / Off (U)',
      'bh-btn',
      () => {
        const mode = this.callbacks.onCycleAmbient();
        this.setAmbientMode(mode);
        this.callbacks.onMenuClick();
      },
    );
    this.muteBtn = this.makeBtn('Sound', 'Toggle spatial Web Audio feedback (M)', 'bh-btn', () => {
      const muted = this.callbacks.onToggleMute();
      this.setMuted(muted);
      if (!muted) this.callbacks.onMenuClick();
    });

    actionSec.append(
      this.teleportBtn,
      pulseBtn,
      ubuntuBtn,
      weeklyBtn,
      skillsBtn,
      dirBtn,
      this.ambientBtn,
      this.muteBtn,
    );

    dock.append(navSec, this.makeDivider(), linkSec, this.makeDivider(), actionSec, this.speakBtn);
    this.dockWrapper.appendChild(dock);
    this.root.appendChild(this.dockWrapper);

    // Full Combined Directory Modal
    this.modalBackdrop = document.createElement('div');
    this.modalBackdrop.className = 'bh-modal-backdrop';
    this.modalBackdrop.addEventListener('click', (e) => {
      if (e.target === this.modalBackdrop) {
        this.callbacks.onMenuClick();
        this.closeDirectory();
      }
    });

    const modal = document.createElement('div');
    modal.className = 'bh-modal';

    const header = document.createElement('div');
    header.className = 'bh-modal-header';

    const titleGroup = document.createElement('div');
    titleGroup.className = 'bh-modal-title-group';
    const h2 = document.createElement('h2');
    h2.textContent = 'ALO AI Hangar — Combined Skills & Open-Source Hub';
    const p = document.createElement('p');
    p.textContent =
      `${BUILDONAUT_PROJECTS.length} Buildonaut builds · ${OPEN_SOURCE_SKILLS.length} AI Agent Skill packs · ${OPEN_SOURCE_REPOS.length} GitHub/GitLab repos · ${ALL_BUILDONAUT_LINKS.length} verified links.`;
    titleGroup.append(h2, p);

    const headerActions = document.createElement('div');
    headerActions.className = 'bh-dock-section';
    const copyAllBtn = this.makeBtn(
      'Copy Full Blueprint',
      'Copy combined ALO AI, Skills & GitHub Markdown blueprint',
      'bh-btn is-primary',
      () => {
        this.callbacks.onMenuClick();
        this.copyText(buildCombinedSummaryMarkdown(), 'Copied full blueprint!');
      },
    );
    const closeBtn = this.makeBtn('Close (Esc)', 'Close directory', 'bh-btn', () => {
      this.callbacks.onMenuClick();
      this.closeDirectory();
    });
    headerActions.append(copyAllBtn, closeBtn);
    header.append(titleGroup, headerActions);

    // Primary top-level view tabs
    this.dirTabsContainer = document.createElement('div');
    this.dirTabsContainer.className = 'bh-dir-tabs';
    const dirTabs: { id: DirectoryTab; label: string }[] = [
      { id: 'brahma', label: 'Brahma Core (31)' },
      { id: 'hub', label: 'Command Hub (9)' },
      { id: 'brahma', label: 'ALO BRAHMA 🛡️' },
      { id: 'ubuntu', label: 'ALO Evo (Ubuntu Server)' },
      { id: 'weekly', label: 'Weekly Top 20' },
      { id: 'videos', label: `Builds & Videos (${BUILDONAUT_PROJECTS.length})` },
      { id: 'skills', label: `Agent Skills (${OPEN_SOURCE_SKILLS.length})` },
      { id: 'repos', label: `Open-Source Repos (${OPEN_SOURCE_REPOS.length})` },
      { id: 'links', label: `All Links (${ALL_BUILDONAUT_LINKS.length})` },
    ];
    for (const def of dirTabs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `bh-dir-tab${def.id === this.activeTab ? ' is-active' : ''}`;
      btn.dataset.tab = def.id;
      btn.textContent = def.label;
      btn.addEventListener('click', () => {
        this.callbacks.onMenuClick();
        this.activeTab = def.id;
        this.updateDirTabStyles();
        this.renderSubFilters();
        this.renderDirectory();
      });
      this.dirTabsContainer.appendChild(btn);
    }

    // Search + contextual sub-filters row
    const controls = document.createElement('div');
    controls.className = 'bh-modal-controls';

    this.searchInput = document.createElement('input');
    this.searchInput.type = 'search';
    this.searchInput.className = 'bh-search-input';
    this.searchInput.placeholder =
      'Search videos, skills, repos, tools (e.g. omniroute, orca, Haru, Ollama, MCP)...';
    this.searchInput.addEventListener('input', () => this.renderDirectory());

    this.filterTabsContainer = document.createElement('div');
    this.filterTabsContainer.className = 'bh-filter-row';

    controls.append(this.searchInput, this.filterTabsContainer);

    this.modalBody = document.createElement('div');
    this.modalBody.className = 'bh-modal-body';

    modal.append(header, this.dirTabsContainer, controls, this.modalBody);
    this.modalBackdrop.appendChild(modal);
    this.root.appendChild(this.modalBackdrop);

    // Toast feedback element (static, no pulse animations)
    this.toastEl = document.createElement('div');
    this.toastEl.className = 'bh-toast';
    this.root.appendChild(this.toastEl);

    document.body.appendChild(this.root);

    this.setActiveProject(BUILDONAUT_PROJECTS[0]);
    this.renderSubFilters();
    this.renderDirectory();
    void this.syncProjectsFromGateway();
  }

  public async syncProjectsFromGateway(): Promise<void> {
    const remote = await fetchMcpProjects();
    if (!remote || remote.length === 0) return;
    this.projects = remote.map((r) => ({
      id: r.id,
      name: r.name,
      repoPath: r.repoPath,
      mcpPort: r.mcpPort,
      cpuQuota: r.cpuQuota,
      memoryMax: r.memoryMax,
      aliases: r.aliases,
      allowedTools: r.allowedTools,
      sandboxMode: r.sandboxMode,
      activeVariants: r.activeVariants.map((v) => ({
        variantId: v.variantId,
        branch: v.branch,
        worktreePath: v.worktreePath,
        instruction: v.instruction,
        createdAt: v.createdAt,
        verdict: v.verdict,
      })),
    }));
    saveUbuntuProjects(this.projects);
    if (this.isModalOpen && this.activeTab === 'ubuntu') {
      this.renderDirectory();
    }
  }

  public showAssistantCard(opts: {
    label: string;
    answer: string;
    sources?: GroundedSource[];
    directSearchUrl?: string;
    isError?: boolean;
  }): void {
    this.aiCard.classList.toggle('is-error', Boolean(opts.isError));
    this.aiCardLabel.textContent = opts.label;
    this.aiCardBody.innerHTML = '';

    // Safe text + fenced code block renderer (no raw innerHTML)
    const parts = opts.answer.split(/(```[\s\S]*?```)/g);
    for (const part of parts) {
      if (!part) continue;
      if (part.startsWith('```') && part.endsWith('```')) {
        const inner = part.slice(3, -3).replace(/^[a-zA-Z0-9_-]*\n/, '');
        const pre = document.createElement('pre');
        pre.className = 'bh-ai-code';
        pre.textContent = inner.trim();
        this.aiCardBody.appendChild(pre);
      } else {
        const span = document.createElement('div');
        span.textContent = part.trim();
        this.aiCardBody.appendChild(span);
      }
    }

    this.aiCardSources.innerHTML = '';
    const sources = opts.sources ?? [];
    if (opts.directSearchUrl) {
      const a = document.createElement('a');
      a.className = 'bh-ai-source-link';
      a.href = opts.directSearchUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = opts.directSearchUrl.includes('youtube.com')
        ? 'Open YouTube Results ↗'
        : 'Open Google News ↗';
      this.aiCardSources.appendChild(a);
    }
    for (const src of sources.slice(0, 6)) {
      const a = document.createElement('a');
      a.className = 'bh-ai-source-link';
      a.href = src.url;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = `${src.title} ↗`;
      this.aiCardSources.appendChild(a);
    }
    this.aiCardSources.style.display =
      this.aiCardSources.childElementCount > 0 ? 'flex' : 'none';
    this.aiCard.classList.add('is-open');
  }

  public hideAssistantCard(): void {
    this.aiCard.classList.remove('is-open');
  }

  private makeDivider(): HTMLDivElement {
    const div = document.createElement('div');
    div.className = 'bh-divider';
    return div;
  }

  private makeBtn(
    label: string,
    title: string,
    className: string,
    onClick: () => void,
  ): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = className;
    btn.title = title;
    btn.textContent = label;
    btn.addEventListener('click', onClick);
    return btn;
  }

  private makeAnchor(label: string, href: string): HTMLAnchorElement {
    const a = document.createElement('a');
    a.className = 'bh-link-btn';
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = label;
    a.addEventListener('click', () => this.callbacks.onMenuClick());
    return a;
  }

  public setActiveProject(project: BuildonautProject): void {
    this.currentProject = project;
    const meta = CATEGORIES[project.category];
    this.activeCatEl.textContent = meta.shortLabel;
    this.activeCatEl.style.color = meta.hex;
    this.activeNameEl.textContent = project.shortTitle;

    this.videoLinkEl.href = project.videoUrl;
    if (project.repoUrl) {
      this.repoLinkEl.href = project.repoUrl;
      this.repoLinkEl.textContent = project.repoLabel ?? 'Source Repo';
      this.repoLinkEl.classList.remove('is-hidden');
    } else {
      this.repoLinkEl.classList.add('is-hidden');
    }
    if (project.siteUrl) {
      this.siteLinkEl.href = project.siteUrl;
      this.siteLinkEl.textContent = project.siteLabel ?? 'Live Site';
      this.siteLinkEl.classList.remove('is-hidden');
    } else {
      this.siteLinkEl.classList.add('is-hidden');
    }

    if (this.isModalOpen && this.activeTab === 'videos') {
      this.renderDirectory();
    }
  }

  public setActiveStation(stationId: StationId): void {
    this.currentStationId = stationId;
    const ws =
      WORKSTATION_PLATFORMS.find((s) => s.id === stationId) ?? WORKSTATION_PLATFORMS[0];
    this.teleportBtn.textContent = `Pad: ${ws.shortLabel}`;
    if (this.isModalOpen) {
      this.renderDirectory();
    }
  }

  public toggleCollapse(): void {
    this.isCollapsed = !this.isCollapsed;
    const dock = this.dockWrapper.querySelector('.bh-dock');
    dock?.classList.toggle('is-hidden', this.isCollapsed);
    this.dockToggleBtn.classList.toggle('is-hidden', this.isCollapsed);
    this.dockToggleBtn.textContent = this.isCollapsed ? '▴ More (H)' : '▾ Minimal (H)';
  }

  public setVoiceLang(lang: VoiceLang): void {
    this.voiceLang = lang;
    this.langBtn.textContent = lang === 'bn-BD' ? 'বাংলা' : 'EN';
    this.commandInput.placeholder =
      lang === 'bn-BD'
        ? 'বাংলা বা ইংরেজিতে বলুন... (অটো কাজ হবে)'
        : 'Speak or type naturally in English or Bangla...';
    this.setVoiceStatus(this.voiceStatus);
  }

  public setVoiceStatus(status: VoiceStatus): void {
    this.voiceStatus = status;
    const bn = this.voiceLang === 'bn-BD';
    const lockTag = this.lockedProjectId ? ` · 🔒 ${this.lockedProjectId}` : '';
    this.micBtn.classList.toggle('is-listening', status === 'listening');
    this.micBtn.classList.toggle('is-speaking', status === 'speaking');
    this.micBtn.classList.toggle('is-unsupported', status === 'unsupported');
    switch (status) {
      case 'listening':
        this.micBtn.textContent = bn ? '● শুনছি...' : '● Listening';
        this.statusSubEl.textContent = (bn ? 'জারা · শুনছি...' : 'Zara · Listening') + lockTag;
        break;
      case 'executing':
        this.micBtn.textContent = bn ? 'কাজ হচ্ছে...' : 'Working...';
        this.statusSubEl.textContent = (bn ? 'জারা · কাজ করছে' : 'Zara · Running') + lockTag;
        break;
      case 'speaking':
        this.micBtn.textContent = bn ? 'বলছি...' : 'Speaking';
        this.statusSubEl.textContent = (bn ? 'জারা · বলছি' : 'Zara · Speaking') + lockTag;
        break;
      case 'unsupported':
        this.micBtn.textContent = bn ? 'টাইপ করুন' : 'Type Mode';
        this.statusSubEl.textContent = 'Zara · Type Mode · বাংলা / EN' + lockTag;
        break;
      default:
        this.micBtn.textContent = bn ? 'বলুন (V)' : 'Speak (V)';
        this.statusSubEl.textContent = (bn ? 'জারা প্রস্তুত · ট্যাপ করুন' : 'Zara Ready · Tap to Speak') + lockTag;
        break;
    }
  }

  public getProjects(): UbuntuProjectProfile[] {
    return this.projects;
  }

  public getLockedProject(): UbuntuProjectProfile | null {
    if (!this.lockedProjectId) return null;
    return this.projects.find((p) => p.id === this.lockedProjectId) ?? null;
  }

  public lockProject(projectId: string | null): UbuntuProjectProfile | null {
    if (!projectId) {
      this.lockedProjectId = null;
      this.setVoiceStatus(this.voiceStatus);
      if (this.isModalOpen && this.activeTab === 'ubuntu') this.renderDirectory();
      return null;
    }
    const found = this.projects.find((p) => p.id === projectId) ?? null;
    this.lockedProjectId = found ? found.id : null;
    this.setVoiceStatus(this.voiceStatus);
    if (this.isModalOpen && this.activeTab === 'ubuntu') this.renderDirectory();
    return found;
  }

  public recordProjectVariant(
    projectId: string,
    instruction: string,
    override?: Partial<ProjectVariantTask>,
  ): ProjectVariantTask | null {
    const proj = this.projects.find((p) => p.id === projectId);
    if (!proj) return null;
    const task: ProjectVariantTask = {
      ...createVariantTask(proj, instruction),
      ...override,
    };
    proj.activeVariants = [task, ...proj.activeVariants].slice(0, 5);
    this.lockedProjectId = proj.id;
    saveUbuntuProjects(this.projects);
    this.setVoiceStatus(this.voiceStatus);
    if (this.isModalOpen && this.activeTab === 'ubuntu') this.renderDirectory();
    return task;
  }

  public registerProjectProfile(rawSlug: string, repoPath: string, aliasText = ''): UbuntuProjectProfile | null {
    const id = sanitizeProjectSlug(rawSlug);
    if (!id) return null;
    const existing = this.projects.find((p) => p.id === id);
    if (existing) {
      existing.repoPath = repoPath.trim() || existing.repoPath;
      saveUbuntuProjects(this.projects);
      return existing;
    }
    const aliases = aliasText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const profile: UbuntuProjectProfile = {
      id,
      name: id
        .split(/[-_]+/)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' '),
      repoPath: repoPath.trim() || `/srv/projects/${id}`,
      mcpPort: nextProjectMcpPort(this.projects),
      cpuQuota: '100%',
      memoryMax: '1536M',
      aliases: aliases.length ? aliases : [id.replace(/[-_]+/g, ' ')],
      allowedTools: ['worktree_edit', 'run_tests', 'build_preview'],
      sandboxMode: 'rootless-podman',
      activeVariants: [],
    };
    this.projects = [...this.projects, profile];
    saveUbuntuProjects(this.projects);
    if (this.isModalOpen && this.activeTab === 'ubuntu') this.renderDirectory();
    return profile;
  }

  public setMuted(muted: boolean): void {
    this.muteBtn.textContent = muted ? 'Muted' : 'Sound';
  }

  public setAmbientMode(mode: AmbientMode): void {
    if (mode === 'boost') {
      this.ambientBtn.textContent = 'Hum: Deep';
    } else if (mode === 'off') {
      this.ambientBtn.textContent = 'Hum: Off';
    } else {
      this.ambientBtn.textContent = 'Hum: On';
    }
  }

  public setSpeakEnabled(enabled: boolean): void {
    this.speakBtn.textContent = enabled ? '🔊' : '🔇';
    this.speakBtn.title = enabled ? 'Zara voice confirmation ON (click to mute)' : 'Zara voice confirmation MUTED (click to unmute)';
    this.speakBtn.setAttribute('aria-label', enabled ? 'Mute Zara voice' : 'Unmute Zara voice');
  }

  public setCommandDraft(text: string): void {
    this.commandInput.value = text;
  }

  public openDirectory(
    tab?: DirectoryTab,
    domain?: 'all' | RepoDomain,
    query?: string,
  ): void {
    if (tab) {
      this.activeTab = tab;
      this.updateDirTabStyles();
    }
    if (domain !== undefined) {
      this.repoDomainFilter = domain;
      this.repoSourceFilter = 'all';
    }
    if (query !== undefined) {
      this.searchInput.value = query;
    }
    this.renderSubFilters();
    this.isModalOpen = true;
    this.modalBackdrop.classList.add('is-open');
    this.renderDirectory();
    if (this.activeTab === 'weekly' && isWeeklyCacheStale(this.weeklyState) && !this.isRefreshingWeekly) {
      void this.refreshWeeklyTop20();
    }
  }

  public closeDirectory(): void {
    this.isModalOpen = false;
    this.modalBackdrop.classList.remove('is-open');
    this.teardownTelemetryView();
  }

  public toggleDirectory(tab?: DirectoryTab): void {
    if (this.isModalOpen && (!tab || this.activeTab === tab)) {
      this.closeDirectory();
    } else {
      this.openDirectory(tab);
    }
  }

  public syncFilter(cat: CategoryId): void {
    this.modalCategory = cat;
    if (this.activeTab === 'videos') {
      this.renderSubFilters();
      if (this.isModalOpen) this.renderDirectory();
    }
  }

  private updateDirTabStyles(): void {
    const buttons = this.dirTabsContainer.querySelectorAll('.bh-dir-tab');
    buttons.forEach((b) => {
      const btn = b as HTMLButtonElement;
      btn.classList.toggle('is-active', btn.dataset.tab === this.activeTab);
    });
  }

  private renderSubFilters(): void {
    this.filterTabsContainer.innerHTML = '';

    const addPill = (label: string, active: boolean, onClick: () => void) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = `bh-filter-tab${active ? ' is-active' : ''}`;
      tab.textContent = label;
      tab.addEventListener('click', () => {
        this.callbacks.onMenuClick();
        onClick();
        this.renderSubFilters();
        this.renderDirectory();
      });
      this.filterTabsContainer.appendChild(tab);
    };

    if (this.activeTab === 'brahma') {
      const note = document.createElement('span');
      note.className = 'bh-item-slug';
      note.textContent = 'ALO LABS Zero-Trust owner dashboard — security gateway, audit ledger, approvals, hardware safety, docs & isolated customer chat.';
      this.filterTabsContainer.appendChild(note);
      return;
    }

    if (this.activeTab === 'hub') {
      const note = document.createElement('span');
      note.className = 'bh-item-slug';
      note.textContent = 'All 9 live Zara systems — also triggered directly by voice in Bangla or English.';
      this.filterTabsContainer.appendChild(note);
      return;
    }

    if (this.activeTab === 'brahma') {
      const note = document.createElement('span');
      note.className = 'bh-item-slug';
      note.textContent = 'ALO BRAHMA Phase 1 — Security Gateway · Approvals · Audit · Tracker · Memory · Crucible · Hardware.';
      this.filterTabsContainer.appendChild(note);
      return;
    }

    if (this.activeTab === 'ubuntu') {
      const note = document.createElement('span');
      note.className = 'bh-item-slug';
      note.textContent = 'Toggle server modules below to customize generated Ubuntu files live.';
      this.filterTabsContainer.appendChild(note);
      return;
    }

    if (this.activeTab === 'weekly') {
      const groups: WeeklyTopicGroup[] = [
        'All',
        'Jarvis AI',
        'Agent Skills',
        'MCP Servers',
        'Voice Agents',
      ];
      for (const g of groups) {
        addPill(g, this.weeklyTopicFilter === g, () => {
          this.weeklyTopicFilter = g;
        });
      }
      return;
    }

    if (this.activeTab === 'videos') {
      const defs: { id: CategoryId; label: string }[] = [
        { id: 'all', label: `All (${BUILDONAUT_PROJECTS.length})` },
        { id: 'alo-core', label: 'ALO Core' },
        { id: 'evolving-mobile', label: 'Evo & Mobile' },
        { id: 'browser-cloud', label: 'Browser & Cloud' },
        { id: 'lab-games', label: 'Lab & Games' },
      ];
      for (const d of defs) {
        addPill(d.label, this.modalCategory === d.id, () => {
          this.modalCategory = d.id;
          this.callbacks.onFilterChange(d.id);
        });
      }
    } else if (this.activeTab === 'skills') {
      const defs: { id: 'all' | RepoSource; label: string }[] = [
        { id: 'all', label: `All (${OPEN_SOURCE_SKILLS.length})` },
        { id: 'Submitted', label: 'Submitted' },
        { id: 'Curated', label: 'Curated Free' },
      ];
      for (const d of defs) {
        addPill(d.label, this.repoSourceFilter === d.id, () => {
          this.repoSourceFilter = d.id;
        });
      }
    } else if (this.activeTab === 'repos') {
      const sources: { id: 'all' | RepoSource; label: string }[] = [
        { id: 'all', label: 'All' },
        { id: 'Submitted', label: 'Submitted' },
        { id: 'Curated', label: 'Curated Free' },
      ];
      for (const s of sources) {
        addPill(s.label, this.repoSourceFilter === s.id, () => {
          this.repoSourceFilter = s.id;
        });
      }
      const sep = document.createElement('span');
      sep.className = 'bh-filter-sep';
      this.filterTabsContainer.appendChild(sep);

      const domains: ('all' | RepoDomain)[] = [
        'all',
        'Marketing & Media',
        'AI Music & Audio',
        'AI Agents & Swarms',
        'Free APIs & Gateways',
        'Mobile & Vision',
        'UI, Design & Docs',
        'Security, SMS & Comms',
        'Coding Agents',
        'Voice & Audio',
        'Video & Media',
        'Local AI & Data',
        'Browser & MCP',
        'Gateways & Protocols',
        'Buildonaut',
      ];
      for (const dom of domains) {
        addPill(dom === 'all' ? 'All Domains' : dom, this.repoDomainFilter === dom, () => {
          this.repoDomainFilter = dom;
        });
      }
    } else {
      const groups = [
        'all',
        'Agent Skills',
        'Open Source',
        'GitHub',
        'Channel',
        'Live Sites',
        'Community',
        'Ecosystem',
      ];
      for (const g of groups) {
        addPill(g === 'all' ? 'All Groups' : g, this.linkGroupFilter === g, () => {
          this.linkGroupFilter = g;
        });
      }
    }
  }

  private renderDirectory(): void {
    this.teardownTelemetryView();
    this.modalBody.innerHTML = '';
    const q = this.searchInput.value.trim().toLowerCase();

    if (this.activeTab === 'brahma') {
      renderBrahmaDashboard(this.modalBody, (msg) => this.showToast(msg));
    } else if (this.activeTab === 'hub') {
      renderCommandHub(this.modalBody, {
        onScreenCapture: () => {
          this.closeDirectory();
          this.callbacks.onScreenCapture();
        },
        onFilePick: () => {
          const inp = this.root.querySelector<HTMLInputElement>('input[type="file"]');
          inp?.click();
        },
        onToast: (msg) => this.showToast(msg),
        onSpeakReply: (summary, detail) => {
          this.showAssistantCard({ label: 'Zara · Command Hub', answer: `${summary}\n\n${detail}` });
          this.showToast(summary);
        },
      });
    } else if (this.activeTab === 'brahma') {
      renderBrahmaView(this.modalBody, {
        onToast: (msg) => this.showToast(msg),
        onSpeakReply: (summary, detail) => {
          this.showAssistantCard({ label: 'ALO BRAHMA', answer: `${summary}\n\n${detail}` });
          this.showToast(summary);
        },
      });
    } else if (this.activeTab === 'ubuntu') {
      this.renderUbuntuEvoView(q);
    } else if (this.activeTab === 'weekly') {
      this.renderWeeklyTop20View(q);
    } else if (this.activeTab === 'videos') {
      this.renderVideosView(q);
    } else if (this.activeTab === 'skills') {
      this.renderOpenSourceView(OPEN_SOURCE_SKILLS, q, 'skills');
    } else if (this.activeTab === 'repos') {
      this.renderOpenSourceView(OPEN_SOURCE_REPOS, q, 'repos');
    } else {
      this.renderLinksView(q);
    }
  }

  private teardownTelemetryView(): void {
    if (this.telemetryUnsub) {
      this.telemetryUnsub();
      this.telemetryUnsub = null;
    }
    this.telemetry.stop();
    this.chartsMount.unmount();
    this.healthModeBadgeEl = null;
    this.healthErrorEl = null;
    this.healthKpiEls = {};
    this.healthServiceGridEl = null;
  }

  private renderVideosView(q: string): void {
    const wsHeading = document.createElement('h3');
    wsHeading.className = 'bh-section-heading';
    wsHeading.textContent = 'Spatial Hangar Workstations (Teleport)';
    const stationBar = document.createElement('div');
    stationBar.className = 'bh-station-bar';
    for (const ws of WORKSTATION_PLATFORMS) {
      const active = ws.id === this.currentStationId;
      const btn = this.makeBtn(
        ws.label,
        ws.summary,
        `bh-btn${active ? ' is-primary' : ''}`,
        () => {
          this.callbacks.onMenuClick();
          this.callbacks.onTeleportStation(ws.id);
          this.closeDirectory();
        },
      );
      stationBar.appendChild(btn);
    }

    const archBox = document.createElement('div');
    archBox.className = 'bh-architecture-box';
    archBox.innerHTML =
      '<strong>Combined ALO AI OS Blueprint:</strong> Connect <strong>ALO AI / Echo</strong> (voice + PC shell) → ' +
      '<strong>ALO Evo V3</strong> (self-healing AST sandbox + adaptive memory) → ' +
      '<strong>ALO SOL</strong> (100% local 3D WebGL avatar + Ollama + Kokoro voice) → ' +
      '<strong>Agent Skills &amp; MCP</strong> (Superpowers, Google Skills, Archify, Playwright MCP) → ' +
      '<strong>OmniRoute + Orca / FacadeCode</strong> (multi-provider routing &amp; parallel worktrees) → ' +
      '<strong>Voice &amp; Media Stack</strong> (Haru, VoiceStudio, ClearerVoice, AutoClip, OpenShorts).';

    const filteredProjects = BUILDONAUT_PROJECTS.filter((p) => {
      if (this.modalCategory !== 'all' && p.category !== this.modalCategory) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.videoTitle.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.stack.toLowerCase().includes(q) ||
        p.roleInCombinedOS.toLowerCase().includes(q)
      );
    });

    const projHeading = document.createElement('h3');
    projHeading.className = 'bh-section-heading';
    projHeading.textContent = `Buildonaut Channel Videos & Modules (${filteredProjects.length})`;
    const grid = document.createElement('div');
    grid.className = 'bh-cards-grid';

    if (filteredProjects.length === 0) {
      grid.appendChild(this.makeEmptyState('No builds match your search.'));
    } else {
      for (const p of filteredProjects) {
        const meta = CATEGORIES[p.category];
        const card = document.createElement('div');
        card.className = `bh-item-card${p.id === this.currentProject.id ? ' is-selected' : ''}`;

        const head = document.createElement('div');
        head.className = 'bh-item-head';
        const tag = document.createElement('span');
        tag.className = 'bh-item-tag';
        tag.style.color = meta.hex;
        tag.textContent = `${String(p.index + 1).padStart(2, '0')} · ${meta.shortLabel}`;
        const focusBtn = this.makeBtn('Focus 3D', 'Focus this module in 3D hangar', 'bh-btn', () => {
          this.callbacks.onMenuClick();
          this.callbacks.onSelectProject(p.id);
          this.closeDirectory();
        });
        head.append(tag, focusBtn);

        const title = document.createElement('h4');
        title.className = 'bh-item-title';
        title.textContent = p.title;

        const videoLine = document.createElement('p');
        videoLine.className = 'bh-item-video';
        videoLine.textContent = p.videoTitle;

        const desc = document.createElement('p');
        desc.className = 'bh-item-desc';
        desc.textContent = p.description;

        const ul = document.createElement('ul');
        ul.className = 'bh-item-features';
        for (const h of p.highlights) {
          const li = document.createElement('li');
          li.textContent = h;
          ul.appendChild(li);
        }

        const actions = document.createElement('div');
        actions.className = 'bh-item-actions';
        actions.appendChild(this.makeAnchor('Watch Video', p.videoUrl));
        if (p.repoUrl) {
          actions.appendChild(this.makeAnchor(p.repoLabel ?? 'Source Repo', p.repoUrl));
        }
        if (p.siteUrl) {
          actions.appendChild(this.makeAnchor(p.siteLabel ?? 'Portal', p.siteUrl));
        }

        card.append(head, title, videoLine, desc, ul, actions);
        grid.appendChild(card);
      }
    }

    this.modalBody.append(wsHeading, stationBar, archBox, projHeading, grid);
  }

  private renderOpenSourceView(
    entries: OpenSourceEntry[],
    q: string,
    mode: 'skills' | 'repos',
  ): void {
    const infoBox = document.createElement('div');
    infoBox.className = 'bh-architecture-box';
    if (mode === 'skills') {
      infoBox.innerHTML =
        '<strong>Agent Skills Vault (SKILL.md Standard):</strong> Every pack below is free &amp; open source. ' +
        'Click <strong>Copy Clone</strong> to clone locally, then drop a skill folder (with <code>SKILL.md</code>) into your agent’s skills directory (Cursor, Claude Code, Codex, OpenCode, or Gemini CLI).';
    } else {
      infoBox.innerHTML =
        '<strong>Open-Source GitHub &amp; GitLab Vault:</strong> Includes all <strong>submitted</strong> repositories ' +
        '(Buildonaut, OmniRoute, Orca, FacadeCode, OpenCode-bwrap, AutoClip, OpenShorts, Haruna, Haru, ClearerVoice, VoiceStudio, ODS, Auto-Ontology, Odysseus, Mailflare, AG-UI) ' +
        'plus <strong>curated free</strong> companions (Ollama, Open WebUI, MCP Servers, Playwright MCP, Browser-Use, Aider, OpenHands, Cline, VoiceLayer, VoiceSmith).';
    }

    const filtered = entries.filter((item) => {
      if (this.repoSourceFilter !== 'all' && item.source !== this.repoSourceFilter) return false;
      if (mode === 'repos' && this.repoDomainFilter !== 'all' && item.domain !== this.repoDomainFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.slug.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.domain.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)) ||
        item.highlights.some((h) => h.toLowerCase().includes(q))
      );
    });

    const heading = document.createElement('h3');
    heading.className = 'bh-section-heading';
    heading.textContent =
      mode === 'skills'
        ? `AI Agent Skills (${filtered.length} shown)`
        : `Free Open-Source Repositories (${filtered.length} shown)`;

    const grid = document.createElement('div');
    grid.className = 'bh-cards-grid';

    if (filtered.length === 0) {
      grid.appendChild(this.makeEmptyState('No repositories match your current filter.'));
    } else {
      for (const item of filtered) {
        const card = document.createElement('div');
        card.className = 'bh-item-card';

        const head = document.createElement('div');
        head.className = 'bh-item-head';
        const domainTag = document.createElement('span');
        domainTag.className = 'bh-item-tag';
        domainTag.style.color = mode === 'skills' ? '#f59e0b' : '#22d3ee';
        domainTag.textContent = item.domain;

        const sourceBadge = document.createElement('span');
        sourceBadge.className = `bh-meta-badge${item.source === 'Submitted' ? ' is-submitted' : ''}`;
        sourceBadge.textContent = item.source === 'Submitted' ? 'Added' : item.source;
        head.append(domainTag, sourceBadge);

        const title = document.createElement('h4');
        title.className = 'bh-item-title';
        title.textContent = item.name;

        const slug = document.createElement('div');
        slug.className = 'bh-item-slug';
        slug.textContent = item.slug + (item.license ? ` · ${item.license}` : '');

        const desc = document.createElement('p');
        desc.className = 'bh-item-desc';
        desc.textContent = item.description;

        const ul = document.createElement('ul');
        ul.className = 'bh-item-features';
        for (const h of item.highlights) {
          const li = document.createElement('li');
          li.textContent = h;
          ul.appendChild(li);
        }

        const tagRow = document.createElement('div');
        tagRow.className = 'bh-tag-row';
        for (const t of item.tags) {
          const chip = document.createElement('span');
          chip.className = 'bh-tag-chip';
          chip.textContent = t;
          tagRow.appendChild(chip);
        }

        const actions = document.createElement('div');
        actions.className = 'bh-item-actions';
        actions.appendChild(this.makeAnchor('Open Repo', item.url));
        if (item.cloneUrl) {
          actions.appendChild(
            this.makeBtn(
              'Copy Clone',
              `Copy git clone ${item.cloneUrl}`,
              'bh-btn',
              () => {
                this.callbacks.onMenuClick();
                this.copyText(`git clone ${item.cloneUrl}`, `Copied git clone for ${item.name}`);
              },
            ),
          );
        }

        card.append(head, title, slug, desc, ul, tagRow, actions);
        grid.appendChild(card);
      }
    }

    this.modalBody.append(infoBox, heading, grid);
  }

  private renderLinksView(q: string): void {
    const filteredLinks = ALL_BUILDONAUT_LINKS.filter((l) => {
      if (this.linkGroupFilter !== 'all' && l.group !== this.linkGroupFilter) return false;
      if (!q) return true;
      return (
        l.label.toLowerCase().includes(q) ||
        l.note.toLowerCase().includes(q) ||
        l.url.toLowerCase().includes(q) ||
        l.group.toLowerCase().includes(q)
      );
    });

    const heading = document.createElement('h3');
    heading.className = 'bh-section-heading';
    heading.textContent = `Complete Verified Link Index (${filteredLinks.length} links)`;

    const linksGrid = document.createElement('div');
    linksGrid.className = 'bh-links-grid';

    if (filteredLinks.length === 0) {
      linksGrid.appendChild(this.makeEmptyState('No links match your search.'));
    } else {
      for (const l of filteredLinks) {
        const tile = document.createElement('a');
        tile.className = 'bh-link-tile';
        tile.href = l.url;
        tile.target = '_blank';
        tile.rel = 'noopener noreferrer';
        tile.addEventListener('click', () => this.callbacks.onMenuClick());

        const grp = document.createElement('span');
        grp.className = 'bh-link-tile-group';
        grp.textContent = l.group;
        const lbl = document.createElement('span');
        lbl.className = 'bh-link-tile-label';
        lbl.textContent = l.label;
        const url = document.createElement('span');
        url.className = 'bh-link-tile-url';
        url.textContent = l.url.replace(/^https?:\/\//, '');

        tile.append(grp, lbl, url);
        linksGrid.appendChild(tile);
      }
    }

    this.modalBody.append(heading, linksGrid);
  }

  public openUbuntuEvo(artifactId?: UbuntuArtifactId): void {
    if (artifactId) {
      this.activeUbuntuArtifact = artifactId;
    }
    this.openDirectory('ubuntu');
  }

  public copyUbuntuArtifact(artifactId: UbuntuArtifactId): void {
    const meta = UBUNTU_ARTIFACTS.find((a) => a.id === artifactId) ?? UBUNTU_ARTIFACTS[0];
    this.copyText(
      generateUbuntuArtifact(meta.id, this.ubuntuOptions),
      `Copied ${meta.filename}!`,
    );
  }

  private downloadTextFile(filename: string, content: string): void {
    try {
      const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      this.showToast(`Downloaded ${filename}`);
    } catch {
      this.showToast('Download unavailable — use Copy instead.');
    }
  }

  private renderHealthServices(snap: TelemetrySnapshot): void {
    if (!this.healthServiceGridEl) return;
    this.healthServiceGridEl.innerHTML = '';
    for (const svc of snap.services) {
      const card = document.createElement('div');
      card.className = 'bh-service-card';

      const top = document.createElement('div');
      top.className = 'bh-service-top';

      const name = document.createElement('span');
      name.className = 'bh-service-name';
      const dot = document.createElement('span');
      dot.className = `bh-service-dot is-${svc.status}`;
      const label = document.createElement('span');
      label.textContent = svc.label;
      name.append(dot, label);

      const meta = document.createElement('span');
      meta.className = 'bh-service-meta';
      meta.textContent =
        svc.latencyMs !== null ? `${svc.latencyMs}ms · ${svc.uptimeText}` : `${svc.status.toUpperCase()} · ${svc.uptimeText}`;
      top.append(name, meta);

      const detail = document.createElement('div');
      detail.className = 'bh-service-detail';
      detail.textContent = svc.detail;

      card.append(top, detail);
      this.healthServiceGridEl.appendChild(card);
    }
  }

  private applyTelemetrySnapshot(snap: TelemetrySnapshot): void {
    if (this.healthModeBadgeEl) {
      this.healthModeBadgeEl.className = 'bh-mode-badge';
      if (snap.mode === 'live' && snap.liveConnected) {
        this.healthModeBadgeEl.classList.add('is-live');
        this.healthModeBadgeEl.textContent = `Live · HTTP ${snap.httpStatus ?? 200} · ${snap.lastChecked}`;
      } else if (snap.mode === 'live' && !snap.liveConnected) {
        this.healthModeBadgeEl.classList.add('is-error');
        this.healthModeBadgeEl.textContent = `Unreachable · ${snap.lastChecked}`;
      } else {
        this.healthModeBadgeEl.textContent = `Simulated Preview · ${snap.lastChecked}`;
      }
    }

    if (this.healthErrorEl) {
      this.healthErrorEl.textContent = snap.lastError ?? '';
      this.healthErrorEl.style.display = snap.lastError ? 'block' : 'none';
    }

    const latest = snap.history[snap.history.length - 1];
    if (this.healthKpiEls.cpu) this.healthKpiEls.cpu.textContent = `${latest?.cpuPct ?? 0}%`;
    if (this.healthKpiEls.ram) this.healthKpiEls.ram.textContent = `${latest?.ramPct ?? 0}%`;
    if (this.healthKpiEls.latency) this.healthKpiEls.latency.textContent = `${snap.latencyMs} ms`;
    if (this.healthKpiEls.fps) this.healthKpiEls.fps.textContent = `${snap.fps} FPS`;
    if (this.healthKpiEls.uptime) this.healthKpiEls.uptime.textContent = formatUptime(snap.uptimeSec);
    if (this.healthKpiEls.skills) {
      this.healthKpiEls.skills.textContent = `${snap.skillsCount} / ${snap.pendingApprovals} HITL`;
    }

    this.renderHealthServices(snap);
    this.chartsMount.update(snap);
  }

  private renderUbuntuEvoView(q: string): void {
    this.telemetry.setUbuntuOptions(this.ubuntuOptions);

    const hero = document.createElement('div');
    hero.className = 'bh-architecture-box bh-ubuntu-hero';
    hero.innerHTML =
      '<strong>ALO AI Evo v2 — Autonomous Ubuntu Server OS (10 Pillars · 16 Files · Brahma-Ai-Evo Parity + Multi-Project Isolation):</strong> ' +
      'Built to be <strong>easy to install &amp; run</strong> with <code>alo-ctl</code> &amp; <code>alo-project</code>, ' +
      'isolates every live Ubuntu project in its own <strong>Virtual MCP Namespace + Git Worktree Variant + systemd Slice</strong> (zero mixup!), ' +
      'and enforces a <strong>Team A (Builder) → Team B (Independent Security Verifier)</strong> gate ' +
      'before anything goes live.';

    // Easy 3-Step Ubuntu Installer & Isolated MCP Launcher
    const easyHeading = document.createElement('h3');
    easyHeading.className = 'bh-section-heading';
    easyHeading.textContent = 'Easy 3-Step Ubuntu Install, Isolated MCP & Team B Verification';
    const easyGrid = document.createElement('div');
    easyGrid.className = 'bh-easy-grid';
    for (const s of EASY_UBUNTU_COMMANDS) {
      const card = document.createElement('div');
      card.className = 'bh-easy-card';
      const top = document.createElement('div');
      top.className = 'bh-item-head';
      const lbl = document.createElement('span');
      lbl.className = 'bh-item-tag';
      lbl.textContent = `${s.step} · ${s.label}`;
      const cpBtn = this.makeBtn('Copy', `Copy step ${s.step} command`, 'bh-btn', () => {
        this.callbacks.onMenuClick();
        this.copyText(s.command, `Copied Step ${s.step} command!`);
      });
      top.append(lbl, cpBtn);
      const cmd = document.createElement('code');
      cmd.className = 'bh-easy-cmd';
      cmd.textContent = s.command;
      const note = document.createElement('div');
      note.className = 'bh-service-detail';
      note.textContent = s.note;
      card.append(top, cmd, note);
      easyGrid.appendChild(card);
    }

    // Dual-Team Maker-Checker & Zero-Mixing Isolation Grid
    const teamHeading = document.createElement('h3');
    teamHeading.className = 'bh-section-heading';
    teamHeading.textContent = 'Dual-Team Architecture: Builder Squad → Higher-Tech Security Verifier (Zero Mixing)';
    const teamGrid = document.createElement('div');
    teamGrid.className = 'bh-cards-grid';
    for (const lane of DUAL_TEAM_BLUEPRINT) {
      const card = document.createElement('div');
      card.className = 'bh-item-card';
      const head = document.createElement('div');
      head.className = 'bh-item-head';
      const badge = document.createElement('span');
      badge.className = 'bh-item-tag';
      badge.style.color = lane.accent;
      badge.textContent = lane.team;
      const ws = document.createElement('span');
      ws.className = 'bh-meta-badge';
      ws.textContent = lane.workspace;
      head.append(badge, ws);

      const title = document.createElement('h4');
      title.className = 'bh-item-title';
      title.textContent = lane.title;

      const ref = document.createElement('div');
      ref.className = 'bh-item-slug';
      ref.textContent = lane.inspiredBy;

      const ul = document.createElement('ul');
      ul.className = 'bh-item-features';
      for (const r of lane.responsibilities) {
        const li = document.createElement('li');
        li.textContent = r;
        ul.appendChild(li);
      }

      const gate = document.createElement('div');
      gate.className = 'bh-service-detail';
      gate.style.color = '#e2e8f0';
      gate.textContent = `Gate: ${lane.hardGate}`;

      card.append(head, title, ref, ul, gate);
      teamGrid.appendChild(card);
    }

    // Live interactive stack configurator
    const cfgRow = document.createElement('div');
    cfgRow.className = 'bh-ubuntu-toggles';
    const toggleDefs: { key: keyof UbuntuEvoOptions; label: string }[] = [
      { key: 'includeVoiceStack', label: 'Voice (Whisper + Kokoro)' },
      { key: 'includeBrowserMcp', label: 'Playwright MCP Browser' },
      { key: 'includeOllama', label: 'Local Ollama Fallback' },
      { key: 'includeVectorQueue', label: 'pgvector + Redis Queue' },
      { key: 'includeTelegramBridge', label: 'Telegram Ops Bridge' },
      { key: 'strictSandbox', label: 'Strict AST + bwrap Sandbox' },
    ];
    for (const def of toggleDefs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      const active = this.ubuntuOptions[def.key];
      btn.className = `bh-filter-tab${active ? ' is-active' : ''}`;
      btn.textContent = `${active ? '✓ ' : ''}${def.label}`;
      btn.addEventListener('click', () => {
        this.callbacks.onMenuClick();
        this.ubuntuOptions[def.key] = !this.ubuntuOptions[def.key];
        this.telemetry.setUbuntuOptions(this.ubuntuOptions);
        this.renderDirectory();
      });
      cfgRow.appendChild(btn);
    }

    // ---- Health-Check Monitoring Dashboard & Real-Time Recharts Graphs ----
    const healthHeading = document.createElement('h3');
    healthHeading.className = 'bh-section-heading';
    healthHeading.textContent =
      'Ubuntu Server Daemon Health-Check & Real-Time Recharts Telemetry';

    const healthPanel = document.createElement('div');
    healthPanel.className = 'bh-health-panel';

    const healthBar = document.createElement('div');
    healthBar.className = 'bh-health-bar';

    const urlInput = document.createElement('input');
    urlInput.type = 'url';
    urlInput.className = 'bh-health-url';
    urlInput.placeholder = 'Live Ubuntu URL (e.g. https://alo.yourdomain.com)';
    urlInput.value = this.liveUrlDraft;
    urlInput.addEventListener('input', () => {
      this.liveUrlDraft = urlInput.value;
    });

    const tokenInput = document.createElement('input');
    tokenInput.type = 'password';
    tokenInput.className = 'bh-health-token';
    tokenInput.placeholder = 'Bearer token (optional)';
    tokenInput.value = this.liveTokenDraft;
    tokenInput.addEventListener('input', () => {
      this.liveTokenDraft = tokenInput.value;
    });

    const connectBtn = this.makeBtn(
      this.telemetry.getSnapshot().mode === 'live' ? 'Disconnect' : 'Connect Live',
      'Poll your real Ubuntu daemon /health & /api/metrics endpoints (CORS required)',
      'bh-btn is-primary',
      () => {
        this.callbacks.onMenuClick();
        if (this.telemetry.getSnapshot().mode === 'live') {
          this.telemetry.disconnectLive();
          connectBtn.textContent = 'Connect Live';
          this.showToast('Switched to simulated telemetry preview');
        } else {
          const target = urlInput.value.trim();
          if (!target) {
            this.showToast('Enter your Ubuntu server URL first (e.g. http://127.0.0.1:8787)');
            return;
          }
          this.telemetry.connectLive(target, tokenInput.value.trim());
          connectBtn.textContent = 'Disconnect';
          this.showToast(`Probing ${target}/health ...`);
        }
      },
    );

    const probeBtn = this.makeBtn(
      'Run Health Check',
      'Execute an immediate health & metrics check',
      'bh-btn',
      () => {
        this.callbacks.onMenuClick();
        void this.telemetry.runHealthCheck().then((snap) => {
          this.showToast(
            snap.mode === 'live'
              ? snap.liveConnected
                ? `Daemon online (${snap.latencyMs} ms)`
                : 'Daemon unreachable — check URL/TLS'
              : `Preview health check OK (${snap.latencyMs} ms)`,
          );
        });
      },
    );

    const daemonBtn = this.makeBtn(
      'Daemon Script',
      'Jump to alo-daemon-install.sh below',
      'bh-btn',
      () => {
        this.callbacks.onMenuClick();
        this.activeUbuntuArtifact = 'daemonInstall';
        this.renderDirectory();
      },
    );

    const modeBadge = document.createElement('span');
    modeBadge.className = 'bh-mode-badge';
    this.healthModeBadgeEl = modeBadge;

    healthBar.append(urlInput, tokenInput, connectBtn, probeBtn, daemonBtn, modeBadge);

    const errorEl = document.createElement('div');
    errorEl.className = 'bh-health-error';
    errorEl.style.display = 'none';
    this.healthErrorEl = errorEl;

    // Compact KPI strip
    const kpiGrid = document.createElement('div');
    kpiGrid.className = 'bh-kpi-grid';
    const kpiDefs: { key: string; label: string; tone?: string }[] = [
      { key: 'cpu', label: 'Ubuntu CPU', tone: 'is-cyan' },
      { key: 'ram', label: 'Memory Used', tone: 'is-emerald' },
      { key: 'latency', label: 'Health Latency', tone: 'is-amber' },
      { key: 'fps', label: 'WebXR Speed', tone: 'is-emerald' },
      { key: 'uptime', label: 'Daemon Uptime' },
      { key: 'skills', label: 'Skills / Approvals' },
    ];
    for (const def of kpiDefs) {
      const card = document.createElement('div');
      card.className = 'bh-kpi-card';
      const lbl = document.createElement('span');
      lbl.className = 'bh-kpi-label';
      lbl.textContent = def.label;
      const val = document.createElement('span');
      val.className = `bh-kpi-value${def.tone ? ` ${def.tone}` : ''}`;
      val.textContent = '--';
      this.healthKpiEls[def.key] = val;
      card.append(lbl, val);
      kpiGrid.appendChild(card);
    }

    // 6-service health status grid
    const svcGrid = document.createElement('div');
    svcGrid.className = 'bh-service-grid';
    this.healthServiceGridEl = svcGrid;

    // Real-time Recharts container mounted safely via pure-TS React.createElement adapter
    const chartsContainer = document.createElement('div');
    healthPanel.append(healthBar, errorEl, kpiGrid, svcGrid, chartsContainer);

    // Live server deployment artifacts viewer (copy or download directly)
    const artHeading = document.createElement('h3');
    artHeading.className = 'bh-section-heading';
    artHeading.textContent = 'Ready-to-Deploy Ubuntu Server Files (Copy or Download)';

    const artPanel = document.createElement('div');
    artPanel.className = 'bh-ubuntu-artifact-panel';

    const artTabs = document.createElement('div');
    artTabs.className = 'bh-ubuntu-art-tabs';
    for (const meta of UBUNTU_ARTIFACTS) {
      const t = document.createElement('button');
      t.type = 'button';
      t.className = `bh-filter-tab${meta.id === this.activeUbuntuArtifact ? ' is-active' : ''}`;
      t.textContent = meta.tabLabel;
      t.addEventListener('click', () => {
        this.callbacks.onMenuClick();
        this.activeUbuntuArtifact = meta.id;
        this.renderDirectory();
      });
      artTabs.appendChild(t);
    }

    const activeMeta =
      UBUNTU_ARTIFACTS.find((a) => a.id === this.activeUbuntuArtifact) ?? UBUNTU_ARTIFACTS[0];
    const generatedCode = generateUbuntuArtifact(activeMeta.id, this.ubuntuOptions);

    const artMetaBar = document.createElement('div');
    artMetaBar.className = 'bh-ubuntu-art-bar';
    const artDesc = document.createElement('div');
    artDesc.className = 'bh-ubuntu-art-desc';
    const fileLabel = document.createElement('strong');
    fileLabel.textContent = activeMeta.filename;
    const fileNote = document.createElement('span');
    fileNote.textContent = ` — ${activeMeta.description}`;
    artDesc.append(fileLabel, fileNote);

    const artActions = document.createElement('div');
    artActions.className = 'bh-dock-section';
    artActions.append(
      this.makeBtn('Copy File', `Copy ${activeMeta.filename}`, 'bh-btn', () => {
        this.callbacks.onMenuClick();
        this.copyText(generatedCode, `Copied ${activeMeta.filename}!`);
      }),
      this.makeBtn('Download', `Download ${activeMeta.filename}`, 'bh-btn', () => {
        this.callbacks.onMenuClick();
        this.downloadTextFile(activeMeta.filename, generatedCode);
      }),
      this.makeBtn(
        'Download All 16 (.sh)',
        'Download single self-extracting Ubuntu bundle with all 16 files',
        'bh-btn is-primary',
        () => {
          this.callbacks.onMenuClick();
          this.downloadTextFile(
            'alo-evo-ubuntu-bundle.sh',
            buildSelfExtractingBundle(this.ubuntuOptions),
          );
        },
      ),
    );
    artMetaBar.append(artDesc, artActions);

    const codePre = document.createElement('pre');
    codePre.className = 'bh-code-viewer';
    const codeEl = document.createElement('code');
    codeEl.textContent = generatedCode;
    codePre.appendChild(codeEl);

    artPanel.append(artTabs, artMetaBar, codePre);

    // 8-Pillar Architecture Grid
    const filteredPillars = ALO_EVO_UBUNTU_PILLARS.filter((p) => {
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.summary.toLowerCase().includes(q) ||
        p.stack.toLowerCase().includes(q) ||
        p.inspiredBy.toLowerCase().includes(q)
      );
    });
    const pillarHeading = document.createElement('h3');
    pillarHeading.className = 'bh-section-heading';
    pillarHeading.textContent = `Autonomous Ubuntu Architecture Pillars (${filteredPillars.length})`;
    const pillarGrid = document.createElement('div');
    pillarGrid.className = 'bh-cards-grid';
    for (const pillar of filteredPillars) {
      const card = document.createElement('div');
      card.className = 'bh-item-card';
      const head = document.createElement('div');
      head.className = 'bh-item-head';
      const idxTag = document.createElement('span');
      idxTag.className = 'bh-item-tag';
      idxTag.textContent = `${pillar.index} · ${pillar.badge}`;
      const refBadge = document.createElement('span');
      refBadge.className = 'bh-meta-badge';
      refBadge.textContent = pillar.inspiredBy;
      head.append(idxTag, refBadge);

      const title = document.createElement('h4');
      title.className = 'bh-item-title';
      title.textContent = pillar.title;

      const stack = document.createElement('div');
      stack.className = 'bh-item-slug';
      stack.textContent = pillar.stack;

      const desc = document.createElement('p');
      desc.className = 'bh-item-desc';
      desc.textContent = pillar.summary;

      const ul = document.createElement('ul');
      ul.className = 'bh-item-features';
      for (const s of pillar.safeguards) {
        const li = document.createElement('li');
        li.textContent = s;
        ul.appendChild(li);
      }
      card.append(head, title, stack, desc, ul);
      pillarGrid.appendChild(card);
    }

    // Reference repositories strip (core + newly added knowledge & security repos)
    const allRefs = [...UBUNTU_SOURCE_REPOS, ...SUBMITTED_KNOWLEDGE_SECURITY_REPOS];
    const refHeading = document.createElement('h3');
    refHeading.className = 'bh-section-heading';
    refHeading.textContent = `Integrated Reference, Knowledge & Security Repos (${allRefs.length})`;
    const refGrid = document.createElement('div');
    refGrid.className = 'bh-links-grid';
    for (const r of allRefs) {
      const tile = document.createElement('a');
      tile.className = 'bh-link-tile';
      tile.href = r.url;
      tile.target = '_blank';
      tile.rel = 'noopener noreferrer';
      tile.addEventListener('click', () => this.callbacks.onMenuClick());
      const grp = document.createElement('span');
      grp.className = 'bh-link-tile-group';
      grp.textContent = `${r.domain} · ${r.license ?? 'Open Source'}`;
      const lbl = document.createElement('span');
      lbl.className = 'bh-link-tile-label';
      lbl.textContent = r.name;
      const url = document.createElement('span');
      url.className = 'bh-link-tile-url';
      url.textContent = r.slug;
      tile.append(grp, lbl, url);
      refGrid.appendChild(tile);
    }

    // Side-by-side comparison matrix: Brahma AI Evo (Desktop) vs ALO AI Evo v2 (Ubuntu Server)
    const cmpHeading = document.createElement('h3');
    cmpHeading.className = 'bh-section-heading';
    cmpHeading.textContent = 'Upgrade Matrix: Brahma AI Evo (Desktop) vs ALO AI Evo v2 (Ubuntu Server)';
    const cmpWrap = document.createElement('div');
    cmpWrap.className = 'bh-cmp-wrap';
    const cmpTable = document.createElement('table');
    cmpTable.className = 'bh-cmp-table';
    const thead = document.createElement('thead');
    thead.innerHTML =
      '<tr><th>Capability</th><th>Brahma AI Evo (Desktop)</th><th>ALO AI Evo v2 (Ubuntu Server)</th></tr>';
    const tbody = document.createElement('tbody');
    for (const row of EVO_COMPARISON_MATRIX) {
      const tr = document.createElement('tr');
      const td0 = document.createElement('td');
      td0.textContent = row.dimension;
      const td1 = document.createElement('td');
      td1.textContent = row.brahmaDesktop;
      const td2 = document.createElement('td');
      td2.textContent = row.aloUbuntuV2;
      tr.append(td0, td1, td2);
      tbody.appendChild(tr);
    }
    cmpTable.append(thead, tbody);
    cmpWrap.appendChild(cmpTable);

    // ---- Enterprise Multi-Project Isolation & Variant Router (Zero Mixup!) ----
    const projHeading = document.createElement('h3');
    projHeading.className = 'bh-section-heading';
    projHeading.textContent =
      'Enterprise Multi-Project Isolation: Virtual MCP Namespaces & Git Worktree Variants (Zero Mixup)';

    const tierGrid = document.createElement('div');
    tierGrid.className = 'bh-cards-grid';
    for (const tier of ENTERPRISE_ISOLATION_TIERS) {
      const card = document.createElement('div');
      card.className = 'bh-item-card';
      const head = document.createElement('div');
      head.className = 'bh-item-head';
      const stepTag = document.createElement('span');
      stepTag.className = 'bh-item-tag';
      stepTag.style.color = tier.accent;
      stepTag.textContent = tier.step;
      const mech = document.createElement('span');
      mech.className = 'bh-meta-badge';
      mech.textContent = tier.ubuntuMechanism;
      head.append(stepTag, mech);

      const title = document.createElement('h4');
      title.className = 'bh-item-title';
      title.textContent = tier.title;

      const pat = document.createElement('div');
      pat.className = 'bh-item-slug';
      pat.textContent = tier.industryPattern;

      const desc = document.createElement('p');
      desc.className = 'bh-item-desc';
      desc.textContent = tier.summary;

      const ul = document.createElement('ul');
      ul.className = 'bh-item-features';
      for (const p of tier.protections) {
        const li = document.createElement('li');
        li.textContent = p;
        ul.appendChild(li);
      }
      card.append(head, title, pat, desc, ul);
      tierGrid.appendChild(card);
    }

    const projPanel = document.createElement('div');
    projPanel.className = 'bh-proj-panel';

    const addForm = document.createElement('div');
    addForm.className = 'bh-proj-add-row';
    const slugIn = document.createElement('input');
    slugIn.type = 'text';
    slugIn.className = 'bh-proj-input';
    slugIn.placeholder = 'Project slug (e.g. shop-api)';
    const pathIn = document.createElement('input');
    pathIn.type = 'text';
    pathIn.className = 'bh-proj-input';
    pathIn.placeholder = 'Ubuntu path (e.g. /srv/projects/shop-api)';
    const aliasIn = document.createElement('input');
    aliasIn.type = 'text';
    aliasIn.className = 'bh-proj-input';
    aliasIn.placeholder = 'Voice aliases (e.g. shop, দোকান)';
    const addBtn = this.makeBtn('Add Isolated Project', 'Register new isolated project namespace in Virtual MCP Gateway', 'bh-btn is-primary', () => {
      this.callbacks.onMenuClick();
      const slug = slugIn.value.trim();
      const repoPath = pathIn.value.trim();
      const aliases = aliasIn.value.trim();
      void createMcpProject({ slug, repoPath, aliases }).then((res) => {
        if (res.project) {
          this.showToast(`Created live namespace /api/mcp/${res.project.id}/invoke (:${res.project.mcpPort})`);
          void this.syncProjectsFromGateway();
        } else {
          const created = this.registerProjectProfile(slug, repoPath, aliases);
          if (!created) {
            this.showToast(res.error || 'Enter a valid project slug (letters, digits, -).');
            return;
          }
          this.showToast(`Registered ${created.id} locally on port ${created.mcpPort}`);
        }
      });
    });
    const routerBtn = this.makeBtn('project_router.py', 'View Virtual MCP & Git worktree router code', 'bh-btn', () => {
      this.callbacks.onMenuClick();
      this.activeUbuntuArtifact = 'projectRouter';
      this.renderDirectory();
    });
    const cliBtn = this.makeBtn('alo-project CLI', 'View alo-project.sh CLI script', 'bh-btn', () => {
      this.callbacks.onMenuClick();
      this.activeUbuntuArtifact = 'aloProject';
      this.renderDirectory();
    });
    addForm.append(slugIn, pathIn, aliasIn, addBtn, routerBtn, cliBtn);

    const projGrid = document.createElement('div');
    projGrid.className = 'bh-proj-grid';
    for (const proj of this.projects) {
      const isLocked = this.lockedProjectId === proj.id;
      const card = document.createElement('div');
      card.className = `bh-proj-card${isLocked ? ' is-locked' : ''}`;

      const head = document.createElement('div');
      head.className = 'bh-item-head';
      const idTag = document.createElement('span');
      idTag.className = 'bh-item-tag';
      idTag.style.color = isLocked ? '#34d399' : '#22d3ee';
      idTag.textContent = `${isLocked ? '🔒 LOCKED · ' : ''}${proj.id}`;
      const portBadge = document.createElement('span');
      portBadge.className = 'bh-meta-badge';
      portBadge.textContent = `:${proj.mcpPort} · ${proj.sandboxMode}`;
      head.append(idTag, portBadge);

      const title = document.createElement('h4');
      title.className = 'bh-item-title';
      title.textContent = proj.name;

      const meta = document.createElement('div');
      meta.className = 'bh-item-slug';
      meta.textContent = `/api/mcp/${proj.id}/invoke · ${proj.repoPath} · CPU ${proj.cpuQuota} / RAM ${proj.memoryMax}`;

      const toolsLine = document.createElement('div');
      toolsLine.className = 'bh-service-detail';
      toolsLine.textContent = `Allowed tools: ${proj.allowedTools.join(', ')}`;

      const btns = document.createElement('div');
      btns.className = 'bh-item-actions';
      btns.append(
        this.makeBtn(
          isLocked ? 'Unlock' : 'Lock Voice',
          'Lock voice tasks strictly to this isolated project',
          `bh-btn${isLocked ? ' is-primary' : ''}`,
          () => {
            this.callbacks.onMenuClick();
            this.lockProject(isLocked ? null : proj.id);
            this.showToast(isLocked ? 'Project lock released' : `Voice locked to ${proj.id}`);
          },
        ),
        this.makeBtn(
          'Test Guard (403)',
          'Verify cross-project tool isolation blocks unauthorized tool calls',
          'bh-btn',
          () => {
            this.callbacks.onMenuClick();
            void invokeMcpNamespace(proj.id, 'unauthorized_other_project_tool', 'security check').then((res) => {
              this.showToast(
                res.status === 403
                  ? `PASS: Gateway blocked unauthorized tool on ${proj.id} (HTTP 403)`
                  : res.error || 'Checked namespace guard',
              );
            });
          },
        ),
        this.makeBtn(
          'Copy Setup Cmd',
          `Copy sudo alo-project register ${proj.id}`,
          'bh-btn',
          () => {
            this.callbacks.onMenuClick();
            this.copyText(
              `sudo alo-project register ${proj.id} ${proj.repoPath} ${proj.cpuQuota} ${proj.memoryMax}`,
              `Copied setup command for ${proj.id}!`,
            );
          },
        ),
      );

      card.append(head, title, meta, toolsLine, btns);

      if (proj.activeVariants.length > 0) {
        const varWrap = document.createElement('div');
        varWrap.className = 'bh-proj-variants';
        for (const v of proj.activeVariants.slice(0, 3)) {
          const item = document.createElement('div');
          item.className = 'bh-variant-item';
          item.textContent = `[${v.verdict}] ${v.variantId} · ${v.branch} — ${v.instruction}`;
          varWrap.appendChild(item);
        }
        card.appendChild(varWrap);
      }

      projGrid.appendChild(card);
    }

    projPanel.append(addForm, projGrid);

    this.modalBody.append(
      hero,
      projHeading,
      tierGrid,
      projPanel,
      easyHeading,
      easyGrid,
      teamHeading,
      teamGrid,
      cfgRow,
      healthHeading,
      healthPanel,
      artHeading,
      artPanel,
      cmpHeading,
      cmpWrap,
      pillarHeading,
      pillarGrid,
      refHeading,
      refGrid,
    );

    // Mount live Recharts graphs & start polling ONLY while the Ubuntu Evo tab is visible
    const initialSnap = this.telemetry.getSnapshot();
    this.chartsMount.mount(chartsContainer, initialSnap);
    this.applyTelemetrySnapshot(initialSnap);
    this.telemetryUnsub = this.telemetry.subscribe((snap) => {
      this.applyTelemetrySnapshot(snap);
    });
    if (this.isModalOpen && this.activeTab === 'ubuntu') {
      this.telemetry.start();
    }
  }

  public async refreshWeeklyTop20(): Promise<WeeklyTop20State> {
    if (this.isRefreshingWeekly) return this.weeklyState;
    this.isRefreshingWeekly = true;
    if (this.isModalOpen && this.activeTab === 'weekly') {
      this.renderDirectory();
    }
    const next = await fetchLiveWeeklyTop20();
    this.weeklyState = next;
    this.isRefreshingWeekly = false;
    this.showToast(
      next.source === 'live'
        ? `Synced ${next.items.length} live GitHub Top 20 repos!`
        : 'Using curated Top 20 snapshot (GitHub API unavailable)',
    );
    if (this.isModalOpen && this.activeTab === 'weekly') {
      this.renderDirectory();
    }
    return next;
  }

  private renderWeeklyTop20View(q: string): void {
    const sourceLabel =
      this.weeklyState.source === 'live'
        ? 'Live GitHub API'
        : this.weeklyState.source === 'cache'
          ? 'Cached Live Snapshot'
          : 'Curated Snapshot';

    const hero = document.createElement('div');
    hero.className = 'bh-architecture-box bh-ubuntu-hero';
    hero.innerHTML =
      '<strong>Weekly Free Open-Source GitHub Top 20 Radar:</strong> ' +
      'Anchored on <code>github.com/topics/jarvis-ai</code> alongside top free ' +
      '<strong>agent-skills</strong>, <strong>mcp-server</strong>, and real-time voice frameworks. ' +
      `Source: <strong>${sourceLabel}</strong> (${this.weeklyState.fetchedAt}). ` +
      'Your Ubuntu server also updates this automatically every Monday 06:00 UTC via <code>weekly_top20_sync.py</code>.';

    const bar = document.createElement('div');
    bar.className = 'bh-station-bar';
    bar.append(
      this.makeBtn(
        this.isRefreshingWeekly ? 'Syncing GitHub...' : 'Refresh Live Top 20',
        'Query public GitHub Search API (no API key required) for fresh top 20 repos',
        'bh-btn is-primary',
        () => {
          this.callbacks.onMenuClick();
          void this.refreshWeeklyTop20();
        },
      ),
      this.makeAnchor('Open topics/jarvis-ai', 'https://github.com/topics/jarvis-ai'),
      this.makeBtn(
        'Copy Markdown List',
        'Copy current Top 20 radar as Markdown',
        'bh-btn',
        () => {
          this.callbacks.onMenuClick();
          this.copyText(buildWeeklyTop20Markdown(this.weeklyState), 'Copied Weekly Top 20 list!');
        },
      ),
      this.makeBtn(
        'Ubuntu Auto-Sync Script',
        'Open weekly_top20_sync.py in the ALO Evo Ubuntu Server tab',
        'bh-btn',
        () => {
          this.callbacks.onMenuClick();
          this.openUbuntuEvo('weeklySync');
        },
      ),
    );

    const filtered = this.weeklyState.items.filter((item) => {
      if (this.weeklyTopicFilter !== 'All' && item.topicGroup !== this.weeklyTopicFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.slug.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.topicGroup.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });

    const heading = document.createElement('h3');
    heading.className = 'bh-section-heading';
    heading.textContent = `Weekly Top 20 Radar (${filtered.length} shown${this.weeklyState.note ? ` · ${this.weeklyState.note}` : ''})`;

    const grid = document.createElement('div');
    grid.className = 'bh-cards-grid';

    if (filtered.length === 0) {
      grid.appendChild(this.makeEmptyState('No Weekly Top 20 entries match your filter.'));
    } else {
      for (const item of filtered) {
        const card = document.createElement('div');
        card.className = 'bh-item-card';

        const head = document.createElement('div');
        head.className = 'bh-item-head';
        const rankTag = document.createElement('span');
        rankTag.className = 'bh-item-tag';
        rankTag.style.color = item.kind === 'skill' ? '#f59e0b' : '#34d399';
        rankTag.textContent = `#${String(item.rank).padStart(2, '0')} · ${item.topicGroup}`;

        const badge = document.createElement('span');
        badge.className = `bh-meta-badge${item.rank === 1 ? ' is-submitted' : ''}`;
        badge.textContent =
          item.stars !== undefined ? `★ ${item.stars.toLocaleString()}` : item.license ?? 'Open Source';
        head.append(rankTag, badge);

        const title = document.createElement('h4');
        title.className = 'bh-item-title';
        title.textContent = item.name;

        const slug = document.createElement('div');
        slug.className = 'bh-item-slug';
        slug.textContent =
          item.slug +
          (item.language ? ` · ${item.language}` : '') +
          (item.updatedAt ? ` · ${item.updatedAt}` : '');

        const desc = document.createElement('p');
        desc.className = 'bh-item-desc';
        desc.textContent = item.description;

        const tagRow = document.createElement('div');
        tagRow.className = 'bh-tag-row';
        for (const t of item.tags) {
          const chip = document.createElement('span');
          chip.className = 'bh-tag-chip';
          chip.textContent = t;
          tagRow.appendChild(chip);
        }

        const actions = document.createElement('div');
        actions.className = 'bh-item-actions';
        actions.appendChild(this.makeAnchor('Open Repo', item.url));
        if (item.cloneUrl) {
          actions.appendChild(
            this.makeBtn('Copy Clone', `Copy git clone ${item.cloneUrl}`, 'bh-btn', () => {
              this.callbacks.onMenuClick();
              this.copyText(`git clone ${item.cloneUrl}`, `Copied git clone for ${item.name}`);
            }),
          );
        }

        card.append(head, title, slug, desc, tagRow, actions);
        grid.appendChild(card);
      }
    }

    this.modalBody.append(hero, bar, heading, grid);
  }

  private makeEmptyState(msg: string): HTMLDivElement {
    const el = document.createElement('div');
    el.className = 'bh-empty-state';
    el.textContent = msg;
    return el;
  }

  public showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('is-visible');
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('is-visible');
    }, 2200);
  }

  public copyText(text: string, toastMessage: string): void {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => this.showToast(toastMessage))
        .catch(() => this.showToast('Copy unavailable — open link directly from dock.'));
    } else {
      this.showToast('Copy unavailable — open link directly from dock.');
    }
  }

  public dispose(): void {
    this.teardownTelemetryView();
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.root.remove();
  }
}
