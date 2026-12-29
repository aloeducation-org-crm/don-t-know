import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as xb from 'xrblocks';
import {
  ALL_BUILDONAUT_LINKS,
  BUILDONAUT_CHANNEL_URL,
  BUILDONAUT_PROJECTS,
  BuildonautProject,
  CATEGORIES,
  CategoryId,
  OPEN_SOURCE_REPOS,
  OPEN_SOURCE_SKILLS,
  RepoDomain,
  StationId,
  WORKSTATION_PLATFORMS,
  buildCombinedSummaryMarkdown,
} from './data/buildonautData.ts';
import {
  detectProjectFromVoice,
  looksLikeProjectWork,
} from './data/projectIsolationData.ts';
import { HangarAudio } from './procedural/audio.ts';
import { createProceduralTextures, ProceduralTextureSet } from './procedural/textures.ts';
import { AloCore } from './scene/AloCore.ts';
import { FloatingChatPanel } from './scene/FloatingChatPanel.ts';
import { HangarEnvironment } from './scene/HangarEnvironment.ts';
import { HandPinchTracker } from './scene/HandPinchTracker.ts';
import { ProjectPod } from './scene/ProjectPod.ts';
import { TeleportPointer } from './scene/TeleportPointer.ts';
import { WorkstationPlatform } from './scene/WorkstationPlatform.ts';
import {
  askLiveAssistant,
  invokeMcpNamespace,
  recordConversationTurn,
} from './services/AssistantClient.ts';
import {
  addTask,
  analyzeMediaOrFile,
  buildHardwareWorkflow,
  captureScreenFrame,
  dispatchAllProjects,
  fetchMemories,
  fetchModels,
  fetchTasks,
  forgeSkill,
  generateAutomationPlan,
  inspectWebsite,
  queueAndroidCommand,
  readUploadedFile,
  runSelfHeal,
  saveMemory,
} from './services/ZaraCapabilitiesClient.ts';
import {
  brahmaApprovals,
  brahmaAudit,
  brahmaExecute,
  brahmaHardwareCheck,
  brahmaHealth,
  brahmaKillSwitchActivate,
  brahmaRunIndependentVerify,
  brahmaSetMode,
  brahmaStatus as brahmaStatusForVoice,
  brahmaTelemetry,
  evaluateSecurityPolicy,
  fetchSecurityOverview,
  fetchServerInventory,
  fetchSystemMode,
  updateSystemMode,
  validateHardwareSafety,
  verifyAuditIntegrity,
} from './services/BrahmaClient.ts';
import { TelemetryService } from './services/TelemetryService.ts';
import { VoiceAgent, isBanglaText } from './services/VoiceAgent.ts';
import { SpatialConsole } from './ui/SpatialConsole.ts';
import { HudOverlay } from './ui/HudOverlay.ts';

// Pre-allocated scratch math helpers (zero per-frame allocations)
const _podWorldPos = new THREE.Vector3();
const _coreWorldPos = new THREE.Vector3();
const _midWorldPos = new THREE.Vector3();
const _audioPos = new THREE.Vector3();
const _desiredWorldPos = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDest = new THREE.Vector3();
const _padWorldPos = new THREE.Vector3();
const _camWorldPos = new THREE.Vector3();
const _cockpitOffset = new THREE.Vector3();
const _pylonLeftPos = new THREE.Vector3();
const _pylonRightPos = new THREE.Vector3();

class AloHangarScene extends xb.Script {
  private textures!: ProceduralTextureSet;
  private audio = new HangarAudio();
  private hangarWorldGroup = new THREE.Group();
  private env!: HangarEnvironment;
  private core!: AloCore;
  private carouselGroup = new THREE.Group();
  private pods: ProjectPod[] = [];
  private podMap = new Map<string, ProjectPod>();
  private workstations: WorkstationPlatform[] = [];
  private workstationMap = new Map<StationId, WorkstationPlatform>();
  private teleportPointer!: TeleportPointer;
  private handPinch!: HandPinchTracker;
  private chatPanel!: FloatingChatPanel;
  private voiceAgent!: VoiceAgent;
  private telemetry = new TelemetryService();
  private spatialConsole!: SpatialConsole;
  private hud!: HudOverlay;

  // Dynamic glowing tether linking the active pod into the central ALO AI Core
  private tetherLine!: THREE.Line;
  private tetherGeo!: THREE.BufferGeometry;
  private tetherMat!: THREE.LineBasicMaterial;
  private tetherPositions = new Float32Array(21 * 3);

  private envTexture: THREE.Texture | null = null;
  private activeFilter: CategoryId = 'all';
  private activeProjectId = BUILDONAUT_PROJECTS[0].id;
  private activeStationId: StationId = WORKSTATION_PLATFORMS[0].id;
  private hoveredStationId: StationId | null = null;
  private hoveredProjectId: string | null = null;
  private hoveredSourceType: string | null = null;
  private hoveredHandedness: xb.Handedness = xb.Handedness.NONE;
  private hoveredControllerObj: THREE.Object3D | null = null;
  private lastTeleportMs = 0;
  private lastCommandNorm = '';
  private lastCommandAt = 0;
  private speedMultiplier = 1.0;
  private autoOrbit = true;
  private orbitAngle = 0;
  private targetOrbitAngle = 0;
  private elapsed = 0;
  private lastTime = 0;
  private smoothFps = 60;
  private smoothFrameMs = 16.6;
  private telemetrySyncAccum = 0;
  private stationEnergyMap: Record<string, number> = {};
  private isARSession = false;
  private hasIntroducedZara = false;

  // Smooth world-rig teleportation targets (keeps headset tracking & simulator controls unbroken)
  private targetWorldYaw = 0;
  private currentWorldYaw = 0;
  private readonly orbitRadius = 1.62;

  private readonly handleFirstPointerDown = (e: PointerEvent) => {
    this.core.getWorldCorePos(_audioPos);
    this.audio.playHangarActivate(_audioPos);
    this.audio.startAmbient();
    // Skip auto-start if user clicked a HUD button (e.g. the Mic button itself) so click won't toggle it off
    if (e.target instanceof Element && e.target.closest('.bh-voice-bar, #bh-hud-root button, .bh-modal-backdrop')) {
      return;
    }
    this.initializeZaraVoice(true);
  };

  private initializeZaraVoice(announce: boolean): boolean {
    const bn = this.voiceAgent.getLang() === 'bn-BD';
    const voiceInfo = this.voiceAgent.getSelectedVoiceInfo(bn);
    const introMsg = bn
      ? 'আমি আলামিন অ্যাসিস্ট্যান্ট জারা বলছি। বাংলা ও ইংরেজি লাইভ ভয়েস এবং উবুন্টু সার্ভার কন্ট্রোল চালু হয়েছে। এখন স্বাভাবিকভাবে বলুন।'
      : "I am Zara, Alamin's assistant. Bilingual live voice and Ubuntu server control are ready. Speak naturally anytime.";
    const ok = announce && !this.hasIntroducedZara
      ? this.voiceAgent.announceAndListen(introMsg)
      : this.voiceAgent.startListening();

    if (announce && !this.hasIntroducedZara) {
      this.hasIntroducedZara = true;
      this.chatPanel.streamMessage(introMsg);
      this.hud.showAssistantCard({
        label: `Zara · Voice Ready (${voiceInfo.name})`,
        answer: introMsg,
      });
    } else if (ok) {
      this.hud.showToast(
        bn
          ? 'লাইভ ভয়েস চালু! এখন বাংলা বা ইংরেজিতে বলুন।'
          : 'Live voice active! Speak naturally in Bangla or English.',
      );
    }
    return ok;
  }

