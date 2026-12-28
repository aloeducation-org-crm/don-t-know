import * as THREE from 'three';
import { WorkstationPlatform as WorkstationDef } from '../data/buildonautData.ts';
import { ProceduralTextureSet } from '../procedural/textures.ts';

/**
 * Composite 3D workstation platform paired with an interactive spatial teleportation marker.
 * Pivoted at bottom-center (y = 0) flush on the hangar deck.
 */
export class WorkstationPlatform {
  public readonly group = new THREE.Group();
  public readonly hitMesh: THREE.Mesh;
  public readonly definition: WorkstationDef;

  private readonly collarMat: THREE.MeshStandardMaterial;
  private readonly innerRingMat: THREE.MeshBasicMaterial;
  private readonly outerRingMat: THREE.MeshBasicMaterial;
  private readonly beaconUniforms: {
    uTime: { value: number };
    uColor: { value: THREE.Color };
    uIntensity: { value: number };
  };
  private readonly markerIcon: THREE.Group;
  private readonly iconMat: THREE.MeshStandardMaterial;
  private readonly labelSprite: THREE.Sprite;
  private readonly labelMat: THREE.SpriteMaterial;
  private readonly labelTexture: THREE.CanvasTexture;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private isHovered = false;
  private isActive = false;
  private hoverMix = 0;
  private activeMix = 0;
  private arriveFlash = 0;
  private audioEnergy = 0;
  private elapsed = 0;

