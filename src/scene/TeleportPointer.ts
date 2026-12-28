import * as THREE from 'three';

/**
 * Interactive VR/XR controller teleport arc and destination reticle visualizer.
 *
 * Drives its pose strictly from XR Blocks' owned input raycaster events
 * (event.source.controller / xb.user.getRay) — never runs a duplicate THREE.Raycaster.
 */
export class TeleportPointer {
  public readonly group = new THREE.Group();

  private readonly arcLine: THREE.Line;
  private readonly arcGeo: THREE.BufferGeometry;
  private readonly arcMat: THREE.ShaderMaterial;
  private readonly arcPositions: Float32Array;
  private readonly arcProgress: Float32Array;
  private readonly arcSegments = 28;

  private readonly reticleGroup = new THREE.Group();
  private readonly outerRingMat: THREE.MeshBasicMaterial;
  private readonly innerRingMat: THREE.MeshBasicMaterial;
  private readonly outerRing: THREE.Mesh;
  private readonly innerRing: THREE.Mesh;

  private readonly burstRing: THREE.Mesh;
  private readonly burstMat: THREE.MeshBasicMaterial;
  private burstProgress = 1;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly startPos = new THREE.Vector3();
  private readonly endPos = new THREE.Vector3();
  private readonly ctrlPos = new THREE.Vector3();
  private readonly currentColor = new THREE.Color(0x22d3ee);
  private readonly targetColor = new THREE.Color(0x22d3ee);

  private active = false;
  private isTeleportTarget = false;
  private visibilityMix = 0;
  private pinchStrength = 0;
  private elapsed = 0;

