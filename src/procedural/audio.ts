import * as THREE from 'three';

export type AmbientMode = 'normal' | 'boost' | 'off';

const _camPos = new THREE.Vector3();
const _camForward = new THREE.Vector3();
const _camUp = new THREE.Vector3();

interface StationProfile {
  baseFreq: number;
  harmonicRatio: number;
  oscAType: OscillatorType;
  oscBType: OscillatorType;
  filterType: BiquadFilterType;
  filterFreq: number;
  filterQ: number;
  lfoRate: number;
  lfoDepth: number;
  level: number;
  pingFreq: number;
  chimeRatios: number[];
}

const DEFAULT_PROFILE: StationProfile = {
  baseFreq: 130.81,
  harmonicRatio: 1.5,
  oscAType: 'sine',
  oscBType: 'triangle',
  filterType: 'lowpass',
  filterFreq: 380,
  filterQ: 2.0,
  lfoRate: 0.32,
  lfoDepth: 85,
  level: 0.011,
  pingFreq: 784,
  chimeRatios: [1, 1.25, 1.5],
};

/** Distinct acoustic fingerprint for each spatial hangar workstation platform. */
const STATION_PROFILES: Record<string, StationProfile> = {
  'command-bridge': {
    baseFreq: 130.81, // C3 — warm commanding bridge drone
    harmonicRatio: 1.498, // slightly detuned fifth
    oscAType: 'sine',
    oscBType: 'triangle',
    filterType: 'lowpass',
    filterFreq: 340,
    filterQ: 1.8,
    lfoRate: 0.21,
    lfoDepth: 95,
    level: 0.014,
    pingFreq: 659.25,
    chimeRatios: [1, 1.25, 1.5, 2],
  },
  'alo-core-bay': {
    baseFreq: 146.83, // D3 — neural servo bus hum
    harmonicRatio: 2.003,
    oscAType: 'sawtooth',
    oscBType: 'sine',
    filterType: 'lowpass',
    filterFreq: 280,
    filterQ: 3.2,
    lfoRate: 0.48,
    lfoDepth: 110,
    level: 0.012,
    pingFreq: 880.0,
    chimeRatios: [1, 1.333, 1.5, 2],
  },
  'evo-mobile-deck': {
    baseFreq: 164.81, // E3 — energetic evolving pulse
    harmonicRatio: 1.5,
    oscAType: 'triangle',
    oscBType: 'sine',
    filterType: 'bandpass',
    filterFreq: 360,
    filterQ: 2.4,
    lfoRate: 0.68,
    lfoDepth: 135,
    level: 0.014,
    pingFreq: 987.77,
    chimeRatios: [1, 1.189, 1.5, 1.782],
  },
  'browser-cloud-station': {
    baseFreq: 196.0, // G3 — airy cloud telemetry shimmer
    harmonicRatio: 1.502,
    oscAType: 'sine',
    oscBType: 'sine',
    filterType: 'bandpass',
    filterFreq: 490,
    filterQ: 1.9,
    lfoRate: 0.29,
    lfoDepth: 120,
    level: 0.013,
    pingFreq: 1046.5,
    chimeRatios: [1, 1.26, 1.5, 1.888],
  },
  'lab-games-pad': {
    baseFreq: 220.0, // A3 — warm sci-fi synth pad
    harmonicRatio: 1.25,
    oscAType: 'triangle',
    oscBType: 'sawtooth',
    filterType: 'lowpass',
    filterFreq: 420,
    filterQ: 3.8,
    lfoRate: 0.41,
    lfoDepth: 160,
    level: 0.011,
    pingFreq: 1174.66,
    chimeRatios: [1, 1.2, 1.5, 1.8],
  },
  'skills-oss-hub': {
    baseFreq: 261.63, // C4 — crystalline knowledge vault chord
    harmonicRatio: 1.499,
    oscAType: 'sine',
    oscBType: 'triangle',
    filterType: 'lowpass',
    filterFreq: 680,
    filterQ: 2.2,
    lfoRate: 0.36,
    lfoDepth: 140,
    level: 0.012,
    pingFreq: 1318.5,
    chimeRatios: [1, 1.25, 1.5, 1.875, 2],
  },
};

