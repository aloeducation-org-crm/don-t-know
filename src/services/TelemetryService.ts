import { WORKSTATION_PLATFORMS, StationId } from '../data/buildonautData.ts';
import type { UbuntuEvoOptions } from '../data/ubuntuEvoData.ts';

export type TelemetrySourceMode = 'simulated' | 'live';
export type ServiceHealthStatus = 'online' | 'standby' | 'disabled' | 'unreachable';

export interface SceneTelemetryInput {
  fps: number;
  frameTimeMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  heapMb: number;
  isARSession: boolean;
  activeStationId: StationId;
  hoveredStationId: StationId | null;
  stationEnergies: Record<string, number>;
}

export interface ServerSample {
  timeLabel: string;
  cpuPct: number;
  ramPct: number;
  diskPct: number;
  fps: number;
  frameTimeMs: number;
  latencyMs: number;
}

export interface WorkstationMetricBar {
  id: StationId;
  name: string;
  xrLoadPct: number;
  audioEnergyPct: number;
  daemonLoadPct: number;
  active: boolean;
}

export interface ServiceProbe {
  id: string;
  label: string;
  detail: string;
  status: ServiceHealthStatus;
  latencyMs: number | null;
  uptimeText: string;
}

export interface TelemetrySnapshot {
  mode: TelemetrySourceMode;
  liveConnected: boolean;
  liveUrl: string;
  lastChecked: string;
  lastError: string | null;
  httpStatus: number | null;
  latencyMs: number;
  uptimeSec: number;
  load1m: number;
  ramUsedMb: number;
  ramTotalMb: number;
  skillsCount: number;
  pendingApprovals: number;
  fps: number;
  frameTimeMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  heapMb: number;
  isARSession: boolean;
  history: ServerSample[];
  workstations: WorkstationMetricBar[];
  services: ServiceProbe[];
}

const MAX_HISTORY = 28;
const POLL_INTERVAL_MS = 1800;

