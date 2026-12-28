import * as THREE from 'three';
import { ProceduralTextureSet } from '../procedural/textures.ts';

const _targetColor = new THREE.Color();
const _tempObj = new THREE.Object3D();

/**
 * Centerpiece composite 12-part procedural "ALO AI Core Reactor" sculpture.
 * Pivoted at bottom-center (y = 0) so it sits flush on the hangar deck.
 */
export class AloCore {
  public readonly group = new THREE.Group();
  public readonly hitMesh: THREE.Mesh;

  private readonly coreUniforms: {
    uTime: { value: number };
    uColor: { value: THREE.Color };
    uPulse: { value: number };
  };
  private readonly beamUniforms: {
    uTime: { value: number };
    uColor: { value: THREE.Color };
    uPulse: { value: number };
  };

  private readonly ringA: THREE.Group;
  private readonly ringB: THREE.Group;
  private readonly ringC: THREE.Group;
  private readonly finsInstanced: THREE.InstancedMesh;
  private readonly finCount = 12;
  private readonly accentMat: THREE.MeshStandardMaterial;
  private readonly pulseRingMesh: THREE.Mesh;
  private readonly pulseRingMat: THREE.MeshBasicMaterial;
  private readonly corePointLight: THREE.PointLight;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private currentColor = new THREE.Color(0x22d3ee);
  private desiredColor = new THREE.Color(0x22d3ee);
  private pulseEnergy = 0;
  private shockwaveAge = 10;
  private elapsed = 0;

  public readonly coreWorldOffset = new THREE.Vector3(0, 0.98, 0);

