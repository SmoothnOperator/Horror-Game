import * as THREE from 'three';

/**
 * Custom high-detail 3D character builder for Elena (19, Field Explorer),
 * crafted directly from the 4-view orthographic turnaround sheet:
 * - Warm olive-tan skin, dark center-parted hair w/ loose cheek strands & mid-high swinging ponytail
 * - Weathered olive-gray waxed leather field jacket (stand-up collar, open zip front, chest zip pockets,
 *   back yoke seam, lower waist snap tabs, rolled sleeves w/ warm-brown cuffs exposing bare forearms)
 * - Heather gray ribbed Henley shirt tucked in, 3-button placket & thin gold pendant necklace
 * - Black woven tactical belt, rectangular matte buckle, right-hip brown dual-flap pouch & front-left silver carabiner
 * - Left-wrist chunky black tactical wristwatch
 * - Dark charcoal tapered cargo pants w/ outer-thigh gusseted flap pockets & rear pointed flap pockets
 * - Distressed dark-brown 8-eyelet lace-up combat boots w/ thick lugged soles
 */

let cachedElenaFaceTex: THREE.CanvasTexture | null = null;
let cachedElenaJacketTex: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } | null = null;
let cachedElenaHenleyTex: THREE.CanvasTexture | null = null;
let cachedElenaCargoTex: { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } | null = null;
let cachedElenaBootTex: THREE.CanvasTexture | null = null;
let cachedElenaHairTex: THREE.CanvasTexture | null = null;

