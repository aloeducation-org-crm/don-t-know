import * as THREE from 'three';
import * as xb from 'xrblocks';

const _indexPos = new THREE.Vector3();
const _thumbPos = new THREE.Vector3();

const PINCH_OPEN_DIST = 0.088; // meters: fully open
const PINCH_CLOSE_DIST = 0.022; // meters: full pinch contact
const PINCH_ON_THRESHOLD = 0.029; // hysteresis enter pinch
const PINCH_OFF_THRESHOLD = 0.044; // hysteresis release pinch

export interface TrackedPinchState {
  tracked: boolean;
  isPinching: boolean;
  /** 0 (open) -> 1 (fully pinched) */
  strength: number;
  distance: number;
  midpoint: THREE.Vector3;
}

interface HandVisual {
  group: THREE.Group;
  core: THREE.Mesh;
  coreMat: THREE.MeshBasicMaterial;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
}

export interface PinchGestureCallbacks {
  onPinchStart: (handedness: xb.Handedness, worldPos: THREE.Vector3) => void;
  onPinchEnd: (handedness: xb.Handedness) => void;
}

/**
 * Tracks WebXR thumb–index pinch state for both left and right hands via xb.user.hands.
 * Degrades cleanly when hand tracking is unavailable (desktop preview / controller-only XR).
 */
export class HandPinchTracker {
  public readonly group = new THREE.Group();

  private readonly hands: Record<xb.Handedness.LEFT | xb.Handedness.RIGHT, TrackedPinchState> = {
    [xb.Handedness.LEFT]: {
      tracked: false,
      isPinching: false,
      strength: 0,
      distance: PINCH_OPEN_DIST,
      midpoint: new THREE.Vector3(),
    },
    [xb.Handedness.RIGHT]: {
      tracked: false,
      isPinching: false,
      strength: 0,
      distance: PINCH_OPEN_DIST,
      midpoint: new THREE.Vector3(),
    },
  };

  private readonly visuals: Record<xb.Handedness.LEFT | xb.Handedness.RIGHT, HandVisual>;
  private readonly sphereGeo: THREE.SphereGeometry;
  private readonly ringGeo: THREE.RingGeometry;
  private readonly accentColor = new THREE.Color(0x22d3ee);

  constructor() {
    this.group.name = 'XRHandPinchVisuals';
    this.sphereGeo = new THREE.SphereGeometry(0.014, 16, 12);
    this.ringGeo = new THREE.RingGeometry(0.018, 0.025, 24);

    this.visuals = {
      [xb.Handedness.LEFT]: this.createHandVisual('LeftPinchOrb'),
      [xb.Handedness.RIGHT]: this.createHandVisual('RightPinchOrb'),
    };
  }

  private createHandVisual(name: string): HandVisual {
    const group = new THREE.Group();
    group.name = name;
    group.visible = false;

    const coreMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const core = new THREE.Mesh(this.sphereGeo, coreMat);
    core.xb = { pointerEvents: 'none' };

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(this.ringGeo, ringMat);
    ring.xb = { pointerEvents: 'none' };

    group.add(core, ring);
    this.group.add(group);
    return { group, core, coreMat, ring, ringMat };
  }

  public setAccentColor(hexColor: number): void {
    this.accentColor.setHex(hexColor);
  }

  public getState(handedness: xb.Handedness): TrackedPinchState | null {
    if (handedness === xb.Handedness.LEFT || handedness === xb.Handedness.RIGHT) {
      return this.hands[handedness];
    }
    return null;
  }

  /** Returns the strongest active pinch strength (0..1) across tracked hands. */
  public getMaxPinchStrength(preferredHand?: xb.Handedness): number {
    if (preferredHand === xb.Handedness.LEFT || preferredHand === xb.Handedness.RIGHT) {
      const s = this.hands[preferredHand];
      if (s.tracked) return s.strength;
    }
    return Math.max(
      this.hands[xb.Handedness.LEFT].tracked ? this.hands[xb.Handedness.LEFT].strength : 0,
      this.hands[xb.Handedness.RIGHT].tracked ? this.hands[xb.Handedness.RIGHT].strength : 0,
    );
  }