  private readonly handleKeyDown = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
      if (e.key === 'Escape') this.hud.closeDirectory();
      return;
    }
    this.audio.startAmbient();
    switch (e.key.toLowerCase()) {
      case 'arrowright':
      case 'd':
        this.audio.playMenuClick();
        this.stepProject(1);
        break;
      case 'arrowleft':
      case 'a':
        this.audio.playMenuClick();
        this.stepProject(-1);
        break;
      case ' ':
        e.preventDefault();
        this.triggerCorePulse();
        break;
      case 't':
        this.cycleWorkstation();
        break;
      case 'h':
        this.audio.playMenuClick();
        this.hud.toggleCollapse();
        break;
      case 'l':
        this.audio.playMenuClick();
        this.hud.toggleDirectory('videos');
        break;
      case 's':
        this.audio.playMenuClick();
        this.hud.toggleDirectory('skills');
        break;
      case 'e':
        this.audio.playMenuClick();
        this.hud.toggleDirectory('ubuntu');
        break;
      case 'w':
        this.audio.playMenuClick();
        this.hud.toggleDirectory('weekly');
        break;
      case 'v':
        this.audio.playMenuClick();
        this.toggleVoiceMic();
        break;
      case 'm': {
        this.audio.muted = !this.audio.muted;
        this.hud.setMuted(this.audio.muted);
        this.hud.showToast(this.audio.muted ? 'Spatial audio muted' : 'Spatial audio active');
        if (!this.audio.muted) this.audio.playMenuClick();
        break;
      }
      case 'u': {
        const mode = this.audio.cycleAmbientMode();
        this.hud.setAmbientMode(mode);
        this.audio.playMenuClick();
        const label =
          mode === 'boost' ? 'Deep ambient hums' : mode === 'off' ? 'Ambient hums off' : 'Ambient hums normal';
        this.hud.showToast(label);
        break;
      }
      case 'b':
        this.audio.playWorkstationSweep();
        this.hud.showToast('Spatial radar sweep around all 6 workstations');
        this.chatPanel.streamMessage('Running 3D positional audio sweep around all 6 hangar workstations.');
        break;
      case 'escape':
        this.audio.playMenuClick();
        this.hud.closeDirectory();
        break;
      case '1':
        this.audio.playMenuClick();
        this.teleportToStation('alo-core-bay');
        break;
      case '2':
        this.audio.playMenuClick();
        this.teleportToStation('evo-mobile-deck');
        break;
      case '3':
        this.audio.playMenuClick();
        this.teleportToStation('browser-cloud-station');
        break;
      case '4':
        this.audio.playMenuClick();
        this.teleportToStation('lab-games-pad');
        break;
      case '5':
        this.audio.playMenuClick();
        this.teleportToStation('skills-oss-hub');
        break;
      case '0':
        this.audio.playMenuClick();
        this.teleportToStation('command-bridge');
        break;
    }
  };

  init(): void {
    const renderer = xb.core.renderer;
    const scene = xb.core.scene;
    let maxAniso = 4;

    if (renderer instanceof THREE.WebGLRenderer) {
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      const pmrem = new THREE.PMREMGenerator(renderer);
      this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = this.envTexture;
      pmrem.dispose();

      maxAniso = renderer.capabilities.getMaxAnisotropy();
    }

    // Horizon-matched atmospheric depth for desktop preview
    scene.background = new THREE.Color(0x050a12);
    scene.fog = new THREE.FogExp2(0x060c16, 0.07);

    this.textures = createProceduralTextures(maxAniso);

    // Unified world group moved smoothly during spatial teleportation
    this.hangarWorldGroup.name = 'AloHangarWorldRig';
    this.add(this.hangarWorldGroup);

    // Build grounded hangar environment & studio lighting rig
    this.env = new HangarEnvironment(this.textures);
    this.hangarWorldGroup.add(this.env.group);

    // Build central composite ALO AI Core Reactor at local origin (0, 0, 0)
    this.core = new AloCore(this.textures);
    this.hangarWorldGroup.add(this.core.group);

    // Build interactive Workstation Platforms with spatial teleportation markers
    for (const def of WORKSTATION_PLATFORMS) {
      const ws = new WorkstationPlatform(def, this.textures);
      this.hangarWorldGroup.add(ws.group);
      this.workstations.push(ws);
      this.workstationMap.set(def.id, ws);
    }

    // Register all workstation beacons with the 3D positional Web Audio engine
    this.audio.registerStations(WORKSTATION_PLATFORMS.map((w) => w.id));

    // Parabolic VR/XR controller & hand-ray beam, reticle lock & arrival burst
    this.teleportPointer = new TeleportPointer();
    this.add(this.teleportPointer.group);

    // WebXR thumb–index pinch tracker & visual fingertip orbs (graceful no-op on desktop)
    this.handPinch = new HandPinchTracker();
    this.add(this.handPinch.group);

    // Build orbital carousel of all 12 interactive ALO AI / Buildonaut project pods
    this.carouselGroup.name = 'AloProjectCarousel';
    const total = BUILDONAUT_PROJECTS.length;
    for (let i = 0; i < total; i++) {
      const proj = BUILDONAUT_PROJECTS[i];
      const angle = (i / total) * Math.PI * 2;
      const pod = new ProjectPod(proj, this.textures, angle);
      pod.group.position.set(
        Math.sin(angle) * this.orbitRadius,
        0,
        Math.cos(angle) * this.orbitRadius,
      );
      this.carouselGroup.add(pod.group);
      this.pods.push(pod);
      this.podMap.set(proj.id, pod);
    }
    this.hangarWorldGroup.add(this.carouselGroup);

    // Dynamic curved energy tether connecting the active pod to the central ALO AI Core
    this.tetherGeo = new THREE.BufferGeometry();
    this.tetherGeo.setAttribute(
      'position',
      new THREE.BufferAttribute(this.tetherPositions, 3),
    );
    this.tetherMat = new THREE.LineBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.72,
    });
    this.tetherLine = new THREE.Line(this.tetherGeo, this.tetherMat);
    this.tetherLine.frustumCulled = false;
    this.tetherLine.xb = { pointerEvents: 'none' };
    this.add(this.tetherLine);

    // World-space XR Blocks flanking spatial UI cards (fixed comfortably in viewer cockpit)
    this.spatialConsole = new SpatialConsole({
      onPrev: () => this.stepProject(-1),
      onNext: () => this.stepProject(1),
      onSelectProject: (id) => this.selectProject(id),
      onTeleportStation: (stationId) => this.teleportToStation(stationId),
      onFilterChange: (cat) => this.setFilter(cat),
      onSpeedChange: (speed) => {
        this.speedMultiplier = speed;
      },
      onAutoOrbitChange: (enabled) => {
        this.autoOrbit = enabled;
      },
      onPulseCore: () => this.triggerCorePulse(),
      onCopyActiveLink: () => {
        const p = this.getActiveProject();
        const url = p.repoUrl ?? p.videoUrl;
        this.hud.copyText(url, `Copied link for ${p.shortTitle}`);
      },
      onCopyChannelHub: () => {
        this.hud.copyText(BUILDONAUT_CHANNEL_URL, 'Copied @Buildonaut-AI channel link');
      },
      onOpenDirectory: () => this.hud.openDirectory('videos'),
      onOpenSkills: () => this.hud.openDirectory('skills'),
      onMenuClick: () => {
        this.core.getWorldCorePos(_audioPos);
        this.audio.playMenuClick(_audioPos);
      },
    });
    // Hide bulky flanking 3D consoles by default for a calm, clutter-free voice-first hangar
    this.spatialConsole.detailCard.visible = false;
    this.spatialConsole.directoryCard.visible = false;
    this.add(this.spatialConsole.detailCard);
    this.add(this.spatialConsole.directoryCard);

    // Floating 3D real-time AI assistant chat dialogue panel inside the hangar
    this.chatPanel = new FloatingChatPanel({
      onToggleMic: () => this.toggleVoiceMic(),
      onToggleLang: () => this.toggleVoiceLang(),
      onMenuClick: () => {
        this.core.getWorldCorePos(_audioPos);
        this.audio.playMenuClick(_audioPos);
      },
    });
    this.add(this.chatPanel.card);

    // Continuous hands-free bilingual (Bangla + English) Web Speech API voice agent
    this.voiceAgent = new VoiceAgent({
      onStatusChange: (status) => {
        this.chatPanel.setVoiceStatus(status);
        this.hud.setVoiceStatus(status);
      },
      onLangChange: (lang) => {
        this.chatPanel.setLang(lang);
        this.hud.setVoiceLang(lang);
      },
      onTranscript: (text, isFinal) => {
        if (!isFinal) {
          this.hud.setCommandDraft(text);
          return;
        }
        this.hud.setCommandDraft('');
        this.handleAssistantCommand(text);
      },
      onError: (msg) => {
        this.hud.showToast(msg);
        this.chatPanel.streamMessage(msg);
      },
    }, 'bn-BD');

    // Minimal clean bottom Voice Bar + discreet Menu modal for full directory
    this.hud = new HudOverlay({
      onPrev: () => this.stepProject(-1),
      onNext: () => this.stepProject(1),
      onSelectProject: (id) => this.selectProject(id),
      onFilterChange: (cat) => this.setFilter(cat),
      onTeleportStation: (stationId) => this.teleportToStation(stationId),
      onCycleStation: () => this.cycleWorkstation(),
      onPulseCore: () => this.triggerCorePulse(),
      onToggleMute: () => {
        this.audio.muted = !this.audio.muted;
        return this.audio.muted;
      },
      onCycleAmbient: () => {
        const mode = this.audio.cycleAmbientMode();
        const label =
          mode === 'boost' ? 'Deep ambient hums' : mode === 'off' ? 'Ambient hums off' : 'Ambient hums normal';
        this.hud.showToast(label);
        return mode;
      },
      onToggleMic: () => this.toggleVoiceMic(),
      onToggleLang: () => this.toggleVoiceLang(),
      onSubmitCommand: (text) => this.handleAssistantCommand(text),
      onToggleSpeak: () => this.toggleVoiceSpeak(),
      onMenuClick: () => this.audio.playMenuClick(),
      onScreenCapture: () => void this.handleScreenAnalysis(),
      onFileUpload: (file) => void this.handleFileAnalysis(file),
    }, this.telemetry);
    this.chatPanel.setLang(this.voiceAgent.getLang());
    this.hud.setVoiceLang(this.voiceAgent.getLang());
    this.hud.setVoiceStatus(this.voiceAgent.getStatus());
    this.chatPanel.setVoiceStatus(this.voiceAgent.getStatus());
    this.hud.setSpeakEnabled(this.voiceAgent.isSpeakEnabled());
    this.chatPanel.setSpeakLabel(this.voiceAgent.isSpeakEnabled());

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('pointerdown', this.handleFirstPointerDown, { once: true });

    // Initialize directly at Command Bridge looking at ALO AI Core
    this.computeDesiredWorldTransform(WORKSTATION_PLATFORMS[0].id, _desiredWorldPos);
    this.hangarWorldGroup.position.copy(_desiredWorldPos);
    this.hangarWorldGroup.rotation.y = this.targetWorldYaw;
    this.currentWorldYaw = this.targetWorldYaw;
    this.workstationMap.get('command-bridge')?.setActive(true);
    this.hud.setActiveStation('command-bridge');
    this.spatialConsole.updateActiveStation(
      WORKSTATION_PLATFORMS[0].label,
      WORKSTATION_PLATFORMS[0].hex,
    );

    this.selectProject(BUILDONAUT_PROJECTS[0].id, false);
    this.lastTime = performance.now() * 0.001;
  }

  onSimulatorStarted(): void {
    this.isARSession = false;
    this.env.setARMode(false);
    const scene = xb.core.scene;
    scene.background = new THREE.Color(0x050a12);
    scene.fog = new THREE.FogExp2(0x060c16, 0.07);
  }

  onXRSessionStarted(): void {
    this.isARSession = true;
    this.env.setARMode(true);
    const scene = xb.core.scene;
    scene.background = null;
    scene.fog = null;
  }

  private toHandedness(value?: 'left' | 'right' | 'none'): xb.Handedness {
    if (value === 'left') return xb.Handedness.LEFT;
    if (value === 'right') return xb.Handedness.RIGHT;
    return xb.Handedness.NONE;
  }

  onHoverEnter(event: xb.HoverEvent): void {
    const target = event.target as THREE.Object3D | undefined;
    if (!target) return;

    const controller = event.source?.controller as THREE.Object3D | undefined;
    const sourceType = event.source?.type ?? null;
    const handedness = this.toHandedness(event.source?.handedness);

    const stationId = target.userData?.stationId as StationId | undefined;
    if (stationId) {
      const ws = this.workstationMap.get(stationId);
      if (ws) {
        this.hoveredStationId = stationId;
        this.hoveredProjectId = null;
        this.hoveredControllerObj = controller ?? null;
        this.hoveredSourceType = sourceType;
        this.hoveredHandedness = handedness;
        this.handPinch.setAccentColor(ws.definition.color);
        ws.setHovered(true);
        ws.getWorldMarkerPos(_audioPos);
        this.audio.playHover(_audioPos, stationId);
        const stIdx = WORKSTATION_PLATFORMS.findIndex((s) => s.id === stationId);
        this.audio.setAimTarget(_audioPos, stIdx >= 0 ? stIdx : 0);
      }
      return;
    }

    const projectId = target.userData?.projectId as string | undefined;
    if (projectId) {
      const pod = this.podMap.get(projectId);
      if (pod) {
        this.hoveredProjectId = projectId;
        this.hoveredStationId = null;
        this.hoveredControllerObj = controller ?? null;
        this.hoveredSourceType = sourceType;
        this.hoveredHandedness = handedness;
        this.handPinch.setAccentColor(CATEGORIES[pod.project.category].color);
        pod.setHovered(true);
        pod.getWorldAnchor(_audioPos);
        this.audio.playHover(_audioPos);
      }
    }
  }

  onHovering(event: xb.HoverEvent): void {
    const controller = event.source?.controller as THREE.Object3D | undefined;
    if (controller) {
      this.hoveredControllerObj = controller;
    }
    if (event.source?.type) {
      this.hoveredSourceType = event.source.type;
    }
    if (event.source?.handedness) {
      this.hoveredHandedness = this.toHandedness(event.source.handedness);
    }
  }

  onHoverExit(event: xb.HoverEvent): void {
    const target = event.target as THREE.Object3D | undefined;
    if (!target) return;

    const stationId = target.userData?.stationId as StationId | undefined;
    if (stationId) {
      this.workstationMap.get(stationId)?.setHovered(false);
      if (this.hoveredStationId === stationId) {
        this.hoveredStationId = null;
        this.hoveredControllerObj = null;
        this.hoveredSourceType = null;
        this.hoveredHandedness = xb.Handedness.NONE;
        this.audio.setAimTarget(null);
        this.teleportPointer.clearAim();
      }
      return;
    }

    const projectId = target.userData?.projectId as string | undefined;
    if (projectId) {
      this.podMap.get(projectId)?.setHovered(false);
      if (this.hoveredProjectId === projectId) {
        this.hoveredProjectId = null;
        this.hoveredControllerObj = null;
        this.hoveredSourceType = null;
        this.hoveredHandedness = xb.Handedness.NONE;
        this.teleportPointer.clearAim();
      }
    }
  }

  onObjectSelectStart(event: xb.SelectEvent): void {
    const target = event.target as THREE.Object3D | undefined;
    if (!target) return;

    if (target.userData?.kind === 'core') {
      event.stopGlobalPropagation();
      this.triggerCorePulse();
      return;
    }

    const stationId = target.userData?.stationId as StationId | undefined;
    if (stationId && this.workstationMap.has(stationId)) {
      event.stopGlobalPropagation();
      this.teleportToStation(stationId);
      return;
    }

    const projectId = target.userData?.projectId as string | undefined;
    if (projectId && this.podMap.has(projectId)) {
      event.stopGlobalPropagation();
      this.selectProject(projectId);
    }
  }

  private computeDesiredWorldTransform(stationId: StationId, outPos: THREE.Vector3): void {
    const ws =
      WORKSTATION_PLATFORMS.find((s) => s.id === stationId) ?? WORKSTATION_PLATFORMS[0];
    // Rotate world so the chosen station looks inward toward the ALO AI Core Reactor (-Z)
    this.targetWorldYaw = -ws.facingYaw;
    const cos = Math.cos(this.targetWorldYaw);
    const sin = Math.sin(this.targetWorldYaw);
    const rx = ws.position.x * cos + ws.position.z * sin;
    const rz = -ws.position.x * sin + ws.position.z * cos;
    // Place the active standing platform gently beneath the viewer (origin)
    outPos.set(-rx, 0, -rz);
  }

  private cycleWorkstation(): void {
    const idx = WORKSTATION_PLATFORMS.findIndex((s) => s.id === this.activeStationId);
    const next = WORKSTATION_PLATFORMS[(idx + 1) % WORKSTATION_PLATFORMS.length];
    this.teleportToStation(next.id);
  }

  private teleportToStation(stationId: StationId): void {
    const ws = this.workstationMap.get(stationId);
    if (!ws) return;

    this.lastTeleportMs = performance.now();
    this.activeStationId = stationId;
    for (const item of this.workstations) {
      item.setActive(item.definition.id === stationId);
    }

    this.computeDesiredWorldTransform(stationId, _desiredWorldPos);

    // Spatial teleportation confirmation burst & distinct harmonic chime at target beacon
    const stationIdx = Math.max(
      0,
      WORKSTATION_PLATFORMS.findIndex((s) => s.id === stationId),
    );
    _padWorldPos.set(0, 0, 0);
    ws.group.localToWorld(_padWorldPos);
    this.teleportPointer.triggerBurst(_padWorldPos, ws.definition.color);

    ws.getWorldMarkerPos(_audioPos);
    this.audio.playTeleport(_audioPos, stationIdx, stationId);

    // Update UI indicators & gently sync ecosystem filter to that workstation
    this.hud.setActiveStation(stationId);
    this.spatialConsole.updateActiveStation(ws.definition.label, ws.definition.hex);
    this.setFilter(ws.definition.filter);
    this.core.setTargetColor(ws.definition.color);
    this.hud.showToast(`Teleported to ${ws.definition.label}`);
    this.chatPanel.streamMessage(`Arrived at ${ws.definition.label}. ${ws.definition.summary}`);
  }

  private toggleVoiceMic(): void {
    if (this.voiceAgent.isListening()) {
      this.voiceAgent.stopListening();
      const bn = this.voiceAgent.getLang() === 'bn-BD';
      this.hud.showToast(bn ? 'ভয়েস লিসেনিং পজ করা হয়েছে।' : 'Voice listening paused.');
      return;
    }
    this.initializeZaraVoice(true);
  }

  private toggleVoiceLang(): void {
    const next = this.voiceAgent.toggleLang();
    const msg = next === 'bn-BD' ? 'বাংলা ভয়েস মোড চালু।' : 'English voice mode enabled.';
    this.hud.showToast(msg);
    this.chatPanel.streamMessage(msg);
  }

  private toggleVoiceSpeak(): void {
    const next = !this.voiceAgent.isSpeakEnabled();
    this.voiceAgent.setSpeakEnabled(next);
    this.hud.setSpeakEnabled(next);
    this.chatPanel.setSpeakLabel(next);
    this.hud.showToast(next ? 'Spoken replies enabled' : 'Spoken replies muted');
  }

  private async handleScreenAnalysis(prompt?: string): Promise<void> {
    const bn = this.voiceAgent.getLang() === 'bn-BD';
    this.voiceAgent.setStatus('executing');
    const frame = await captureScreenFrame();
    if (!frame) {
      const msg = bn
        ? 'স্ক্রিন শেয়ার বাতিল করা হয়েছে বা ব্রাউজার সাপোর্ট করছে না।'
        : 'Screen capture was cancelled or is not supported in this browser.';
      this.hud.showToast(msg);
      this.voiceAgent.setStatus(this.voiceAgent.isListening() ? 'listening' : 'idle');
      return;
    }
    this.hud.showAssistantCard({
      label: bn ? 'জারা · স্ক্রিন দেখছি...' : 'Zara · Analyzing Screen...',
      answer: bn ? 'ক্যাপচার করা স্ক্রিন বিশ্লেষণ করা হচ্ছে...' : 'Analyzing captured screen with Gemini Vision...',
    });
    const res = await analyzeMediaOrFile({
      prompt: prompt || (bn ? 'এই স্ক্রিনে কী দেখা যাচ্ছে এবং কোনো সমস্যা থাকলে সমাধান বলো।' : 'Describe what is on this screen and highlight any errors or next steps.'),
      lang: this.voiceAgent.getLang(),
      imageBase64: frame.base64,
      mimeType: frame.mimeType,
      fileName: 'screen-capture.jpg',
    });
    if (res.ok && res.answer) {
      this.hud.showAssistantCard({ label: 'Zara · Screen Intelligence', answer: res.answer });
      this.chatPanel.streamMessage(res.spokenSummary || res.answer.slice(0, 180));
      this.voiceAgent.speak(res.spokenSummary || res.answer.slice(0, 180));
    } else {
      this.hud.showAssistantCard({ label: 'Screen Vision Error', answer: res.error || 'Analysis failed.', isError: true });
      this.voiceAgent.setStatus(this.voiceAgent.isListening() ? 'listening' : 'idle');
    }
  }

  private async handleFileAnalysis(file: File): Promise<void> {
    const bn = this.voiceAgent.getLang() === 'bn-BD';
    this.voiceAgent.setStatus('executing');
    this.hud.showAssistantCard({
      label: `Zara · Reading ${file.name}`,
      answer: bn ? 'ফাইলটি বিশ্লেষণ করা হচ্ছে...' : 'Analyzing uploaded file...',
    });
    const payload = await readUploadedFile(file);
    const res = await analyzeMediaOrFile({
      prompt: bn ? 'এই ফাইলটি সংক্ষেপে বুঝিয়ে বলো এবং কোনো সমস্যা বা উন্নতির সুযোগ থাকলে বলো।' : 'Summarize this file, spot any bugs or risks, and recommend next actions.',
      lang: this.voiceAgent.getLang(),
      ...payload,
    });
    if (res.ok && res.answer) {
      this.hud.showAssistantCard({ label: `Zara · File: ${file.name}`, answer: res.answer });
      this.chatPanel.streamMessage(res.spokenSummary || res.answer.slice(0, 180));
      this.voiceAgent.speak(res.spokenSummary || res.answer.slice(0, 180));
    } else {
      this.hud.showAssistantCard({ label: 'File Analysis Error', answer: res.error || 'Analysis failed.', isError: true });
      this.voiceAgent.setStatus(this.voiceAgent.isListening() ? 'listening' : 'idle');
    }
  }

  /**
   * Natural-language bilingual (Bangla + English) command router.
   * Executes work automatically right after normal speech and replies in the matching language.
   */
  private handleAssistantCommand(rawText: string): void {
    const text = rawText.trim();
    if (!text) return;

    // Hard duplicate-submission guard (prevents rapid voice/UI double fires)
    const normCmd = text.toLowerCase().replace(/\s+/g, ' ').trim();
    const nowMs = Date.now();
    if (normCmd === this.lastCommandNorm && nowMs - this.lastCommandAt < 2500) {
      return;
    }
    this.lastCommandNorm = normCmd;
    this.lastCommandAt = nowMs;

    const bn = isBanglaText(text) || this.voiceAgent.getLang() === 'bn-BD';
    this.chatPanel.pushUserMessage(text);
    this.voiceAgent.setStatus('executing');
    const q = text.toLowerCase();

    const finish = (reply: string, speakReply = true, alreadyPersisted = false) => {
      let finalReply = reply.trim();
      if (!this.hasIntroducedZara) {
        this.hasIntroducedZara = true;
        const alreadyIntroduced =
          finalReply.includes('জারা বলছি') || /zara,\s*alamin/i.test(finalReply);
        if (!alreadyIntroduced && !alreadyPersisted) {
          const intro = bn
            ? 'আমি আলামিন অ্যাসিস্ট্যান্ট জারা বলছি। '
            : "I am Zara, Alamin's assistant. ";
          finalReply = `${intro}${finalReply}`;
        }
      }
      if (!alreadyPersisted) {
        void recordConversationTurn({ role: 'owner', text, lang: this.voiceAgent.getLang() });
        void recordConversationTurn({ role: 'assistant', text: finalReply, lang: this.voiceAgent.getLang() });
      }
      this.chatPanel.streamMessage(finalReply);
      if (speakReply) {
        this.voiceAgent.speak(finalReply);
      } else {
        this.voiceAgent.setStatus(this.voiceAgent.isListening() ? 'listening' : 'idle');
      }
    };

    // 0. Language switching & friendly live greetings
    if (q.includes('switch to english') || q.includes('english mode') || q.includes('ইংরেজি') || q.includes('ইংলিশ')) {
      this.voiceAgent.setLang('en-US');
      finish('English live voice mode active. Just speak normally and I will do the rest.');
      return;
    }
    if (q.includes('switch to bangla') || q.includes('bangla mode') || q.includes('বাংলায়') || q === 'বাংলা') {
      this.voiceAgent.setLang('bn-BD');
      finish('বাংলা লাইভ ভয়েস চালু। আপনি স্বাভাবিকভাবে বলুন, আমি অটো কাজ করে দেব।');
      return;
    }
    // Voice pause / wake hands-free controls
    if (/^(stop listening|pause voice|sleep zara|stop mic)$|মাইক বন্ধ|চুপ করো|লিসেনিং বন্ধ/.test(q)) {
      this.voiceAgent.stopListening();
      const pauseMsg = bn
        ? 'ভয়েস লিসেনিং পজ করা হয়েছে। আবার কথা বলতে মাইক বাটনে চাপ দিন।'
        : 'Voice listening paused. Tap Speak whenever you need me again.';
      this.chatPanel.streamMessage(pauseMsg);
      this.hud.showToast(pauseMsg);
      return;
    }
    if (/^(hey\s+|ok\s+|hi\s+)?zara$|(হেই\s+)?জারা$/.test(q)) {
      const voiceInfo = this.voiceAgent.getSelectedVoiceInfo(bn);
      this.triggerCorePulse();
      finish(
        bn
          ? `জি, আমি জারা শুনছি (${voiceInfo.lang})। উবুন্টু সার্ভার বা যেকোনো কাজের নির্দেশ দিন।`
          : `Yes, Zara is listening (${voiceInfo.lang}). Give me an Ubuntu server or assistant command.`,
      );
      return;
    }
    if (q === 'status' || q === 'bot status' || q === 'zara status') {
      finish(
        bn
          ? 'আমি প্রস্তুত আলামিন। আপনি স্বাভাবিকভাবে বাংলায় বা ইংরেজিতে বলুন — আমি কাজ করে আপডেট জানাব।'
          : 'I am ready, Alamin. Speak naturally in Bangla or English and I will handle it and update you.',
      );
      return;
    }
    if (
      q.includes('show console') ||
      q.includes('show panels') ||
      q.includes('প্যানেল দেখাও')
    ) {
      this.spatialConsole.detailCard.visible = true;
      this.spatialConsole.directoryCard.visible = true;
      finish(bn ? 'সাইড প্যানেলগুলো দেখানো হয়েছে।' : 'Side console panels shown.');
      return;
    }
    if (
      q.includes('hide console') ||
      q.includes('hide panels') ||
      q.includes('clean view') ||
      q.includes('প্যানেল লুকাও') ||
      q.includes('পরিষ্কার')
    ) {
      this.spatialConsole.detailCard.visible = false;
      this.spatialConsole.directoryCard.visible = false;
      finish(bn ? 'স্ক্রিন পরিষ্কার করা হয়েছে। শুধু ভয়েস চালু থাকছে।' : 'View cleaned up. Live voice stays active.');
      return;
    }
    if (
      q.includes('open menu') ||
      q.includes('show menu') ||
      q.includes('মেনু') ||
      q.includes('বিস্তারিত')
    ) {
      this.hud.openDirectory('ubuntu');
      finish(bn ? 'সম্পূর্ণ মেনু খোলা হয়েছে।' : 'Opened the full menu.');
      return;
    }
    if (
      q.includes('run all') ||
      q.includes('start all') ||
      q.includes('সব চালু') ||
      q.includes('ডেমো')
    ) {
      this.triggerCorePulse();
      this.audio.playWorkstationSweep();
      this.cycleWorkstation();
      finish(
        bn
          ? 'কোর পালস, সাউন্ড সুইপ এবং অটো স্টেশন ট্রানজিশন সব চালু করা হয়েছে।'
          : 'Core pulse, spatial radar sweep, and live station transition started automatically.',
      );
      return;
    }

    // 1. Mic / dialog / system controls
    if (q.includes('stop listening') || q.includes('mic off') || q.includes('মাইক বন্ধ') || q.includes('চুপ')) {
      this.voiceAgent.stopListening();
      finish(
        bn ? 'মাইক বন্ধ করা হয়েছে। দরকার হলে আবার বলুন বা ট্যাপ করুন।' : 'Microphone paused. Tap Mic or press V anytime.',
        false,
      );
      return;
    }
    if (q.includes('close directory') || q.includes('close modal') || q === 'close' || q.includes('বন্ধ কর')) {
      this.hud.closeDirectory();
      finish(bn ? 'মেনু বন্ধ করা হয়েছে।' : 'Menu closed.');
      return;
    }
    if (q.includes('copy installer') || q.includes('install script')) {
      this.hud.copyUbuntuArtifact('install');
      finish('Copied the Ubuntu server installer script to your clipboard.');
      return;
    }
    if (q.includes('docker compose') || q.includes('compose file')) {
      this.hud.openUbuntuEvo('compose');
      finish('Opened ALO AI Evo Ubuntu Server builder on docker-compose.yml.');
      return;
    }
    if (q.includes('voice pipeline') || q.includes('voice server') || q.includes('ভয়েস সার্ভার')) {
      this.hud.openUbuntuEvo('voice');
      finish(
        bn
          ? 'উবুন্টু ভয়েস পাইপলাইন খোলা হয়েছে — বাংলা ফিমেল TTS (bangla_tts_female, Indic Parler-TTS, Indic-TTS, MMS-TTS) এবং Kokoro-82M যুক্ত।'
          : 'Opened Zara Ubuntu voice pipeline (bangla_tts_female VITS, Indic Parler-TTS, AI4Bharat Indic-TTS, Meta MMS-TTS & Kokoro-82M).',
      );
      return;
    }
    if (
      q.includes('dual team') ||
      q.includes('security team') ||
      q.includes('verifier') ||
      q.includes('decepticon') ||
      q.includes('team b') ||
      q.includes('ডুয়াল টিম') ||
      q.includes('সিকিউরিটি')
    ) {
      this.hud.openUbuntuEvo('dualTeamVerifier');
      finish(
        'Opened Team B independent security verifier (dual_team_verifier.py) — checks every staged build before isolated promotion.',
      );
      return;
    }
    if (
      q.includes('alo ctl') ||
      q.includes('alo-ctl') ||
      q.includes('add mcp') ||
      q.includes('isolated mcp') ||
      q.includes('easy install') ||
      q.includes('learn from open source') ||
      q.includes('নলেজ')
    ) {
      this.hud.openUbuntuEvo('aloCtl');
      finish(
        'Opened alo-ctl easy Ubuntu CLI — adds every new MCP or knowledge repo into its own isolated namespace with zero mixing.',
      );
      return;
    }
    if (
      q.includes('daemon') ||
      q.includes('health check') ||
      q.includes('telemetry') ||
      q.includes('metrics') ||
      q.includes('ডেমন') ||
      q.includes('হেলথ')
    ) {
      this.hud.openUbuntuEvo('daemonInstall');
      finish(
        'Opened ALO AI Evo daemon installer (alo-daemon-install.sh) and real-time Recharts health-check dashboard.',
      );
      return;
    }
    // Enterprise Multi-Project Isolation & Variant Routing (Zero Mixup!)
    if (
      q.includes('unlock project') ||
      q.includes('লক খোল') ||
      q.includes('আনলক')
    ) {
      this.hud.lockProject(null);
      finish(
        bn
          ? 'প্রজেক্ট লক খুলে দেওয়া হয়েছে। পরের কাজের আগে প্রজেক্টের নাম বলবেন।'
          : 'Project lock released. Mention a project name before your next task.',
      );
      return;
    }
    if (
      q.includes('list projects') ||
      q.includes('show projects') ||
      q.includes('all projects') ||
      q.includes('প্রজেক্ট লিস্ট') ||
      q.includes('সকল প্রজেক্ট') ||
      q.includes('সব প্রজেক্ট') ||
      q.includes('প্রজেক্ট দেখাও') ||
      q.includes('ভেরিয়েন্ট') ||
      q.includes('ভেরিয়েন্ট')
    ) {
      const names = this.hud
        .getProjects()
        .map((p) => `${p.id} (:${p.mcpPort})`)
        .join(', ');
      this.hud.openUbuntuEvo('aloProject');
      finish(
        bn
          ? `আইসোলেটেড প্রজেক্টগুলো খোলা হয়েছে: ${names}। কোনো কাজ দিলে শুধু সেই প্রজেক্টের আলাদা ভেরিয়েন্টে চলবে।`
          : `Opened isolated projects: ${names}. Every task runs inside its own isolated Git worktree variant.`,
      );
      return;
    }

    // A. Honest Gmail / Email check (NEVER pretend to read private inbox without OAuth!)
    if (
      q.includes('email') ||
      q.includes('gmail') ||
      q.includes('inbox') ||
      q.includes('ইমেইল') ||
      q.includes('জিমেইল') ||
      q.includes('মেইল')
    ) {
      const msg = bn
        ? 'সত্যি বলতে, আমি এখন আপনার ব্যক্তিগত Gmail ইনবক্স পড়তে পারি না কারণ Google Workspace OAuth (gmail.readonly) এখনো সংযুক্ত করা হয়নি। আপনি চাইলে বলুন—আমি Gmail OAuth কানেকশন সেটআপ করে দেব।'
        : 'To be completely honest, I cannot read your private Gmail inbox yet because Google Workspace OAuth (gmail.readonly) is not connected. Ask me if you would like to connect Gmail OAuth now.';
      this.hud.showAssistantCard({
        label: 'Gmail · Not Connected',
        answer: msg,
        isError: true,
      });
      finish(msg);
      return;
    }

    // B. Real AI / Search / YouTube / News / Coding intent fast-path (bypasses project alias collisions)
    const isRealAiQuery =
      q.includes('youtube') ||
      q.includes('ইউটিউব') ||
      q.includes('news') ||
      q.includes('headline') ||
      q.includes('খবর') ||
      q.includes('নিউজ') ||
      q.includes('search') ||
      q.includes('google') ||
      q.includes('সার্চ') ||
      q.includes('খুঁজে') ||
      q.includes('গুগল') ||
      q.includes('code') ||
      q.includes('coding') ||
      q.includes('script') ||
      q.includes('python') ||
      q.includes('typescript') ||
      q.includes('javascript') ||
      q.includes('html') ||
      q.includes('css') ||
      q.includes('sql') ||
      q.includes('কোড') ||
      q.includes('কোডিং') ||
      q.includes('স্ক্রিপ্ট') ||
      q.includes('weather') ||
      q.includes('আবহাওয়া');

    const runLiveAssistant = (promptText: string) => {
      const locked = this.hud.getLockedProject();
      const firstTurn = !this.hasIntroducedZara;
      this.hud.showAssistantCard({
        label: bn ? 'জারা · চিন্তা করছি...' : 'Zara · Working...',
        answer: bn
          ? 'আপনার আগের কথাবার্তা ও লং-টার্ম মেমোরি মিলিয়ে উত্তর তৈরি করছি...'
          : 'Checking your conversation history and long-term memory...',
      });
      void askLiveAssistant({
        prompt: promptText,
        lang: this.voiceAgent.getLang(),
        lockedProjectId: locked?.id ?? null,
        conversationId: 'zara-main',
        isFirstTurn: firstTurn,
      }).then((res) => {
        if (!res.ok) {
          this.hud.showAssistantCard({
            label: res.code === 'MISSING_API_KEY' ? 'API Key Needed' : 'Assistant Error',
            answer: res.answer,
            isError: true,
          });
          finish(res.spokenSummary, true, true);
          return;
        }
        const tagMap: Record<string, string> = {
          youtube: 'YouTube Search · Live',
          news: 'Latest News · Live',
          search: 'Web Search · Live',
          coding: 'Coding · Gemini Helium',
          general: 'জারা · ALO AI',
        };
        const memBadge = res.memorySaved?.mcpAuthorized
          ? (res.memorySaved.savedFact ? ' · Saved to Memory MCP' : ' · Memory MCP')
          : '';
        this.hud.showAssistantCard({
          label: `${tagMap[res.intent ?? 'general'] ?? 'জারা · ALO AI'}${memBadge}`,
          answer: res.answer,
          sources: res.sources,
          directSearchUrl: res.directSearchUrl,
        });
        finish(res.spokenSummary, true, true);
      });
    };

    // 1.3 Live Hands-Free Ubuntu Server Telemetry, Health & Zero-Trust Policy Commands
    if (/(server|ubuntu)\s+(status|metrics|info|telemetry|stats|load)|list\s+servers|check\s+(cpu|ram|memory|uptime)|server\s+[ab]\b|সার্ভার(\s+এর)?\s*(স্ট্যাটাস|তথ্য|অবস্থা)|সিপিইউ|র‍্যাম|আপটাইম/.test(q)) {
      this.triggerCorePulse();
      void Promise.all([brahmaTelemetry(), brahmaStatusForVoice()]).then(([tel, status]) => {
        const mode = status.health?.mode?.toUpperCase() ?? 'STANDARD';
        const ramPct = status.health?.memUsedPct ?? '?';
        const entries = Object.entries(tel.telemetry || {}).slice(0, 8);
        const lines = entries.map(([k, v]) => `• ${k}: ${JSON.stringify(v.value)} [${v.status} ← ${v.source}]`).join('\n');
        const summary = bn
          ? `অ্যাক্টিভ হোস্ট অনলাইন। র‍্যাম ব্যবহার ${ramPct}%, মোড ${mode}। সার্ভার এ ও বি পেয়ারিং/লাইভ অডিটের অপেক্ষায় রয়েছে।`
          : `Active host is online in ${mode} mode with ${ramPct}% RAM used. Live telemetry pulled from the canonical Brahma backend; Server A/B are pending pairing.`;
        this.hud.showAssistantCard({
          label: `Zara · Ubuntu Server Telemetry (${mode})`,
          answer: `${summary}\n\n${lines || 'No telemetry fields returned.'}`,
        });
        finish(summary);
      }).catch(() => {
        finish(bn ? 'সার্ভার স্ট্যাটাস আনতে সমস্যা হয়েছে।' : 'Could not reach the server telemetry endpoint.');
      });
      return;
    }

    if (/(server|ubuntu|system|api)\s+health|is\s+server\s+(up|ready|ok)|check\s+readiness|সার্ভার\s+হেলথ|হেলথ\s+চেক/.test(q)) {
      this.triggerCorePulse();
      void Promise.all([brahmaHealth(), brahmaAudit()]).then(([h, aud]) => {
        const okAll = h.status === 'ok' && aud.chain.ok;
        const summary = bn
          ? (okAll
            ? `সার্ভার হেলথ ওকে। র‍্যাম ব্যবহার ${h.memUsedPct}%, মোড ${h.mode.toUpperCase()} এবং অডিট চেইন (${aud.chain.count} এন্ট্রি) বৈধ রয়েছে।`
            : `সতর্কতা! সার্ভার হেলথ বা অডিট চেইন চেকে সমস্যা পাওয়া গেছে।`)
          : (okAll
            ? `Server health is OK. RAM usage ${h.memUsedPct}% in ${h.mode.toUpperCase()} mode, and the hash-chained audit ledger (${aud.chain.count} events) is valid.`
            : `Warning! Server health or audit chain check reported an issue.`);
        this.hud.showAssistantCard({
          label: `Zara · Ubuntu Health (${okAll ? 'OK' : 'WARN'})`,
          answer: `${summary}\n\n• /api/brahma/health: ${h.status} · RAM ${h.memUsedPct}% · mode ${h.mode}\n• /api/brahma/audit: chain ok=${String(aud.chain.ok)} (${aud.chain.count} events)`,
          isError: !okAll,
        });
        finish(summary);
      }).catch(() => {
        finish(bn ? 'হেলথ এন্ডপয়েন্টে পৌঁছানো যায়নি।' : 'Could not reach server health endpoints.');
      });
      return;
    }

    // Emergency Kill Switch via voice (safe-stop all agents, MCP, A2A, browser sessions)
    if (/(emergency\s+)?kill\s*switch|stop\s+all\s+agents|halt\s+all\s+agents|কিল\s*সুইচ|সব\s+এজেন্ট\s+বন্ধ/.test(q)) {
      this.triggerCorePulse();
      void brahmaKillSwitchActivate(`Voice command: ${text}`).then((res) => {
        const msg = bn
          ? `জরুরি কিল সুইচ সক্রিয় করা হয়েছে। সব এজেন্ট, A2A, MCP ও ব্রাউজার সেশন থামানো হয়েছে।`
          : `Emergency kill switch activated. All agents, A2A delegation, MCP invocations, and browser sessions are halted.`;
        this.hud.showAssistantCard({
          label: `Zara · Emergency Kill Switch (${res.state.active ? 'ACTIVE' : 'OFF'})`,
          answer: `${msg}\n\n• Reason: ${res.state.reason}`,
          isError: true,
        });
        finish(msg);
      }).catch((e: unknown) => {
        finish(bn ? 'কিল সুইচ সক্রিয় করা যায়নি।' : `Could not activate kill switch: ${e instanceof Error ? e.message : 'auth required'}`);
      });
      return;
    }

    // Independent deterministic verification via voice
    if (/run\s+(independent\s+)?verification|independent\s+verify|security\s+verify|ভেরিফিকেশন\s+চালাও/.test(q)) {
      this.triggerCorePulse();
      void brahmaRunIndependentVerify().then((res) => {
        const rep = res.report;
        const okAll = rep.failed === 0;
        const msg = bn
          ? `স্বতন্ত্র নিরাপত্তা যাচাই সম্পন্ন: ${rep.passed}/${rep.checks.length}টি পাস, ${rep.failed}টি ফেল।`
          : `Independent security verification complete: ${rep.passed} of ${rep.checks.length} passed, ${rep.failed} failed.`;
        const detail = rep.checks.map((c) => `${c.status === 'PASS' ? '✓' : '✗'} ${c.id} ${c.name}: ${c.evidence}`).join('\n');
        this.hud.showAssistantCard({
          label: `Brahma · Independent Verification (${rep.passed}/${rep.checks.length})`,
          answer: `${msg}\n\n${detail}`,
          isError: !okAll,
        });
        finish(msg);
      }).catch((e: unknown) => {
        finish(bn ? 'ভেরিফিকেশন চালানো যায়নি।' : `Independent verification failed: ${e instanceof Error ? e.message : 'auth required'}`);
      });
      return;
    }

    // Zero-Trust Policy-Gated Ubuntu Operations (dry-run classify only — never runs unapproved shell commands!)
    const ubuntuActionMatch: Array<{ re: RegExp; cmd: string; label: string }> = [
      { re: /restart\s+(app|server|service|ubuntu|daemon)|রিস্টার্ট(\s+করো)?/, cmd: 'restart service', label: 'Restart Application' },
      { re: /deploy\s+(prod|production|server|live)|প্রোডাকশন\s+ডিপ্লয়|ডিপ্লয়\s+করো/, cmd: 'deploy production', label: 'Deploy Production' },
      { re: /(modify|change|open|close|update)\s+(firewall|ufw)|ফায়ারওয়াল/, cmd: 'modify firewall', label: 'Modify Firewall (UFW)' },
      { re: /(change|edit|modify)\s+ssh|এসএসএইচ\s+কনফিগ/, cmd: 'change ssh config', label: 'Change SSH Config' },
      { re: /install\s+(package|dependency|apt|npm|pip)|প্যাকেজ\s+ইনস্টল/, cmd: 'install package', label: 'Install Dependency' },
      { re: /delete\s+(database|db|prod|production)|ডেটাবেস\s+ডিলিট|প্রোডাকশন\s+ফাইল\s+ডিলিট/, cmd: 'delete database', label: 'Delete Database' },
    ];
    const matchedPolicy = ubuntuActionMatch.find((m) => m.re.test(q));
    if (matchedPolicy) {
      this.triggerCorePulse();
      void brahmaExecute(matchedPolicy.cmd, true).then((res) => {
        const preview = (res.preview ?? {}) as { level?: string; reason?: string; decision?: string; actionClass?: string };
        const level = String(preview.level ?? preview.decision ?? 'approval');
        const reason = String(preview.reason ?? 'Requires Zero-Trust gateway check.');
        const isBlocked = level === 'blocked' || level === 'deny' || level === 'forbidden';
        const isAllowed = level === 'auto' || level === 'allow' || level === 'allowed';
        const msg = isAllowed
          ? (bn ? `ড্রাই-রান অনুযায়ী '${matchedPolicy.label}' অনুমোদিত।` : `Dry-run check: '${matchedPolicy.label}' is allowed by policy.`)
          : isBlocked
            ? (bn ? `নিরাপত্তার কারণে '${matchedPolicy.label}' ব্লক করা হয়েছে: ${reason}` : `Blocked '${matchedPolicy.label}' by Zero-Trust policy: ${reason}`)
            : (bn ? `'${matchedPolicy.label}' সরাসরি চালানো হবে না — ওনার অনুমোদনের প্রয়োজন। ব্রহ্মা ড্যাশবোর্ড থেকে Execute করে কিউতে পাঠান।` : `'${matchedPolicy.label}' requires explicit owner approval. I ran a dry-run check only and did not execute or create a stray approval record.`);
        this.hud.showAssistantCard({
          label: `Zara · Policy Dry-Run (${level})`,
          answer: `${msg}\n\n• Command: ${matchedPolicy.cmd}\n• Preview: ${JSON.stringify(preview, null, 2)}`,
          isError: isBlocked,
        });
        finish(msg);
      }).catch(() => {
        finish(bn ? 'সিকিউরিটি পলিসি চেক ব্যর্থ হয়েছে।' : 'Security policy dry-run check failed.');
      });
      return;
    }

    // 1.4 Direct Voice Routing for ALO Brahma Core & Zero-Trust Controls
    if (/brahma(\s+dashboard|\s+core)?|security center|owner dashboard|ব্রহ্মা(\s+ড্যাশবোর্ড)?|সিকিউরিটি সেন্টার/.test(q)) {
      this.hud.openDirectory('brahma');
      finish(bn ? 'ব্রহ্মা কোর ও জিরো-ট্রাস্ট ড্যাশবোর্ড খোলা হয়েছে।' : 'Opened ALO Brahma Core Owner Dashboard.');
      return;
    }

    if (/verify audit|check audit|audit integrity|অডিট চেক|অডিট ভেরিফাই/.test(q)) {
      void brahmaAudit().then((res) => {
        const msg = res.chain.ok
          ? (bn ? `অডিট লেজার সম্পূর্ণ অক্ষত রয়েছে। মোট ${res.chain.count}টি এন্ট্রি যাচাই হয়েছে।` : `Audit ledger verified intact. ${res.chain.count} hash-chained entries checked.`)
          : (bn ? `সতর্কতা! অডিট লেজারে অসামঞ্জস্য পাওয়া গেছে।` : `Alert! Audit chain verification failed.`);
        this.hud.showAssistantCard({ label: 'Brahma · Audit Integrity', answer: msg, isError: !res.chain.ok });
        finish(msg);
      }).catch(() => {
        finish(bn ? 'অডিট লেজার যাচাই করা যায়নি।' : 'Could not verify audit ledger.');
      });
      return;
    }

    const modeMatch = q.match(/\b(eco|standard|intensive)\s+mode\b/) ||
      (q.includes('ইকো মোড') ? ['eco mode', 'eco'] : q.includes('স্ট্যান্ডার্ড মোড') ? ['standard mode', 'standard'] : q.includes('ইনটেনসিভ মোড') ? ['intensive mode', 'intensive'] : null);
    if (modeMatch) {
      const targetMode = modeMatch[1] as 'eco' | 'standard' | 'intensive';
      void brahmaSetMode(targetMode).then(() => {
        const msg = bn ? `সিস্টেম অপারেটিং মোড ${targetMode.toUpperCase()} তে পরিবর্তন করা হয়েছে।` : `Operating mode switched to ${targetMode.toUpperCase()}.`;
        this.hud.showAssistantCard({ label: 'Brahma · Operating Mode', answer: msg });
        finish(msg);
      }).catch(() => {
        const msg = bn ? 'অপারেটিং মোড পরিবর্তন করা যায়নি।' : 'Could not update operating mode.';
        this.hud.showAssistantCard({ label: 'Brahma · Operating Mode', answer: msg, isError: true });
        finish(msg);
      });
      return;
    }

    if (/\b(pending\s+)?approvals?\b|অনুমোদন/.test(q) && !q.includes('policy')) {
      void brahmaApprovals().then((ov) => {
        const pending = ov.approvals.filter((a) => a.status === 'pending');
        const detail = pending.length
          ? pending.slice(0, 6).map((a) => `• [${a.level}] ${a.action} — ${a.rationale}`).join('\n')
          : (bn ? 'এই মুহূর্তে কোনো অনুমোদন অপেক্ষমাণ নেই।' : 'No pending approvals right now.');
        this.hud.showAssistantCard({ label: `Brahma · Approvals (${pending.length})`, answer: detail });
        finish(bn ? `মোট ${pending.length}টি অনুমোদন অপেক্ষমাণ আছে।` : `There are ${pending.length} pending approvals.`);
      }).catch(() => {
        const err = bn ? 'অনুমোদন তালিকা পাওয়া যায়নি।' : 'Unable to fetch pending approvals.';
        this.hud.showAssistantCard({ label: 'Brahma · Approvals', answer: err, isError: true });
        finish(err);
      });
      return;
    }

    if (/hardware safety|check esp32|hc-sr04|esp32.*5v|হার্ডওয়্যার সেফটি/.test(q)) {
      const hasDivider = /divider|ডিভাইডার/.test(q);
      void brahmaHardwareCheck('esp32', 'hc-sr04', hasDivider).then((res) => {
        const safe = res.check.level === 'safe' || res.check.level === 'ok';
        const issues = res.check.issues.length ? `\n\n${res.check.issues.map((w) => `• ${w}`).join('\n')}` : '';
        const conflicts = res.pinConflicts.length ? `\n${res.pinConflicts.map((w) => `• ${w}`).join('\n')}` : '';
        const summary = safe
          ? (bn ? `ভোল্টেজ ডিভাইডার সহ ESP32 ও HC-SR04 নিরাপদ (${res.check.level})।` : `ESP32 + HC-SR04 with voltage divider is ${res.check.level}.`)
          : (bn ? `নিরাপত্তা সতর্কতা! ভোল্টেজ ডিভাইডার ছাড়া ESP32 (3.3V) ও 5V HC-SR04 সরাসরি সংযোগ নিরাপদ নয় (${res.check.level})।` : `Safety warning! ESP32 (3.3V) to 5V HC-SR04 wiring is classified as ${res.check.level}.`);
        this.hud.showAssistantCard({
          label: `Brahma · Hardware Safety (${res.check.level})`,
          answer: `${summary}${issues}${conflicts}\n\n${res.guidance}`,
          isError: !safe,
        });
        finish(summary);
      }).catch(() => {
        finish(bn ? 'হার্ডওয়্যার সেফটি চেক ব্যর্থ হয়েছে।' : 'Hardware safety check failed.');
      });
      return;
    }

    // 1.5 Direct Voice Routing for ALL 9 Autonomous Zara Capabilities
    if (/command hub|all features|all tools|কমান্ড হাব|সব ফিচার/.test(q)) {
      this.hud.openDirectory('hub');
      finish(bn ? '৯-সিস্টেম কমান্ড হাব খোলা হয়েছে।' : 'Opened Zara 9-System Command Hub.');
      return;
    }

    // Screen Intelligence
    if (/look at (my )?screen|analyze (my )?screen|read (my )?screen|capture screen|স্ক্রিন দেখো|স্ক্রিন বিশ্লেষণ/.test(q)) {
      finish(bn ? 'স্ক্রিন শেয়ার সিলেক্ট করুন, আমি এখনই দেখে বলছি।' : 'Select the screen to share and I will analyze it right away.');
      void this.handleScreenAnalysis(text);
      return;
    }

    // Persistent Memory
    if (/^(remember|save memory|note that)\s+/i.test(text) || q.startsWith('মনে রাখো') || q.startsWith('সেভ করো')) {
      const val = text.replace(/^(remember|save memory|note that|মনে রাখো|সেভ করো)[:\s]*/i, '').trim();
      if (val) {
        void saveMemory(val, 'note').then((res) => {
          const msg = res.ok
            ? (bn ? `মনে রাখা হয়েছে: ${val}` : `Saved to persistent memory: ${val}`)
            : (res.error || 'Could not save memory.');
          this.hud.showAssistantCard({ label: 'Zara · Persistent Memory', answer: msg });
          finish(msg);
        });
        return;
      }
    }
    if (/show memory|my memories|what do you remember|মেমোরি দেখাও/.test(q)) {
      void fetchMemories().then((mems) => {
        const body = mems.length
          ? mems.slice(0, 8).map((m) => `• [${m.category}] ${m.value}`).join('\n')
          : (bn ? 'এখনো কোনো মেমোরি সেভ করা নেই।' : 'No saved memories yet.');
        this.hud.showAssistantCard({ label: `Zara · Memory (${mems.length})`, answer: body });
        finish(bn ? `মোট ${mems.length}টি তথ্য মনে রাখা আছে।` : `I have ${mems.length} items in persistent memory.`);
      });
      return;
    }

    // Task Planning
    if (/^(add task|create task|plan task)\s+/i.test(text) || q.startsWith('টাস্ক অ্যাড') || q.startsWith('টাস্ক যোগ')) {
      const title = text.replace(/^(add task|create task|plan task|টাস্ক অ্যাড করো|টাস্ক যোগ করো|টাস্ক অ্যাড|টাস্ক যোগ)[:\s]*/i, '').trim();
      if (title) {
        void addTask(title, 'normal', this.hud.getLockedProject()?.id).then((res) => {
          const msg = res.ok
            ? (bn ? `টাস্ক প্ল্যানে যোগ হয়েছে: ${title}` : `Added task: ${title}`)
            : (res.error || 'Could not add task.');
          this.hud.showAssistantCard({ label: 'Zara · Task Planner', answer: msg });
          finish(msg);
        });
        return;
      }
    }
    if (/show (my )?tasks|list tasks|task list|টাস্ক দেখাও/.test(q)) {
      void fetchTasks().then((tasks) => {
        const open = tasks.filter((t) => t.status !== 'done');
        const body = tasks.length
          ? tasks.slice(0, 10).map((t) => `${t.status === 'done' ? '✓' : '○'} ${t.title}`).join('\n')
          : (bn ? 'কোনো টাস্ক নেই।' : 'No planned tasks yet.');
        this.hud.showAssistantCard({ label: `Zara · Tasks (${open.length} open)`, answer: body });
        finish(bn ? `আপনার ${open.length}টি খোলা টাস্ক আছে।` : `You have ${open.length} open tasks.`);
      });
      return;
    }

    // Website Reverse Engineering (SSRF-safe live inspector)
    const urlMatch = text.match(/(https?:\/\/[^\s]+|(?:[a-z0-9-]+\.)+(?:com|org|net|io|dev|ai|bd|app|xyz)(?:\/[^\s]*)?)/i);
    if (urlMatch && /inspect|reverse engineer|analyze site|check website|ওয়েবসাইট|সাইট চেক|রিভার্স/.test(q)) {
      const targetUrl = urlMatch[1];
      this.hud.showAssistantCard({ label: 'Zara · Website Inspector', answer: `Inspecting ${targetUrl}...` });
      void inspectWebsite(targetUrl, true).then((res) => {
        if (!res.ok) {
          this.hud.showAssistantCard({ label: 'Inspector Error', answer: res.error || 'Failed', isError: true });
          finish(res.error || 'Website inspection failed.');
          return;
        }
        const summary = `HTTP ${res.status} — ${res.title}. Tech: ${(res.techStack || []).join(', ') || 'none detected'}.`;
        const body = [
          summary,
          `Scripts: ${res.scripts?.length ?? 0} · Forms: ${res.formCount ?? 0} · Links: ${res.linkCount ?? 0}`,
          `API hints: ${(res.apiHints || []).join(', ') || 'none'}`,
          `Security: HSTS=${res.securityHeaders?.hsts}, CSP=${res.securityHeaders?.csp}`,
          res.aiSummary ? `\n${res.aiSummary}` : '',
        ].filter(Boolean).join('\n');
        this.hud.showAssistantCard({ label: `Reverse Engineering · ${res.url}`, answer: body });
        finish(summary);
      });
      return;
    }

    // ALO BRAHMA — Personal AI Twin (Security Gateway / Audit / Approvals)
    if (/brahma|ব্রহ্মা|security gateway|approval|অনুমোদন|audit trail|অডিট/.test(q)) {
      this.hud.openDirectory('brahma');
      void brahmaStatusForVoice().then((s) => {
        const msg = s
          ? (bn ? `ALO BRAHMA চালু। স্বাস্থ্য: ${s.health?.status ?? 'unknown'}, মোড: ${s.health?.mode ?? 'eco'}, অপেক্ষমাণ অনুমোদন: ${s.approvals?.pending ?? 0}। BRAHMA ড্যাশবোর্ড খোলা হয়েছে।` : `ALO BRAHMA is online. Health: ${s.health?.status ?? 'unknown'}, mode: ${s.health?.mode ?? 'eco'}, pending approvals: ${s.approvals?.pending ?? 0}. Dashboard opened.`)
          : (bn ? 'BRAHMA সার্ভারে পৌঁছানো যায়নি, তবু ড্যাশবোর্ড খুলেছি।' : 'Brahma server unreachable — dashboard opened anyway.');
        finish(msg);
      });
      return;
    }

    // AI Skill Forge & Self-Improvement
    if (/create skill|forge skill|generate skill|build skill|নতুন স্কিল|স্কিল বানাও/.test(q)) {
      const goal = text.replace(/(create skill|forge skill|generate skill|build skill|নতুন স্কিল বানাও|স্কিল বানাও)[:\s]*/i, '').trim() || text;
      const lang: 'python' | 'bash' | 'typescript' = /bash|shell/.test(q) ? 'bash' : /typescript|ts\b/.test(q) ? 'typescript' : 'python';
      this.hud.showAssistantCard({ label: 'Zara · Skill Forge', answer: `Synthesizing safe ${lang} skill...` });
      void forgeSkill(goal, lang).then((res) => {
        if (res.ok && res.skill) {
          const msg = bn
            ? `নতুন স্কিল '${res.skill.name}' তৈরি হয়েছে (স্ট্যাটাস: ${res.skill.status})।`
            : `Forged skill '${res.skill.name}' (${res.skill.language}, status: ${res.skill.status}).`;
          this.hud.showAssistantCard({
            label: `Skill Forge · ${res.skill.name} v${res.skill.version}`,
            answer: `${msg}\n\n\`\`\`${res.skill.language}\n${res.skill.code}\n\`\`\``,
          });
          finish(msg);
        } else {
          finish(res.error || 'Could not forge skill.');
        }
      });
      return;
    }

    // Self-Healing & Error Recovery
    if (/self heal|auto heal|run diagnostic|health check|diagnose error|সেলফ হিল|হিল করো|এরর চেক/.test(q)) {
      void runSelfHeal(text).then((res) => {
        if (res.ok && res.record) {
          this.hud.showAssistantCard({
            label: `Zara · Self-Heal (${res.record.status})`,
            answer: `${res.record.diagnosis}\n\nNext: ${res.record.fixPlan}`,
          });
          finish(bn ? `সেলফ-হিল চেক সম্পন্ন: ${res.record.status}` : `Self-heal scan complete: ${res.record.status}.`);
        }
      });
      return;
    }

    // All-Project Control (Batch isolated Virtual MCP dispatch)
    if (/run all projects|all projects|dispatch all|সব প্রজেক্ট/.test(q)) {
      void dispatchAllProjects(text).then((res) => {
        if (res.ok && res.results) {
          const lines = res.results.map((r) => `• ${r.projectId} (:${r.mcpPort}) → ${r.ok ? 'STAGED' : 'BLOCKED'} [${r.tool}]`).join('\n');
          this.hud.showAssistantCard({ label: `All-Project Control (${res.dispatched})`, answer: `${lines}\n\n${res.note ?? ''}` });
          finish(
            bn
              ? `${res.dispatched}টি আলাদা প্রজেক্ট নেমস্পেসে নিরাপদে কাজ পাঠানো হয়েছে।`
              : `Dispatched isolated tasks across all ${res.dispatched} project namespaces.`,
          );
        }
      });
      return;
    }

    // PC Control / Playwright Browser Automation Planner
    if (/automate browser|pc control|browser automation|playwright plan|ব্রাউজার অটোমেশন|পিসি কন্ট্রোল/.test(q)) {
      void generateAutomationPlan(text).then((res) => {
        if (res.ok && res.plan) {
          this.hud.showAssistantCard({ label: 'Zara · PC / Browser Automation', answer: res.plan });
          finish(bn ? 'PC ও Playwright অটোমেশন প্ল্যান তৈরি করা হয়েছে।' : 'Generated your safe PC and Playwright automation plan.');
        }
      });
      return;
    }

    // Android AI Assistant & Phone Automation
    if (/android|phone battery|send sms|open whatsapp|ফোনের ব্যাটারি|ফোন অটোমেশন|অ্যান্ড্রয়েড/.test(q)) {
      void queueAndroidCommand(text).then((res) => {
        if (res.ok && res.item) {
          this.hud.showAssistantCard({
            label: `Zara · Android Bridge (${res.item.actionType})`,
            answer: `Queued: ${res.item.command}\n\nADB/Termux:\n\`\`\`bash\n${res.item.adbHint}\n\`\`\`\n\n${res.note ?? ''}`,
          });
          finish(
            bn
              ? `অ্যান্ড্রয়েড কমান্ড কিউতে রাখা হয়েছে (${res.item.actionType})।`
              : `Queued Android ${res.item.actionType} command for your phone bridge.`,
          );
        }
      });
      return;
    }

    // Arduino & Sensor Workflows
    if (/arduino|esp32|dht11|hc-sr04|ultrasonic|oled|servo|pir sensor|circuit|wiring|আর্ডুইনো|সেন্সর/.test(q)) {
      const board = /uno|arduino/.test(q) ? 'arduino-uno' : 'esp32';
      const sensor = /dht/.test(q) ? 'dht11' : /sr04|ultrasonic/.test(q) ? 'hc-sr04' : /oled/.test(q) ? 'oled-ssd1306' : /servo/.test(q) ? 'servo' : /relay/.test(q) ? 'relay' : /pir|motion/.test(q) ? 'pir-sensor' : 'dht11';
      this.hud.showAssistantCard({ label: 'Zara · Arduino Engineer', answer: `Building wiring & .ino sketch for ${board} + ${sensor}...` });
      void buildHardwareWorkflow(board, sensor, text).then((res) => {
        if (res.ok && res.firmware) {
          this.hud.showAssistantCard({ label: `Hardware · ${res.board?.name ?? board}`, answer: res.firmware });
          finish(bn ? `${board} এবং ${sensor}-এর ওয়্যারিং ও কোড তৈরি হয়েছে।` : `Generated wiring and firmware for ${board} with ${sensor}.`);
        }
      });
      return;
    }

    // Multiple AI Models Router
    if (/show models|list models|which model|ai models|মডেল দেখাও/.test(q)) {
      void fetchModels().then(({ activeModel, models }) => {
        const lines = models.map((m) => `• ${m.id} (${m.provider}) — ${m.status}`).join('\n');
        this.hud.showAssistantCard({ label: `Multi-Model Router (Active: ${activeModel})`, answer: lines });
        finish(bn ? `বর্তমানে সক্রিয় মডেল ${activeModel}। মোট ${models.length}টি ব্যাকএন্ড যুক্ত আছে।` : `Active model is ${activeModel}, with ${models.length} backends configured.`);
      });
      return;
    }

    if (isRealAiQuery) {
      runLiveAssistant(text);
      return;
    }

    const isHangarNav =
      q.includes('pulse') ||
      q.includes('activate core') ||
      q.includes('পালস') ||
      q.includes('teleport') ||
      q.includes('next pad') ||
      q.includes('next station') ||
      q.includes('পরের') ||
      q.includes('station');

    const projMatch = isHangarNav
      ? { match: null, ambiguous: [] }
      : detectProjectFromVoice(text, this.hud.getProjects());
    if (projMatch.ambiguous.length > 1) {
      const list = projMatch.ambiguous.map((p) => p.id).join(', ');
      finish(
        bn
          ? `এখানে একাধিক প্রজেক্ট মিলে গেছে (${list})। মিক্সআপ এড়াতে ঠিক কোন প্রজেক্টে কাজ করব সেটা বলুন।`
          : `Multiple projects matched (${list}). To avoid mixups, please confirm which single project to lock.`,
      );
      return;
    }
    if (projMatch.match) {
      const target = projMatch.match;
      const isWork = looksLikeProjectWork(text) || text.split(/\s+/).length >= 3;
      if (isWork) {
        this.triggerCorePulse();
        const tool = target.allowedTools[0] ?? 'worktree_edit';
        void invokeMcpNamespace(target.id, tool, text).then((mcpRes) => {
          void this.telemetry.dispatchProjectVariant(target.id, text);
          if (mcpRes.ok && mcpRes.variant) {
            void this.hud.syncProjectsFromGateway();
            this.hud.lockProject(target.id);
            const msg = bn
              ? `'${target.id}' নেমস্পেসে (${mcpRes.namespace}, পোর্ট ${mcpRes.mcpPort}) আলাদা ভেরিয়েন্ট ${mcpRes.variant.variantId} স্টেজ করা হয়েছে। Ubuntu হোস্টে চালাতে কমান্ড নিচে দেওয়া হলো।`
              : `Staged isolated variant ${mcpRes.variant.variantId} inside namespace ${mcpRes.namespace} (port ${mcpRes.mcpPort}).`;
            this.hud.showAssistantCard({
              label: `Virtual MCP · ${target.id} (:${mcpRes.mcpPort})`,
              answer: `${msg}\n\n\`\`\`bash\n${mcpRes.ubuntuCommand ?? ''}\n\`\`\`\n\n${mcpRes.note ?? ''}`,
            });
            finish(msg);
          } else {
            this.hud.showAssistantCard({
              label: `MCP Guard · ${target.id}`,
              answer: mcpRes.error || 'Could not invoke namespace.',
              isError: true,
            });
            finish(mcpRes.error || 'Virtual MCP invocation failed.');
          }
        });
        return;
      }
      this.hud.lockProject(target.id);
      finish(
        bn
          ? `'${target.id}' নেমস্পেস লক করা হয়েছে (পোর্ট ${target.mcpPort})। এখন এই প্রজেক্টের কাজ বলুন।`
          : `Locked voice session to '${target.id}' (MCP port ${target.mcpPort}). Give your task anytime.`,
      );
      return;
    }
    if (looksLikeProjectWork(text)) {
      const locked = this.hud.getLockedProject();
      if (locked) {
        const tool = locked.allowedTools[0] ?? 'worktree_edit';
        void invokeMcpNamespace(locked.id, tool, text).then((mcpRes) => {
          if (mcpRes.ok && mcpRes.variant) {
            void this.hud.syncProjectsFromGateway();
            const msg = bn
              ? `লক করা '${locked.id}' নেমস্পেসে ভেরিয়েন্ট ${mcpRes.variant.variantId} স্টেজ করা হয়েছে।`
              : `Staged variant ${mcpRes.variant.variantId} inside locked namespace '${locked.id}'.`;
            this.hud.showAssistantCard({
              label: `Virtual MCP · ${locked.id} (:${mcpRes.mcpPort})`,
              answer: `${msg}\n\n\`\`\`bash\n${mcpRes.ubuntuCommand ?? ''}\n\`\`\``,
            });
            finish(msg);
          } else {
            this.hud.showAssistantCard({
              label: `MCP Guard · ${locked.id}`,
              answer: mcpRes.error || 'Namespace error.',
              isError: true,
            });
            finish(mcpRes.error || 'Namespace error.');
          }
        });
        return;
      }
      // Fall through cleanly to real Gemini coding/help instead of blocking non-project questions!
      runLiveAssistant(text);
      return;
    }

    if (
      q.includes('ubuntu') ||
      q.includes('server evo') ||
      q.includes('alo evo server') ||
      q.includes('suparagent') ||
      q.includes('itachi') ||
      q.includes('sentinel') ||
      q.includes('deploy') ||
      q.includes('উবুন্টু') ||
      q.includes('সার্ভার')
    ) {
      this.hud.openUbuntuEvo('install');
      finish(
        'Opened ALO AI Evo v2 Ubuntu Server suite with Brahma-Ai-Evo parity modules, multi-project isolation, dual-team security gate, live Recharts monitoring, and 16 deployable files.',
      );
      return;
    }
    if (
      q.includes('refresh top 20') ||
      q.includes('sync top 20') ||
      q.includes('update top 20')
    ) {
      this.hud.openDirectory('weekly');
      void this.hud.refreshWeeklyTop20().then((state) => {
        finish(
          state.source === 'live'
            ? `Live GitHub refresh complete — synced ${state.items.length} Top 20 repositories.`
            : 'Using curated Weekly Top 20 snapshot (GitHub API unavailable or rate-limited).',
        );
      });
      return;
    }
    if (
      q.includes('weekly top 20') ||
      q.includes('top 20') ||
      q.includes('jarvis topic') ||
      q.includes('jarvis repos') ||
      q.includes('টপ ২০') ||
      q.includes('জার্ভিস')
    ) {
      this.hud.openDirectory('weekly');
      finish(
        'Opened Weekly Top 20 GitHub Radar anchored on github.com/topics/jarvis-ai with live refresh and Ubuntu weekly auto-sync.',
      );
      return;
    }
    if (q.includes('copy blueprint') || q.includes('blueprint')) {
      this.hud.copyText(buildCombinedSummaryMarkdown(), 'Copied full ALO AI blueprint!');
      finish('Copied the full combined ALO AI blueprint to your clipboard.');
      return;
    }
    if (q.includes('unmute') || q.includes('sound on')) {
      this.audio.muted = false;
      this.hud.setMuted(false);
      finish('Spatial audio restored.');
      return;
    }
    if (q.includes('mute') || q.includes('sound off') || q.includes('মিউট')) {
      this.audio.muted = true;
      this.hud.setMuted(true);
      finish('Spatial audio muted.', false);
      return;
    }
    if (q.includes('sound test') || q.includes('audio test') || q.includes('audio check') || q.includes('radar sweep')) {
      this.audio.playWorkstationSweep();
      finish('Sweeping 3D positional radar chimes across all 6 hangar workstations.');
      return;
    }
    if (q.includes('deep hum') || q.includes('ambient boost') || q.includes('ambient loud') || q.includes('hum on high')) {
      this.audio.setAmbientMode('boost');
      this.hud.setAmbientMode('boost');
      finish('Ambient hangar hums boosted to deep mode.');
      return;
    }
    if (q.includes('ambient off') || q.includes('hum off')) {
      this.audio.setAmbientMode('off');
      this.hud.setAmbientMode('off');
      finish('Ambient hangar hums paused. Interaction effects stay active.');
      return;
    }
    if (q.includes('ambient normal') || q.includes('ambient soft') || q.includes('hum on')) {
      this.audio.setAmbientMode('normal');
      this.hud.setAmbientMode('normal');
      finish('Ambient hangar hums set to normal balance.');
      return;
    }
    if (q.includes('hide control') || q.includes('hide hud')) {
      this.hud.toggleCollapse();
      finish('Controls toggled.');
      return;
    }
    if (q.includes('show control') || q.includes('show hud')) {
      this.hud.toggleCollapse();
      finish('Controls toggled.');
      return;
    }

    // 2. Core reactor pulse & carousel motion
    if (q.includes('pulse') || q.includes('activate core') || q.includes('পালস')) {
      this.triggerCorePulse();
      this.voiceAgent.speak(
        `Core pulse complete. ${BUILDONAUT_PROJECTS.length} builds, ${OPEN_SOURCE_SKILLS.length} skills, and ${OPEN_SOURCE_REPOS.length} repos online.`,
      );
      return;
    }
    if (q.includes('orbit on') || q.includes('start orbit') || q.includes('resume orbit')) {
      this.autoOrbit = true;
      this.spatialConsole.syncAutoOrbit(true);
      finish('Auto orbit enabled.');
      return;
    }
    if (q.includes('orbit off') || q.includes('stop orbit') || q.includes('pause orbit')) {
      this.autoOrbit = false;
      this.spatialConsole.syncAutoOrbit(false);
      finish('Auto orbit paused.');
      return;
    }
    if (q.includes('faster') || q.includes('speed up')) {
      this.speedMultiplier = Math.min(2.4, +(this.speedMultiplier + 0.4).toFixed(1));
      finish(`Reactor speed set to ${this.speedMultiplier}x.`);
      return;
    }
    if (q.includes('slower') || q.includes('slow down')) {
      this.speedMultiplier = Math.max(0.3, +(this.speedMultiplier - 0.4).toFixed(1));
      finish(`Reactor speed set to ${this.speedMultiplier}x.`);
      return;
    }

    // 3. Explicit search / open directory by domain
    const wantsFind =
      q.startsWith('find ') ||
      q.startsWith('search ') ||
      q.startsWith('show ') ||
      q.startsWith('open ') ||
      q.includes('repo') ||
      q.includes('খোলো') ||
      q.includes('খুঁজ');

    const domainRules: { keys: string[]; domain: RepoDomain; label: string }[] = [
      { keys: ['marketing', 'মার্কেটিং', 'seo', 'adgent', 'hunyuan'], domain: 'Marketing & Media', label: 'Marketing & Media' },
      { keys: ['music', 'মিউজিক', 'song', 'suno', 'yue', 'notagen', 'heartmula'], domain: 'AI Music & Audio', label: 'AI Music & Audio' },
      { keys: ['swarm', 'ruflo', 'firecrawl', 'librechat', 'pentagi', 'agents'], domain: 'AI Agents & Swarms', label: 'AI Agents & Swarms' },
      { keys: ['free api', 'freellm', 'omniroute', 'gateway', 'lm studio', 'lmstudio'], domain: 'Free APIs & Gateways', label: 'Free APIs & Gateways' },
      { keys: ['mobile', 'vision', 'emotion', 'avatar', 'camera', 'pocketpal'], domain: 'Mobile & Vision', label: 'Mobile & Vision' },
      { keys: ['design', 'dashboard', 'affine', 'photocraft', 'ui ', 'docs'], domain: 'UI, Design & Docs', label: 'UI, Design & Docs' },
      { keys: ['security', 'sms', 'email', 'mail', 'server', 'caddy', 'voip', 'rengine', 'http'], domain: 'Security, SMS & Comms', label: 'Security, SMS & Comms' },
      { keys: ['coding agent', 'orca', 'facadecode', 'aider', 'cline', 'openhands'], domain: 'Coding Agents', label: 'Coding Agents' },
      { keys: ['voice', 'tts', 'speech', 'haru', 'kokoro', 'whisper'], domain: 'Voice & Audio', label: 'Voice & Audio' },
      { keys: ['video', 'shorts', 'autoclip', 'openshorts', 'haruna', 'comfyui', 'wan'], domain: 'Video & Media', label: 'Video & Media' },
      { keys: ['browser', 'mcp', 'playwright', 'ego-lite'], domain: 'Browser & MCP', label: 'Browser & MCP' },
      { keys: ['ollama', 'local ai', 'ontology', 'odysseus', 'ods'], domain: 'Local AI & Data', label: 'Local AI & Data' },
    ];

    if (wantsFind) {
      if (q.includes('skill') || q.includes('স্কিল')) {
        this.hud.openDirectory('skills', 'all', '');
        finish(`Opened Agent Skills vault with ${OPEN_SOURCE_SKILLS.length} free skill packs.`);
        return;
      }
      if (q.includes('all link') || q.includes('links')) {
        this.hud.openDirectory('links', 'all', '');
        finish(`Opened complete link index with ${ALL_BUILDONAUT_LINKS.length} verified links.`);
        return;
      }
      for (const rule of domainRules) {
        if (rule.keys.some((k) => q.includes(k))) {
          const count = OPEN_SOURCE_REPOS.filter((r) => r.domain === rule.domain).length;
          this.hud.openDirectory('repos', rule.domain, '');
          finish(`Opened ${rule.label} — showing ${count} repositories.`);
          return;
        }
      }
      const termMatch = q.match(/(?:find|search|show|open)\s+(.+)/);
      const term = termMatch ? termMatch[1].replace(/\brepos?\b|\blink(s)?\b/g, '').trim() : '';
      if (term) {
        const repoMatches = OPEN_SOURCE_REPOS.filter(
          (r) =>
            r.name.toLowerCase().includes(term) ||
            r.description.toLowerCase().includes(term) ||
            r.slug.toLowerCase().includes(term) ||
            r.tags.some((t) => t.toLowerCase().includes(term)),
        );
        const skillMatches = OPEN_SOURCE_SKILLS.filter(
          (s) =>
            s.name.toLowerCase().includes(term) ||
            s.description.toLowerCase().includes(term) ||
            s.tags.some((t) => t.toLowerCase().includes(term)),
        );
        if (skillMatches.length > 0 && repoMatches.length === 0) {
          this.hud.openDirectory('skills', 'all', term);
          finish(`Found ${skillMatches.length} skill packs matching "${term}".`);
          return;
        }
        this.hud.openDirectory('repos', 'all', term);
        finish(
          `Searched "${term}" — found ${repoMatches.length} repos and ${skillMatches.length} skills.`,
        );
        return;
      }
      this.hud.openDirectory('repos', 'all', '');
      finish(`Opened all ${OPEN_SOURCE_REPOS.length} open-source repositories.`);
      return;
    }

    // 4. Spatial workstation teleportation
    if (q.includes('next pad') || q.includes('next station') || q.includes('পরের')) {
      this.cycleWorkstation();
      const ws = WORKSTATION_PLATFORMS.find((s) => s.id === this.activeStationId);
      this.voiceAgent.speak(`Teleported to ${ws?.label ?? 'next station'}.`);
      return;
    }
    const stationRules: { keys: string[]; id: StationId }[] = [
      { keys: ['bridge', 'command', 'home', 'center', 'ব্রিজ'], id: 'command-bridge' },
      { keys: ['alo bay', 'core bay', 'desktop bay'], id: 'alo-core-bay' },
      { keys: ['evo deck', 'mobile deck', 'android pad'], id: 'evo-mobile-deck' },
      { keys: ['cloud gantry', 'browser station', 'cloud station'], id: 'browser-cloud-station' },
      { keys: ['lab pad', 'reverse', 'game pad', 'games'], id: 'lab-games-pad' },
      { keys: ['skills vault', 'oss vault', 'vault', 'skill pad', 'স্কিল'], id: 'skills-oss-hub' },
    ];
    for (const st of stationRules) {
      if (st.keys.some((k) => q.includes(k))) {
        this.teleportToStation(st.id);
        const ws = WORKSTATION_PLATFORMS.find((s) => s.id === st.id);
        this.voiceAgent.speak(`Teleporting to ${ws?.label ?? st.id}.`);
        return;
      }
    }

    // 5. Project pod navigation
    if (q.includes('next project') || q.includes('next module') || q === 'next') {
      this.stepProject(1);
      const p = this.getActiveProject();
      this.voiceAgent.speak(`Focused ${p.shortTitle}.`);
      return;
    }
    if (q.includes('previous') || q.includes('prev')) {
      this.stepProject(-1);
      const p = this.getActiveProject();
      this.voiceAgent.speak(`Focused ${p.shortTitle}.`);
      return;
    }
    const projectRules: { keys: string[]; id: string }[] = [
      { keys: ['alo sol', '3d avatar', 'avatar'], id: 'alo-sol' },
      { keys: ['echo'], id: 'alo-echo' },
      { keys: ['evo'], id: 'alo-evo' },
      { keys: ['jarvis'], id: 'alo-ai' },
      { keys: ['chrome'], id: 'modular-chrome-os' },
      { keys: ['ego-lite', 'ego lite'], id: 'ego-lite' },
      { keys: ['hermes', '24/7'], id: 'cloud-24-7-agent' },
      { keys: ['iron man'], id: 'iron-man-game' },
      { keys: ['ultron'], id: 'ultron-vs-jarvis' },
      { keys: ['rea'], id: 'rea-reverse-engineer' },
    ];
    for (const pr of projectRules) {
      if (pr.keys.some((k) => q.includes(k))) {
        this.selectProject(pr.id);
        const p = this.getActiveProject();
        this.voiceAgent.speak(`Focused ${p.shortTitle}. ${p.roleInCombinedOS}.`);
        return;
      }
    }

    // 6. Status / domain fallback
    for (const rule of domainRules) {
      if (rule.keys.some((k) => q.includes(k))) {
        const count = OPEN_SOURCE_REPOS.filter((r) => r.domain === rule.domain).length;
        this.hud.openDirectory('repos', rule.domain, '');
        finish(`Opened ${rule.label} — ${count} repositories ready.`);
        return;
      }
    }

    // 7. Real AI fallback — sends natural speech straight to Gemini + Google Search (ZERO echoing!)
    runLiveAssistant(text);
  }

  /** Computes beam origin from pinched hand midpoint, XR controller ray, or desktop cockpit anchor. */
  private resolveBeamOrigin(out: THREE.Vector3): THREE.Vector3 {
    const cam = xb.core.camera;
    if (
      this.hoveredSourceType === 'hand-ray' &&
      this.handPinch.getPinchMidpoint(this.hoveredHandedness, out)
    ) {
      return out;
    }
    if (
      this.hoveredControllerObj &&
      (this.hoveredSourceType === 'controller-ray' ||
        this.hoveredSourceType === 'hand-ray' ||
        this.isARSession)
    ) {
      return this.hoveredControllerObj.getWorldPosition(out);
    }
    // Comfortable desktop lower-right cockpit pointer anchor when using mouse preview
    cam.getWorldPosition(_camWorldPos);
    _cockpitOffset.set(0.28, -0.32, -0.45).applyQuaternion(cam.quaternion);
    return out.copy(_camWorldPos).add(_cockpitOffset);
  }

  private getVisibleProjects(): BuildonautProject[] {
    if (this.activeFilter === 'all') return BUILDONAUT_PROJECTS;
    return BUILDONAUT_PROJECTS.filter((p) => p.category === this.activeFilter);
  }

  private getActiveProject(): BuildonautProject {
    return (
      BUILDONAUT_PROJECTS.find((p) => p.id === this.activeProjectId) ??
      BUILDONAUT_PROJECTS[0]
    );
  }

  private setFilter(category: CategoryId): void {
    this.activeFilter = category;
    this.spatialConsole.syncFilter(category);
    this.hud.syncFilter(category);

    const visibleIds = new Set(this.getVisibleProjects().map((p) => p.id));
    for (const pod of this.pods) {
      pod.group.visible = visibleIds.has(pod.project.id);
    }

    const visible = this.getVisibleProjects();
    if (visible.length > 0 && !visibleIds.has(this.activeProjectId)) {
      this.selectProject(visible[0].id, false);
    } else {
      const idx = visible.findIndex((p) => p.id === this.activeProjectId);
      this.spatialConsole.updateProject(
        this.getActiveProject(),
        Math.max(0, idx),
        visible.length,
      );
    }
  }

  private stepProject(delta: number): void {
    const visible = this.getVisibleProjects();
    if (visible.length === 0) return;
    const currentIdx = Math.max(
      0,
      visible.findIndex((p) => p.id === this.activeProjectId),
    );
    const nextIdx = (currentIdx + delta + visible.length) % visible.length;
    this.selectProject(visible[nextIdx].id);
  }

  private selectProject(projectId: string, withSound = true): void {
    const targetPod = this.podMap.get(projectId);
    if (!targetPod) return;
    this.activeProjectId = projectId;

    for (const pod of this.pods) {
      pod.setSelected(pod.project.id === projectId);
    }

    // Rotate carousel smoothly to bring the chosen pod to the front (+Z) facing the viewer
    this.autoOrbit = false;
    this.spatialConsole.syncAutoOrbit(false);
    this.targetOrbitAngle = -targetPod.getBaseAngle() - this.targetWorldYaw;

    const meta = CATEGORIES[targetPod.project.category];
    this.core.setTargetColor(meta.color);

    const visible = this.getVisibleProjects();
    const displayIndex = Math.max(
      0,
      visible.findIndex((p) => p.id === projectId),
    );
    this.spatialConsole.updateProject(targetPod.project, displayIndex, visible.length);
    this.hud.setActiveProject(targetPod.project);

    if (withSound) {
      targetPod.getWorldAnchor(_audioPos);
      this.audio.playSelect(targetPod.project.index, _audioPos);
      this.chatPanel.streamMessage(
        `Focused ${targetPod.project.shortTitle} — ${targetPod.project.roleInCombinedOS}.`,
      );
    }
  }

  private triggerCorePulse(): void {
    this.core.triggerPulse();
    this.core.getWorldCorePos(_audioPos);
    this.audio.playPulse(_audioPos);
    const msg = `ALO Core pulse — ${BUILDONAUT_PROJECTS.length} builds, ${OPEN_SOURCE_SKILLS.length} skills & ${OPEN_SOURCE_REPOS.length} repos synced`;
    this.hud.showToast(msg);
    this.chatPanel.streamMessage(msg);
  }

  update(): void {
    const now = performance.now() * 0.001;
    const dt = Math.min(0.05, Math.max(0.001, now - this.lastTime));
    this.lastTime = now;
    this.elapsed += dt;

    // Track real smoothed WebXR frame performance for Recharts telemetry dashboard
    const instMs = dt * 1000;
    const instFps = Math.min(120, Math.max(1, 1 / dt));
    this.smoothFrameMs += (instMs - this.smoothFrameMs) * 0.08;
    this.smoothFps += (instFps - this.smoothFps) * 0.08;
    this.telemetrySyncAccum += dt;
    if (this.telemetrySyncAccum >= 0.4) {
      this.telemetrySyncAccum = 0;
      const renderer = xb.core.renderer;
      let drawCalls = 0;
      let triangles = 0;
      let geometries = 0;
      let textures = 0;
      if (renderer instanceof THREE.WebGLRenderer) {
        drawCalls = renderer.info.render.calls;
        triangles = renderer.info.render.triangles;
        geometries = renderer.info.memory.geometries;
        textures = renderer.info.memory.textures;
      }
      const perfMem = (performance as Performance & { memory?: { usedJSHeapSize?: number } }).memory;
      const heapMb = perfMem?.usedJSHeapSize ? Math.round(perfMem.usedJSHeapSize / (1024 * 1024)) : 0;
      for (const ws of this.workstations) {
        this.stationEnergyMap[ws.definition.id] = this.audio.getStationEnergy(ws.definition.id);
      }
      this.telemetry.updateSceneMetrics({
        fps: this.smoothFps,
        frameTimeMs: this.smoothFrameMs,
        drawCalls,
        triangles,
        geometries,
        textures,
        heapMb,
        isARSession: this.isARSession,
        activeStationId: this.activeStationId,
        hoveredStationId: this.hoveredStationId,
        stationEnergies: this.stationEnergyMap,
      });
    }

    // Keep Web Audio HRTF listener locked to the active camera pose
    this.audio.updateListener(xb.core.camera);

    // Smooth exponential glide when teleporting between workstation platforms
    const rigDamp = 1 - Math.exp(-4.8 * dt);
    this.hangarWorldGroup.position.lerp(_desiredWorldPos, rigDamp);
    const yawDiff = Math.atan2(
      Math.sin(this.targetWorldYaw - this.currentWorldYaw),
      Math.cos(this.targetWorldYaw - this.currentWorldYaw),
    );
    this.currentWorldYaw += yawDiff * rigDamp;
    this.hangarWorldGroup.rotation.y = this.currentWorldYaw;

    if (this.autoOrbit) {
      this.targetOrbitAngle += dt * 0.14 * this.speedMultiplier;
    }

    // Shortest-angle exponential damping for silky carousel rotation
    const angleDiff = Math.atan2(
      Math.sin(this.targetOrbitAngle - this.orbitAngle),
      Math.cos(this.targetOrbitAngle - this.orbitAngle),
    );
    const damp = 1 - Math.exp(-5.5 * dt);
    this.orbitAngle += angleDiff * damp;
    this.carouselGroup.rotation.y = this.orbitAngle;

    this.core.update(dt, this.speedMultiplier);
    this.chatPanel.update(dt);
    if (!this.isARSession) {
      this.env.update(dt);
    }

    // Drive dynamic 3D positional ambient hum from the central ALO AI Core Reactor & peripheral turbines
    this.core.getWorldCorePos(_coreWorldPos);
    this.audio.updateCoreAmbient(_coreWorldPos, this.speedMultiplier);

    _pylonLeftPos.set(-4.4, 1.4, -1.6);
    _pylonRightPos.set(4.4, 1.4, 1.6);
    this.hangarWorldGroup.localToWorld(_pylonLeftPos);
    this.hangarWorldGroup.localToWorld(_pylonRightPos);
    this.audio.updateHangarPylons(_pylonLeftPos, _pylonRightPos);

    for (const ws of this.workstations) {
      ws.getWorldMarkerPos(_padWorldPos);
      this.audio.updateStationBeacon(
        ws.definition.id,
        _padWorldPos,
        ws.definition.id === this.activeStationId,
        ws.definition.id === this.hoveredStationId,
        dt,
      );
      ws.setAudioEnergy(this.audio.getStationEnergy(ws.definition.id));
      ws.update(dt);
    }

    // Track WebXR left/right hand thumb–index pinch gestures for pinch-to-teleport parity
    this.handPinch.update(xb.core.camera, {
      onPinchStart: (handedness, pinchPos) => {
        if (!this.hoveredStationId) return;
        this.audio.playPinchTick(pinchPos);
        // Deduplicate with XR Blocks' built-in onObjectSelectStart so one pinch glides once
        const nowMs = performance.now();
        if (
          nowMs - this.lastTeleportMs > 320 &&
          (this.hoveredHandedness === xb.Handedness.NONE ||
            this.hoveredHandedness === handedness ||
            this.hoveredSourceType === 'hand-ray')
        ) {
          this.teleportToStation(this.hoveredStationId);
        }
      },
      onPinchEnd: () => {
        /* release handled smoothly by reticle damping */
      },
    });

    // Update VR/XR controller & hand-ray aiming arc + ground destination reticle
    if (this.hoveredStationId) {
      const ws = this.workstationMap.get(this.hoveredStationId);
      if (ws) {
        this.resolveBeamOrigin(_rayOrigin);
        _rayDest.set(0, 0, 0);
        ws.group.localToWorld(_rayDest);
        this.teleportPointer.setAim(_rayOrigin, _rayDest, ws.definition.color, true);
        const pinchAmt =
          this.hoveredSourceType === 'hand-ray'
            ? this.handPinch.getMaxPinchStrength(this.hoveredHandedness)
            : 0;
        this.teleportPointer.setPinchStrength(pinchAmt);
        ws.getWorldMarkerPos(_padWorldPos);
        const stIdx = WORKSTATION_PLATFORMS.findIndex((s) => s.id === this.hoveredStationId);
        this.audio.setAimTarget(_padWorldPos, stIdx >= 0 ? stIdx : 0);
      }
    } else if (this.hoveredProjectId) {
      const pod = this.podMap.get(this.hoveredProjectId);
      if (pod && pod.group.visible) {
        this.resolveBeamOrigin(_rayOrigin);
        pod.getWorldAnchor(_rayDest);
        const meta = CATEGORIES[pod.project.category];
        this.teleportPointer.setAim(_rayOrigin, _rayDest, meta.color, false);
        const pinchAmt =
          this.hoveredSourceType === 'hand-ray'
            ? this.handPinch.getMaxPinchStrength(this.hoveredHandedness)
            : 0;
        this.teleportPointer.setPinchStrength(pinchAmt);
      } else {
        this.teleportPointer.clearAim();
      }
    } else {
      this.teleportPointer.clearAim();
      this.audio.setAimTarget(null);
    }
    this.teleportPointer.update(dt);

    for (const pod of this.pods) {
      if (pod.group.visible) {
        pod.update(dt, this.elapsed, this.speedMultiplier);
      }
    }

    // Update curved holographic tether between active pod and central ALO AI Core
    const activePod = this.podMap.get(this.activeProjectId);
    if (activePod && activePod.group.visible) {
      this.tetherLine.visible = true;
      activePod.getWorldAnchor(_podWorldPos);
      this.core.getWorldCorePos(_coreWorldPos);
      _midWorldPos.lerpVectors(_podWorldPos, _coreWorldPos, 0.5);
      _midWorldPos.y += 0.38 + Math.sin(this.elapsed * 3.0) * 0.04;

      const segments = 20;
      for (let i = 0; i <= segments; i++) {
        const t = i / segments;
        const inv = 1 - t;
        const x = inv * inv * _podWorldPos.x + 2 * inv * t * _midWorldPos.x + t * t * _coreWorldPos.x;
        const y = inv * inv * _podWorldPos.y + 2 * inv * t * _midWorldPos.y + t * t * _coreWorldPos.y;
        const z = inv * inv * _podWorldPos.z + 2 * inv * t * _midWorldPos.z + t * t * _coreWorldPos.z;
        this.tetherPositions[i * 3] = x;
        this.tetherPositions[i * 3 + 1] = y;
        this.tetherPositions[i * 3 + 2] = z;
      }
      const attr = this.tetherGeo.attributes.position as THREE.BufferAttribute;
      attr.needsUpdate = true;
      this.tetherMat.color.copy(this.core.getCurrentColor());
    } else {
      this.tetherLine.visible = false;
    }
  }

  dispose(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('pointerdown', this.handleFirstPointerDown);
    this.handPinch.dispose();
    this.teleportPointer.dispose();
    this.core.dispose();
    this.env.dispose();
    this.workstations.forEach((ws) => ws.dispose());
    this.pods.forEach((p) => p.dispose());
    this.tetherGeo.dispose();
    this.tetherMat.dispose();
    this.voiceAgent.dispose();
    this.chatPanel.dispose();
    this.spatialConsole.dispose();
    this.hud.dispose();
    this.telemetry.dispose();
    this.textures.dispose();
    this.audio.dispose();
    if (this.envTexture) {
      this.envTexture.dispose();
      this.envTexture = null;
    }
  }
}

function installStaleDepGuard(): void {
  const key = 'bh_vite_dep_reload_ts';
  window.addEventListener('unhandledrejection', (event) => {
    const message = String(event.reason?.message ?? event.reason ?? '');
    if (!/Failed to fetch dynamically imported module.*\/node_modules\/\.vite\/deps\//.test(message)) {
      return;
    }
    try {
      const last = Number(sessionStorage.getItem(key) ?? '0');
      const now = Date.now();
      if (now - last < 30_000) return;
      sessionStorage.setItem(key, String(now));
      window.location.reload();
    } catch {
      /* ignore storage errors */
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  installStaleDepGuard();
  const options = new xb.Options();
  options.enableHands();
  options.hands.visualization = true;
  options.hands.visualizeMeshes = true;
  options.hands.visualizeJoints = false;
  xb.add(new AloHangarScene());
  xb.init(options);
});