  constructor() {
    this.group.name = 'XRTeleportPointerVisuals';

    // 1. Parabolic glowing energy arc with animated marching dash shader
    const vertexCount = this.arcSegments + 1;
    this.arcPositions = new Float32Array(vertexCount * 3);
    this.arcProgress = new Float32Array(vertexCount);
    for (let i = 0; i < vertexCount; i++) {
      this.arcProgress[i] = i / this.arcSegments;
    }

    this.arcGeo = new THREE.BufferGeometry();
    this.arcGeo.setAttribute('position', new THREE.BufferAttribute(this.arcPositions, 3));
    this.arcGeo.setAttribute('aProgress', new THREE.BufferAttribute(this.arcProgress, 1));

    this.arcMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(0x22d3ee) },
        uOpacity: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float aProgress;
        varying float vProgress;
        void main() {
          vProgress = aProgress;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vProgress;
        void main() {
          float wave = 0.55 + 0.45 * sin((vProgress * 24.0) - (uTime * 11.0));
          float edgeFade = smoothstep(0.0, 0.08, vProgress) * smoothstep(1.0, 0.92, vProgress);
          float alpha = wave * (0.35 + 0.65 * edgeFade) * uOpacity;
          gl_FragColor = vec4(uColor * (1.1 + wave * 0.4), alpha);
        }
      `,
    });

    this.arcLine = new THREE.Line(this.arcGeo, this.arcMat);
    this.arcLine.frustumCulled = false;
    this.arcLine.xb = { pointerEvents: 'none' };
    this.group.add(this.arcLine);

    // 2. Destination reticle locked cleanly onto the hovered teleport pad or pod
    this.reticleGroup.name = 'TeleportDestinationReticle';
    const outerGeo = new THREE.RingGeometry(0.36, 0.42, 48);
    outerGeo.rotateX(-Math.PI / 2);
    this.outerRingMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    this.outerRing = new THREE.Mesh(outerGeo, this.outerRingMat);
    this.outerRing.xb = { pointerEvents: 'none' };

    const innerGeo = new THREE.RingGeometry(0.14, 0.2, 6);
    innerGeo.rotateX(-Math.PI / 2);
    this.innerRingMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    });
    this.innerRing = new THREE.Mesh(innerGeo, this.innerRingMat);
    this.innerRing.position.y = 0.01;
    this.innerRing.xb = { pointerEvents: 'none' };

    this.reticleGroup.add(this.outerRing, this.innerRing);
    this.reticleGroup.visible = false;
    this.group.add(this.reticleGroup);

    // 3. Expanding ground confirmation ripple ring fired when teleport gliding starts
    const burstGeo = new THREE.RingGeometry(0.28, 0.36, 48);
    burstGeo.rotateX(-Math.PI / 2);
    this.burstMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
    this.burstRing = new THREE.Mesh(burstGeo, this.burstMat);
    this.burstRing.visible = false;
    this.burstRing.xb = { pointerEvents: 'none' };
    this.group.add(this.burstRing);

    this.geometries.push(this.arcGeo, outerGeo, innerGeo, burstGeo);
    this.materials.push(this.arcMat, this.outerRingMat, this.innerRingMat, this.burstMat);
  }

  /** Shows and updates the aiming arc & destination reticle from an XR Blocks resolved ray hit. */
  public setAim(
    origin: THREE.Vector3,
    destination: THREE.Vector3,
    hexColor: number,
    isTeleport: boolean,
  ): void {
    this.active = true;
    this.isTeleportTarget = isTeleport;
    this.startPos.copy(origin);
    this.endPos.copy(destination);
    this.targetColor.setHex(hexColor);
  }

  /** Updates pinch-closure feedback (0 = open hand, 1 = full pinch) while targeting a marker. */
  public setPinchStrength(strength: number): void {
    this.pinchStrength = Math.max(0, Math.min(1, strength));
  }

  /** Hides the aiming arc & destination reticle cleanly when no target is hovered. */
  public clearAim(): void {
    this.active = false;
    this.pinchStrength = 0;
  }

  /** Triggers a crisp expanding confirmation ring at the teleport destination pad. */
  public triggerBurst(destination: THREE.Vector3, hexColor: number): void {
    this.burstRing.position.set(destination.x, destination.y + 0.095, destination.z);
    this.burstMat.color.setHex(hexColor);
    this.burstProgress = 0;
    this.burstRing.visible = true;
  }

  public update(dt: number): void {
    this.elapsed += dt;
    const damp = 1 - Math.exp(-14 * dt);
    this.visibilityMix += ((this.active ? 1 : 0) - this.visibilityMix) * damp;
    this.currentColor.lerp(this.targetColor, damp);

    this.arcMat.uniforms.uTime.value = this.elapsed;
    this.arcMat.uniforms.uColor.value.copy(this.currentColor);
    const pinchBoost = this.pinchStrength * 0.28;
    this.arcMat.uniforms.uOpacity.value = Math.min(
      1,
      this.visibilityMix * ((this.isTeleportTarget ? 0.85 : 0.55) + pinchBoost),
    );
    this.arcLine.visible = this.visibilityMix > 0.02;

    if (this.arcLine.visible) {
      const dist = this.startPos.distanceTo(this.endPos);
      // Higher arc when aiming down at floor teleportation pads; tighter arc for mid-air pods
      const arcLift = this.isTeleportTarget
        ? Math.min(1.15, Math.max(0.28, dist * 0.28))
        : Math.min(0.45, dist * 0.12);

      this.ctrlPos.lerpVectors(this.startPos, this.endPos, 0.5);
      this.ctrlPos.y += arcLift;

      for (let i = 0; i <= this.arcSegments; i++) {
        const t = i / this.arcSegments;
        const inv = 1 - t;
        this.arcPositions[i * 3] =
          inv * inv * this.startPos.x + 2 * inv * t * this.ctrlPos.x + t * t * this.endPos.x;
        this.arcPositions[i * 3 + 1] =
          inv * inv * this.startPos.y + 2 * inv * t * this.ctrlPos.y + t * t * this.endPos.y;
        this.arcPositions[i * 3 + 2] =
          inv * inv * this.startPos.z + 2 * inv * t * this.ctrlPos.z + t * t * this.endPos.z;
      }
      const posAttr = this.arcGeo.attributes.position as THREE.BufferAttribute;
      posAttr.needsUpdate = true;
    }

    // Update destination floor reticle ring when pointing at a workstation marker
    const showReticle = this.isTeleportTarget && this.visibilityMix > 0.02;
    this.reticleGroup.visible = showReticle;
    if (showReticle) {
      this.reticleGroup.position.set(this.endPos.x, this.endPos.y + 0.095, this.endPos.z);
      const pulse = 1 + Math.sin(this.elapsed * 5.2) * 0.08 - this.pinchStrength * 0.16;
      this.outerRing.scale.setScalar(pulse);
      this.innerRing.rotation.y += dt * (1.8 + this.pinchStrength * 4.5);
      this.innerRing.scale.setScalar(1.15 - this.pinchStrength * 0.42);
      this.outerRingMat.color.copy(this.currentColor);
      this.innerRingMat.color
        .copy(this.currentColor)
        .lerp(new THREE.Color(0xffffff), 0.5 + this.pinchStrength * 0.45);
      this.outerRingMat.opacity = Math.min(1, this.visibilityMix * (0.82 + this.pinchStrength * 0.18));
      this.innerRingMat.opacity = Math.min(1, this.visibilityMix * (0.68 + this.pinchStrength * 0.32));
    }

    // Update expanding confirmation ripple after clicking/pinching a pad
    if (this.burstProgress < 1) {
      this.burstProgress = Math.min(1, this.burstProgress + dt * 1.9);
      const ease = 1 - Math.pow(1 - this.burstProgress, 3);
      const scale = 0.75 + ease * 2.15;
      this.burstRing.scale.setScalar(scale);
      this.burstMat.opacity = (1 - this.burstProgress) * 0.85;
    } else {
      this.burstRing.visible = false;
    }
  }

  public dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
