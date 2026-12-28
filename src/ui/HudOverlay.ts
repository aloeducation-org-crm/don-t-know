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
import type { AmbientMode } from '../procedural/audio.ts';
import type { VoiceStatus } from '../services/VoiceAgent.ts';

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
  onSubmitCommand: (text: string) => void;
  onToggleSpeak: () => void;
  onMenuClick: () => void;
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
  private readonly commandInput: HTMLInputElement;
  private readonly speakBtn: HTMLButtonElement;
  private readonly modalBackdrop: HTMLDivElement;
  private readonly dirTabsContainer: HTMLDivElement;
  private readonly searchInput: HTMLInputElement;
  private readonly filterTabsContainer: HTMLDivElement;
  private readonly modalBody: HTMLDivElement;
  private readonly toastEl: HTMLDivElement;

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
  private isCollapsed = false;
  private isModalOpen = false;
  private toastTimer = 0;

  constructor(callbacks: HudOverlayCallbacks) {
    this.callbacks = callbacks;

    this.root = document.createElement('div');
    this.root.id = 'bh-hud-root';

    // Top-left minimal ALO AI badge
    const badge = document.createElement('div');
    badge.className = 'bh-top-badge';
    badge.innerHTML = `
      <div class="bh-brand-mark">A</div>
      <div>
        <div class="bh-brand-title">ALO AI Hangar XR</div>
        <div class="bh-brand-sub">${WORKSTATION_PLATFORMS.length} Pads · ${BUILDONAUT_PROJECTS.length} Builds · ${OPEN_SOURCE_SKILLS.length} Skills · ${OPEN_SOURCE_REPOS.length} Repos</div>
      </div>
    `;
    this.root.appendChild(badge);

    // Collapsible bottom dock
    this.dockWrapper = document.createElement('div');
    this.dockWrapper.className = 'bh-dock-wrapper';

    this.dockToggleBtn = document.createElement('button');
    this.dockToggleBtn.className = 'bh-dock-toggle';
    this.dockToggleBtn.type = 'button';
    this.dockToggleBtn.textContent = '▾ Hide Controls (H)';
    this.dockToggleBtn.addEventListener('click', () => {
      this.callbacks.onMenuClick();
      this.toggleCollapse();
    });
    this.dockWrapper.appendChild(this.dockToggleBtn);

    // Compact live voice & text command bar (hands-free Web Speech API + typed fallback)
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

    this.micBtn = this.makeBtn(
      'Mic (V)',
      'Toggle hands-free Web Speech API voice commands (V)',
      'bh-btn bh-mic-btn',
      () => {
        this.callbacks.onMenuClick();
        this.callbacks.onToggleMic();
      },
    );

    this.commandInput = document.createElement('input');
    this.commandInput.type = 'text';
    this.commandInput.className = 'bh-voice-input';
    this.commandInput.placeholder =
      'Talk or type command to ALO AI (e.g. "go to skills vault", "find music repos", "pulse")...';
    this.commandInput.setAttribute('aria-label', 'ALO AI voice or text command');

    const sendBtn = document.createElement('button');
    sendBtn.type = 'submit';
    sendBtn.className = 'bh-btn is-primary';
    sendBtn.title = 'Send command to ALO AI';
    sendBtn.textContent = 'Send';

    this.speakBtn = this.makeBtn(
      'Voice: On',
      'Toggle spoken Web Speech replies',
      'bh-btn',
      () => {
        this.callbacks.onMenuClick();
        this.callbacks.onToggleSpeak();
      },
    );

    voiceBar.append(this.micBtn, this.commandInput, sendBtn, this.speakBtn);
    this.dockWrapper.appendChild(voiceBar);

    const dock = document.createElement('div');
    dock.className = 'bh-dock';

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
      skillsBtn,
      dirBtn,
      this.ambientBtn,
      this.muteBtn,
    );

    dock.append(navSec, this.makeDivider(), linkSec, this.makeDivider(), actionSec);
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
      { id: 'ubuntu', label: 'ALO Evo (Ubuntu Server)' },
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
    this.dockWrapper.classList.toggle('is-collapsed', this.isCollapsed);
    this.dockToggleBtn.textContent = this.isCollapsed
      ? '▴ Show Controls (H)'
      : '▾ Hide Controls (H)';
  }

  public setVoiceStatus(status: VoiceStatus): void {
    this.micBtn.classList.toggle('is-listening', status === 'listening');
    this.micBtn.classList.toggle('is-speaking', status === 'speaking');
    this.micBtn.classList.toggle('is-unsupported', status === 'unsupported');
    switch (status) {
      case 'listening':
        this.micBtn.textContent = 'Listening...';
        break;
      case 'executing':
        this.micBtn.textContent = 'Running...';
        break;
      case 'speaking':
        this.micBtn.textContent = 'Speaking';
        break;
      case 'unsupported':
        this.micBtn.textContent = 'Mic N/A';
        break;
      default:
        this.micBtn.textContent = 'Mic (V)';
        break;
    }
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
    this.speakBtn.textContent = enabled ? 'Voice: On' : 'Voice: Off';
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
  }

  public closeDirectory(): void {
    this.isModalOpen = false;
    this.modalBackdrop.classList.remove('is-open');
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

    if (this.activeTab === 'ubuntu') {
      const note = document.createElement('span');
      note.className = 'bh-item-slug';
      note.textContent = 'Toggle server modules below to customize generated Ubuntu files live.';
      this.filterTabsContainer.appendChild(note);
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
    this.modalBody.innerHTML = '';
    const q = this.searchInput.value.trim().toLowerCase();

    if (this.activeTab === 'ubuntu') {
      this.renderUbuntuEvoView(q);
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

  private renderUbuntuEvoView(q: string): void {
    const hero = document.createElement('div');
    hero.className = 'bh-architecture-box bh-ubuntu-hero';
    hero.innerHTML =
      '<strong>ALO AI Evo v2 — Complete Autonomous Ubuntu Server OS (10 Pillars · 9 Files):</strong> ' +
      'Replaces Windows desktop <strong>Brahma AI Evo</strong> with a 24/7 zero-trust headless ' +
      '<strong>Ubuntu 22.04/24.04 LTS</strong> server intelligence: self-hosted real-time voice ' +
      '(<em>Silero VAD + faster-whisper + Kokoro-82M</em>), Playwright MCP headless browsing, ' +
      'isolated AI coworkers &amp; HITL approvals (<em>Suparagent</em>), AST + Bubblewrap sandbox, ' +
      'and 60s zero-brick auto-rollback watchdog (<em>alo-sentinel.timer</em>).';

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
        this.renderDirectory();
      });
      cfgRow.appendChild(btn);
    }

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
        'Download All 9 (.sh)',
        'Download single self-extracting Ubuntu bundle with all 9 files',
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

    // Reference repositories strip
    const refHeading = document.createElement('h3');
    refHeading.className = 'bh-section-heading';
    refHeading.textContent = `Integrated Reference Repositories (${UBUNTU_SOURCE_REPOS.length})`;
    const refGrid = document.createElement('div');
    refGrid.className = 'bh-links-grid';
    for (const r of UBUNTU_SOURCE_REPOS) {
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

    this.modalBody.append(
      hero,
      cfgRow,
      artHeading,
      artPanel,
      cmpHeading,
      cmpWrap,
      pillarHeading,
      pillarGrid,
      refHeading,
      refGrid,
    );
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
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.root.remove();
  }
}