  constructor(def: WorkstationDef, textures: ProceduralTextureSet) {
    this.definition = def;
    this.group.name = `Workstation_${def.id}`;
    this.group.position.set(def.position.x, 0, def.position.z);
    this.group.rotation.y = def.facingYaw;

    const baseColor = new THREE.Color(def.color);

    const padTitaniumMat = new THREE.MeshStandardMaterial({
      color: 0x152030,
      metalness: 0.82,
      roughness: 0.4,
      roughnessMap: textures.brushedMetalRoughness,
    });
    const trimSteelMat = new THREE.MeshStandardMaterial({
      color: 0x52647d,
      metalness: 0.92,
      roughness: 0.22,
    });
    this.collarMat = new THREE.MeshStandardMaterial({
      color: def.color,
      emissive: def.color,
      emissiveIntensity: 0.75,
      metalness: 0.2,
      roughness: 0.25,
    });
    this.iconMat = new THREE.MeshStandardMaterial({
      color: def.color,
      emissive: def.color,
      emissiveIntensity: 1.1,
      metalness: 0.35,
      roughness: 0.18,
    });
    this.materials.push(padTitaniumMat, trimSteelMat, this.collarMat, this.iconMat);

    // 0. Soft radial contact shadow under pad
    const shadowGeo = new THREE.PlaneGeometry(1.45, 1.45);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
    shadowDisc.position.y = 0.005;
    shadowDisc.xb = { pointerEvents: 'none' };
    this.group.add(shadowDisc);
    this.geometries.push(shadowGeo);
    this.materials.push(shadowMat);

    // 1. Stepped octagonal titanium workstation platform (y = 0 -> 0.075)
    const padLowerGeo = new THREE.CylinderGeometry(0.56, 0.64, 0.045, 8);
    const padLower = new THREE.Mesh(padLowerGeo, padTitaniumMat);
    padLower.position.y = 0.0225;
    padLower.receiveShadow = true;
    padLower.castShadow = true;
    this.group.add(padLower);

    const padUpperGeo = new THREE.CylinderGeometry(0.46, 0.52, 0.035, 8);
    const padUpper = new THREE.Mesh(padUpperGeo, trimSteelMat);
    padUpper.position.y = 0.06;
    padUpper.receiveShadow = true;
    this.group.add(padUpper);

    // 2. Recessed glowing perimeter collar
    const collarGeo = new THREE.TorusGeometry(0.48, 0.011, 10, 48);
    collarGeo.rotateX(Math.PI / 2);
    const collar = new THREE.Mesh(collarGeo, this.collarMat);
    collar.position.y = 0.076;
    this.group.add(collar);

    // 3. Concentric floor teleportation reticle rings (polygonOffset avoids Z-fighting)
    const innerRingGeo = new THREE.RingGeometry(0.18, 0.225, 48);
    innerRingGeo.rotateX(-Math.PI / 2);
    this.innerRingMat = new THREE.MeshBasicMaterial({
      color: def.color,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const innerRing = new THREE.Mesh(innerRingGeo, this.innerRingMat);
    innerRing.position.y = 0.082;
    innerRing.xb = { pointerEvents: 'none' };
    this.group.add(innerRing);

    const outerRingGeo = new THREE.RingGeometry(0.32, 0.35, 48);
    outerRingGeo.rotateX(-Math.PI / 2);
    this.outerRingMat = new THREE.MeshBasicMaterial({
      color: def.color,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const outerRing = new THREE.Mesh(outerRingGeo, this.outerRingMat);
    outerRing.position.y = 0.083;
    outerRing.xb = { pointerEvents: 'none' };
    this.group.add(outerRing);

    // 4. Compact side console pylon framing each workstation pad
    const postGeo = new THREE.BoxGeometry(0.06, 0.42, 0.08);
    const deskGeo = new THREE.BoxGeometry(0.24, 0.025, 0.14);
    const consolePost = new THREE.Mesh(postGeo, padTitaniumMat);
    consolePost.position.set(0, 0.25, -0.45);
    consolePost.rotation.x = 0.22;
    consolePost.castShadow = true;
    this.group.add(consolePost);

    const consoleDesk = new THREE.Mesh(deskGeo, trimSteelMat);
    consoleDesk.position.set(0, 0.46, -0.4);
    consoleDesk.rotation.x = 0.55;
    this.group.add(consoleDesk);

    const deskGlowGeo = new THREE.PlaneGeometry(0.2, 0.1);
    const deskGlow = new THREE.Mesh(deskGlowGeo, this.innerRingMat);
    deskGlow.position.set(0, 0.478, -0.39);
    deskGlow.rotation.x = -Math.PI / 2 + 0.55;
    deskGlow.xb = { pointerEvents: 'none' };
    this.group.add(deskGlow);

    // 5. Vertical additive Fresnel hologram teleportation beacon column
    this.beaconUniforms = {
      uTime: { value: 0 },
      uColor: { value: baseColor },
      uIntensity: { value: 0.35 },
    };
    const beaconGeo = new THREE.CylinderGeometry(0.26, 0.34, 1.05, 32, 1, true);
    const beaconMat = new THREE.ShaderMaterial({
      uniforms: this.beaconUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uIntensity;
        varying vec2 vUv;
        void main() {
          float fade = pow(1.0 - vUv.y, 1.85) * smoothstep(0.0, 0.08, vUv.y);
          float pulse = 0.65 + 0.35 * sin(vUv.y * 18.0 - uTime * 3.8);
          gl_FragColor = vec4(uColor, fade * pulse * uIntensity);
        }
      `,
    });
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.y = 0.6;
    beacon.xb = { pointerEvents: 'none' };
    this.group.add(beacon);

    // 6. Floating composite diamond/chevron teleport marker icon
    this.markerIcon = new THREE.Group();
    this.markerIcon.position.y = 0.62;
    const diamondGeo = new THREE.OctahedronGeometry(0.075, 0);
    const diamond = new THREE.Mesh(diamondGeo, this.iconMat);
    diamond.scale.set(0.9, 1.35, 0.9);
    const haloGeo = new THREE.TorusGeometry(0.115, 0.008, 8, 28);
    haloGeo.rotateX(Math.PI / 2);
    const halo = new THREE.Mesh(haloGeo, this.iconMat);
    this.markerIcon.add(diamond, halo);
    this.group.add(this.markerIcon);

    // 6b. Crisp procedural floating billboard badge identifying the workstation target
    this.labelTexture = this.createLabelTexture(def.shortLabel.toUpperCase(), def.hex);
    this.labelMat = new THREE.SpriteMaterial({
      map: this.labelTexture,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.labelSprite = new THREE.Sprite(this.labelMat);
    this.labelSprite.position.set(0, 0.95, 0);
    this.labelSprite.scale.set(0.68, 0.17, 1);
    this.labelSprite.xb = { pointerEvents: 'none' };
    this.group.add(this.labelSprite);

    // 7. Generous invisible hit collider cylinder for reliable desktop & XR gaze/pinch teleportation
    const hitGeo = new THREE.CylinderGeometry(0.52, 0.56, 0.95, 14);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.hitMesh = new THREE.Mesh(hitGeo, hitMat);
    this.hitMesh.position.y = 0.48;
    this.hitMesh.name = `TeleportHit_${def.id}`;
    this.hitMesh.userData.kind = 'teleport';
    this.hitMesh.userData.stationId = def.id;
    this.group.add(this.hitMesh);

    this.geometries.push(
      padLowerGeo,
      padUpperGeo,
      collarGeo,
      innerRingGeo,
      outerRingGeo,
      postGeo,
      deskGeo,
      deskGlowGeo,
      beaconGeo,
      diamondGeo,
      haloGeo,
      hitGeo,
    );
    this.materials.push(this.innerRingMat, this.outerRingMat, beaconMat, hitMat, this.labelMat);
  }

  private createLabelTexture(text: string, hex: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, 512, 128);
      // Rounded obsidian pill backing
      ctx.fillStyle = 'rgba(6, 12, 22, 0.88)';
      ctx.strokeStyle = hex;
      ctx.lineWidth = 4;
      const r = 26;
      ctx.beginPath();
      ctx.moveTo(20 + r, 24);
      ctx.lineTo(492 - r, 24);
      ctx.quadraticCurveTo(492, 24, 492, 24 + r);
      ctx.lineTo(492, 104 - r);
      ctx.quadraticCurveTo(492, 104, 492 - r, 104);
      ctx.lineTo(20 + r, 104);
      ctx.quadraticCurveTo(20, 104, 20, 104 - r);
      ctx.lineTo(20, 24 + r);
      ctx.quadraticCurveTo(20, 24, 20 + r, 24);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 42px "Google Sans", "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 256, 65);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  public setHovered(hovered: boolean): void {
    this.isHovered = hovered;
  }

  public setActive(active: boolean): void {
    if (active && !this.isActive) {
      this.arriveFlash = 1.0;
    }
    this.isActive = active;
  }

  public setAudioEnergy(level: number): void {
    this.audioEnergy = Math.max(0, Math.min(1, level));
  }

  public getWorldMarkerPos(out: THREE.Vector3): THREE.Vector3 {
    out.set(0, 0.62, 0);
    this.group.localToWorld(out);
    return out;
  }

  public update(dt: number): void {
    this.elapsed += dt;
    const damp = 1 - Math.exp(-8.5 * dt);
    this.hoverMix += ((this.isHovered ? 1 : 0) - this.hoverMix) * damp;
    this.activeMix += ((this.isActive ? 1 : 0) - this.activeMix) * damp;
    this.arriveFlash = Math.max(0, this.arriveFlash - dt * 1.45);
    const acoustic = this.audioEnergy;

    this.beaconUniforms.uTime.value = this.elapsed;
    // Standing pad subtly dims the vertical column so it never blocks the view while hovered pads light up brightly
    const beaconBase = this.isActive ? 0.14 : 0.28;
    this.beaconUniforms.uIntensity.value =
      beaconBase + this.hoverMix * 0.42 + this.arriveFlash * 0.52 + acoustic * 0.18;

    this.collarMat.emissiveIntensity =
      0.65 +
      this.hoverMix * 0.8 +
      this.activeMix * 0.9 +
      this.arriveFlash * 1.1 +
      acoustic * 0.36;
    this.innerRingMat.opacity =
      0.42 +
      this.hoverMix * 0.42 +
      this.activeMix * 0.25 +
      this.arriveFlash * 0.35 +
      acoustic * 0.22;
    this.outerRingMat.opacity =
      0.24 +
      this.hoverMix * 0.48 +
      Math.sin(this.elapsed * 2.8) * 0.08 +
      this.arriveFlash * 0.4 +
      acoustic * 0.2;

    // Fade out floating diamond gently when you're standing directly on that pad
    const targetScale = (this.isActive ? 0.35 : 1.0) + this.hoverMix * 0.25;
    this.markerIcon.scale.setScalar(targetScale);
    this.markerIcon.position.y =
      (this.isActive ? 0.28 : 0.62) + Math.sin(this.elapsed * 2.4) * 0.045 + this.hoverMix * 0.1;
    this.markerIcon.rotation.y += dt * (0.9 + this.hoverMix * 1.6);
    this.iconMat.emissiveIntensity = 0.9 + this.hoverMix * 1.1 + this.arriveFlash * 1.2;

    // Fade label out gently on the pad you are already standing on; enlarge slightly when targeted
    this.labelSprite.visible = this.activeMix < 0.92;
    this.labelMat.opacity = Math.max(0, (1 - this.activeMix) * (0.82 + this.hoverMix * 0.18));
    const lblScale = 1 + this.hoverMix * 0.14;
    this.labelSprite.scale.set(0.68 * lblScale, 0.17 * lblScale, 1);
    this.labelSprite.position.y = 0.96 + Math.sin(this.elapsed * 2.1) * 0.025 + this.hoverMix * 0.08;
  }

  public dispose(): void {
    this.labelTexture.dispose();
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
