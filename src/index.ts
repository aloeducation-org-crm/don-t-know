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
import { HangarAudio } from './procedural/audio.ts';
import { createProceduralTextures, ProceduralTextureSet } from './procedural/textures.ts';
import { AloCore } from './scene/AloCore.ts';
import { FloatingChatPanel } from './scene/FloatingChatPanel.ts';
import { HangarEnvironment } from './scene/HangarEnvironment.ts';
import { HandPinchTracker } from './scene/HandPinchTracker.ts';
import { ProjectPod } from './scene/ProjectPod.ts';
import { TeleportPointer } from './scene/TeleportPointer.ts';
import { WorkstationPlatform } from './scene/WorkstationPlatform.ts';
import { VoiceAgent } from './services/VoiceAgent.ts';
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
  private speedMultiplier = 1.0;
  private autoOrbit = true;
  private orbitAngle = 0;
  private targetOrbitAngle = 0;
  private elapsed = 0;
  private lastTime = 0;
  private isARSession = false;

  // Smooth world-rig teleportation targets (keeps headset tracking & simulator controls unbroken)
  private targetWorldYaw = 0;
  private currentWorldYaw = 0;
  private readonly orbitRadius = 1.62;

  private readonly handleFirstPointerDown = () => {
    this.core.getWorldCorePos(_audioPos);
    this.audio.playHangarActivate(_audioPos);
    this.audio.startAmbient();
  };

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
    this.add(this.spatialConsole.detailCard);
    this.add(this.spatialConsole.directoryCard);

    // Floating 3D real-time AI assistant chat dialogue panel inside the hangar
    this.chatPanel = new FloatingChatPanel({
      onToggleMic: () => this.toggleVoiceMic(),
      onPulseCore: () => this.triggerCorePulse(),
      onNextPad: () => this.cycleWorkstation(),
      onToggleSpeak: () => this.toggleVoiceSpeak(),
      onMenuClick: () => {
        this.core.getWorldCorePos(_audioPos);
        this.audio.playMenuClick(_audioPos);
      },
    });
    this.add(this.chatPanel.card);

    // Real-time conversational Web Speech API voice command interface
    this.voiceAgent = new VoiceAgent({
      onStatusChange: (status) => {
        this.chatPanel.setVoiceStatus(status);
        this.hud.setVoiceStatus(status);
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
    });

    // Compact 2D bottom dock & Full Combined Directory modal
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
      onSubmitCommand: (text) => this.handleAssistantCommand(text),
      onToggleSpeak: () => this.toggleVoiceSpeak(),
      onMenuClick: () => this.audio.playMenuClick(),
    });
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
    const started = this.voiceAgent.toggleListening();
    if (started) {
      this.hud.showToast('Listening for voice command... (press V or Stop Mic to pause)');
    }
  }

  private toggleVoiceSpeak(): void {
    const next = !this.voiceAgent.isSpeakEnabled();
    this.voiceAgent.setSpeakEnabled(next);
    this.hud.setSpeakEnabled(next);
    this.chatPanel.setSpeakLabel(next);
    this.hud.showToast(next ? 'Spoken replies enabled' : 'Spoken replies muted');
  }

  /**
   * Natural-language command router for live Web Speech API & typed command bar.
   * Supports English and common Bangla keywords for hands-free hangar navigation and search.
   */
  private handleAssistantCommand(rawText: string): void {
    const text = rawText.trim();
    if (!text) return;

    this.chatPanel.pushUserMessage(text);
    this.voiceAgent.setStatus('executing');
    const q = text.toLowerCase();

    const finish = (reply: string, speakReply = true) => {
      this.chatPanel.streamMessage(reply);
      if (speakReply) {
        this.voiceAgent.speak(reply);
      } else {
        this.voiceAgent.setStatus(this.voiceAgent.isListening() ? 'listening' : 'idle');
      }
    };

    // 1. Mic / dialog / system controls
    if (q.includes('stop listening') || q.includes('mic off') || q.includes('মাইক বন্ধ')) {
      this.voiceAgent.stopListening();
      finish('Microphone paused. Press V or tap Mic anytime.', false);
      return;
    }
    if (q.includes('close directory') || q.includes('close modal') || q === 'close' || q.includes('বন্ধ কর')) {
      this.hud.closeDirectory();
      finish('Directory closed.');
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
      finish('Opened ALO AI Evo v2 voice pipeline worker (faster-whisper + Kokoro-82M).');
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
        'Opened ALO AI Evo v2 Ubuntu Server suite with 10 hardened pillars, comparison matrix, and 9 complete deployable files.',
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

    finish(
      `Ready with ${BUILDONAUT_PROJECTS.length} builds, ${OPEN_SOURCE_SKILLS.length} skills, ${OPEN_SOURCE_REPOS.length} repos & ${ALL_BUILDONAUT_LINKS.length} links. Try "go to skills vault", "find music repos", "open marketing", or "pulse".`,
    );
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
