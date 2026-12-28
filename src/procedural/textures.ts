import * as THREE from 'three';

export interface ProceduralTextureSet {
  deckColor: THREE.CanvasTexture;
  deckRoughness: THREE.CanvasTexture;
  brushedMetalRoughness: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dispose(): void;
}

/**
 * Generates zero-404 procedural CanvasTextures for the Buildonaut Hangar Deck,
 * brushed titanium PBR roughness, and soft radial contact shadows.
 */
export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  // 1. Radial Hangar Deck Albedo (SRGB)
  const deckCanvas = document.createElement('canvas');
  deckCanvas.width = 1024;
  deckCanvas.height = 1024;
  const dCtx = deckCanvas.getContext('2d')!;
  const cx = 512;
  const cy = 512;

  const baseGrad = dCtx.createRadialGradient(cx, cy, 40, cx, cy, 512);
  baseGrad.addColorStop(0, '#101d30');
  baseGrad.addColorStop(0.45, '#0b1423');
  baseGrad.addColorStop(0.85, '#070d18');
  baseGrad.addColorStop(1, '#050a12');
  dCtx.fillStyle = baseGrad;
  dCtx.fillRect(0, 0, 1024, 1024);

  // Subtle concentric panel grooves
  const ringRadii = [96, 165, 240, 315, 390, 462, 500];
  ringRadii.forEach((r, i) => {
    dCtx.beginPath();
    dCtx.arc(cx, cy, r, 0, Math.PI * 2);
    dCtx.strokeStyle = i % 2 === 0 ? 'rgba(34, 211, 238, 0.24)' : 'rgba(148, 163, 184, 0.14)';
    dCtx.lineWidth = i === 2 || i === 5 ? 2.5 : 1.25;
    dCtx.stroke();
  });

  // Radial sector lines (12 bays for 12 Buildonaut modules!)
  for (let i = 0; i < 24; i++) {
    const angle = (i / 24) * Math.PI * 2;
    const inner = i % 2 === 0 ? 96 : 240;
    const outer = 500;
    dCtx.beginPath();
    dCtx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
    dCtx.lineTo(cx + Math.cos(angle) * outer, cy + Math.sin(angle) * outer);
    dCtx.strokeStyle = i % 2 === 0 ? 'rgba(56, 189, 248, 0.2)' : 'rgba(148, 163, 184, 0.08)';
    dCtx.lineWidth = i % 2 === 0 ? 1.5 : 1;
    dCtx.stroke();
  }

  // Degree tick ring
  for (let i = 0; i < 120; i++) {
    const angle = (i / 120) * Math.PI * 2;
    const major = i % 5 === 0;
    const r0 = major ? 378 : 384;
    const r1 = 390;
    dCtx.beginPath();
    dCtx.moveTo(cx + Math.cos(angle) * r0, cy + Math.sin(angle) * r0);
    dCtx.lineTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
    dCtx.strokeStyle = major ? 'rgba(34, 211, 238, 0.45)' : 'rgba(148, 163, 184, 0.2)';
    dCtx.lineWidth = major ? 2 : 1;
    dCtx.stroke();
  }

  // Micro surface grain
  dCtx.fillStyle = 'rgba(255,255,255,0.018)';
  for (let i = 0; i < 900; i++) {
    const gx = Math.random() * 1024;
    const gy = Math.random() * 1024;
    dCtx.fillRect(gx, gy, 2, 2);
  }

  const deckColor = new THREE.CanvasTexture(deckCanvas);
  deckColor.colorSpace = THREE.SRGBColorSpace;
  deckColor.anisotropy = Math.min(8, maxAnisotropy);

  // 2. Hangar Deck Roughness Map (linear)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 512;
  const rCtx = roughCanvas.getContext('2d')!;
  rCtx.fillStyle = '#5e5e5e';
  rCtx.fillRect(0, 0, 512, 512);

  for (const r of [48, 82, 120, 158, 195, 231]) {
    rCtx.beginPath();
    rCtx.arc(256, 256, r, 0, Math.PI * 2);
    rCtx.strokeStyle = '#9e9e9e';
    rCtx.lineWidth = 2;
    rCtx.stroke();
  }
  const innerPolish = rCtx.createRadialGradient(256, 256, 10, 256, 256, 220);
  innerPolish.addColorStop(0, 'rgba(35,35,35,0.45)');
  innerPolish.addColorStop(1, 'rgba(120,120,120,0.0)');
  rCtx.fillStyle = innerPolish;
  rCtx.fillRect(0, 0, 512, 512);

  const deckRoughness = new THREE.CanvasTexture(roughCanvas);
  deckRoughness.anisotropy = Math.min(8, maxAnisotropy);

  // 3. Brushed Titanium Roughness Map (linear)
  const metalCanvas = document.createElement('canvas');
  metalCanvas.width = 256;
  metalCanvas.height = 256;
  const mCtx = metalCanvas.getContext('2d')!;
  mCtx.fillStyle = '#4c4c4c';
  mCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const shade = 52 + Math.floor(Math.random() * 48);
    mCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    mCtx.fillRect(0, y, 256, 1);
  }
  const brushedMetalRoughness = new THREE.CanvasTexture(metalCanvas);
  brushedMetalRoughness.wrapS = THREE.RepeatWrapping;
  brushedMetalRoughness.wrapT = THREE.RepeatWrapping;
  brushedMetalRoughness.repeat.set(2, 2);

  // 4. Soft Radial Contact Shadow Disc
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 256;
  shadowCanvas.height = 256;
  const sCtx = shadowCanvas.getContext('2d')!;
  const sg = sCtx.createRadialGradient(128, 128, 12, 128, 128, 124);
  sg.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  sg.addColorStop(0.55, 'rgba(0, 0, 0, 0.32)');
  sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sCtx.fillStyle = sg;
  sCtx.fillRect(0, 0, 256, 256);

  const contactShadow = new THREE.CanvasTexture(shadowCanvas);

  return {
    deckColor,
    deckRoughness,
    brushedMetalRoughness,
    contactShadow,
    dispose() {
      deckColor.dispose();
      deckRoughness.dispose();
      brushedMetalRoughness.dispose();
      contactShadow.dispose();
    },
  };
}
