import * as xb from 'xrblocks';
import {
  ALL_BUILDONAUT_LINKS,
  BUILDONAUT_PROJECTS,
  BuildonautProject,
  CATEGORIES,
  CategoryId,
  OPEN_SOURCE_REPOS,
  OPEN_SOURCE_SKILLS,
  StationId,
  WORKSTATION_PLATFORMS,
} from '../data/buildonautData.ts';

export interface SpatialConsoleCallbacks {
  onPrev: () => void;
  onNext: () => void;
  onSelectProject: (projectId: string) => void;
  onTeleportStation: (stationId: StationId) => void;
  onFilterChange: (category: CategoryId) => void;
  onSpeedChange: (speed: number) => void;
  onAutoOrbitChange: (enabled: boolean) => void;
  onPulseCore: () => void;
  onCopyActiveLink: () => void;
  onCopyChannelHub: () => void;
  onOpenDirectory: () => void;
  onOpenSkills: () => void;
  onMenuClick: () => void;
}

/**
 * World-space XR Blocks spatial UI cards flanking the viewer's cockpit view.
 * All updates mutate retained UI element properties directly without rebuilding UI trees.
 */
export class SpatialConsole {
  public readonly detailCard: xb.UICard;
  public readonly directoryCard: xb.UICard;

  private readonly catBadge: xb.UIText;
  private readonly titleText: xb.UIText;
  private readonly videoText: xb.UIText;
  private readonly descText: xb.UIText;
  private readonly roleText: xb.UIText;
  private readonly stackText: xb.UIText;
  private readonly indexText: xb.UIText;
  private readonly speedLabel: xb.UIText;
  private readonly stationBadge: xb.UIText;
  private readonly filterDropdown: xb.UIDropdown;
  private readonly autoOrbitToggle: xb.UIToggle;
  private readonly speedSlider: xb.UISlider;