function formatClock(date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const ss = String(date.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function formatUptime(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0m';
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${Math.max(1, m)}m`;
}

/**
 * Unified telemetry collector powering the ALO AI Evo Health-Check Dashboard
 * and real-time Recharts performance graphs.
 *
 * - Reads real WebGL/WebXR frame & renderer stats directly from the active scene.
 * - Supports live polling of an Ubuntu ALO AI Evo daemon (/health + /api/metrics)
 *   with optional session-only Bearer token.
 * - Gracefully runs a clearly labeled simulated preview model derived from the
 *   user's selected Ubuntu Evo module toggles when no live daemon is attached.
 */
export class TelemetryService {
  private history: ServerSample[] = [];
  private listeners = new Set<(snap: TelemetrySnapshot) => void>();
  private options: UbuntuEvoOptions = {
    includeVoiceStack: true,
    includeBrowserMcp: true,
    includeOllama: true,
    includeVectorQueue: true,
    includeTelegramBridge: true,
    strictSandbox: true,
  };
  private sceneInput: SceneTelemetryInput = {
    fps: 60,
    frameTimeMs: 16.6,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    heapMb: 0,
    isARSession: false,
    activeStationId: WORKSTATION_PLATFORMS[0].id,
    hoveredStationId: null,
    stationEnergies: {},
  };

  private liveUrl = '';
  private bearerToken = '';
  private mode: TelemetrySourceMode = 'simulated';
  private liveConnected = false;
  private lastError: string | null = null;
  private httpStatus: number | null = null;
  private latestLatencyMs = 18;
  private latestUptimeSec = 8420;
  private latestLoad1m = 0.62;
  private latestRamUsedMb = 2140;
  private latestRamTotalMb = 8192;
  private latestDiskPct = 38.4;
  private latestSkillsCount = 21;
  private latestPendingApprovals = 0;
  private timer: number | null = null;
  private tickCount = 0;
  private lastChecked = formatClock();

  constructor() {
    // Seed initial rolling buffer so Recharts graphs render smoothly immediately on open
    const now = Date.now();
    for (let i = MAX_HISTORY - 1; i >= 0; i--) {
      const t = new Date(now - i * POLL_INTERVAL_MS);
      const phase = i * 0.42;
      const base = this.computeSimulatedFootprint(phase);
      this.history.push({
        timeLabel: formatClock(t),
        cpuPct: base.cpuPct,
        ramPct: base.ramPct,
        diskPct: base.diskPct,
        fps: 59 + Math.round(Math.sin(phase) * 1.4),
        frameTimeMs: Number((16.5 + Math.cos(phase) * 0.8).toFixed(1)),
        latencyMs: Math.round(16 + Math.sin(phase * 0.7) * 5),
      });
    }
  }

  public setUbuntuOptions(opts: UbuntuEvoOptions): void {
    this.options = { ...opts };
    this.emit();
  }

  public updateSceneMetrics(input: SceneTelemetryInput): void {
    this.sceneInput = input;
  }

  public start(): void {
    if (this.timer !== null) return;
    this.timer = window.setInterval(() => {
      void this.tick();
    }, POLL_INTERVAL_MS);
    void this.tick();
  }

  public stop(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  public subscribe(fn: (snap: TelemetrySnapshot) => void): () => void {
    this.listeners.add(fn);
    fn(this.getSnapshot());
    return () => {
      this.listeners.delete(fn);
    };
  }

  public connectLive(url: string, bearerToken = ''): void {
    const cleaned = url.trim().replace(/\/+$/, '');
    this.liveUrl = cleaned;
    this.bearerToken = bearerToken.trim();
    if (!cleaned) {
      this.disconnectLive();
      return;
    }
    this.mode = 'live';
    this.lastError = null;
    this.start();
    void this.runHealthCheck();
  }

  public disconnectLive(): void {
    this.mode = 'simulated';
    this.liveConnected = false;
    this.liveUrl = '';
    this.bearerToken = '';
    this.httpStatus = null;
    this.lastError = null;
    this.emit();
  }

  public async runHealthCheck(): Promise<TelemetrySnapshot> {
    if (this.mode === 'live' && this.liveUrl) {
      await this.pollLiveServer();
    } else {
      await this.tick();
    }
    return this.getSnapshot();
  }

  /**
   * Sends an isolated task variant request directly to the connected Ubuntu daemon
   * (/api/projects/route). Returns null when running in preview mode or unreachable.
   */
  public async dispatchProjectVariant(
    projectId: string,
    instruction: string,
  ): Promise<{ variant_id?: string; branch?: string; mcp_endpoint?: string; live: boolean; error?: string }> {
    if (this.mode !== 'live' || !this.liveUrl) {
      return { live: false };
    }
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.bearerToken) {
      headers.Authorization = `Bearer ${this.bearerToken}`;
    }
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`${this.liveUrl}/api/projects/route`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ project_id: projectId, instruction }),
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      if (!res.ok) {
        return { live: true, error: `HTTP ${res.status}` };
      }
      const data = (await res.json()) as {
        variant_id?: string;
        branch?: string;
        mcp_endpoint?: string;
      };
      return { ...data, live: true };
    } catch {
      return { live: true, error: 'Daemon unreachable' };
    }
  }

  private computeSimulatedFootprint(phase: number): {
    cpuPct: number;
    ramPct: number;
    diskPct: number;
    ramUsedMb: number;
    ramTotalMb: number;
    load1m: number;
  } {
    const o = this.options;
    const ramTotalMb = o.includeOllama || o.includeVoiceStack ? 16384 : 8192;
    let ramMb = 760; // Base Ubuntu + systemd + FastAPI core
    let cpuBase = 11;
    let diskBase = 24;

    if (o.includeVoiceStack) {
      ramMb += 1850;
      cpuBase += 14;
      diskBase += 8;
    }
    if (o.includeBrowserMcp) {
      ramMb += 920;
      cpuBase += 7;
      diskBase += 3;
    }
    if (o.includeOllama) {
      ramMb += 4600;
      cpuBase += 18;
      diskBase += 14;
    }
    if (o.includeVectorQueue) {
      ramMb += 1100;
      cpuBase += 6;
      diskBase += 7;
    }
    if (o.includeTelegramBridge) {
      ramMb += 220;
      cpuBase += 2;
      diskBase += 1;
    }
    if (o.strictSandbox) {
      ramMb += 140;
      cpuBase += 2;
    }

    // Small organic wave reflecting active WebXR workstation telemetry
    const activeWave = Math.sin(phase) * 4.2 + Math.cos(phase * 1.9) * 2.1;
    const cpuPct = Math.max(4, Math.min(96, Number((cpuBase + activeWave).toFixed(1))));
    const ramUsedMb = Math.round(ramMb + Math.sin(phase * 0.6) * 180);
    const ramPct = Math.max(6, Math.min(95, Number(((ramUsedMb / ramTotalMb) * 100).toFixed(1))));
    const diskPct = Math.max(10, Math.min(92, Number((diskBase + Math.sin(phase * 0.15) * 0.6).toFixed(1))));
    const load1m = Number(((cpuPct / 100) * 2.4).toFixed(2));

    return { cpuPct, ramPct, diskPct, ramUsedMb, ramTotalMb, load1m };
  }

  private async pollLiveServer(): Promise<void> {
    const startMs = performance.now();
    const headers: Record<string, string> = {};
    if (this.bearerToken) {
      headers.Authorization = `Bearer ${this.bearerToken}`;
    }

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 3500);

    try {
      const healthRes = await fetch(`${this.liveUrl}/health`, {
        headers,
        signal: controller.signal,
      });
      const latency = Math.max(1, Math.round(performance.now() - startMs));
      this.httpStatus = healthRes.status;
      this.latestLatencyMs = latency;
      this.lastChecked = formatClock();

      if (!healthRes.ok) {
        throw new Error(`HTTP ${healthRes.status} from /health`);
      }

      const healthData = (await healthRes.json()) as {
        skills_count?: number;
        pending_approvals?: number;
      };
      this.latestSkillsCount = healthData.skills_count ?? this.latestSkillsCount;
      this.latestPendingApprovals = healthData.pending_approvals ?? this.latestPendingApprovals;
      this.liveConnected = true;
      this.lastError = null;

      // Try /api/metrics for real CPU/RAM/Disk/Load telemetry
      let cpuPct = 0;
      let ramPct = 0;
      let diskPct = this.latestDiskPct;
      try {
        const mRes = await fetch(`${this.liveUrl}/api/metrics`, {
          headers,
          signal: controller.signal,
        });
        if (mRes.ok) {
          const m = (await mRes.json()) as {
            cpu_pct?: number;
            ram_pct?: number;
            ram_used_mb?: number;
            ram_total_mb?: number;
            disk_pct?: number;
            load_1m?: number;
            uptime_sec?: number;
          };
          cpuPct = Number(m.cpu_pct ?? 0);
          ramPct = Number(m.ram_pct ?? 0);
          diskPct = Number(m.disk_pct ?? diskPct);
          this.latestRamUsedMb = Number(m.ram_used_mb ?? this.latestRamUsedMb);
          this.latestRamTotalMb = Number(m.ram_total_mb ?? this.latestRamTotalMb);
          this.latestLoad1m = Number(m.load_1m ?? this.latestLoad1m);
          this.latestUptimeSec = Number(m.uptime_sec ?? this.latestUptimeSec);
          this.latestDiskPct = diskPct;
        }
      } catch {
        // Older daemon without /api/metrics still marks /health online
      }

      this.pushSample({
        timeLabel: this.lastChecked,
        cpuPct,
        ramPct,
        diskPct,
        fps: Math.round(this.sceneInput.fps),
        frameTimeMs: Number(this.sceneInput.frameTimeMs.toFixed(1)),
        latencyMs: latency,
      });
    } catch (err) {
      this.liveConnected = false;
      this.lastChecked = formatClock();
      this.lastError =
        err instanceof Error && err.name === 'AbortError'
          ? 'Timed out waiting for /health (check CORS/TLS & firewall).'
          : err instanceof Error
            ? err.message
            : 'Unable to reach Ubuntu daemon.';
    } finally {
      window.clearTimeout(timeoutId);
      this.emit();
    }
  }

  private async tick(): Promise<void> {
    this.tickCount += 1;
    if (this.mode === 'live' && this.liveUrl) {
      await this.pollLiveServer();
      return;
    }

    const phase = this.tickCount * 0.42;
    const sim = this.computeSimulatedFootprint(phase);
    this.latestLatencyMs = Math.max(8, Math.round(15 + Math.sin(phase * 0.8) * 5 + (this.options.strictSandbox ? 3 : 0)));
    this.latestUptimeSec += Math.round(POLL_INTERVAL_MS / 1000);
    this.latestLoad1m = sim.load1m;
    this.latestRamUsedMb = sim.ramUsedMb;
    this.latestRamTotalMb = sim.ramTotalMb;
    this.latestDiskPct = sim.diskPct;
    this.lastChecked = formatClock();

    this.pushSample({
      timeLabel: this.lastChecked,
      cpuPct: sim.cpuPct,
      ramPct: sim.ramPct,
      diskPct: sim.diskPct,
      fps: Math.round(this.sceneInput.fps),
      frameTimeMs: Number(this.sceneInput.frameTimeMs.toFixed(1)),
      latencyMs: this.latestLatencyMs,
    });
    this.emit();
  }

  private pushSample(sample: ServerSample): void {
    this.history.push(sample);
    if (this.history.length > MAX_HISTORY) {
      this.history.shift();
    }
  }

  private buildWorkstationBars(): WorkstationMetricBar[] {
    return WORKSTATION_PLATFORMS.map((ws, idx) => {
      const isActive = ws.id === this.sceneInput.activeStationId;
      const isHovered = ws.id === this.sceneInput.hoveredStationId;
      const rawEnergy = this.sceneInput.stationEnergies[ws.id] ?? 0;
      const audioEnergyPct = Math.min(100, Math.round(rawEnergy * 100 + (isActive ? 22 : 6)));
      const sceneBoost = isActive ? 34 : isHovered ? 20 : 0;
      const xrLoadPct = Math.min(
        100,
        Math.round(
          26 +
            sceneBoost +
            rawEnergy * 24 +
            Math.sin(this.tickCount * 0.5 + idx * 1.1) * 5,
        ),
      );
      const daemonLoadBase =
        ws.id === 'alo-core-bay'
          ? 28 + (this.options.includeOllama ? 30 : 0)
          : ws.id === 'browser-cloud-station'
            ? 20 + (this.options.includeBrowserMcp ? 28 : 0)
            : ws.id === 'evo-mobile-deck'
              ? 24 + (this.options.includeTelegramBridge ? 14 : 0)
              : ws.id === 'skills-oss-hub'
                ? 18 + (this.options.includeVectorQueue ? 24 : 0)
                : ws.id === 'lab-games-pad'
                  ? 22 + (this.options.strictSandbox ? 12 : 0)
                  : 32 + (this.options.includeVoiceStack ? 26 : 0);

      const daemonLoadPct = Math.min(
        100,
        Math.round(daemonLoadBase + Math.cos(this.tickCount * 0.4 + idx) * 6),
      );

      return {
        id: ws.id,
        name: ws.shortLabel,
        xrLoadPct,
        audioEnergyPct,
        daemonLoadPct,
        active: isActive,
      };
    });
  }

  private buildServiceProbes(): ServiceProbe[] {
    const isLive = this.mode === 'live';
    const coreOnline = !isLive || this.liveConnected;
    const up = formatUptime(this.latestUptimeSec);

    return [
      {
        id: 'alo-evo-core',
        label: 'alo-evo.service',
        detail: 'FastAPI + WebSocket + AST Sandbox',
        status: coreOnline ? 'online' : 'unreachable',
        latencyMs: coreOnline ? this.latestLatencyMs : null,
        uptimeText: coreOnline ? up : 'down',
      },
      {
        id: 'alo-sentinel',
        label: 'alo-sentinel.timer',
        detail: '60s /health watchdog & auto-rollback',
        status: coreOnline ? 'online' : 'standby',
        latencyMs: coreOnline ? Math.max(2, Math.round(this.latestLatencyMs * 0.45)) : null,
        uptimeText: 'every 60s',
      },
      {
        id: 'voice-worker',
        label: 'voice-worker',
        detail: 'faster-whisper + Kokoro-82M TTS',
        status: !this.options.includeVoiceStack
          ? 'disabled'
          : coreOnline
            ? 'online'
            : 'standby',
        latencyMs: this.options.includeVoiceStack && coreOnline ? 28 + (this.tickCount % 7) : null,
        uptimeText: this.options.includeVoiceStack ? up : 'off',
      },
      {
        id: 'playwright-mcp',
        label: 'playwright-mcp',
        detail: 'Headless Chromium DeepWork MCP',
        status: !this.options.includeBrowserMcp
          ? 'disabled'
          : coreOnline
            ? 'online'
            : 'standby',
        latencyMs: this.options.includeBrowserMcp && coreOnline ? 42 + (this.tickCount % 11) : null,
        uptimeText: this.options.includeBrowserMcp ? up : 'off',
      },
      {
        id: 'pgvector-redis',
        label: 'pgvector + redis',
        detail: 'Semantic memory & durable AOF queue',
        status: !this.options.includeVectorQueue
          ? 'disabled'
          : coreOnline
            ? 'online'
            : 'standby',
        latencyMs: this.options.includeVectorQueue && coreOnline ? 6 + (this.tickCount % 4) : null,
        uptimeText: this.options.includeVectorQueue ? up : 'off',
      },
      {
        id: 'weekly-sync',
        label: 'weekly_top20_sync',
        detail: 'GitHub Top 20 cron (Mon 06:00 UTC)',
        status: coreOnline ? 'standby' : 'unreachable',
        latencyMs: null,
        uptimeText: 'Mon 06:00Z',
      },
    ];
  }

  public getSnapshot(): TelemetrySnapshot {
    return {
      mode: this.mode,
      liveConnected: this.liveConnected,
      liveUrl: this.liveUrl,
      lastChecked: this.lastChecked,
      lastError: this.lastError,
      httpStatus: this.httpStatus,
      latencyMs: this.latestLatencyMs,
      uptimeSec: this.latestUptimeSec,
      load1m: this.latestLoad1m,
      ramUsedMb: this.latestRamUsedMb,
      ramTotalMb: this.latestRamTotalMb,
      skillsCount: this.latestSkillsCount,
      pendingApprovals: this.latestPendingApprovals,
      fps: Math.round(this.sceneInput.fps),
      frameTimeMs: Number(this.sceneInput.frameTimeMs.toFixed(1)),
      drawCalls: this.sceneInput.drawCalls,
      triangles: this.sceneInput.triangles,
      geometries: this.sceneInput.geometries,
      textures: this.sceneInput.textures,
      heapMb: this.sceneInput.heapMb,
      isARSession: this.sceneInput.isARSession,
      history: this.history.slice(),
      workstations: this.buildWorkstationBars(),
      services: this.buildServiceProbes(),
    };
  }

  private emit(): void {
    const snap = this.getSnapshot();
    for (const fn of this.listeners) {
      fn(snap);
    }
  }

  public dispose(): void {
    this.stop();
    this.listeners.clear();
  }
}