  constructor(textures: ProceduralTextureSet) {
    this.group.name = 'AloCoreReactor';

    // Shared PBR Materials with varied roughness/metalness for studio realism
    const darkTitaniumMat = new THREE.MeshStandardMaterial({
      color: 0x16202e,
      metalness: 0.88,
      roughness: 0.34,
      roughnessMap: textures.brushedMetalRoughness,
    });
    const brushedSteelMat = new THREE.MeshStandardMaterial({
      color: 0x4b5c73,
      metalness: 0.94,
      roughness: 0.18,
      roughnessMap: textures.brushedMetalRoughness,
    });
    const matteCarbonMat = new THREE.MeshStandardMaterial({
      color: 0x0c131d,
      metalness: 0.25,
      roughness: 0.72,
    });
    this.accentMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.5,
      metalness: 0.2,
      roughness: 0.25,
    });
    const glassShroudMat = new THREE.MeshPhysicalMaterial({
      color: 0xcbeeff,
      metalness: 0.05,
      roughness: 0.12,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    this.materials.push(darkTitaniumMat, brushedSteelMat, matteCarbonMat, this.accentMat, glassShroudMat);

    // 0. Grounded contact shadow disc directly beneath plinth
    const shadowGeo = new THREE.PlaneGeometry(1.6, 1.6);
    shadowGeo.rotateX(-Math.PI / 2);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
    shadowDisc.position.y = 0.004;
    shadowDisc.xb = { pointerEvents: 'none' };
    this.group.add(shadowDisc);
    this.geometries.push(shadowGeo);
    this.materials.push(shadowMat);

    // 1. Stepped octagonal titanium plinth base (y = 0 -> 0.14)
    const plinthLowerGeo = new THREE.CylinderGeometry(0.56, 0.64, 0.08, 8);
    const plinthLower = new THREE.Mesh(plinthLowerGeo, matteCarbonMat);
    plinthLower.position.y = 0.04;
    plinthLower.castShadow = true;
    plinthLower.receiveShadow = true;
    this.group.add(plinthLower);

    const plinthUpperGeo = new THREE.CylinderGeometry(0.42, 0.52, 0.09, 8);
    const plinthUpper = new THREE.Mesh(plinthUpperGeo, darkTitaniumMat);
    plinthUpper.position.y = 0.125;
    plinthUpper.castShadow = true;
    plinthUpper.receiveShadow = true;
    this.group.add(plinthUpper);

    // 2. Stabilizer collar glowing accent ring
    const baseRingGeo = new THREE.TorusGeometry(0.455, 0.011, 14, 48);
    baseRingGeo.rotateX(Math.PI / 2);
    const baseRing = new THREE.Mesh(baseRingGeo, this.accentMat);
    baseRing.position.y = 0.172;
    this.group.add(baseRing);

    // 3. Instanced bolted anchor lugs (8 lugs around plinth)
    const lugGeo = new THREE.BoxGeometry(0.06, 0.09, 0.12);
    const lugs = new THREE.InstancedMesh(lugGeo, brushedSteelMat, 8);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
      _tempObj.position.set(Math.cos(a) * 0.5, 0.095, Math.sin(a) * 0.5);
      _tempObj.rotation.set(0.28, -a + Math.PI / 2, 0);
      _tempObj.scale.set(1, 1, 1);
      _tempObj.updateMatrix();
      lugs.setMatrixAt(i, _tempObj.matrix);
    }
    lugs.instanceMatrix.needsUpdate = true;
    lugs.computeBoundingSphere();
    lugs.castShadow = true;
    this.group.add(lugs);

    // 4. Tapered LatheGeometry pedestal reactor housing
    const lathePts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.32, 0.0),
      new THREE.Vector2(0.24, 0.09),
      new THREE.Vector2(0.18, 0.24),
      new THREE.Vector2(0.22, 0.36),
      new THREE.Vector2(0.16, 0.44),
      new THREE.Vector2(0.26, 0.49),
      new THREE.Vector2(0.24, 0.53),
      new THREE.Vector2(0.0, 0.53),
    ];
    const shaftGeo = new THREE.LatheGeometry(lathePts, 32);
    const shaft = new THREE.Mesh(shaftGeo, darkTitaniumMat);
    shaft.position.y = 0.16;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    this.group.add(shaft);

    // 5. Three structural curved emitter prongs cradling the core sphere
    const prongGeo = new THREE.BoxGeometry(0.036, 0.32, 0.052);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const prong = new THREE.Mesh(prongGeo, brushedSteelMat);
      prong.position.set(Math.cos(a) * 0.23, 0.72, Math.sin(a) * 0.23);
      prong.rotation.y = -a;
      prong.rotation.z = -0.34;
      prong.castShadow = true;
      this.group.add(prong);
    }

    // 6. Central glowing ALO AI neural core (custom GLSL Fresnel plasma shader)
    this.coreUniforms = {
      uTime: { value: 0 },
      uColor: { value: this.currentColor.clone() },
      uPulse: { value: 0 },
    };
    const coreGeo = new THREE.IcosahedronGeometry(0.19, 5);
    const coreShaderMat = new THREE.ShaderMaterial({
      uniforms: this.coreUniforms,
      vertexShader: `
        uniform float uTime;
        uniform float uPulse;
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying vec3 vLocalPos;

        void main() {
          vLocalPos = position;
          float wave = sin(position.x * 16.0 + uTime * 2.6)
                     * cos(position.y * 16.0 - uTime * 2.1)
                     * sin(position.z * 14.0 + uTime * 1.9);
          vec3 displaced = position + normal * (wave * (0.006 + uPulse * 0.018));
          vec4 worldPosition = modelMatrix * vec4(displaced, 1.0);
          vWorldPos = worldPosition.xyz;
          vNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uPulse;
        varying vec3 vNormal;
        varying vec3 vWorldPos;
        varying vec3 vLocalPos;

        void main() {
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          float ndotv = max(dot(normalize(vNormal), viewDir), 0.0);
          float fresnel = pow(1.0 - ndotv, 2.2);
          float bands = 0.5 + 0.5 * sin(vLocalPos.y * 38.0 - uTime * 4.2 + vLocalPos.x * 14.0);
          vec3 hotCore = mix(uColor, vec3(1.0, 1.0, 1.0), 0.55 + uPulse * 0.35);
          vec3 color = mix(uColor * 0.38, hotCore, clamp(fresnel * 1.15 + bands * 0.25 + uPulse * 0.45, 0.0, 1.0));
          gl_FragColor = vec4(color * (1.15 + uPulse * 0.65), 1.0);
        }
      `,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreShaderMat);
    coreMesh.position.copy(this.coreWorldOffset);
    this.group.add(coreMesh);

    // 7. Inner wireframe lattice shell for crisp holographic tech silhouette
    const wireGeo = new THREE.IcosahedronGeometry(0.235, 1);
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      wireframe: true,
      transparent: true,
      opacity: 0.42,
    });
    const wireShell = new THREE.Mesh(wireGeo, wireMat);
    wireShell.position.copy(this.coreWorldOffset);
    this.group.add(wireShell);

    // 8. Three counter-rotating machined gimbal orbital rings with node brackets
    this.ringA = this.createGimbalRing(0.32, 0.011, 4, brushedSteelMat, this.accentMat);
    this.ringA.position.copy(this.coreWorldOffset);
    this.group.add(this.ringA);

    this.ringB = this.createGimbalRing(0.39, 0.0085, 6, darkTitaniumMat, this.accentMat);
    this.ringB.position.copy(this.coreWorldOffset);
    this.ringB.rotation.set(0.6, 0.3, 0.4);
    this.group.add(this.ringB);

    this.ringC = this.createGimbalRing(0.47, 0.007, 8, brushedSteelMat, this.accentMat);
    this.ringC.position.copy(this.coreWorldOffset);
    this.ringC.rotation.set(-0.45, 0.9, -0.35);
    this.group.add(this.ringC);

    // 9. Translucent optical glass containment dome around the core
    const shroudGeo = new THREE.SphereGeometry(0.285, 28, 20);
    const shroud = new THREE.Mesh(shroudGeo, glassShroudMat);
    shroud.position.copy(this.coreWorldOffset);
    shroud.renderOrder = 3;
    shroud.xb = { pointerEvents: 'none' };
    this.group.add(shroud);

    // 10. 12 Radial flaring telemetry fin blades (InstancedMesh)
    const finGeo = new THREE.BoxGeometry(0.018, 0.055, 0.095);
    this.finsInstanced = new THREE.InstancedMesh(finGeo, this.accentMat, this.finCount);
    this.finsInstanced.frustumCulled = false;
    this.group.add(this.finsInstanced);

    // 11. Top emitter crown & volumetric holographic cone projection
    const crownGeo = new THREE.CylinderGeometry(0.11, 0.17, 0.05, 8);
    const crown = new THREE.Mesh(crownGeo, darkTitaniumMat);
    crown.position.set(0, 1.54, 0);
    this.group.add(crown);

    const crownRingGeo = new THREE.TorusGeometry(0.12, 0.008, 12, 32);
    crownRingGeo.rotateX(Math.PI / 2);
    const crownRing = new THREE.Mesh(crownRingGeo, this.accentMat);
    crownRing.position.set(0, 1.515, 0);
    this.group.add(crownRing);

    this.beamUniforms = {
      uTime: { value: 0 },
      uColor: { value: this.currentColor.clone() },
      uPulse: { value: 0 },
    };
    const beamGeo = new THREE.CylinderGeometry(0.1, 0.34, 0.62, 28, 1, true);
    const beamMat = new THREE.ShaderMaterial({
      uniforms: this.beamUniforms,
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
        uniform float uPulse;
        varying vec2 vUv;
        void main() {
          float fade = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.15, vUv.y);
          float scan = 0.72 + 0.28 * sin(vUv.y * 42.0 - uTime * 3.5);
          float alpha = fade * scan * (0.09 + uPulse * 0.14);
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0, 1.24, 0);
    beam.xb = { pointerEvents: 'none' };
    this.group.add(beam);

    // 12. Expanding deck shockwave pulse ring (triggered on Pulse Core)
    const pulseGeo = new THREE.RingGeometry(0.45, 0.54, 64);
    pulseGeo.rotateX(-Math.PI / 2);
    this.pulseRingMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.pulseRingMesh = new THREE.Mesh(pulseGeo, this.pulseRingMat);
    this.pulseRingMesh.position.y = 0.025;
    this.pulseRingMesh.xb = { pointerEvents: 'none' };
    this.group.add(this.pulseRingMesh);

    // Local accent point light driven by active category color
    this.corePointLight = new THREE.PointLight(0x22d3ee, 2.8, 6.2, 1.5);
    this.corePointLight.position.copy(this.coreWorldOffset);
    this.group.add(this.corePointLight);

    // Clean invisible raycast hit proxy for clicking the ALO AI Core reactor
    const hitGeo = new THREE.SphereGeometry(0.48, 16, 12);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.hitMesh = new THREE.Mesh(hitGeo, hitMat);
    this.hitMesh.name = 'AloCoreHitTarget';
    this.hitMesh.position.copy(this.coreWorldOffset);
    this.hitMesh.userData.kind = 'core';
    this.group.add(this.hitMesh);

    this.geometries.push(
      plinthLowerGeo,
      plinthUpperGeo,
      baseRingGeo,
      lugGeo,
      shaftGeo,
      prongGeo,
      coreGeo,
      wireGeo,
      shroudGeo,
      finGeo,
      crownGeo,
      crownRingGeo,
      beamGeo,
      pulseGeo,
      hitGeo,
    );
    this.materials.push(coreShaderMat, wireMat, beamMat, this.pulseRingMat, hitMat);

    this.updateFins(0);
  }

  private createGimbalRing(
    radius: number,
    tube: number,
    nodeCount: number,
    frameMat: THREE.Material,
    accentMat: THREE.Material,
  ): THREE.Group {
    const g = new THREE.Group();
    const torusGeo = new THREE.TorusGeometry(radius, tube, 12, 64);
    const torus = new THREE.Mesh(torusGeo, frameMat);
    g.add(torus);

    const nodeGeo = new THREE.BoxGeometry(tube * 3.1, tube * 2.2, tube * 4.4);
    for (let i = 0; i < nodeCount; i++) {
      const a = (i / nodeCount) * Math.PI * 2;
      const node = new THREE.Mesh(nodeGeo, i % 2 === 0 ? accentMat : frameMat);
      node.position.set(Math.cos(a) * radius, Math.sin(a) * radius, 0);
      node.rotation.z = a;
      g.add(node);
    }

    this.geometries.push(torusGeo, nodeGeo);
    return g;
  }

  public setTargetColor(hexColor: number): void {
    this.desiredColor.setHex(hexColor);
  }

  public triggerPulse(): void {
    this.pulseEnergy = 1.0;
    this.shockwaveAge = 0;
  }

  public getCurrentColor(): THREE.Color {
    return this.currentColor;
  }

  public getWorldCorePos(out: THREE.Vector3): THREE.Vector3 {
    out.copy(this.coreWorldOffset);
    this.group.localToWorld(out);
    return out;
  }

  private updateFins(time: number): void {
    const radius = 0.56 + this.pulseEnergy * 0.11;
    for (let i = 0; i < this.finCount; i++) {
      const a = (i / this.finCount) * Math.PI * 2 + time * 0.25;
      const bob = Math.sin(time * 2.4 + i * 0.6) * 0.018;
      _tempObj.position.set(
        Math.cos(a) * radius,
        this.coreWorldOffset.y + bob,
        Math.sin(a) * radius,
      );
      _tempObj.rotation.set(0, -a, Math.sin(time * 2 + i) * 0.08 + this.pulseEnergy * 0.25);
      const scale = 1 + this.pulseEnergy * 0.35;
      _tempObj.scale.set(1, scale, scale);
      _tempObj.updateMatrix();
      this.finsInstanced.setMatrixAt(i, _tempObj.matrix);
    }
    this.finsInstanced.instanceMatrix.needsUpdate = true;
  }

  public update(dt: number, speedMultiplier: number): void {
    this.elapsed += dt;
    const damp = 1 - Math.exp(-5.0 * dt);

    // Smooth color shift toward active category
    this.currentColor.lerp(this.desiredColor, damp);
    _targetColor.copy(this.currentColor);

    // Decay pulse
    this.pulseEnergy = Math.max(0, this.pulseEnergy - dt * 1.15);

    this.coreUniforms.uTime.value = this.elapsed;
    this.coreUniforms.uColor.value.copy(_targetColor);
    this.coreUniforms.uPulse.value = this.pulseEnergy;

    this.beamUniforms.uTime.value = this.elapsed;
    this.beamUniforms.uColor.value.copy(_targetColor);
    this.beamUniforms.uPulse.value = this.pulseEnergy;

    this.accentMat.color.copy(_targetColor);
    this.accentMat.emissive.copy(_targetColor);
    this.accentMat.emissiveIntensity = 1.35 + this.pulseEnergy * 1.65;

    this.corePointLight.color.copy(_targetColor);
    this.corePointLight.intensity = 2.6 + this.pulseEnergy * 3.8 + Math.sin(this.elapsed * 2.5) * 0.35;

    // Counter-rotating gimbal rings
    const spin = speedMultiplier * (1 + this.pulseEnergy * 2.8);
    this.ringA.rotation.y += dt * 0.72 * spin;
    this.ringA.rotation.x += dt * 0.22 * spin;

    this.ringB.rotation.z -= dt * 0.56 * spin;
    this.ringB.rotation.y -= dt * 0.34 * spin;

    this.ringC.rotation.x += dt * 0.38 * spin;
    this.ringC.rotation.z += dt * 0.18 * spin;

    this.updateFins(this.elapsed * Math.max(0.4, speedMultiplier * 0.7));

    // Expanding shockwave ring on the deck
    if (this.shockwaveAge < 1.35) {
      this.shockwaveAge += dt;
      const t = this.shockwaveAge / 1.35;
      const easeOut = 1 - Math.pow(1 - t, 3);
      const scale = 1 + easeOut * 9.0;
      this.pulseRingMesh.scale.set(scale, 1, scale);
      this.pulseRingMat.color.copy(_targetColor);
      this.pulseRingMat.opacity = (1 - t) * 0.65;
    } else {
      this.pulseRingMat.opacity = 0;
    }
  }

  public dispose(): void {
    this.geometries.forEach((g) => g.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