interface StationAudioNode {
  id: string;
  profile: StationProfile;
  panner: PannerNode;
  filter: BiquadFilterNode;
  gain: GainNode;
  oscA: OscillatorNode;
  oscB: OscillatorNode;
  lfo: OscillatorNode;
  lfoGain: GainNode;
  pingCooldown: number;
  energy: number;
  pingFlash: number;
  lastWorldPos: THREE.Vector3;
}

interface TurbineNode {
  panner: PannerNode;
  gain: GainNode;
  filter: BiquadFilterNode;
  osc: OscillatorNode;
  lfo: OscillatorNode;
  lfoGain: GainNode;
}

/**
 * 3D Positional Web Audio API synthesizer for ALO AI Hangar XR.
 *
 * Features:
 * - Master DynamicsCompressor + procedural dark metallic hangar Convolver reverb
 * - Central ALO AI Core reactor hum with proximity-driven spectral warmth
 * - Two opposing perimeter pylon turbine hums for 360° panoramic depth
 * - Breathing filtered pink-noise HVAC enclosure airflow bed
 * - Six uniquely voiced HRTF-panned workstation beacons with periodic ambient telemetry pings
 * - Distinct per-station arrival chords, directional hover ticks, pinch ticks & spatial sweep test
 */
export class HangarAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private reverbGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Persistent ambient reactor hum + overhead airflow bed
  private ambientStarted = false;
  private corePanner: PannerNode | null = null;
  private coreGain: GainNode | null = null;
  private coreFilter: BiquadFilterNode | null = null;
  private coreOscSub: OscillatorNode | null = null;
  private coreOscHarm: OscillatorNode | null = null;
  private coreOscFifth: OscillatorNode | null = null;
  private coreLfo: OscillatorNode | null = null;
  private coreLfoGain: GainNode | null = null;

  private airSource: AudioBufferSourceNode | null = null;
  private airFilter: BiquadFilterNode | null = null;
  private airGain: GainNode | null = null;
  private airLfo: OscillatorNode | null = null;
  private airLfoGain: GainNode | null = null;

  // Opposing peripheral hangar pylon turbine hums for wide 360° immersion
  private turbines: TurbineNode[] = [];

  // Per-workstation 3D positional harmonic beacons
  private stationNodes = new Map<string, StationAudioNode>();
  private registeredStationIds: string[] = [];

  // Subtle ray-lock shimmer panner when pointing at a distant teleportation marker
  private aimPanner: PannerNode | null = null;
  private aimGain: GainNode | null = null;
  private aimOsc: OscillatorNode | null = null;

  private _muted = false;
  private _ambientMode: AmbientMode = 'normal';
  private activated = false;

  public get muted(): boolean {
    return this._muted;
  }

  public set muted(value: boolean) {
    this._muted = value;
    if (this.ctx && this.masterGain) {
      const target = value ? 0.0001 : 0.92;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.06);
    }
  }

  public getAmbientMode(): AmbientMode {
    return this._ambientMode;
  }

  public setAmbientMode(mode: AmbientMode): void {
    this._ambientMode = mode;
    if (!this.ctx || !this.ambientStarted) return;
    const t = this.ctx.currentTime;
    const mult = this.getAmbientMultiplier();
    if (this.airGain) {
      this.airGain.gain.setTargetAtTime(mult === 0 ? 0.0001 : 0.026 * mult, t, 0.14);
    }
    this.turbines.forEach((tb) => {
      tb.gain.gain.setTargetAtTime(mult === 0 ? 0.0001 : 0.022 * mult, t, 0.14);
    });
  }

  public cycleAmbientMode(): AmbientMode {
    const order: AmbientMode[] = ['normal', 'boost', 'off'];
    const next = order[(order.indexOf(this._ambientMode) + 1) % order.length];
    this.setAmbientMode(next);
    return next;
  }

  private getAmbientMultiplier(): number {
    if (this._ambientMode === 'off') return 0;
    return this._ambientMode === 'boost' ? 1.85 : 1.0;
  }

  /** Registers workstation pad IDs so each gets a distinct 3D positional beacon node. */
  public registerStations(stationIds: string[]): void {
    this.registeredStationIds = [...stationIds];
    if (this.ctx && this.ambientStarted) {
      this.ensureStationNodes(this.ctx);
    }
  }

  /** Returns live acoustic pulse energy (0..1) for audio-reactive workstation ring visuals. */
  public getStationEnergy(stationId: string): number {
    return this.stationNodes.get(stationId)?.energy ?? 0;
  }

  private ensureContext(allowWhenMuted = false): AudioContext | null {
    if (this._muted && !allowWhenMuted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this._muted ? 0.0001 : 0.92;

      // Soft limiting keeps layered 3D workstation hums & pulses clean and never clipping
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -16;
      this.compressor.knee.value = 18;
      this.compressor.ratio.value = 4.5;
      this.compressor.attack.value = 0.008;
      this.compressor.release.value = 0.16;

      this.masterGain.connect(this.compressor);
      this.compressor.connect(this.ctx.destination);

      // Procedural dark metallic hangar reverb bus (zero external audio files)
      if (typeof this.ctx.createConvolver === 'function') {
        this.reverbNode = this.ctx.createConvolver();
        this.reverbNode.buffer = this.createHangarImpulse(this.ctx, 1.35, 3.2);
        this.reverbGain = this.ctx.createGain();
        this.reverbGain.gain.value = 0.22;
        this.reverbNode.connect(this.reverbGain);
        this.reverbGain.connect(this.masterGain);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended' && !this._muted) {
      this.ctx.resume().catch(() => {
        /* ignore autoplay restrictions until gesture */
      });
    }
    return this.ctx;
  }

  /** Synthesizes a subtle stereo metallic-hangar impulse response buffer. */
  private createHangarImpulse(
    ctx: AudioContext,
    durationSec: number,
    decay: number,
  ): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = impulse.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        const env = Math.pow(1 - t, decay);
        // Gentle early-reflection clusters + softly lowpassed air tail
        const white = Math.random() * 2 - 1;
        lp = lp * 0.72 + white * 0.28;
        const earlyBoost = i < ctx.sampleRate * 0.045 && i % 420 < 20 ? 1.45 : 1.0;
        data[i] = lp * env * earlyBoost * 0.55;
      }
    }
    return impulse;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noiseBuffer) {
      const length = Math.floor(ctx.sampleRate * 2.5);
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        // Gentle pink-tinted noise so ambient airflow is warm and non-hissy
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.04 * white) / 1.04;
        data[i] = lastOut * 2.6;
      }
      this.noiseBuffer = buffer;
    }
    return this.noiseBuffer;
  }

  private setPannerPosition(
    panner: PannerNode,
    pos: THREE.Vector3,
    ctx: AudioContext,
    smooth = false,
  ): void {
    const t = ctx.currentTime;
    if (panner.positionX) {
      if (smooth) {
        panner.positionX.setTargetAtTime(pos.x, t, 0.05);
        panner.positionY.setTargetAtTime(pos.y, t, 0.05);
        panner.positionZ.setTargetAtTime(pos.z, t, 0.05);
      } else {
        panner.positionX.setValueAtTime(pos.x, t);
        panner.positionY.setValueAtTime(pos.y, t);
        panner.positionZ.setValueAtTime(pos.z, t);
      }
    } else if (typeof panner.setPosition === 'function') {
      panner.setPosition(pos.x, pos.y, pos.z);
    }
  }

  private createHrtfPanner(
    ctx: AudioContext,
    refDistance: number,
    maxDistance: number,
    rolloffFactor: number,
    worldPos?: THREE.Vector3,
    sendToReverb = true,
  ): PannerNode {
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = refDistance;
    panner.maxDistance = maxDistance;
    panner.rolloffFactor = rolloffFactor;
    if (worldPos) {
      this.setPannerPosition(panner, worldPos, ctx, false);
    }
    panner.connect(this.masterGain ?? ctx.destination);
    if (sendToReverb && this.reverbNode) {
      panner.connect(this.reverbNode);
    }
    return panner;
  }

  private createDestination(
    ctx: AudioContext,
    worldPos?: THREE.Vector3,
    sendToReverb = true,
  ): AudioNode {
    const fallback = this.masterGain ?? ctx.destination;
    if (!worldPos || typeof ctx.createPanner !== 'function') return fallback;
    return this.createHrtfPanner(ctx, 1.15, 16, 1.2, worldPos, sendToReverb);
  }

  private ensureStationNodes(ctx: AudioContext): void {
    if (typeof ctx.createPanner !== 'function') return;

    this.registeredStationIds.forEach((id, idx) => {
      if (this.stationNodes.has(id)) return;
      const profile = STATION_PROFILES[id] ?? DEFAULT_PROFILE;

      const panner = this.createHrtfPanner(ctx, 0.72, 10.5, 1.95, undefined, true);
      const filter = ctx.createBiquadFilter();
      filter.type = profile.filterType;
      filter.frequency.value = profile.filterFreq;
      filter.Q.value = profile.filterQ;

      const gain = ctx.createGain();
      gain.gain.value = 0.0001;

      const oscA = ctx.createOscillator();
      oscA.type = profile.oscAType;
      oscA.frequency.value = profile.baseFreq;

      const oscB = ctx.createOscillator();
      oscB.type = profile.oscBType;
      oscB.frequency.value = profile.baseFreq * profile.harmonicRatio;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = profile.lfoRate;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = profile.lfoDepth;

      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);

      oscA.connect(filter);
      oscB.connect(filter);
      filter.connect(gain);
      gain.connect(panner);

      oscA.start();
      oscB.start();
      lfo.start();

      this.stationNodes.set(id, {
        id,
        profile,
        panner,
        filter,
        gain,
        oscA,
        oscB,
        lfo,
        lfoGain,
        pingCooldown: 3.5 + idx * 1.45,
        energy: 0,
        pingFlash: 0,
        lastWorldPos: new THREE.Vector3(),
      });
    });
  }

  private ensureTurbineNodes(ctx: AudioContext): void {
    if (this.turbines.length > 0 || typeof ctx.createPanner !== 'function') return;
    const freqs = [41.2, 43.65]; // E1 / F1 faint slow beating hangar hull resonance
    const lfoRates = [0.09, 0.13];

    for (let i = 0; i < 2; i++) {
      const panner = this.createHrtfPanner(ctx, 1.4, 16.0, 1.25, undefined, false);
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 128;
      filter.Q.value = 2.6;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(0.022 * this.getAmbientMultiplier(), ctx.currentTime + 1.4);

      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = freqs[i];

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = lfoRates[i];
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 26;

      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(panner);

      osc.start();
      lfo.start();

      this.turbines.push({ panner, gain, filter, osc, lfo, lfoGain });
    }
  }

  /** Lazily initializes persistent 3D positional ambient hums after the first user gesture. */
  public startAmbient(): void {
    if (this.ambientStarted) return;
    const ctx = this.ensureContext();
    if (!ctx || typeof ctx.createPanner !== 'function') return;
    this.ambientStarted = true;

    const now = ctx.currentTime;
    const ambMult = this.getAmbientMultiplier();

    // 1. Central ALO AI Core Reactor 3D positional hum (sub + detuned octave + subtle fifth)
    this.corePanner = this.createHrtfPanner(ctx, 1.0, 14.0, 1.4, undefined, true);
    this.coreFilter = ctx.createBiquadFilter();
    this.coreFilter.type = 'lowpass';
    this.coreFilter.Q.value = 2.6;
    this.coreFilter.frequency.setValueAtTime(195, now);

    this.coreGain = ctx.createGain();
    this.coreGain.gain.setValueAtTime(0.0001, now);
    this.coreGain.gain.linearRampToValueAtTime(0.072 * ambMult, now + 0.85);

    this.coreOscSub = ctx.createOscillator();
    this.coreOscSub.type = 'sine';
    this.coreOscSub.frequency.value = 55;

    this.coreOscHarm = ctx.createOscillator();
    this.coreOscHarm.type = 'triangle';
    this.coreOscHarm.frequency.value = 110.25;

    this.coreOscFifth = ctx.createOscillator();
    this.coreOscFifth.type = 'sine';
    this.coreOscFifth.frequency.value = 82.41; // soft E2 fifth warmth

    const fifthGain = ctx.createGain();
    fifthGain.gain.value = 0.28;

    // Gentle slow breathing modulation on the reactor hum filter
    this.coreLfo = ctx.createOscillator();
    this.coreLfo.type = 'sine';
    this.coreLfo.frequency.value = 0.24;
    this.coreLfoGain = ctx.createGain();
    this.coreLfoGain.gain.value = 38;

    this.coreLfo.connect(this.coreLfoGain);
    this.coreLfoGain.connect(this.coreFilter.frequency);

    this.coreOscSub.connect(this.coreFilter);
    this.coreOscHarm.connect(this.coreFilter);
    this.coreOscFifth.connect(fifthGain);
    fifthGain.connect(this.coreFilter);
    this.coreFilter.connect(this.coreGain);
    this.coreGain.connect(this.corePanner);

    this.coreOscSub.start();
    this.coreOscHarm.start();
    this.coreOscFifth.start();
    this.coreLfo.start();

    // 2. Breathing hangar enclosure HVAC airflow bed
    this.airSource = ctx.createBufferSource();
    this.airSource.buffer = this.getNoiseBuffer(ctx);
    this.airSource.loop = true;

    this.airFilter = ctx.createBiquadFilter();
    this.airFilter.type = 'bandpass';
    this.airFilter.frequency.value = 175;
    this.airFilter.Q.value = 0.72;

    this.airLfo = ctx.createOscillator();
    this.airLfo.type = 'sine';
    this.airLfo.frequency.value = 0.08;
    this.airLfoGain = ctx.createGain();
    this.airLfoGain.gain.value = 48;
    this.airLfo.connect(this.airLfoGain);
    this.airLfoGain.connect(this.airFilter.frequency);

    this.airGain = ctx.createGain();
    this.airGain.gain.setValueAtTime(0.0001, now);
    this.airGain.gain.linearRampToValueAtTime(Math.max(0.0001, 0.026 * ambMult), now + 1.1);

    this.airSource.connect(this.airFilter);
    this.airFilter.connect(this.airGain);
    this.airGain.connect(this.masterGain ?? ctx.destination);
    this.airSource.start();
    this.airLfo.start();

    // 3. Dedicated ray-aim lock shimmer panner (silent unless pointing at a teleport pad)
    this.aimPanner = this.createHrtfPanner(ctx, 0.9, 14.0, 1.45, undefined, true);
    this.aimGain = ctx.createGain();
    this.aimGain.gain.value = 0.0001;
    this.aimOsc = ctx.createOscillator();
    this.aimOsc.type = 'sine';
    this.aimOsc.frequency.value = 440;
    this.aimOsc.connect(this.aimGain);
    this.aimGain.connect(this.aimPanner);
    this.aimOsc.start();

    // 4. Opposing peripheral hangar pylon turbine hums
    this.ensureTurbineNodes(ctx);

    // 5. Individual workstation pad 3D positional harmonic beacons
    this.ensureStationNodes(ctx);
  }

  /** Syncs the Web Audio listener pose with the active Three.js / WebXR camera. */
  public updateListener(camera: THREE.Camera | undefined): void {
    if (!this.ctx || !camera || this.ctx.state !== 'running') return;
    const listener = this.ctx.listener;
    camera.getWorldPosition(_camPos);
    camera.getWorldDirection(_camForward);
    _camUp.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();

    const t = this.ctx.currentTime;
    if (listener.positionX) {
      listener.positionX.setValueAtTime(_camPos.x, t);
      listener.positionY.setValueAtTime(_camPos.y, t);
      listener.positionZ.setValueAtTime(_camPos.z, t);
      listener.forwardX.setValueAtTime(_camForward.x, t);
      listener.forwardY.setValueAtTime(_camForward.y, t);
      listener.forwardZ.setValueAtTime(_camForward.z, t);
      listener.upX.setValueAtTime(_camUp.x, t);
      listener.upY.setValueAtTime(_camUp.y, t);
      listener.upZ.setValueAtTime(_camUp.z, t);
    } else if (
      typeof listener.setPosition === 'function' &&
      typeof listener.setOrientation === 'function'
    ) {
      listener.setPosition(_camPos.x, _camPos.y, _camPos.z);
      listener.setOrientation(
        _camForward.x,
        _camForward.y,
        _camForward.z,
        _camUp.x,
        _camUp.y,
        _camUp.z,
      );
    }
  }

  /**
   * Updates persistent 3D positional central reactor hum based on camera distance & speed.
   */
  public updateCoreAmbient(worldCorePos: THREE.Vector3, speedMultiplier: number): void {
    if (!this.ctx || !this.corePanner || !this.coreGain || !this.coreFilter) return;
    if (this.ctx.state !== 'running') return;

    this.setPannerPosition(this.corePanner, worldCorePos, this.ctx, true);

    const ambMult = this.getAmbientMultiplier();
    const dist = _camPos.distanceTo(worldCorePos);
    const proximity = Math.max(0, Math.min(1, 1 - (dist - 1.0) / 5.0));
    const cutoff = 140 + proximity * 255 + (speedMultiplier - 1.0) * 60;
    const humGain = ambMult === 0 ? 0.0001 : (0.04 + proximity * 0.052) * ambMult;

    const t = this.ctx.currentTime;
    this.coreFilter.frequency.setTargetAtTime(Math.max(100, cutoff), t, 0.08);
    this.coreGain.gain.setTargetAtTime(humGain, t, 0.12);
    if (this.coreOscSub && this.coreOscHarm && this.coreOscFifth) {
      this.coreOscSub.frequency.setTargetAtTime(52 + (speedMultiplier - 1.0) * 6, t, 0.15);
      this.coreOscHarm.frequency.setTargetAtTime(104.2 + (speedMultiplier - 1.0) * 12, t, 0.15);
      this.coreOscFifth.frequency.setTargetAtTime(78 + (speedMultiplier - 1.0) * 9, t, 0.15);
    }
  }

  /** Updates the two opposing peripheral hangar turbine/conduit positional hums. */
  public updateHangarPylons(leftWorldPos: THREE.Vector3, rightWorldPos: THREE.Vector3): void {
    if (!this.ctx || this.ctx.state !== 'running' || this.turbines.length < 2) return;
    const ambMult = this.getAmbientMultiplier();
    const t = this.ctx.currentTime;

    this.setPannerPosition(this.turbines[0].panner, leftWorldPos, this.ctx, true);
    this.setPannerPosition(this.turbines[1].panner, rightWorldPos, this.ctx, true);

    const target = ambMult === 0 ? 0.0001 : 0.022 * ambMult;
    this.turbines[0].gain.gain.setTargetAtTime(target, t, 0.18);
    this.turbines[1].gain.gain.setTargetAtTime(target, t, 0.18);
  }

  /**
   * Updates a workstation pad's uniquely voiced 3D positional beacon and emits soft periodic
   * telemetry pings from distant inactive pads so users feel the room layout in 360°.
   */
  public updateStationBeacon(
    stationId: string,
    worldPos: THREE.Vector3,
    isActive: boolean,
    isHovered: boolean,
    dt = 0.016,
  ): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const node = this.stationNodes.get(stationId);
    if (!node) return;

    node.lastWorldPos.copy(worldPos);
    this.setPannerPosition(node.panner, worldPos, this.ctx, true);

    const ambMult = this.getAmbientMultiplier();
    const dist = _camPos.distanceTo(worldPos);
    const proximity = Math.max(0, Math.min(1, 1 - (dist - 0.5) / 5.2));
    const p = node.profile;

    let targetGain = ambMult === 0 ? 0.0001 : (0.003 + proximity * p.level) * ambMult;
    let targetFreqA = p.baseFreq;
    let targetFilter = p.filterFreq * (0.72 + proximity * 0.65);

    if (isActive && ambMult > 0) {
      targetGain += 0.012 * ambMult;
      targetFilter *= 1.18;
    }
    if (isHovered) {
      targetGain = Math.max(targetGain, 0.022) + 0.014;
      targetFreqA = p.baseFreq * 1.25; // bright third lift on ray lock
      targetFilter *= 1.48;
    }

    const t = this.ctx.currentTime;
    node.gain.gain.setTargetAtTime(targetGain, t, 0.08);
    node.oscA.frequency.setTargetAtTime(targetFreqA, t, 0.06);
    node.oscB.frequency.setTargetAtTime(targetFreqA * p.harmonicRatio, t, 0.06);
    node.filter.frequency.setTargetAtTime(Math.max(120, targetFilter), t, 0.09);

    // Subtle periodic spatial telemetry ping from distant inactive pads
    if (ambMult > 0 && !isActive && !isHovered && !this._muted) {
      node.pingCooldown -= dt;
      if (node.pingCooldown <= 0) {
        node.pingCooldown = 6.5 + Math.random() * 5.5;
        this.emitStationTelemetryPing(node);
      }
    }

    // Track acoustic breathing + ping energy for subtle workstation floor visual reactivity
    node.pingFlash = Math.max(0, node.pingFlash - dt * 1.6);
    const breath = 0.5 + 0.5 * Math.sin(t * p.lfoRate * Math.PI * 2);
    const targetEnergy =
      ambMult === 0 && !isHovered
        ? 0
        : Math.min(1, breath * (0.28 + proximity * 0.35 + (isActive ? 0.25 : 0)) + node.pingFlash * 0.75 + (isHovered ? 0.38 : 0));
    node.energy += (targetEnergy - node.energy) * Math.min(1, dt * 8);
  }

  /** Emits a delicate spatial sonar ping localized at a workstation pad. */
  private emitStationTelemetryPing(node: StationAudioNode): void {
    const ctx = this.ctx;
    if (!ctx || this._muted || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const dest = this.createDestination(ctx, node.lastWorldPos, true);
    const ambMult = this.getAmbientMultiplier();

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(node.profile.pingFreq, now);
    osc.frequency.exponentialRampToValueAtTime(node.profile.pingFreq * 1.03, now + 0.16);

    const peak = Math.min(0.032, 0.014 * ambMult);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.36);

    node.pingFlash = 1.0;
  }

  /** Sweeps a spatial radar chime around all registered workstations to showcase 3D panning. */
  public playWorkstationSweep(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playHangarActivate();

    const now = ctx.currentTime;
    let idx = 0;
    this.stationNodes.forEach((node) => {
      const start = now + idx * 0.18;
      const dest = this.createDestination(ctx, node.lastWorldPos, true);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(node.profile.pingFreq * 0.75, start);
      osc.frequency.exponentialRampToValueAtTime(node.profile.pingFreq, start + 0.14);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.048, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(start);
      osc.stop(start + 0.45);
      node.pingFlash = 1.0;
      idx++;
    });
  }

  /** Updates subtle directional shimmer when a VR/XR ray is aimed at a teleportation marker. */
  public setAimTarget(worldPos: THREE.Vector3 | null, stationIndex = 0): void {
    if (!this.ctx || !this.aimPanner || !this.aimGain || !this.aimOsc) return;
    if (this.ctx.state !== 'running') return;

    const t = this.ctx.currentTime;
    if (!worldPos) {
      this.aimGain.gain.setTargetAtTime(0.0001, t, 0.06);
      return;
    }

    this.setPannerPosition(this.aimPanner, worldPos, this.ctx, true);
    const freq = 392 + (stationIndex % 6) * 44;
    this.aimOsc.frequency.setTargetAtTime(freq, t, 0.05);
    this.aimGain.gain.setTargetAtTime(0.015, t, 0.06);
  }

  /** Computes subtle distance-based brightness factor for one-shot spatial triggers. */
  private getProximityFactor(worldPos?: THREE.Vector3): number {
    if (!worldPos) return 1.0;
    const dist = _camPos.distanceTo(worldPos);
    return Math.max(0.28, Math.min(1.0, 1.15 - dist * 0.14));
  }

  /** Plays a one-time subtle ascending harmonic chord when the ALO AI hangar wakes up. */
  public playHangarActivate(worldPos?: THREE.Vector3): void {
    if (this.activated) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.activated = true;
    this.startAmbient();

    const now = ctx.currentTime;
    const dest = this.createDestination(ctx, worldPos, true);
    const notes = [261.63, 329.63, 392.0, 523.25];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      const start = now + idx * 0.06;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.038, start + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(start);
      osc.stop(start + 0.7);
    });
  }

  /** Crisp subtle feedback click for spatial menus, buttons, dropdowns, tabs & toggles. */
  public playMenuClick(worldPos?: THREE.Vector3): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playHangarActivate(worldPos);

    const now = ctx.currentTime;
    const dest = this.createDestination(ctx, worldPos, false);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.032);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.042, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  /** Soft high-frequency directional hover tick tuned to the hovered workstation or pod. */
  public playHover(worldPos?: THREE.Vector3, stationId?: string): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playHangarActivate(worldPos);
    const now = ctx.currentTime;
    const prox = this.getProximityFactor(worldPos);
    const dest = this.createDestination(ctx, worldPos, true);

    const profile = stationId ? STATION_PROFILES[stationId] : undefined;
    const startFreq = profile ? profile.pingFreq * 0.85 : 660 + prox * 120;
    const endFreq = profile ? profile.pingFreq * 1.12 : 980 + prox * 160;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.045);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.022 + prox * 0.014, now + 0.007);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.062);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.066);
  }

  /** Crisp subtle crystalline click emitted at the thumb-index pinch midpoint in 3D space. */
  public playPinchTick(worldPos?: THREE.Vector3): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playHangarActivate(worldPos);
    const now = ctx.currentTime;
    const dest = this.createDestination(ctx, worldPos, false);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(1480, now + 0.036);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.044, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /** Dual-oscillator spatial chime for selecting a project pod. */
  public playSelect(pitchOffset = 0, worldPos?: THREE.Vector3): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playHangarActivate(worldPos);

    const now = ctx.currentTime;
    const dest = this.createDestination(ctx, worldPos, true);
    const baseFreq = 320 + (pitchOffset % 6) * 32;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(baseFreq, now);
    osc1.frequency.exponentialRampToValueAtTime(baseFreq * 1.5, now + 0.14);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(baseFreq * 2, now);
    osc2.frequency.exponentialRampToValueAtTime(baseFreq * 3, now + 0.18);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.068, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(dest);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.34);
    osc2.stop(now + 0.34);
  }

  /** Spatial teleportation whoosh + unique per-workstation harmonic arrival chord. */
  public playTeleport(worldPos?: THREE.Vector3, stationIndex = 0, stationId?: string): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playHangarActivate(worldPos);

    const now = ctx.currentTime;
    const prox = this.getProximityFactor(worldPos);
    const dest = this.createDestination(ctx, worldPos, true);

    // Filtered airflow glide whoosh
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 3.1;
    filter.frequency.setValueAtTime(240, now);
    filter.frequency.exponentialRampToValueAtTime(1450 + prox * 680, now + 0.19);
    filter.frequency.exponentialRampToValueAtTime(360, now + 0.42);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.linearRampToValueAtTime(0.088, now + 0.055);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(dest);
    noise.start(now);
    noise.stop(now + 0.48);

    // Station-specific harmonic arrival arpeggio/chord
    const profile =
      (stationId ? STATION_PROFILES[stationId] : undefined) ?? DEFAULT_PROFILE;
    const roots = [392.0, 440.0, 493.88, 523.25, 587.33, 659.25];
    const root = profile ? profile.baseFreq * 2 : roots[stationIndex % roots.length];

    profile.chimeRatios.forEach((ratio, idx) => {
      const start = now + 0.09 + idx * 0.048;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(root * ratio, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.036 / (1 + idx * 0.16), start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.56);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(start);
      osc.stop(start + 0.6);
    });

    if (stationId) {
      const node = this.stationNodes.get(stationId);
      if (node) node.pingFlash = 1.0;
    }
  }

  /** Deep spatial energy sweep triggered by ALO AI Core activation pulse. */
  public playPulse(worldPos?: THREE.Vector3): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playHangarActivate(worldPos);

    const now = ctx.currentTime;
    const prox = this.getProximityFactor(worldPos);
    const dest = this.createDestination(ctx, worldPos, true);

    const osc = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(980 + prox * 900, now);
    filter.frequency.exponentialRampToValueAtTime(150, now + 0.78);

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(60, now + 0.72);

    sub.type = 'sine';
    sub.frequency.setValueAtTime(110, now);
    sub.frequency.exponentialRampToValueAtTime(40, now + 0.8);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.095, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.84);

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    osc.start(now);
    sub.start(now);
    osc.stop(now + 0.88);
    sub.stop(now + 0.88);
  }

  public dispose(): void {
    try {
      this.coreOscSub?.stop();
      this.coreOscHarm?.stop();
      this.coreOscFifth?.stop();
      this.coreLfo?.stop();
      this.airSource?.stop();
      this.airLfo?.stop();
      this.aimOsc?.stop();
      this.turbines.forEach((tb) => {
        try {
          tb.osc.stop();
          tb.lfo.stop();
        } catch {
          /* ignore already stopped */
        }
      });
      this.stationNodes.forEach((n) => {
        try {
          n.oscA.stop();
          n.oscB.stop();
          n.lfo.stop();
        } catch {
          /* ignore already stopped */
        }
      });
    } catch {
      /* ignore stop errors */
    }
    this.turbines = [];
    this.stationNodes.clear();
    this.noiseBuffer = null;
    this.ambientStarted = false;
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.compressor = null;
      this.reverbNode = null;
      this.reverbGain = null;
      this.corePanner = null;
      this.coreGain = null;
      this.coreFilter = null;
      this.airFilter = null;
      this.airGain = null;
      this.airLfo = null;
      this.airLfoGain = null;
      this.aimPanner = null;
      this.aimGain = null;
      this.aimOsc = null;
    }
  }
}
