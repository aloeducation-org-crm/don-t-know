import * as THREE from 'three';
import { BuildonautProject, CATEGORIES } from '../data/buildonautData.ts';
import { ProceduralTextureSet } from '../procedural/textures.ts';

/**
 * Interactive composite 3D artifact pod representing a single Buildonaut video & project module.
 * Each pod combines a beveled titanium pedestal, glowing collar, custom emblem sculpture,
 * floating telemetry ring, and a clean raycast hit collider for XR Blocks interaction.
 */
export class ProjectPod {
  public readonly group = new THREE.Group();
  public readonly hitMesh: THREE.Mesh;
  public readonly project: BuildonautProject;
  public readonly anchorOffset = new THREE.Vector3(0, 0.24, 0);

  private readonly emblemGroup = new THREE.Group();
  private readonly collarMat: THREE.MeshStandardMaterial;
  private readonly haloRing: THREE.Mesh;
  private readonly haloMat: THREE.MeshBasicMaterial;
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private isHovered = false;
  private isSelected = false;
  private hoverMix = 0;
  private selectMix = 0;
  private baseAngle = 0;
  private phaseOffset = 0;

  constructor(project: BuildonautProject, textures: ProceduralTextureSet, baseAngle: number) {
    this.project = project;
    this.baseAngle = baseAngle;
    this.phaseOffset = project.index * 0.87;
    this.group.name = `Pod_${project.id}`;

    const catColor = CATEGORIES[project.category].color;

    const titaniumMat = new THREE.MeshStandardMaterial({
      color: 0x1a2638,
      metalness: 0.86,
      roughness: 0.36,
      roughnessMap: textures.brushedMetalRoughness,
    });
    const steelTrimMat = new THREE.MeshStandardMaterial({
      color: 0x5c6e85,
      metalness: 0.94,
      roughness: 0.2,
    });
    this.collarMat = new THREE.MeshStandardMaterial({
      color: catColor,
      emissive: catColor,
      emissiveIntensity: 0.85,
      metalness: 0.25,
      roughness: 0.22,
    });
    const accentGlassMat = new THREE.MeshPhysicalMaterial({
      color: catColor,
      metalness: 0.1,
      roughness: 0.15,
      transparent: true,
      opacity: 0.42,
      clearcoat: 1.0,
    });

    this.materials.push(titaniumMat, steelTrimMat, this.collarMat, accentGlassMat);

    // Pedestal base ring (grounded local y = 0)
    const baseGeo = new THREE.CylinderGeometry(0.115, 0.145, 0.045, 6);
    const base = new THREE.Mesh(baseGeo, titaniumMat);
    base.position.y = 0.0225;
    base.castShadow = true;
    base.receiveShadow = true;
    this.group.add(base);

    // Glowing collar ring
    const collarGeo = new THREE.TorusGeometry(0.112, 0.009, 10, 32);
    collarGeo.rotateX(Math.PI / 2);
    const collar = new THREE.Mesh(collarGeo, this.collarMat);
    collar.position.y = 0.048;
    this.group.add(collar);

    // Angled cradle lip
    const lipGeo = new THREE.CylinderGeometry(0.088, 0.105, 0.032, 6);
    const lip = new THREE.Mesh(lipGeo, steelTrimMat);
    lip.position.y = 0.064;
    this.group.add(lip);

    // Outer floating selection halo
    const haloGeo = new THREE.RingGeometry(0.15, 0.168, 36);
    haloGeo.rotateX(-Math.PI / 2);
    this.haloMat = new THREE.MeshBasicMaterial({
      color: catColor,
      transparent: true,
      opacity: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.haloRing = new THREE.Mesh(haloGeo, this.haloMat);
    this.haloRing.position.y = 0.015;
    this.haloRing.xb = { pointerEvents: 'none' };
    this.group.add(this.haloRing);

    // Unique composite silhouette sculpture per Buildonaut project
    this.emblemGroup.position.y = 0.23;
    this.buildEmblem(project.shapeType, steelTrimMat, this.collarMat, accentGlassMat);
    this.group.add(this.emblemGroup);

    // Hit proxy collider for crisp XR gaze/pinch and mouse selection
    const hitGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.44, 12);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.hitMesh = new THREE.Mesh(hitGeo, hitMat);
    this.hitMesh.position.y = 0.22;
    this.hitMesh.name = `PodHit_${project.id}`;
    this.hitMesh.userData.kind = 'pod';
    this.hitMesh.userData.projectId = project.id;
    this.group.add(this.hitMesh);

    this.geometries.push(baseGeo, collarGeo, lipGeo, haloGeo, hitGeo);
    this.materials.push(hitMat);
  }

  private buildEmblem(
    shapeType: BuildonautProject['shapeType'],
    metalMat: THREE.Material,
    glowMat: THREE.Material,
    glassMat: THREE.Material,
  ): void {
    switch (shapeType) {
      case 'reactor': {
        const outer = new THREE.TorusGeometry(0.085, 0.016, 12, 32);
        const core = new THREE.OctahedronGeometry(0.048, 0);
        const strut = new THREE.BoxGeometry(0.16, 0.014, 0.014);
        this.emblemGroup.add(new THREE.Mesh(outer, metalMat));
        this.emblemGroup.add(new THREE.Mesh(core, glowMat));
        this.emblemGroup.add(new THREE.Mesh(strut, metalMat));
        this.geometries.push(outer, core, strut);
        break;
      }
      case 'echo-wave': {
        const r1 = new THREE.TorusGeometry(0.095, 0.008, 10, 32);
        const r2 = new THREE.TorusGeometry(0.062, 0.008, 10, 28);
        const orb = new THREE.SphereGeometry(0.032, 16, 16);
        const m2 = new THREE.Mesh(r2, glowMat);
        m2.rotation.y = Math.PI / 3;
        this.emblemGroup.add(new THREE.Mesh(r1, metalMat), m2, new THREE.Mesh(orb, glowMat));
        this.geometries.push(r1, r2, orb);
        break;
      }
      case 'helix-core': {
        const knot = new THREE.TorusKnotGeometry(0.056, 0.012, 64, 10, 2, 3);
        const ring = new THREE.TorusGeometry(0.095, 0.006, 8, 32);
        ring.rotateX(Math.PI / 2);
        this.emblemGroup.add(new THREE.Mesh(knot, glowMat), new THREE.Mesh(ring, metalMat));
        this.geometries.push(knot, ring);
        break;
      }
      case 'avatar-bust': {
        const head = new THREE.SphereGeometry(0.05, 18, 18);
        head.translate(0, 0.045, 0);
        const visor = new THREE.BoxGeometry(0.082, 0.018, 0.04);
        visor.translate(0, 0.05, 0.032);
        const torso = new THREE.ConeGeometry(0.072, 0.11, 6);
        torso.translate(0, -0.045, 0);
        this.emblemGroup.add(
          new THREE.Mesh(head, metalMat),
          new THREE.Mesh(visor, glowMat),
          new THREE.Mesh(torso, glassMat),
        );
        this.geometries.push(head, visor, torso);
        break;
      }
      case 'evo-prism': {
        const prism = new THREE.OctahedronGeometry(0.078, 0);
        const cage = new THREE.IcosahedronGeometry(0.1, 0);
        const cageMat = new THREE.MeshBasicMaterial({
          color: 0xf43f5e,
          wireframe: true,
          transparent: true,
          opacity: 0.55,
        });
        this.materials.push(cageMat);
        this.emblemGroup.add(new THREE.Mesh(prism, glowMat), new THREE.Mesh(cage, cageMat));
        this.geometries.push(prism, cage);
        break;
      }
      case 'mobile-monolith': {
        const body = new THREE.BoxGeometry(0.082, 0.145, 0.018);
        const screen = new THREE.BoxGeometry(0.068, 0.118, 0.022);
        const ring = new THREE.TorusGeometry(0.095, 0.006, 8, 28);
        ring.rotateX(Math.PI / 2);
        this.emblemGroup.add(
          new THREE.Mesh(body, metalMat),
          new THREE.Mesh(screen, glassMat),
          new THREE.Mesh(ring, glowMat),
        );
        this.geometries.push(body, screen, ring);
        break;
      }
      case 'arena-clash': {
        const left = new THREE.SphereGeometry(0.042, 16, 16);
        left.translate(-0.048, 0, 0);
        const right = new THREE.SphereGeometry(0.042, 16, 16);
        right.translate(0.048, 0, 0);
        const cyanMat = new THREE.MeshStandardMaterial({
          color: 0x22d3ee,
          emissive: 0x22d3ee,
          emissiveIntensity: 1.2,
          roughness: 0.2,
        });
        const ring = new THREE.TorusGeometry(0.095, 0.007, 8, 32);
        this.materials.push(cyanMat);
        this.emblemGroup.add(
          new THREE.Mesh(left, glowMat),
          new THREE.Mesh(right, cyanMat),
          new THREE.Mesh(ring, metalMat),
        );
        this.geometries.push(left, right, ring);
        break;
      }
      case 'browser-frame': {
        const frame = new THREE.BoxGeometry(0.145, 0.1, 0.018);
        const pane = new THREE.BoxGeometry(0.125, 0.072, 0.022);
        pane.translate(0, -0.007, 0);
        const tabBar = new THREE.BoxGeometry(0.125, 0.014, 0.024);
        tabBar.translate(0, 0.036, 0);
        this.emblemGroup.add(
          new THREE.Mesh(frame, metalMat),
          new THREE.Mesh(pane, glassMat),
          new THREE.Mesh(tabBar, glowMat),
        );
        this.geometries.push(frame, pane, tabBar);
        break;
      }
      case 'chrome-grid': {
        const center = new THREE.BoxGeometry(0.055, 0.055, 0.055);
        const satA = new THREE.BoxGeometry(0.036, 0.036, 0.036);
        satA.translate(-0.065, 0.042, 0);
        const satB = new THREE.BoxGeometry(0.036, 0.036, 0.036);
        satB.translate(0.065, -0.042, 0);
        const satC = new THREE.BoxGeometry(0.036, 0.036, 0.036);
        satC.translate(0.0, 0.068, -0.045);
        this.emblemGroup.add(
          new THREE.Mesh(center, glowMat),
          new THREE.Mesh(satA, metalMat),
          new THREE.Mesh(satB, metalMat),
          new THREE.Mesh(satC, glassMat),
        );
        this.geometries.push(center, satA, satB, satC);
        break;
      }
      case 'cloud-beacon': {
        const spire = new THREE.CylinderGeometry(0.014, 0.05, 0.16, 6);
        const cap = new THREE.SphereGeometry(0.03, 16, 16);
        cap.translate(0, 0.088, 0);
        const wave = new THREE.TorusGeometry(0.082, 0.007, 8, 28);
        wave.rotateX(Math.PI / 2);
        wave.translate(0, 0.06, 0);
        this.emblemGroup.add(
          new THREE.Mesh(spire, metalMat),
          new THREE.Mesh(cap, glowMat),
          new THREE.Mesh(wave, glowMat),
        );
        this.geometries.push(spire, cap, wave);
        break;
      }
      case 'reverse-cube': {
        const outer = new THREE.BoxGeometry(0.11, 0.11, 0.11);
        const edge = new THREE.EdgesGeometry(outer);
        const lineMat = new THREE.LineBasicMaterial({ color: 0xa78bfa });
        const inner = new THREE.DodecahedronGeometry(0.048, 0);
        this.materials.push(lineMat);
        this.emblemGroup.add(
          new THREE.LineSegments(edge, lineMat),
          new THREE.Mesh(inner, glowMat),
        );
        this.geometries.push(outer, edge, inner);
        break;
      }
      case 'iron-chevron': {
        const shape = new THREE.Shape();
        shape.moveTo(0, -0.088);
        shape.lineTo(0.082, 0.052);
        shape.lineTo(0.038, 0.052);
        shape.lineTo(0, -0.015);
        shape.lineTo(-0.038, 0.052);
        shape.lineTo(-0.082, 0.052);
        shape.closePath();
        const geo = new THREE.ExtrudeGeometry(shape, {
          depth: 0.022,
          bevelEnabled: true,
          bevelThickness: 0.006,
          bevelSize: 0.006,
          bevelSegments: 2,
        });
        geo.center();
        const triCore = new THREE.OctahedronGeometry(0.034, 0);
        triCore.translate(0, 0.03, 0);
        this.emblemGroup.add(new THREE.Mesh(geo, metalMat), new THREE.Mesh(triCore, glowMat));
        this.geometries.push(geo, triCore);
        break;
      }
    }
  }

  public getBaseAngle(): number {
    return this.baseAngle;
  }

  public setHovered(hovered: boolean): void {
    this.isHovered = hovered;
  }

  public setSelected(selected: boolean): void {
    this.isSelected = selected;
  }

  public getWorldAnchor(out: THREE.Vector3): THREE.Vector3 {
    out.copy(this.anchorOffset);
    this.group.localToWorld(out);
    return out;
  }

  public update(dt: number, elapsed: number, speedMultiplier: number): void {
    const damp = 1 - Math.exp(-9.0 * dt);
    this.hoverMix += ((this.isHovered ? 1 : 0) - this.hoverMix) * damp;
    this.selectMix += ((this.isSelected ? 1 : 0) - this.selectMix) * damp;

    // Gentle hover lift & scale emphasis
    const scale = 1.0 + this.hoverMix * 0.09 + this.selectMix * 0.16;
    this.group.scale.setScalar(scale);

    const floatY = Math.sin(elapsed * 1.9 + this.phaseOffset) * 0.018;
    this.emblemGroup.position.y = 0.23 + floatY + this.hoverMix * 0.035 + this.selectMix * 0.05;
    this.emblemGroup.rotation.y +=
      dt * (0.55 + this.hoverMix * 0.7 + this.selectMix * 0.85) * Math.max(0.35, speedMultiplier);

    this.collarMat.emissiveIntensity = 0.75 + this.hoverMix * 0.65 + this.selectMix * 1.25;
    this.haloMat.opacity = 0.08 + this.hoverMix * 0.28 + this.selectMix * 0.45;
    const haloScale = 1.0 + this.selectMix * 0.3 + Math.sin(elapsed * 3.0 + this.phaseOffset) * 0.04;
    this.haloRing.scale.set(haloScale, 1, haloScale);
  }

  public dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
