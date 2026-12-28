import * as THREE from 'three';
import { ProceduralTextureSet } from '../procedural/textures.ts';

/**
 * Grounded dark obsidian hangar deck, structural peripheral arches,
 * drifting holographic data motes, and balanced warm/cool studio lighting.
 */
export class HangarEnvironment {
  public readonly group = new THREE.Group();
  public readonly desktopEnclosure = new THREE.Group();
  private readonly points: THREE.Points;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  constructor(textures: ProceduralTextureSet) {
    this.group.name = 'BuildonautHangarEnvironment';
    this.desktopEnclosure.name = 'DesktopHangarEnclosure';

    // 1. Balanced warm/cool lighting rig (no flat white AmbientLight alone)
    const hemi = new THREE.HemisphereLight(0xa5d8ff, 0x0b1220, 1.35);
    this.group.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.25);
    keyLight.position.set(3.2, 5.4, 2.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 14;
    const d = 3.8;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.group.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.1);
    rimLight.position.set(-4.0, 2.8, -3.5);
    this.group.add(rimLight);

    // 2. Grounded circular hangar deck (kept in desktopEnclosure so AR passthrough stays clean on headset)
    const deckGeo = new THREE.CircleGeometry(6.2, 72);
    deckGeo.rotateX(-Math.PI / 2);
    const deckMat = new THREE.MeshStandardMaterial({
      map: textures.deckColor,
      roughnessMap: textures.deckRoughness,
      roughness: 0.58,
      metalness: 0.62,
    });
    const deck = new THREE.Mesh(deckGeo, deckMat);
    deck.receiveShadow = true;
    deck.xb = { pointerEvents: 'none' };
    this.desktopEnclosure.add(deck);

    // Subtle extended void apron so horizon blends naturally into FogExp2
    const apronGeo = new THREE.RingGeometry(6.15, 22, 64);
    apronGeo.rotateX(-Math.PI / 2);
    const apronMat = new THREE.MeshStandardMaterial({
      color: 0x050a12,
      roughness: 0.92,
      metalness: 0.1,
    });
    const apron = new THREE.Mesh(apronGeo, apronMat);
    apron.position.y = -0.01;
    apron.xb = { pointerEvents: 'none' };
    this.desktopEnclosure.add(apron);

    // 3. Elevated orbital track ring on the deck (with polygonOffset to avoid Z-fighting)
    const trackGeo = new THREE.RingGeometry(1.58, 1.63, 96);
    trackGeo.rotateX(-Math.PI / 2);
    const trackMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const track = new THREE.Mesh(trackGeo, trackMat);
    track.position.y = 0.012;
    track.xb = { pointerEvents: 'none' };
    this.desktopEnclosure.add(track);

    // 3b. Glowing floor conduit channels connecting the ALO Core to each workstation platform
    const conduitPoints = [
      { x: 0, z: 2.35, color: 0x22d3ee },
      { x: -2.45, z: 1.05, color: 0x38bdf8 },
      { x: 2.45, z: 1.05, color: 0xf43f5e },
      { x: -2.1, z: -2.05, color: 0x34d399 },
      { x: 2.1, z: -2.05, color: 0xa78bfa },
      { x: 0, z: -2.65, color: 0xf59e0b },
    ];
    for (const cp of conduitPoints) {
      const len = Math.hypot(cp.x, cp.z);
      const angle = Math.atan2(cp.x, cp.z);
      const stripGeo = new THREE.PlaneGeometry(0.055, len);
      stripGeo.rotateX(-Math.PI / 2);
      const stripColorMat = new THREE.MeshBasicMaterial({
        color: cp.color,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      });
      const stripMesh = new THREE.Mesh(stripGeo, stripColorMat);
      stripMesh.position.set(cp.x * 0.5, 0.014, cp.z * 0.5);
      stripMesh.rotation.y = angle;
      stripMesh.xb = { pointerEvents: 'none' };
      this.desktopEnclosure.add(stripMesh);
      this.geometries.push(stripGeo);
      this.materials.push(stripColorMat);
    }

    // 4. Six peripheral structural hangar arch pylons framing the horizon
    const pylonMat = new THREE.MeshStandardMaterial({
      color: 0x0f1928,
      metalness: 0.78,
      roughness: 0.44,
      roughnessMap: textures.brushedMetalRoughness,
    });
    const stripMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.9,
      roughness: 0.3,
    });
    const pylonGeo = new THREE.BoxGeometry(0.18, 3.6, 0.34);
    const stripGeo = new THREE.BoxGeometry(0.03, 2.7, 0.04);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const dist = 4.6;
      const pylonGroup = new THREE.Group();
      pylonGroup.position.set(Math.cos(a) * dist, 0, Math.sin(a) * dist);
      pylonGroup.rotation.y = -a + Math.PI / 2;

      const body = new THREE.Mesh(pylonGeo, pylonMat);
      body.position.y = 1.75;
      body.rotation.x = 0.14;
      body.xb = { pointerEvents: 'none' };
      pylonGroup.add(body);

      const strip = new THREE.Mesh(stripGeo, stripMat);
      strip.position.set(0, 1.65, 0.19);
      strip.rotation.x = 0.14;
      strip.xb = { pointerEvents: 'none' };
      pylonGroup.add(strip);

      this.desktopEnclosure.add(pylonGroup);
    }

    this.group.add(this.desktopEnclosure);

    // 5. Drifting ambient holographic data motes (visible in both AR & desktop)
    const count = 180;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const r = 1.1 + Math.random() * 4.5;
      const theta = Math.random() * Math.PI * 2;
      positions[i * 3] = Math.cos(theta) * r;
      positions[i * 3 + 1] = 0.25 + Math.random() * 2.9;
      positions[i * 3 + 2] = Math.sin(theta) * r;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const moteMat = new THREE.PointsMaterial({
      color: 0x7dd3fc,
      size: 0.024,
      transparent: true,
      opacity: 0.52,
      sizeAttenuation: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(moteGeo, moteMat);
    this.points.xb = { pointerEvents: 'none' };
    this.group.add(this.points);

    this.geometries.push(deckGeo, apronGeo, trackGeo, pylonGeo, stripGeo, moteGeo);
    this.materials.push(deckMat, apronMat, trackMat, pylonMat, stripMat, moteMat);
  }

  public setARMode(isAR: boolean): void {
    // Keep physical passthrough unobstructed on headsets; keep full hangar deck on desktop simulator
    this.desktopEnclosure.visible = !isAR;
  }

  public update(dt: number): void {
    this.points.rotation.y += dt * 0.035;
  }

  public dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