  constructor(callbacks: SpatialConsoleCallbacks) {
    xb.ui.theme = 'highContrast';

    // ===== RIGHT FLANK: Active ALO AI Module Telemetry Card =====
    this.catBadge = new xb.UIText({
      text: 'ALO CORE',
      style: { fontSize: 13, fontWeight: 'bold', color: '#22d3ee' },
    });
    this.indexText = new xb.UIText({
      text: '1 / 12',
      style: { fontSize: 13, color: '#94a3b8' },
    });
    this.titleText = new xb.UIText({
      text: 'ALO AI — Real-Life JARVIS',
      style: { fontSize: 22, fontWeight: 'bold', color: '#f8fafc', lineHeight: 1.18 },
    });
    this.videoText = new xb.UIText({
      text: '',
      style: { fontSize: 13, color: '#cbd5e1', lineHeight: 1.25 },
    });
    this.descText = new xb.UIText({
      text: '',
      style: { fontSize: 14, color: '#e2e8f0', lineHeight: 1.32 },
    });
    this.roleText = new xb.UIText({
      text: '',
      style: { fontSize: 13, color: '#7dd3fc', lineHeight: 1.25 },
    });
    this.stackText = new xb.UIText({
      text: '',
      style: { fontSize: 12, color: '#94a3b8', lineHeight: 1.2 },
    });

    this.filterDropdown = new xb.UIDropdown({
      ariaLabel: 'Filter ecosystem',
      value: 'all',
      options: [
        { value: 'all', label: 'All 12 Modules' },
        { value: 'alo-core', label: 'ALO Core' },
        { value: 'evolving-mobile', label: 'Evo & Mobile' },
        { value: 'browser-cloud', label: 'Browser & Cloud' },
        { value: 'lab-games', label: 'Lab & Games' },
      ],
      style: { width: '100%', height: 38, fontSize: 14 },
      onChange: (val) => {
        callbacks.onMenuClick();
        callbacks.onFilterChange(val as CategoryId);
      },
    });

    this.speedLabel = new xb.UIText({
      text: '1.0x',
      style: { fontSize: 13, fontWeight: 'bold', color: '#e2e8f0' },
    });
    this.speedSlider = new xb.UISlider({
      ariaLabel: 'ALO Core Speed',
      min: 0.2,
      max: 2.5,
      step: 0.1,
      value: 1.0,
      style: { width: '100%', height: 32 },
      onInput: (value) => {
        this.speedLabel.text = `${value.toFixed(1)}x`;
        callbacks.onSpeedChange(value);
      },
      onChange: () => callbacks.onMenuClick(),
    });

    this.autoOrbitToggle = new xb.UIToggle({
      ariaLabel: 'Auto-orbit pods',
      checked: true,
      onChange: (checked) => {
        callbacks.onMenuClick();
        callbacks.onAutoOrbitChange(checked);
      },
    });

    this.detailCard = new xb.UICard({
      size: { width: 0.56, height: 'auto' },
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 10,
        padding: 18,
        backgroundColor: 'rgba(8, 16, 28, 0.94)',
        borderRadius: 20,
      },
      children: [
        new xb.UIPanel({
          style: {
            width: '100%',
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          },
          children: [this.catBadge, this.indexText],
        }),
        this.titleText,
        this.videoText,
        this.descText,
        this.roleText,
        this.stackText,
        this.filterDropdown,
        new xb.UIPanel({
          style: {
            width: '100%',
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          },
          children: [
            new xb.UIText({ text: 'ALO Core Speed', style: { fontSize: 13, color: '#cbd5e1' } }),
            this.speedLabel,
          ],
        }),
        this.speedSlider,
        new xb.UIPanel({
          style: {
            width: '100%',
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          },
          children: [
            new xb.UIText({ text: 'Auto-Orbit Carousel', style: { fontSize: 13, color: '#cbd5e1' } }),
            this.autoOrbitToggle,
          ],
        }),
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 8 },
          children: [
            new xb.UIButton({
              label: 'Prev',
              style: { flexGrow: 1, height: 38 },
              onClick: () => {
                callbacks.onMenuClick();
                callbacks.onPrev();
              },
            }),
            new xb.UIButton({
              label: 'Next',
              style: { flexGrow: 1, height: 38 },
              onClick: () => {
                callbacks.onMenuClick();
                callbacks.onNext();
              },
            }),
          ],
        }),
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 8 },
          children: [
            new xb.UIButton({
              label: 'Pulse ALO',
              style: { flexGrow: 1, height: 38 },
              onClick: () => callbacks.onPulseCore(),
            }),
            new xb.UIButton({
              label: 'Copy Link',
              style: { flexGrow: 1, height: 38 },
              onClick: () => {
                callbacks.onMenuClick();
                callbacks.onCopyActiveLink();
              },
            }),
          ],
        }),
      ],
    });
    this.detailCard.name = 'AloProjectTelemetryCard';
    this.detailCard.position.set(1.06, 1.32, -1.48);
    this.detailCard.rotation.y = -0.44;

    // ===== LEFT FLANK: ALO AI Hangar Workstations & Teleport Index Card =====
    this.stationBadge = new xb.UIText({
      text: 'At: Command Bridge',
      style: { fontSize: 12, color: '#7dd3fc' },
    });

    const teleportButtons = WORKSTATION_PLATFORMS.map(
      (ws) =>
        new xb.UIButton({
          label: ws.label,
          style: { width: '100%', height: 31, fontSize: 12 },
          onClick: () => {
            callbacks.onMenuClick();
            callbacks.onTeleportStation(ws.id);
          },
        }),
    );

    this.directoryCard = new xb.UICard({
      size: { width: 0.45, height: 'auto' },
      manipulation: true,
      edge: true,
      style: {
        flexDirection: 'column',
        gap: 7,
        padding: 15,
        backgroundColor: 'rgba(8, 16, 28, 0.94)',
        borderRadius: 20,
      },
      children: [
        new xb.UIText({
          text: 'ALO AI HANGAR',
          style: { fontSize: 13, fontWeight: 'bold', color: '#22d3ee' },
        }),
        new xb.UIText({
          text: 'Teleport Workstations',
          style: { fontSize: 19, fontWeight: 'bold', color: '#f8fafc' },
        }),
        this.stationBadge,
        new xb.UIText({
          text: `${BUILDONAUT_PROJECTS.length} videos · ${OPEN_SOURCE_SKILLS.length} skills · ${OPEN_SOURCE_REPOS.length} repos · ${ALL_BUILDONAUT_LINKS.length} links`,
          style: { fontSize: 11, color: '#94a3b8' },
        }),
        ...teleportButtons,
        new xb.UIPanel({
          style: { width: '100%', flexDirection: 'row', gap: 6 },
          children: [
            new xb.UIButton({
              label: 'Skills Vault',
              style: { flexGrow: 1, height: 34, fontSize: 12 },
              onClick: () => {
                callbacks.onMenuClick();
                callbacks.onOpenSkills();
              },
            }),
            new xb.UIButton({
              label: 'All Directory',
              style: { flexGrow: 1, height: 34, fontSize: 12 },
              onClick: () => {
                callbacks.onMenuClick();
                callbacks.onOpenDirectory();
              },
            }),
          ],
        }),
        new xb.UIButton({
          label: 'Copy Channel Hub',
          style: { width: '100%', height: 31, fontSize: 11 },
          onClick: () => {
            callbacks.onMenuClick();
            callbacks.onCopyChannelHub();
          },
        }),
      ],
    });
    this.directoryCard.name = 'AloWorkstationCard';
    this.directoryCard.position.set(-1.06, 1.32, -1.48);
    this.directoryCard.rotation.y = 0.44;
  }

  public updateProject(
    project: BuildonautProject,
    displayIndex: number,
    totalVisible: number,
  ): void {
    const meta = CATEGORIES[project.category];
    this.catBadge.text = meta.shortLabel.toUpperCase();
    this.catBadge.style.color = meta.hex;
    this.indexText.text = `${displayIndex + 1} / ${totalVisible}`;
    this.titleText.text = project.title;
    this.videoText.text = `Video: ${project.videoTitle}`;
    this.descText.text = project.description;
    this.roleText.text = `Combined ALO OS: ${project.roleInCombinedOS}`;
    this.stackText.text = `Stack: ${project.stack}`;
  }

  public updateActiveStation(label: string, hex: string): void {
    this.stationBadge.text = `At: ${label}`;
    this.stationBadge.style.color = hex;
  }

  public syncFilter(category: CategoryId): void {
    if (this.filterDropdown.value !== category) {
      this.filterDropdown.value = category;
    }
  }

  public syncSpeed(speed: number): void {
    this.speedSlider.value = speed;
    this.speedLabel.text = `${speed.toFixed(1)}x`;
  }

  public syncAutoOrbit(enabled: boolean): void {
    this.autoOrbitToggle.checked = enabled;
  }

  public dispose(): void {
    this.detailCard.dispose();
    this.directoryCard.dispose();
  }
}