  /** Copies the world-space thumb–index midpoint for the requested tracked hand, if available. */
  public getPinchMidpoint(handedness: xb.Handedness, out: THREE.Vector3): boolean {
    const state = this.getState(handedness);
    if (!state || !state.tracked) return false;
    out.copy(state.midpoint);
    return true;
  }

  public update(camera: THREE.Camera | undefined, callbacks: PinchGestureCallbacks): void {
    const handData = xb.user.hands;
    const sides: (xb.Handedness.LEFT | xb.Handedness.RIGHT)[] = [
      xb.Handedness.LEFT,
      xb.Handedness.RIGHT,
    ];

    for (const side of sides) {
      const state = this.hands[side];
      const vis = this.visuals[side];

      if (!handData) {
        if (state.isPinching) {
          state.isPinching = false;
          callbacks.onPinchEnd(side);
        }
        state.tracked = false;
        state.strength = 0;
        vis.group.visible = false;
        continue;
      }

      const indexTip = handData.getIndexTip(side);
      const thumbTip = handData.getThumbTip(side);

      if (!indexTip || !thumbTip) {
        if (state.isPinching) {
          state.isPinching = false;
          callbacks.onPinchEnd(side);
        }
        state.tracked = false;
        state.strength = 0;
        vis.group.visible = false;
        continue;
      }

      indexTip.getWorldPosition(_indexPos);
      thumbTip.getWorldPosition(_thumbPos);

      // Guard against uninitialized zero-origin joints during initial tracking handoff
      if (_indexPos.lengthSq() < 1e-6 && _thumbPos.lengthSq() < 1e-6) {
        state.tracked = false;
        vis.group.visible = false;
        continue;
      }

      const dist = _indexPos.distanceTo(_thumbPos);
      const strength = Math.max(
        0,
        Math.min(1, (PINCH_OPEN_DIST - dist) / (PINCH_OPEN_DIST - PINCH_CLOSE_DIST)),
      );

      state.tracked = true;
      state.distance = dist;
      state.strength = strength;
      state.midpoint.lerpVectors(_indexPos, _thumbPos, 0.5);

      const wasPinching = state.isPinching;
      if (!wasPinching && dist <= PINCH_ON_THRESHOLD) {
        state.isPinching = true;
        callbacks.onPinchStart(side, state.midpoint);
      } else if (wasPinching && dist >= PINCH_OFF_THRESHOLD) {
        state.isPinching = false;
        callbacks.onPinchEnd(side);
      }

      // Render crisp pinch indicator orb right between thumb and index fingertips
      vis.group.visible = true;
      vis.group.position.copy(state.midpoint);
      if (camera) {
        vis.ring.quaternion.copy(camera.quaternion);
      }

      const coreScale = 0.55 + strength * 0.75;
      vis.core.scale.setScalar(coreScale);
      vis.coreMat.color.copy(this.accentColor);
      vis.coreMat.opacity = 0.22 + strength * 0.72;

      const ringScale = 1.9 - strength * 1.15;
      vis.ring.scale.setScalar(ringScale);
      if (state.isPinching) {
        vis.ringMat.color.setHex(0xffffff);
      } else {
        vis.ringMat.color.copy(this.accentColor);
      }
      vis.ringMat.opacity = 0.16 + strength * 0.68;
    }
  }

  public dispose(): void {
    this.sphereGeo.dispose();
    this.ringGeo.dispose();
    for (const side of [xb.Handedness.LEFT, xb.Handedness.RIGHT] as const) {
      const vis = this.visuals[side];
      vis.coreMat.dispose();
      vis.ringMat.dispose();
    }
  }
}