function makeTexCanvas(w = 512, h = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

export function getElenaFaceTexture(): THREE.CanvasTexture {
  if (cachedElenaFaceTex) return cachedElenaFaceTex;
  const [c, ctx] = makeTexCanvas(512, 512);

  // Warm fair-olive / light-tan skin tone matching Elena's turnaround sheet
  ctx.fillStyle = '#d7aa88';
  ctx.fillRect(0, 0, 512, 512);

  // Soft volumetric facial shading
  const faceGrad = ctx.createRadialGradient(256, 240, 36, 256, 260, 235);
  faceGrad.addColorStop(0, 'rgba(244, 208, 178, 0.48)');
  faceGrad.addColorStop(0.62, 'rgba(210, 158, 124, 0.12)');
  faceGrad.addColorStop(1, 'rgba(130, 88, 64, 0.48)');
  ctx.fillStyle = faceGrad;
  ctx.fillRect(0, 0, 512, 512);

  // Subtle cheekbone warmth / blush
  for (const cx of [190, 322]) {
    const blush = ctx.createRadialGradient(cx, 276, 6, cx, 276, 44);
    blush.addColorStop(0, 'rgba(202, 118, 102, 0.25)');
    blush.addColorStop(1, 'rgba(202, 118, 102, 0)');
    ctx.fillStyle = blush;
    ctx.beginPath();
    ctx.ellipse(cx, 276, 46, 30, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle hairline shadow across upper forehead
  const hairShadow = ctx.createLinearGradient(0, 70, 0, 175);
  hairShadow.addColorStop(0, 'rgba(34, 24, 20, 0.85)');
  hairShadow.addColorStop(0.55, 'rgba(34, 24, 20, 0.18)');
  hairShadow.addColorStop(1, 'rgba(34, 24, 20, 0)');
  ctx.fillStyle = hairShadow;
  ctx.fillRect(0, 70, 512, 105);

  // Softly arched natural dark-brown eyebrows
  ctx.strokeStyle = '#2d201a';
  ctx.lineWidth = 8.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(176, 212);
  ctx.quadraticCurveTo(206, 198, 232, 210);
  ctx.moveTo(336, 212);
  ctx.quadraticCurveTo(306, 198, 280, 210);
  ctx.stroke();

  // Expressive almond eyes
  for (const [ex, dir] of [[208, -1], [304, 1]] as const) {
    // Soft lid crease
    ctx.strokeStyle = 'rgba(112, 72, 54, 0.45)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(ex - 26, 224);
    ctx.quadraticCurveTo(ex, 215, ex + 26, 225);
    ctx.stroke();

    // Sclera
    ctx.fillStyle = '#f2ece6';
    ctx.beginPath();
    ctx.ellipse(ex, 234, 22, 11.5, dir * 0.04, 0, Math.PI * 2);
    ctx.fill();

    // Dark brown iris & pupil
    ctx.fillStyle = '#3b2619';
    ctx.beginPath();
    ctx.arc(ex, 234, 10.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#140c08';
    ctx.beginPath();
    ctx.arc(ex, 234, 5.2, 0, Math.PI * 2);
    ctx.fill();

    // Crisp catchlight
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 3.6, 230.5, 2.8, 0, Math.PI * 2);
    ctx.fill();

    // Upper lash line
    ctx.strokeStyle = '#1b1210';
    ctx.lineWidth = 4.6;
    ctx.beginPath();
    ctx.moveTo(ex - 24, 233);
    ctx.quadraticCurveTo(ex, 220, ex + 24, 234);
    ctx.stroke();

    // Lower lash shadow
    ctx.strokeStyle = 'rgba(62, 38, 30, 0.38)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(ex - 18, 244);
    ctx.quadraticCurveTo(ex, 249, ex + 18, 244);
    ctx.stroke();
  }

  // Refined straight nose bridge & subtle nostril shadows
  ctx.strokeStyle = 'rgba(128, 86, 62, 0.42)';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(249, 238);
  ctx.lineTo(246, 286);
  ctx.moveTo(263, 238);
  ctx.lineTo(266, 286);
  ctx.stroke();

  ctx.fillStyle = 'rgba(105, 68, 48, 0.34)';
  ctx.beginPath();
  ctx.ellipse(244, 294, 8, 4.2, 0.25, 0, Math.PI * 2);
  ctx.ellipse(268, 294, 8, 4.2, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // Philtrum highlight
  ctx.strokeStyle = 'rgba(248, 218, 194, 0.35)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(256, 300);
  ctx.lineTo(256, 314);
  ctx.stroke();

  // Calm natural muted-rose lips
  ctx.fillStyle = '#a86962';
  ctx.beginPath();
  ctx.moveTo(230, 325);
  ctx.quadraticCurveTo(248, 314, 256, 318);
  ctx.quadraticCurveTo(264, 314, 282, 325);
  ctx.quadraticCurveTo(256, 329, 230, 325);
  ctx.fill();

  ctx.fillStyle = '#b9776d';
  ctx.beginPath();
  ctx.moveTo(232, 326);
  ctx.quadraticCurveTo(256, 344, 280, 326);
  ctx.quadraticCurveTo(256, 331, 232, 326);
  ctx.fill();

  ctx.strokeStyle = 'rgba(84, 42, 38, 0.65)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(229, 325.5);
  ctx.quadraticCurveTo(256, 328.5, 283, 325.5);
  ctx.stroke();

  // Subtle lip sheen
  ctx.fillStyle = 'rgba(255, 224, 214, 0.25)';
  ctx.beginPath();
  ctx.ellipse(256, 332, 11, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle jaw & chin contour
  const chinShade = ctx.createLinearGradient(0, 355, 0, 415);
  chinShade.addColorStop(0, 'rgba(130, 86, 62, 0)');
  chinShade.addColorStop(1, 'rgba(104, 66, 46, 0.36)');
  ctx.fillStyle = chinShade;
  ctx.fillRect(0, 355, 512, 60);

  cachedElenaFaceTex = new THREE.CanvasTexture(c);
  cachedElenaFaceTex.colorSpace = THREE.SRGBColorSpace;
  return cachedElenaFaceTex;
}

export function getElenaJacketTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  if (cachedElenaJacketTex) return cachedElenaJacketTex;
  const [c, ctx] = makeTexCanvas(512, 512);
  const [bc, bctx] = makeTexCanvas(512, 512);

  // Weathered dark olive-gray waxed leather base
  ctx.fillStyle = '#47473d';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 512, 512);

  // Subtle warm distressed patina patches
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 18 + Math.random() * 54;
    const gr = ctx.createRadialGradient(x, y, 2, x, y, r);
    const warm = i % 2 === 0;
    gr.addColorStop(0, warm ? 'rgba(112, 102, 82, 0.16)' : 'rgba(42, 43, 37, 0.18)');
    gr.addColorStop(1, 'rgba(71, 71, 61, 0)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 512, 512);
  }

  // Fine pebbled leather micro-grain & subtle creases
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const light = Math.random() > 0.5;
    ctx.fillStyle = light ? 'rgba(148, 138, 118, 0.08)' : 'rgba(20, 20, 16, 0.10)';
    ctx.fillRect(x, y, 2, 2);
    bctx.fillStyle = light ? 'rgba(180,180,180,0.2)' : 'rgba(70,70,70,0.2)';
    bctx.fillRect(x, y, 2, 2);
  }

  // Horizontal & vertical jacket seam creases (subtle distressing like reference sheet)
  ctx.strokeStyle = 'rgba(28, 28, 22, 0.42)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, 138);
  ctx.lineTo(512, 138); // upper back yoke seam
  ctx.moveTo(150, 138);
  ctx.lineTo(150, 512);
  ctx.moveTo(362, 138);
  ctx.lineTo(362, 512);
  ctx.moveTo(0, 446);
  ctx.lineTo(512, 446); // lower hem band seam
  ctx.stroke();

  // Worn edge highlights beside seams
  ctx.strokeStyle = 'rgba(136, 124, 102, 0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 141);
  ctx.lineTo(512, 141);
  ctx.moveTo(153, 138);
  ctx.lineTo(153, 512);
  ctx.moveTo(359, 138);
  ctx.lineTo(359, 512);
  ctx.moveTo(0, 449);
  ctx.lineTo(512, 449);
  ctx.stroke();

  // Subtle horizontal arm/waist wrinkle lines
  for (let i = 0; i < 36; i++) {
    const wy = 40 + Math.random() * 430;
    const wx = Math.random() * 380;
    const wl = 45 + Math.random() * 90;
    ctx.strokeStyle = 'rgba(24, 24, 18, 0.16)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(wx, wy);
    ctx.quadraticCurveTo(wx + wl * 0.5, wy + (Math.random() - 0.5) * 9, wx + wl, wy);
    ctx.stroke();
    bctx.strokeStyle = 'rgba(40,40,40,0.35)';
    bctx.beginPath();
    bctx.moveTo(wx, wy);
    bctx.lineTo(wx + wl, wy);
    bctx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const bump = new THREE.CanvasTexture(bc);
  cachedElenaJacketTex = { map, bump };
  return cachedElenaJacketTex;
}

export function getElenaHenleyTexture(): THREE.CanvasTexture {
  if (cachedElenaHenleyTex) return cachedElenaHenleyTex;
  const [c, ctx] = makeTexCanvas(256, 256);
  ctx.fillStyle = '#858580';
  ctx.fillRect(0, 0, 256, 256);

  // Fine vertical heather-gray knit ribbing
  for (let x = 0; x < 256; x += 4) {
    ctx.fillStyle = x % 8 === 0 ? 'rgba(210, 210, 204, 0.12)' : 'rgba(48, 48, 45, 0.14)';
    ctx.fillRect(x, 0, 2, 256);
  }
  for (let i = 0; i < 500; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(220,220,214,0.08)' : 'rgba(40,40,38,0.08)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }

  cachedElenaHenleyTex = new THREE.CanvasTexture(c);
  cachedElenaHenleyTex.colorSpace = THREE.SRGBColorSpace;
  return cachedElenaHenleyTex;
}

export function getElenaCargoTextures(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  if (cachedElenaCargoTex) return cachedElenaCargoTex;
  const [c, ctx] = makeTexCanvas(256, 256);
  const [bc, bctx] = makeTexCanvas(256, 256);

  // Dark charcoal ripstop/twill cargo pants
  ctx.fillStyle = '#363736';
  ctx.fillRect(0, 0, 256, 256);
  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, 256, 256);

  // Fine twill crosshatch
  for (let y = 0; y < 256; y += 6) {
    ctx.fillStyle = 'rgba(20, 21, 20, 0.14)';
    ctx.fillRect(0, y, 256, 1.5);
  }
  for (let x = 0; x < 256; x += 6) {
    ctx.fillStyle = 'rgba(130, 132, 128, 0.08)';
    ctx.fillRect(x, 0, 1.5, 256);
  }

  // Subtle fabric creases
  for (let i = 0; i < 24; i++) {
    const cy = Math.random() * 256;
    ctx.strokeStyle = 'rgba(18, 19, 18, 0.24)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, cy);
    ctx.quadraticCurveTo(128, cy + (Math.random() - 0.5) * 14, 256, cy);
    ctx.stroke();
    bctx.strokeStyle = 'rgba(45,45,45,0.4)';
    bctx.beginPath();
    bctx.moveTo(0, cy);
    bctx.lineTo(256, cy);
    bctx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  const bump = new THREE.CanvasTexture(bc);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  cachedElenaCargoTex = { map, bump };
  return cachedElenaCargoTex;
}

export function getElenaBootTexture(): THREE.CanvasTexture {
  if (cachedElenaBootTex) return cachedElenaBootTex;
  const [c, ctx] = makeTexCanvas(256, 256);
  ctx.fillStyle = '#40362d';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 45; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const gr = ctx.createRadialGradient(x, y, 2, x, y, 28);
    gr.addColorStop(0, i % 2 === 0 ? 'rgba(108, 92, 74, 0.22)' : 'rgba(26, 21, 18, 0.22)');
    gr.addColorStop(1, 'rgba(64, 54, 45, 0)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 256, 256);
  }
  cachedElenaBootTex = new THREE.CanvasTexture(c);
  cachedElenaBootTex.colorSpace = THREE.SRGBColorSpace;
  return cachedElenaBootTex;
}

export function getElenaHairTexture(): THREE.CanvasTexture {
  if (cachedElenaHairTex) return cachedElenaHairTex;
  const [c, ctx] = makeTexCanvas(256, 256);
  ctx.fillStyle = '#211916';
  ctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 3) {
    const shade = Math.random() > 0.6 ? 'rgba(72, 54, 44, 0.35)' : 'rgba(16, 12, 10, 0.32)';
    ctx.fillStyle = shade;
    ctx.fillRect(x, 0, 1.5, 256);
  }
  cachedElenaHairTex = new THREE.CanvasTexture(c);
  cachedElenaHairTex.colorSpace = THREE.SRGBColorSpace;
  return cachedElenaHairTex;
}

export const ELENA_SKIN_HEX = 0xd7aa88;
export const ELENA_CUFF_HEX = 0x6b5847;
export const ELENA_WATCH_HEX = 0x1e2022;

/**
 * Adds Elena's bespoke, turnaround-accurate 3D details (ponytail, rolled sleeves, bare forearms,
 * chest zip pockets, necklace pendant, dual-flap pouch, carabiner, tactical wristwatch, cargo pockets,
 * and 8-eyelet lace-up combat boots) onto a rigged JulianCharacterRig container.
 */
export function buildElenaCustomRig(params: {
  pelvis: THREE.Group;
  torso: THREE.Group;
  headPivot: THREE.Group;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  locketMat: THREE.MeshStandardMaterial;
  lanternGroup: THREE.Group;
  revolverGroup: THREE.Group;
  isKneelingBody: boolean;
}): {
  ponytailPivot: THREE.Group;
  ponytailLower: THREE.Group;
  jaw: THREE.Mesh;
  holsteredRevolver: THREE.Group;
} {
  const jacketTex = getElenaJacketTextures();
  const cargoTex = getElenaCargoTextures();
  const hairTex = getElenaHairTexture();

  const jacketMat = new THREE.MeshStandardMaterial({
    map: jacketTex.map,
    bumpMap: jacketTex.bump,
    bumpScale: 0.018,
    roughness: 0.64,
    metalness: 0.14,
  });
  const cuffMat = new THREE.MeshStandardMaterial({
    color: ELENA_CUFF_HEX,
    roughness: 0.82,
    metalness: 0.04,
  });
  const henleyMat = new THREE.MeshStandardMaterial({
    map: getElenaHenleyTexture(),
    roughness: 0.92,
    metalness: 0.0,
  });
  const cargoMat = new THREE.MeshStandardMaterial({
    map: cargoTex.map,
    bumpMap: cargoTex.bump,
    bumpScale: 0.016,
    roughness: 0.86,
    metalness: 0.03,
  });
  const beltMat = new THREE.MeshStandardMaterial({
    color: 0x262827,
    roughness: 0.78,
    metalness: 0.1,
  });
  const pouchMat = new THREE.MeshStandardMaterial({
    color: 0x523f32,
    roughness: 0.68,
    metalness: 0.08,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x909598,
    metalness: 0.86,
    roughness: 0.28,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x353736,
    metalness: 0.72,
    roughness: 0.42,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xc2a162,
    metalness: 0.85,
    roughness: 0.26,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    map: getElenaBootTexture(),
    roughness: 0.68,
    metalness: 0.08,
  });
  const soleMat = new THREE.MeshStandardMaterial({
    color: 0x201c19,
    roughness: 0.92,
    metalness: 0.04,
  });
  const laceMat = new THREE.MeshStandardMaterial({
    color: 0x28221e,
    roughness: 0.9,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: ELENA_SKIN_HEX,
    roughness: 0.68,
    metalness: 0.0,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    map: hairTex,
    roughness: 0.66,
    metalness: 0.04,
  });
  const watchMat = new THREE.MeshStandardMaterial({
    color: ELENA_WATCH_HEX,
    roughness: 0.44,
    metalness: 0.35,
  });

  // --- PELVIS / WAIST / BELT / POUCH / CARABINER ---
  const { pelvis, torso, headPivot } = params;
  const hipBase = new THREE.Mesh(new THREE.CapsuleGeometry(0.104, 0.128, 7, 14), cargoMat);
  hipBase.rotation.z = Math.PI / 2;
  hipBase.scale.set(1.02, 1.0, 0.88);
  hipBase.position.y = 0.0;
  hipBase.castShadow = true;
  pelvis.add(hipBase);

  // Tapered waist join
  const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.138, 0.156, 0.12, 16), cargoMat);
  waist.scale.set(1.0, 1.0, 0.78);
  waist.position.y = 0.06;
  pelvis.add(waist);

  // Rear pointed flap pockets (matching back view in turnaround sheet)
  for (const side of [-1, 1]) {
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.108, 0.095, 0.022), cargoMat);
    pocket.position.set(side * 0.072, -0.025, 0.118);
    pelvis.add(pocket);
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.112, 0.036, 0.028), cargoMat);
    flap.position.set(side * 0.072, 0.018, 0.122);
    pelvis.add(flap);
    const snap = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.008, 8), darkMetalMat);
    snap.rotation.x = Math.PI / 2;
    snap.position.set(side * 0.072, 0.012, 0.136);
    pelvis.add(snap);
  }

  // Heavy black woven tactical belt + matte rectangular buckle
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.162, 0.166, 0.044, 18), beltMat);
  belt.scale.set(1.0, 1.0, 0.78);
  belt.position.y = 0.07;
  pelvis.add(belt);

  const beltBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.048, 0.022), darkMetalMat);
  beltBuckle.position.set(0, 0.07, -0.131);
  pelvis.add(beltBuckle);

  // Belt loops
  for (const angle of [-2.4, -1.6, -0.65, 0.65, 1.6, 2.4]) {
    const loop = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.056, 0.018), beltMat);
    loop.position.set(Math.sin(angle) * 0.16, 0.07, -Math.cos(angle) * 0.128);
    loop.rotation.y = -angle;
    pelvis.add(loop);
  }

  // Right-hip dark brown dual-flap leather utility pouch (+X = Elena's right side facing -Z)
  const pouchGroup = new THREE.Group();
  pouchGroup.position.set(0.178, 0.042, -0.032);
  pouchGroup.rotation.y = -0.22;
  const pouchMain = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.105, 0.138), pouchMat);
  pouchMain.castShadow = true;
  pouchGroup.add(pouchMain);
  for (const pz of [-0.036, 0.036]) {
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.052, 0.062), pouchMat);
    flap.position.set(0.004, 0.028, pz);
    pouchGroup.add(flap);
    const snap = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.008, 8), goldMat);
    snap.rotation.z = Math.PI / 2;
    snap.position.set(0.042, 0.016, pz);
    pouchGroup.add(snap);
  }
  pelvis.add(pouchGroup);

  // Wait: on FRONT view of reference sheet, pouch is on viewer's LEFT (character's RIGHT), carabiner on viewer's RIGHT (character's LEFT), watch on viewer's RIGHT (character's LEFT).
  // Since Elena faces -Z in Three.js, standing at front looking at her face (+Z→-Z): viewer's LEFT is -X, viewer's RIGHT is +X!
  // Wait: let's double-check right-handed axes! Camera sits at -Z looking toward +Z (face normal = -Z):
  //   camera forward = +Z, camera up = +Y, camera right = forward × up = (0,0,1) × (0,1,0) = (-1,0,0) = -X!
  //   So facing her front: viewer's LEFT = +X (character's RIGHT), viewer's RIGHT = -X (character's LEFT)!
  // Awesome, our coordinates above are 100% EXACT:
  //   +X (character's right) = brown pouch!
  //   -X (character's left) = silver carabiner & chunky black wristwatch!

  // Front-left silver oval carabiner clip hanging from belt
  const carabiner = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.0055, 7, 16), metalMat);
  carabiner.scale.set(0.72, 1.38, 1.0);
  carabiner.position.set(-0.088, 0.018, -0.132);
  carabiner.rotation.z = 0.08;
  pelvis.add(carabiner);

  // Subtle concealed holster reference (hidden visually unless holding revolver away, matches clean cargo silhouette)
  const holsteredRevolver = new THREE.Group();
  holsteredRevolver.visible = false;
  pelvis.add(holsteredRevolver);

  // --- TORSO: HEATHER GRAY HENLEY + NECKLACE + OLIVE-GRAY LEATHER JACKET ---
  const henleyChest = new THREE.Mesh(new THREE.CylinderGeometry(0.152, 0.128, 0.48, 16), henleyMat);
  henleyChest.scale.set(1.02, 1.0, 0.72);
  henleyChest.position.set(0, 0.24, -0.004);
  henleyChest.castShadow = true;
  torso.add(henleyChest);

  // Slightly contoured bust volume matching female athletic silhouette
  const bust = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.11, 6, 12), henleyMat);
  bust.rotation.z = Math.PI / 2;
  bust.scale.set(0.95, 1.0, 0.65);
  bust.position.set(0, 0.34, -0.082);
  torso.add(bust);

  // Exposed upper chest / collarbone V-neck skin inside open Henley
  const vNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.028, 0.115, 10), skinMat);
  vNeck.scale.set(1.1, 1.0, 0.45);
  vNeck.position.set(0, 0.44, -0.095);
  torso.add(vNeck);

  // Henley 3-button placket below neckline
  const placket = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.14, 0.012), henleyMat);
  placket.position.set(0, 0.345, -0.125);
  torso.add(placket);
  for (const by of [0.39, 0.355, 0.32]) {
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.006, 8), darkMetalMat);
    btn.rotation.x = Math.PI / 2;
    btn.position.set(0, by, -0.132);
    torso.add(btn);
  }

  // Fine gold chain necklace & circular medallion pendant on collarbone
  const chainArc = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.0028, 6, 20, Math.PI * 1.15), goldMat);
  chainArc.position.set(0, 0.45, -0.076);
  chainArc.rotation.set(0.95, 0, Math.PI * 0.925);
  torso.add(chainArc);
  const pendant = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.004, 12), params.locketMat);
  pendant.rotation.x = Math.PI / 2;
  pendant.position.set(0, 0.392, -0.118);
  torso.add(pendant);

  // Structured weathered olive-gray waxed leather jacket body (open front!)
  const jacketShell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.184, 0.168, 0.46, 20, 1, false, -Math.PI * 0.78, Math.PI * 1.56),
    jacketMat,
  );
  jacketShell.rotation.y = Math.PI;
  jacketShell.scale.set(1.02, 1.0, 0.78);
  jacketShell.position.set(0, 0.25, 0.004);
  jacketShell.castShadow = true;
  torso.add(jacketShell);

  // Front left & right jacket panels with exposed metal zippers
  for (const side of [-1, 1]) {
    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.44, 0.065), jacketMat);
    panel.position.set(side * 0.105, 0.245, -0.098);
    panel.rotation.y = side * -0.24;
    panel.castShadow = true;
    torso.add(panel);

    // Metallic open front zipper edge
    const zipTrack = new THREE.Mesh(new THREE.BoxGeometry(0.009, 0.43, 0.014), metalMat);
    zipTrack.position.set(side * 0.062, 0.242, -0.128);
    torso.add(zipTrack);

    // Chest zippered welt pocket
    const chestPocket = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.012, 0.016), darkMetalMat);
    chestPocket.position.set(side * 0.108, 0.335, -0.132);
    chestPocket.rotation.y = side * -0.22;
    chestPocket.rotation.z = side * 0.06;
    torso.add(chestPocket);

    const zipPull = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.018, 0.01), metalMat);
    zipPull.position.set(side * 0.082, 0.326, -0.138);
    torso.add(zipPull);

    // Back vertical panel waist tab + metallic snap button
    const tab = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.032, 0.018), jacketMat);
    tab.position.set(side * 0.135, 0.065, 0.118);
    torso.add(tab);
    const snap = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.009, 8), metalMat);
    snap.rotation.x = Math.PI / 2;
    snap.position.set(side * 0.145, 0.065, 0.128);
    torso.add(snap);

    // Structured shoulder cap
    const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 10), jacketMat);
    shoulderCap.scale.set(1.05, 0.92, 0.96);
    shoulderCap.position.set(side * 0.19, 0.438, 0);
    torso.add(shoulderCap);
  }

  // Lower cropped jacket hem band
  const hemBand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.172, 0.172, 0.048, 18, 1, false, -Math.PI * 0.78, Math.PI * 1.56),
    jacketMat,
  );
  hemBand.rotation.y = Math.PI;
  hemBand.scale.set(1.03, 1.0, 0.8);
  hemBand.position.set(0, 0.048, 0.005);
  torso.add(hemBand);

  // Stand-up mandarin/moto leather collar (open in front)
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.095, 0.112, 0.088, 16, 1, true, -Math.PI * 0.78, Math.PI * 1.56),
    jacketMat,
  );
  collar.rotation.y = Math.PI;
  collar.position.set(0, 0.488, 0.006);
  torso.add(collar);
  // Inner collar lining hint
  const collarTrim = new THREE.Mesh(
    new THREE.TorusGeometry(0.098, 0.009, 6, 16, Math.PI * 1.48),
    darkMetalMat,
  );
  collarTrim.rotation.set(Math.PI / 2, 0, Math.PI * 0.76);
  collarTrim.position.set(0, 0.532, 0.006);
  torso.add(collarTrim);

  // --- HEAD, FACE, PARTED BANGS & SWINGING PONYTAIL ---
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.105, 12), skinMat);
  neck.position.y = 0.036;
  headPivot.add(neck);

  const headMat = new THREE.MeshStandardMaterial({
    map: getElenaFaceTexture(),
    roughness: 0.68,
  });
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.118, 22, 20), headMat);
  headMesh.scale.set(0.88, 1.08, 0.96);
  headMesh.rotation.y = Math.PI / 2; // Orient UV face center toward -Z
  headMesh.position.y = 0.172;
  headMesh.castShadow = true;
  headPivot.add(headMesh);

  // Delicate feminine jawline / chin
  const jaw = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.024, 6, 12), skinMat);
  jaw.rotation.z = Math.PI / 2;
  jaw.position.set(0, 0.098, -0.04);
  headPivot.add(jaw);

  // 3D sculpted nose bridge & ears
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.038, 6), skinMat);
  nose.rotation.x = -Math.PI / 2.35;
  nose.position.set(0, 0.165, -0.116);
  headPivot.add(nose);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.021, 8, 8), skinMat);
    ear.scale.set(0.42, 1.15, 0.72);
    ear.position.set(side * 0.106, 0.166, -0.004);
    headPivot.add(ear);
  }

  // Hair crown shell & pulled-back sleek volume
  const hairCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.126, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat,
  );
  hairCrown.scale.set(0.95, 1.07, 1.04);
  hairCrown.position.set(0, 0.184, 0.012);
  hairCrown.rotation.x = -0.24;
  headPivot.add(hairCrown);

  const hairBackCap = new THREE.Mesh(new THREE.SphereGeometry(0.114, 16, 14), hairMat);
  hairBackCap.scale.set(0.95, 0.98, 0.86);
  hairBackCap.position.set(0, 0.172, 0.046);
  headPivot.add(hairBackCap);

  // Parted soft bangs & loose face-framing wispy cheek strands (exact signature silhouette!)
  for (const side of [-1, 1]) {
    const bang = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.088, 5, 10), hairMat);
    bang.scale.set(1.1, 1.0, 0.56);
    bang.position.set(side * 0.056, 0.242, -0.072);
    bang.rotation.set(0.42, side * -0.28, side * -0.78);
    headPivot.add(bang);

    const wisp = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.115, 5, 8), hairMat);
    wisp.scale.set(0.7, 1.0, 0.65);
    wisp.position.set(side * 0.098, 0.145, -0.045);
    wisp.rotation.set(0.1, 0, side * 0.16);
    headPivot.add(wisp);
  }

  // Articulated Mid-High Ponytail (swings dynamically with movement, sprint & jumps!)
  const ponytailPivot = new THREE.Group();
  ponytailPivot.position.set(0, 0.205, 0.128);
  headPivot.add(ponytailPivot);

  const hairTie = new THREE.Mesh(
    new THREE.TorusGeometry(0.026, 0.0085, 7, 12),
    new THREE.MeshStandardMaterial({ color: 0x161210, roughness: 0.72 }),
  );
  hairTie.rotation.x = 0.25;
  ponytailPivot.add(hairTie);

  const ponyUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.115, 6, 12), hairMat);
  ponyUpper.scale.set(0.95, 1.0, 0.85);
  ponyUpper.position.set(0, -0.06, 0.056);
  ponyUpper.rotation.x = -0.42;
  ponyUpper.castShadow = true;
  ponytailPivot.add(ponyUpper);

  const ponytailLower = new THREE.Group();
  ponytailLower.position.set(0, -0.115, 0.088);
  ponytailPivot.add(ponytailLower);

  const ponyTailCore = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.22, 10), hairMat);
  ponyTailCore.position.set(0, -0.095, 0.012);
  ponyTailCore.rotation.x = Math.PI + 0.12;
  ponyTailCore.castShadow = true;
  ponytailLower.add(ponyTailCore);

  // Subtle side hair wisps for natural feathered tail tip
  for (const side of [-1, 1]) {
    const tailStrand = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.16, 7), hairMat);
    tailStrand.position.set(side * 0.02, -0.075, 0.014);
    tailStrand.rotation.set(Math.PI + 0.16, 0, side * 0.18);
    ponytailLower.add(tailStrand);
  }

  // --- ARMS: ROLLED LEATHER SLEEVES + BROWN CUFFS + BARE FOREARMS + WATCH ---
  const buildElenaArm = (
    shoulder: THREE.Group,
    elbow: THREE.Group,
    isLeft: boolean,
  ) => {
    const upperSleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.185, 7, 12), jacketMat);
    upperSleeve.position.y = -0.132;
    upperSleeve.castShadow = true;
    shoulder.add(upperSleeve);

    // Subtle elbow-length pushed leather sleeve top
    const forearmSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.048, 0.09, 12), jacketMat);
    forearmSleeve.position.y = -0.048;
    elbow.add(forearmSleeve);

    // Rolled warm-brown jacket cuff band (signature visual detail on all 4 views!)
    const rolledCuff = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.013, 8, 14), cuffMat);
    rolledCuff.rotation.x = Math.PI / 2;
    rolledCuff.position.y = -0.092;
    elbow.add(rolledCuff);

    // Bare tanned forearm extending past rolled cuff
    const bareForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.031, 0.135, 6, 10), skinMat);
    bareForearm.position.y = -0.168;
    bareForearm.castShadow = true;
    elbow.add(bareForearm);

    // Left wrist chunky black tactical wristwatch (matches front, left, back views!)
    if (isLeft) {
      const watchBand = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.022, 12), watchMat);
      watchBand.position.y = -0.222;
      elbow.add(watchBand);
      const watchBody = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 12), watchMat);
      watchBody.rotation.z = Math.PI / 2;
      watchBody.position.set(-0.032, -0.222, -0.004);
      elbow.add(watchBody);
      const watchDial = new THREE.Mesh(
        new THREE.CircleGeometry(0.015, 12),
        new THREE.MeshBasicMaterial({ color: 0x161b20 }),
      );
      watchDial.rotation.y = -Math.PI / 2;
      watchDial.position.set(-0.039, -0.222, -0.004);
      elbow.add(watchDial);
    }

    // Bare hand & fingers
    const hand = new THREE.Mesh(new THREE.CapsuleGeometry(0.024, 0.024, 5, 8), skinMat);
    hand.scale.set(0.95, 1.0, 0.72);
    hand.position.y = -0.258;
    elbow.add(hand);

    const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.034, 0.044), skinMat);
    fingers.position.set(0, -0.285, -0.006);
    elbow.add(fingers);
  };

  buildElenaArm(params.leftShoulder, params.leftElbow, true);
  buildElenaArm(params.rightShoulder, params.rightElbow, false);

  params.lanternGroup.position.set(0, -0.29, -0.03);
  params.leftElbow.add(params.lanternGroup);

  params.revolverGroup.rotation.x = -Math.PI / 2;
  params.revolverGroup.position.set(0, -0.28, -0.035);
  params.rightElbow.add(params.revolverGroup);
  if (params.isKneelingBody) {
    params.lanternGroup.visible = false;
    params.revolverGroup.visible = false;
  }

  // --- LEGS: CHARCOAL CARGO PANTS + MID-THIGH FLAP POCKETS + LACE-UP COMBAT BOOTS ---
  const buildElenaLeg = (hip: THREE.Group, knee: THREE.Group, sideSign: number) => {
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.31, 7, 12), cargoMat);
    thigh.position.y = -0.21;
    thigh.castShadow = true;
    hip.add(thigh);

    // Outer-thigh gusseted flap cargo pocket (matching front/side/back views!)
    const pocketBody = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.145, 0.108), cargoMat);
    pocketBody.position.set(sideSign * 0.062, -0.24, 0.0);
    hip.add(pocketBody);
    const pocketFlap = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.04, 0.112), cargoMat);
    pocketFlap.position.set(sideSign * 0.064, -0.175, 0.0);
    hip.add(pocketFlap);

    // Smooth rounded knee joint cap prevents seam gaps when standing, crouching, running & jumping
    const kneeJoint = new THREE.Mesh(new THREE.SphereGeometry(0.056, 12, 10), cargoMat);
    kneeJoint.scale.set(0.96, 1.04, 1.0);
    knee.add(kneeJoint);

    // Articulated knee seam accent
    const calf = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.275, 7, 12), cargoMat);
    calf.position.y = -0.18;
    calf.castShadow = true;
    knee.add(calf);

    // Subtle tucked trouser cuff above boot top
    const pantCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.051, 0.065, 12), cargoMat);
    pantCuff.position.y = -0.295;
    knee.add(pantCuff);

    // Mid-calf distressed dark-brown lace-up combat boot
    const bootShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.051, 0.048, 0.165, 12), bootMat);
    bootShaft.position.set(0, -0.355, 0.002);
    bootShaft.castShadow = true;
    knee.add(bootShaft);

    // Rounded leather toe box
    const bootFoot = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.112, 6, 12), bootMat);
    bootFoot.rotation.x = Math.PI / 2;
    bootFoot.scale.set(1.06, 1.0, 0.72);
    bootFoot.position.set(0, -0.415, -0.046);
    bootFoot.castShadow = true;
    knee.add(bootFoot);

    // Front lacing panel & crisscrossed dark laces
    const tongue = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.145, 0.022), laceMat);
    tongue.position.set(0, -0.355, -0.046);
    knee.add(tongue);
    for (let i = 0; i < 6; i++) {
      const ly = -0.298 - i * 0.02;
      const lace = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.005, 0.006), soleMat);
      lace.position.set(0, ly, -0.058);
      lace.rotation.z = i % 2 === 0 ? 0.16 : -0.16;
      knee.add(lace);
    }

    // Thick rugged dark lugged rubber sole & defined heel block
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.094, 0.024, 0.21), soleMat);
    sole.position.set(0, -0.442, -0.036);
    knee.add(sole);

    const heel = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.022, 0.072), soleMat);
    heel.position.set(0, -0.452, 0.032);
    knee.add(heel);
  };

  buildElenaLeg(params.leftHip, params.leftKnee, -1);
  buildElenaLeg(params.rightHip, params.rightKnee, 1);

  return {
    ponytailPivot,
    ponytailLower,
    jaw,
    holsteredRevolver,
  };
}
