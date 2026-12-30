import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getCharacterDef, type CharacterId, type Realm } from '@tether/shared';

export type CharacterActivityKind =
  | 'none'
  | 'interact'
  | 'pour_salt'
  | 'ring_bell'
  | 'kneeling_trance';

export interface CharacterAnimInput {
  moveSpeed: number;      // horizontal speed in m/s
  strafeAmount: number;   // -1..1 lateral factor
  movingBackward: boolean;
  sprinting: boolean;
  crouching: boolean;
  aiming: boolean;
  reloading: boolean;
  lanternOn: boolean;
  carryingRelic: boolean;
  realm: Realm;
  pitch: number;
  sanity: number;         // 0..100
  entityDist: number;     // distance to Watcher for cold breath & locket warning
  disturbed?: boolean;    // true when physical body in Seance Circle is threatened
  talking: boolean;
  activity: CharacterActivityKind;
}

export interface JulianCharacterRig {
  root: THREE.Group;
  proceduralRoot: THREE.Group;
  pelvis: THREE.Group;
  torso: THREE.Group;
  headPivot: THREE.Group;
  jaw: THREE.Mesh;
  locketMat: THREE.MeshStandardMaterial;
  coatTailBack: THREE.Mesh;
  coatTailLeft: THREE.Mesh;
  coatTailRight: THREE.Mesh;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  leftHip: THREE.Group;
  leftKnee: THREE.Group;
  rightHip: THREE.Group;
  rightKnee: THREE.Group;
  lanternCoreMat: THREE.MeshBasicMaterial;
  lanternPointLight: THREE.PointLight;
  relicMesh: THREE.Mesh;
  revolverCylinder: THREE.Mesh;
  muzzleFlash: THREE.Mesh;
  muzzleLight: THREE.PointLight;
  breathPuffs: THREE.Sprite[];
  speakingRing: THREE.Mesh;
  tetherBeam: THREE.Mesh | null;
  walkPhase: number;
  recoilTimer: number;
  shootPoseTimer: number;
  activityTimer: number;
  activeActivity: CharacterActivityKind;
  talkingTimer: number;
  customMixer: THREE.AnimationMixer | null;
}

export interface FirstPersonHandsRig {
  root: THREE.Group;
  leftArmGroup: THREE.Group;
  rightArmGroup: THREE.Group;
  lanternCoreMat: THREE.MeshBasicMaterial;
  relicOrb: THREE.Mesh;
  revolverCylinder: THREE.Mesh;
  muzzleFlash: THREE.Mesh;
  muzzleLight: THREE.PointLight;
  bobPhase: number;
  recoilTimer: number;
  lanternDipTimer: number;
  lastLanternState: boolean;
  swayX: number;
  swayY: number;
}

let cachedFaceTex: THREE.CanvasTexture | null = null;
let cachedCoatTex: THREE.CanvasTexture | null = null;
let cachedMistTex: THREE.CanvasTexture | null = null;

function getJulianFaceTexture(): THREE.CanvasTexture {
  if (cachedFaceTex) return cachedFaceTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  // Base pale sleepless 20-year-old skin tone
  ctx.fillStyle = '#dec6b2';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle jawline & temple shading (SphereGeometry UV centers front at u=0.5 -> x=128)
  const grad = ctx.createRadialGradient(128, 126, 24, 128, 130, 118);
  grad.addColorStop(0, 'rgba(235, 206, 184, 0.35)');
  grad.addColorStop(1, 'rgba(155, 122, 102, 0.42)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Sleepless under-eye fatigue shadows
  ctx.fillStyle = 'rgba(84, 62, 72, 0.32)';
  ctx.beginPath();
  ctx.ellipse(104, 122, 13, 6, 0.08, 0, Math.PI * 2);
  ctx.ellipse(152, 122, 13, 6, -0.08, 0, Math.PI * 2);
  ctx.fill();

  // Sclera & dark hazel-brown irises
  ctx.fillStyle = '#f2eee9';
  ctx.beginPath();
  ctx.ellipse(104, 116, 10, 5.5, 0, 0, Math.PI * 2);
  ctx.ellipse(152, 116, 10, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#261b18';
  ctx.beginPath();
  ctx.arc(104, 116, 4.8, 0, Math.PI * 2);
  ctx.arc(152, 116, 4.8, 0, Math.PI * 2);
  ctx.fill();

  // Crisp eye catchlight
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(102.5, 114.5, 1.5, 0, Math.PI * 2);
  ctx.arc(150.5, 114.5, 1.5, 0, Math.PI * 2);
  ctx.fill();

  // Focused dark eyebrows
  ctx.strokeStyle = '#1b1514';
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(91, 105);
  ctx.lineTo(115, 107);
  ctx.moveTo(165, 105);
  ctx.lineTo(141, 107);
  ctx.stroke();

  // Subtle nose bridge & nostril shadow
  ctx.strokeStyle = 'rgba(120, 86, 70, 0.45)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(128, 114);
  ctx.lineTo(126, 142);
  ctx.lineTo(132, 144);
  ctx.stroke();

  // Composed young-adult mouth
  ctx.strokeStyle = '#8e5d56';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(115, 162);
  ctx.quadraticCurveTo(128, 165, 141, 162);
  ctx.stroke();

  cachedFaceTex = new THREE.CanvasTexture(c);
  return cachedFaceTex;
}

function getOvercoatTexture(): THREE.CanvasTexture {
  if (cachedCoatTex) return cachedCoatTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#161920';
  ctx.fillRect(0, 0, 128, 128);

  // Subtle wool herringbone weave & seam lines
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
  ctx.lineWidth = 1;
  for (let y = 0; y < 128; y += 6) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y + 3);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(8, 9, 12, 0.45)';
  ctx.fillRect(62, 0, 3, 128);

  cachedCoatTex = new THREE.CanvasTexture(c);
  cachedCoatTex.wrapS = THREE.RepeatWrapping;
  cachedCoatTex.wrapT = THREE.RepeatWrapping;
  return cachedCoatTex;
}

function getMistTexture(): THREE.CanvasTexture {
  if (cachedMistTex) return cachedMistTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(220, 236, 255, 0.55)');
  g.addColorStop(0.5, 'rgba(195, 220, 248, 0.22)');
  g.addColorStop(1, 'rgba(195, 220, 248, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  cachedMistTex = new THREE.CanvasTexture(c);
  return cachedMistTex;
}

function buildStormLanternMesh(withPointLight: boolean): {
  group: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  light: THREE.PointLight;
} {
  const group = new THREE.Group();
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0x9c7a3c,
    metalness: 0.78,
    roughness: 0.32,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: 0x23262c,
    metalness: 0.65,
    roughness: 0.45,
  });

  const handleRing = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 6, 14), brassMat);
  handleRing.position.y = 0.02;
  group.add(handleRing);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.06, 10), ironMat);
  cap.position.y = -0.045;
  group.add(cap);

  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffe1b5 });
  const glassCore = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.044, 0.12, 10), coreMat);
  glassCore.position.y = -0.125;
  group.add(glassCore);

  // Protective brass cage bars
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.13, 5), brassMat);
    bar.position.set(Math.cos(a) * 0.056, -0.125, Math.sin(a) * 0.056);
    group.add(bar);
  }

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.07, 0.04, 10), brassMat);
  base.position.y = -0.195;
  group.add(base);

  const light = new THREE.PointLight(0xffe1b5, withPointLight ? 1.05 : 0, 5.5);
  light.position.set(0, -0.13, -0.08);
  if (withPointLight) group.add(light);

  return { group, coreMat, light };
}

function buildSilverSaltRevolverMesh(): {
  group: THREE.Group;
  cylinder: THREE.Mesh;
  muzzleFlash: THREE.Mesh;
  muzzleLight: THREE.PointLight;
} {
  const group = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({
    color: 0x3b424d,
    metalness: 0.85,
    roughness: 0.26,
  });
  const silverMat = new THREE.MeshStandardMaterial({
    color: 0xcfd8e6,
    metalness: 0.92,
    roughness: 0.18,
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x3c2317,
    roughness: 0.72,
  });

  // Walnut pistol grip angled slightly down/back
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.11, 0.046), gripMat);
  grip.position.set(0, -0.035, 0.02);
  grip.rotation.x = -0.28;
  group.add(grip);

  // Frame & hammer
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.052, 0.13), steelMat);
  frame.position.set(0, 0.022, -0.035);
  group.add(frame);

  // Engraved silver 6-round cylinder (aligned along Z barrel axis)
  const cylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.068, 12), silverMat);
  cylinder.rotation.x = Math.PI / 2;
  cylinder.position.set(0, 0.028, -0.052);
  group.add(cylinder);

  // Long antique octagonal barrel pointing forward (-Z)
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.016, 0.18, 8), steelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.04, -0.17);
  group.add(barrel);

  const frontSight = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.014, 0.016), silverMat);
  frontSight.position.set(0, 0.055, -0.248);
  group.add(frontSight);

  // Muzzle flash starburst at barrel tip
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xfff0c4,
    transparent: true,
    opacity: 0.95,
  });
  const muzzleFlash = new THREE.Mesh(new THREE.OctahedronGeometry(0.075, 0), flashMat);
  muzzleFlash.scale.set(0.85, 0.85, 2.2);
  muzzleFlash.position.set(0, 0.04, -0.31);
  muzzleFlash.visible = false;
  group.add(muzzleFlash);

  const muzzleLight = new THREE.PointLight(0xffdf9e, 0, 7.5);
  muzzleLight.position.set(0, 0.05, -0.34);
  group.add(muzzleLight);

  return { group, cylinder, muzzleFlash, muzzleLight };
}

export function createJulianCharacterRig(options?: {
  characterId?: CharacterId;
  isKneelingBody?: boolean;
  withLanternLight?: boolean;
}): JulianCharacterRig {
  const root = new THREE.Group();
  const proceduralRoot = new THREE.Group();
  root.add(proceduralRoot);

  const coatMat = new THREE.MeshStandardMaterial({
    map: getOvercoatTexture(),
    color: 0xffffff,
    roughness: 0.84,
    metalness: 0.06,
  });
  const hoodieMat = new THREE.MeshStandardMaterial({
    color: 0x282c34,
    roughness: 0.88,
  });
  const trouserMat = new THREE.MeshStandardMaterial({
    color: 0x1a1d24,
    roughness: 0.86,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x19120f,
    roughness: 0.64,
    metalness: 0.12,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xdec6b2,
    roughness: 0.72,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x171211,
    roughness: 0.82,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0x1c1d22,
    roughness: 0.76,
  });
  const locketMat = new THREE.MeshStandardMaterial({
    color: 0xd5deea,
    emissive: 0x224477,
    emissiveIntensity: 0.35,
    metalness: 0.9,
    roughness: 0.2,
  });

  // Pelvis root at standing hip height (0.92m)
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.92;
  proceduralRoot.add(pelvis);

  const hipBlock = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.14, 0.20), trouserMat);
  hipBlock.castShadow = true;
  pelvis.add(hipBlock);

  // Articulated upper torso
  const torso = new THREE.Group();
  torso.position.y = 0.06;
  pelvis.add(torso);

  // Inner charcoal hoodie chest
  const innerChest = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.48, 0.21), hoodieMat);
  innerChest.position.y = 0.24;
  innerChest.castShadow = true;
  torso.add(innerChest);

  // Draped hoodie hood resting on upper back
  const backHood = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), hoodieMat);
  backHood.scale.set(1.15, 0.68, 0.75);
  backHood.position.set(0, 0.46, 0.11);
  torso.add(backHood);

  // Tailored dark wool overcoat back + side/front lapels (open down center-front -Z)
  const coatBack = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.50, 0.11), coatMat);
  coatBack.position.set(0, 0.25, 0.075);
  coatBack.castShadow = true;
  torso.add(coatBack);

  const lapelLeft = new THREE.Mesh(new THREE.BoxGeometry(0.125, 0.49, 0.24), coatMat);
  lapelLeft.position.set(-0.135, 0.245, -0.01);
  lapelLeft.castShadow = true;
  const lapelRight = lapelLeft.clone();
  lapelRight.position.x = 0.135;
  torso.add(lapelLeft, lapelRight);

  // Raised storm collar
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.125, 0.145, 0.09, 12, 1, true, -Math.PI * 0.75, Math.PI * 1.5),
    coatMat,
  );
  collar.rotation.y = Math.PI;
  collar.position.set(0, 0.50, 0.01);
  torso.add(collar);

  // Silver Vance Heirloom Locket & chain resting on chest (-Z front)
  const locket = new THREE.Mesh(new THREE.OctahedronGeometry(0.028, 0), locketMat);
  locket.scale.set(1, 1.25, 0.45);
  locket.position.set(0, 0.34, -0.118);
  torso.add(locket);

  // Articulated swaying lower coat tails
  const coatTailBack = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.44, 0.045), coatMat);
  coatTailBack.position.set(0, -0.19, 0.115);
  coatTailBack.castShadow = true;
  torso.add(coatTailBack);

  const coatTailLeft = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.42, 0.21), coatMat);
  coatTailLeft.position.set(-0.14, -0.18, 0.0);
  const coatTailRight = coatTailLeft.clone();
  coatTailRight.position.x = 0.14;
  torso.add(coatTailLeft, coatTailRight);

  // Neck & 20-year-old head facing -Z
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.52, 0);
  torso.add(headPivot);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.066, 0.10, 10), skinMat);
  neck.position.y = 0.04;
  headPivot.add(neck);

  const headMat = new THREE.MeshStandardMaterial({
    map: getJulianFaceTexture(),
    roughness: 0.72,
  });
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.125, 18, 16), headMat);
  headMesh.scale.set(0.92, 1.08, 0.98);
  // Rotate sphere so UV center (u=0.5, +X by default in Three.js SphereGeometry) faces -Z!
  headMesh.rotation.y = Math.PI / 2;
  headMesh.position.y = 0.175;
  headMesh.castShadow = true;
  headPivot.add(headMesh);

  // Subtle lower jaw/chin mesh for talking motion
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.048, 0.09), skinMat);
  jaw.position.set(0, 0.095, -0.042);
  headPivot.add(jaw);

  // Layered messy 20-year-old dark hair
  const hairCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.132, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat,
  );
  hairCrown.scale.set(0.96, 1.06, 1.04);
  hairCrown.position.set(0, 0.19, 0.012);
  hairCrown.rotation.x = -0.18;
  headPivot.add(hairCrown);

  const hairLocks: Array<[number, number, number, number, number, number]> = [
    [-0.045, 0.255, -0.105, 0.35, 0.12, -0.22],
    [0.018, 0.262, -0.112, 0.42, -0.08, 0.15],
    [0.068, 0.248, -0.092, 0.32, -0.25, 0.28],
    [-0.112, 0.195, -0.03, 0.1, 0.0, 0.18],
    [0.112, 0.195, -0.03, 0.1, 0.0, -0.18],
    [0.0, 0.165, 0.118, -0.25, 0.0, 0.0],
  ];
  for (const [hx, hy, hz, rx, ry, rz] of hairLocks) {
    const lock = new THREE.Mesh(new THREE.ConeGeometry(0.038, 0.115, 6), hairMat);
    lock.position.set(hx, hy, hz);
    lock.rotation.set(rx + Math.PI, ry, rz);
    headPivot.add(lock);
  }

  // Cold breath mist puffs in front of Julian's mouth
  const breathPuffs: THREE.Sprite[] = [];
  const mistTex = getMistTexture();
  for (let i = 0; i < 3; i++) {
    const sp = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: mistTex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );
    sp.scale.set(0.12, 0.12, 0.12);
    sp.position.set(0, 0.11, -0.16);
    headPivot.add(sp);
    breathPuffs.push(sp);
  }

  // Overhead speaking acoustic halo
  const speakingRing = new THREE.Mesh(
    new THREE.RingGeometry(0.14, 0.175, 20),
    new THREE.MeshBasicMaterial({
      color: 0x9fc2ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
    }),
  );
  speakingRing.rotation.x = -Math.PI / 2;
  speakingRing.position.set(0, 0.39, 0);
  speakingRing.visible = false;
  headPivot.add(speakingRing);

  // Left Arm (-X) holding Brass Storm Lantern
  const leftShoulder = new THREE.Group();
  leftShoulder.position.set(-0.225, 0.44, 0);
  torso.add(leftShoulder);

  const leftUpperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.045, 0.27, 8), coatMat);
  leftUpperArm.position.y = -0.135;
  leftUpperArm.castShadow = true;
  leftShoulder.add(leftUpperArm);

  const leftElbow = new THREE.Group();
  leftElbow.position.y = -0.26;
  leftShoulder.add(leftElbow);

  const leftForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.038, 0.24, 8), coatMat);
  leftForearm.position.y = -0.12;
  leftElbow.add(leftForearm);

  const leftGlove = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.058, 0.064), gloveMat);
  leftGlove.position.y = -0.255;
  leftElbow.add(leftGlove);

  const leftFingers = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.032, 0.052), skinMat);
  leftFingers.position.set(0, -0.285, -0.008);
  leftElbow.add(leftFingers);

  const lanternBuilt = buildStormLanternMesh(options?.withLanternLight ?? true);
  lanternBuilt.group.position.set(0, -0.29, -0.03);
  leftElbow.add(lanternBuilt.group);

  // Floating Relic crystal tethered at Julian's left hip when carrying a relic
  const relicMesh = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.11, 0),
    new THREE.MeshStandardMaterial({
      color: 0x76b0ff,
      emissive: 0x3b7fff,
      emissiveIntensity: 1.6,
    }),
  );
  relicMesh.position.set(-0.24, 0.06, -0.14);
  relicMesh.visible = false;
  torso.add(relicMesh);

  // Right Arm (+X) holding Antique Silver-Salt Revolver
  const rightShoulder = new THREE.Group();
  rightShoulder.position.set(0.225, 0.44, 0);
  torso.add(rightShoulder);

  const rightUpperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.045, 0.27, 8), coatMat);
  rightUpperArm.position.y = -0.135;
  rightUpperArm.castShadow = true;
  rightShoulder.add(rightUpperArm);

  const rightElbow = new THREE.Group();
  rightElbow.position.y = -0.26;
  rightShoulder.add(rightElbow);

  const rightForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.038, 0.24, 8), coatMat);
  rightForearm.position.y = -0.12;
  rightElbow.add(rightForearm);

  const rightGlove = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.058, 0.064), gloveMat);
  rightGlove.position.y = -0.255;
  rightElbow.add(rightGlove);

  const rightFingers = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.032, 0.052), skinMat);
  rightFingers.position.set(0, -0.285, -0.008);
  rightElbow.add(rightFingers);

  const revolverBuilt = buildSilverSaltRevolverMesh();
  // Orient revolver so when right arm raises forward (+Math.PI/2 around +X), barrel points along -Z!
  revolverBuilt.group.rotation.x = -Math.PI / 2;
  revolverBuilt.group.position.set(0, -0.28, -0.035);
  rightElbow.add(revolverBuilt.group);
  if (options?.isKneelingBody) {
    revolverBuilt.group.visible = false;
    lanternBuilt.group.visible = false;
  }

  // Articulated Legs & Boots
  const makeLeg = (xOffset: number) => {
    const hip = new THREE.Group();
    hip.position.set(xOffset, -0.03, 0);
    pelvis.add(hip);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.44, 9), trouserMat);
    thigh.position.y = -0.22;
    thigh.castShadow = true;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.44;
    hip.add(knee);

    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.046, 0.39, 9), trouserMat);
    calf.position.y = -0.195;
    calf.castShadow = true;
    knee.add(calf);

    const bootAnkle = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.09, 0.13), bootMat);
    bootAnkle.position.set(0, -0.405, 0);
    knee.add(bootAnkle);

    const bootToe = new THREE.Mesh(new THREE.BoxGeometry(0.098, 0.068, 0.19), bootMat);
    bootToe.position.set(0, -0.416, -0.048);
    bootToe.castShadow = true;
    knee.add(bootToe);

    return { hip, knee };
  };

  const leftLeg = makeLeg(-0.095);
  const rightLeg = makeLeg(0.095);

  let tetherBeam: THREE.Mesh | null = null;
  if (options?.isKneelingBody) {
    tetherBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 3.2, 8),
      new THREE.MeshBasicMaterial({ color: 0x6ea6ff, transparent: true, opacity: 0.52 }),
    );
    tetherBeam.position.y = 1.6;
    root.add(tetherBeam);
  }

  const rig: JulianCharacterRig = {
    root,
    proceduralRoot,
    pelvis,
    torso,
    headPivot,
    jaw,
    locketMat,
    coatTailBack,
    coatTailLeft,
    coatTailRight,
    leftShoulder,
    leftElbow,
    rightShoulder,
    rightElbow,
    leftHip: leftLeg.hip,
    leftKnee: leftLeg.knee,
    rightHip: rightLeg.hip,
    rightKnee: rightLeg.knee,
    lanternCoreMat: lanternBuilt.coreMat,
    lanternPointLight: lanternBuilt.light,
    relicMesh,
    revolverCylinder: revolverBuilt.cylinder,
    muzzleFlash: revolverBuilt.muzzleFlash,
    muzzleLight: revolverBuilt.muzzleLight,
    breathPuffs,
    speakingRing,
    tetherBeam,
    walkPhase: Math.random() * Math.PI * 2,
    recoilTimer: 0,
    shootPoseTimer: 0,
    activityTimer: 0,
    activeActivity: options?.isKneelingBody ? 'kneeling_trance' : 'none',
    talkingTimer: 0,
    customMixer: null,
  };

  // Optional custom .glb / .fbx character override hook
  const charDef = getCharacterDef(options?.characterId);
  if (charDef.customModelUrl) {
    loadOptionalCustomModel(rig, charDef.customModelUrl);
  }

  return rig;
}

function loadOptionalCustomModel(rig: JulianCharacterRig, modelUrl: string): void {
  const lower = modelUrl.toLowerCase();
  const onLoaded = (obj: THREE.Object3D, animations: THREE.AnimationClip[]) => {
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    rig.proceduralRoot.visible = false;
    rig.root.add(obj);
    if (animations.length > 0) {
      rig.customMixer = new THREE.AnimationMixer(obj);
      rig.customMixer.clipAction(animations[0]).play();
    }
  };

  if (lower.endsWith('.fbx')) {
    const loader = new FBXLoader();
    loader.load(
      modelUrl,
      (fbx) => onLoaded(fbx, fbx.animations ?? []),
      undefined,
      () => {},
    );
  } else {
    const loader = new GLTFLoader();
    loader.load(
      modelUrl,
      (gltf) => onLoaded(gltf.scene, gltf.animations ?? []),
      undefined,
      () => {},
    );
  }
}

export function triggerCharacterShotFX(rig: JulianCharacterRig): void {
  rig.recoilTimer = 0.16;
  rig.shootPoseTimer = 0.85;
  rig.revolverCylinder.rotation.y += Math.PI / 3;
}

export function triggerCharacterActivity(
  rig: JulianCharacterRig,
  kind: CharacterActivityKind,
  durationSec = 0.7,
): void {
  rig.activeActivity = kind;
  rig.activityTimer = durationSec;
}

export function triggerCharacterTalking(rig: JulianCharacterRig, durationSec = 2.6): void {
  rig.talkingTimer = Math.max(rig.talkingTimer, durationSec);
}

export function animateJulianRig(
  rig: JulianCharacterRig,
  input: CharacterAnimInput,
  dt: number,
  elapsedSec: number,
): void {
  if (rig.customMixer) {
    rig.customMixer.update(dt);
  }

  if (rig.recoilTimer > 0) rig.recoilTimer = Math.max(0, rig.recoilTimer - dt);
  if (rig.shootPoseTimer > 0) rig.shootPoseTimer = Math.max(0, rig.shootPoseTimer - dt);
  if (rig.activityTimer > 0) {
    rig.activityTimer = Math.max(0, rig.activityTimer - dt);
    if (rig.activityTimer <= 0 && rig.activeActivity !== 'kneeling_trance') {
      rig.activeActivity = 'none';
    }
  }
  if (rig.talkingTimer > 0) rig.talkingTimer = Math.max(0, rig.talkingTimer - dt);

  const isTalking = input.talking || rig.talkingTimer > 0;
  const act = input.activity !== 'none' ? input.activity : rig.activeActivity;

  // 1. Kneeling Astral Trance Pose (Physical body left in Seance Circle)
  if (act === 'kneeling_trance') {
    const tremble = input.disturbed ? Math.sin(elapsedSec * 42) * 0.035 : 0;
    rig.pelvis.position.y = 0.48;
    rig.pelvis.position.x = tremble;
    rig.torso.rotation.set(-0.26, 0, tremble * 0.6);
    rig.headPivot.rotation.set(-0.38 + Math.sin(elapsedSec * 1.6) * 0.04, 0, 0);
    rig.leftHip.rotation.set(1.18, 0.12, 0);
    rig.leftKnee.rotation.set(-2.15, 0, 0);
    rig.rightHip.rotation.set(1.18, -0.12, 0);
    rig.rightKnee.rotation.set(-2.15, 0, 0);
    rig.leftShoulder.rotation.set(0.45, 0, 0.14);
    rig.leftElbow.rotation.set(0.62, 0, 0.25);
    rig.rightShoulder.rotation.set(0.45, 0, -0.14);
    rig.rightElbow.rotation.set(0.62, 0, -0.25);
    rig.locketMat.emissive.setHex(input.disturbed ? 0xff2828 : 0x4b8dff);
    rig.locketMat.emissiveIntensity = input.disturbed ? 2.2 : 1.15;
    if (rig.tetherBeam) {
      (rig.tetherBeam.material as THREE.MeshBasicMaterial).color.setHex(
        input.disturbed ? 0xff3b3b : 0x6ea6ff,
      );
    }
    rig.speakingRing.visible = false;
    return;
  }

  // 2. Dynamic Lantern & Heirloom Locket State
  const lanternColor = input.realm === 'veil' ? 0x9fc2ff : 0xffe1b5;
  rig.lanternCoreMat.color.setHex(input.lanternOn ? lanternColor : 0x22201d);
  rig.lanternPointLight.color.setHex(lanternColor);
  rig.lanternPointLight.intensity = input.lanternOn ? 0.95 : 0;

  rig.relicMesh.visible = input.carryingRelic;
  if (input.carryingRelic) {
    rig.relicMesh.rotation.y += dt * 2.2;
    rig.relicMesh.position.y = 0.06 + Math.sin(elapsedSec * 4.2) * 0.025;
  }

  const nearDanger = input.entityDist < 9.5;
  rig.locketMat.emissive.setHex(
    nearDanger ? 0xcc2929 : input.realm === 'veil' || input.carryingRelic ? 0x4e8eff : 0x1e3558,
  );
  rig.locketMat.emissiveIntensity = nearDanger
    ? 1.2 + Math.sin(elapsedSec * 11) * 0.5
    : input.realm === 'veil'
      ? 0.95
      : 0.3;

  // Muzzle flash visibility
  const flashOn = rig.recoilTimer > 0.1;
  rig.muzzleFlash.visible = flashOn;
  rig.muzzleLight.intensity = flashOn ? 4.2 : 0;

  // 3. Locomotion Cycle (Idle, Walk, Strafe, Backpedal, Crouch-Walk, Sprint)
  const moving = input.moveSpeed > 0.14;
  const lowSanity = input.sanity < 32;
  const fearJitter = lowSanity ? Math.sin(elapsedSec * 29) * 0.024 : 0;

  if (moving) {
    const freq = input.sprinting ? 11.2 : input.crouching ? 5.6 : 7.6;
    const dirSign = input.movingBackward ? -1 : 1;
    rig.walkPhase += dt * freq * dirSign;
  } else {
    // Smoothly settle phase toward neutral
    rig.walkPhase += dt * 1.8;
  }

  const strideAmp = !moving
    ? 0.02
    : input.sprinting
      ? 0.78
      : input.crouching
        ? 0.42
        : 0.52;

  const s = Math.sin(rig.walkPhase);
  const c = Math.cos(rig.walkPhase);

  const basePelvisY = input.crouching ? 0.62 : 0.92;
  const bounce = moving ? Math.abs(c) * (input.sprinting ? 0.055 : 0.028) : Math.sin(elapsedSec * 2.1) * 0.008;
  rig.pelvis.position.y += (basePelvisY + bounce - rig.pelvis.position.y) * Math.min(1, dt * 16);
  rig.pelvis.rotation.y = -input.strafeAmount * 0.22;

  // Legs & knees (positive hip.rotation.x swings leg forward -Z; negative knee.rotation.x bends calf back +Z)
  const crouchHipBias = input.crouching ? 0.58 : 0;
  const crouchKneeBias = input.crouching ? -1.05 : 0;

  const leftSwing = moving ? s * strideAmp : 0;
  const rightSwing = moving ? -s * strideAmp : 0;
  rig.leftHip.rotation.x = crouchHipBias + leftSwing;
  rig.rightHip.rotation.x = crouchHipBias + rightSwing;

  rig.leftKnee.rotation.x =
    crouchKneeBias - (moving ? Math.max(0, -c) * strideAmp * 0.95 : 0);
  rig.rightKnee.rotation.x =
    crouchKneeBias - (moving ? Math.max(0, c) * strideAmp * 0.95 : 0);

  // Torso lean (negative rotation.x leans upward torso forward toward -Z)
  const targetTorsoPitch =
    act === 'pour_salt'
      ? -0.58
      : input.sprinting
        ? -0.24
        : input.crouching
          ? -0.32
          : lowSanity
            ? -0.11
            : -0.04;
  rig.torso.rotation.x += (targetTorsoPitch - rig.torso.rotation.x) * Math.min(1, dt * 12);
  rig.torso.rotation.y = input.strafeAmount * 0.16 + (moving ? s * 0.05 : 0);

  // Coat tail flare while moving/sprinting
  const coatFlare = input.sprinting ? -0.48 : moving ? -0.22 : -0.05;
  rig.coatTailBack.rotation.x = coatFlare - Math.abs(s) * (moving ? 0.12 : 0.01);
  rig.coatTailLeft.rotation.z = moving ? -0.08 - Math.abs(s) * 0.08 : -0.03;
  rig.coatTailRight.rotation.z = moving ? 0.08 + Math.abs(s) * 0.08 : 0.03;

  // Head look & talking jaw animation
  const clampedPitch = Math.max(-0.65, Math.min(0.65, input.pitch));
  const talkNod = isTalking ? Math.sin(elapsedSec * 15) * 0.045 : 0;
  rig.headPivot.rotation.x = clampedPitch * 0.65 + talkNod + fearJitter * 0.5;
  rig.headPivot.rotation.y = isTalking ? Math.sin(elapsedSec * 6.5) * 0.06 : 0;
  rig.jaw.position.y = 0.095 - (isTalking ? Math.abs(Math.sin(elapsedSec * 19)) * 0.016 : 0);

  rig.speakingRing.visible = isTalking;
  if (isTalking) {
    const pulse = 0.92 + Math.sin(elapsedSec * 10) * 0.12;
    rig.speakingRing.scale.set(pulse, pulse, 1);
  }

  // 4. Cold Breath Mist Puffs (active in The Veil or when The Watcher is close)
  const showBreath = input.realm === 'veil' || input.entityDist < 10.5;
  for (let i = 0; i < rig.breathPuffs.length; i++) {
    const puff = rig.breathPuffs[i];
    const mat = puff.material as THREE.SpriteMaterial;
    if (!showBreath) {
      mat.opacity = 0;
      continue;
    }
    const cycle = ((elapsedSec * 0.65 + i * 0.33) % 1 + 1) % 1;
    puff.position.set(
      Math.sin(elapsedSec * 2 + i) * 0.025,
      0.11 + cycle * 0.09,
      -0.15 - cycle * 0.22,
    );
    const sc = 0.07 + cycle * 0.14;
    puff.scale.set(sc, sc, sc);
    mat.opacity = Math.sin(cycle * Math.PI) * 0.42;
  }

  // 5. Left Arm (Lantern) & Right Arm (Revolver / Reload / Activities)
  if (input.reloading) {
    // Bring both hands inward to reload the silver-salt cylinder
    rig.leftShoulder.rotation.set(0.85, 0.32, 0.12);
    rig.leftElbow.rotation.set(0.72, 0, 0.22);
    rig.rightShoulder.rotation.set(0.88, -0.34, -0.1);
    rig.rightElbow.rotation.set(0.78 + Math.sin(elapsedSec * 18) * 0.12, 0, -0.25);
    rig.revolverCylinder.rotation.y += dt * 11;
    return;
  }

  // Left arm holds storm lantern steady ahead
  const lanternCarryPitch = input.sprinting ? 0.55 - s * 0.25 : 0.72 - (moving ? s * 0.12 : 0);
  rig.leftShoulder.rotation.set(lanternCarryPitch + fearJitter, 0.08, -0.08);
  rig.leftElbow.rotation.set(0.52, 0, 0);

  // Right arm: activities, aiming/shooting, or ready carry
  if (act === 'ring_bell') {
    rig.rightShoulder.rotation.set(2.25 + Math.sin(elapsedSec * 22) * 0.28, 0, -0.1);
    rig.rightElbow.rotation.set(0.35, 0, 0);
  } else if (act === 'pour_salt') {
    rig.rightShoulder.rotation.set(1.05, Math.sin(elapsedSec * 16) * 0.35, -0.12);
    rig.rightElbow.rotation.set(0.25, 0, 0);
  } else if (act === 'interact') {
    rig.rightShoulder.rotation.set(1.32, -0.12, 0);
    rig.rightElbow.rotation.set(0.22, 0, 0);
  } else if (input.aiming || rig.shootPoseTimer > 0) {
    const recoilKick = (rig.recoilTimer / 0.16) * 0.36;
    rig.rightShoulder.rotation.set(
      1.48 + clampedPitch + recoilKick + fearJitter,
      input.aiming ? -0.1 : 0,
      0,
    );
    rig.rightElbow.rotation.set(0.08 + recoilKick * 0.35, 0, 0);
  } else if (input.sprinting) {
    rig.rightShoulder.rotation.set(0.25 + s * 0.62, 0, 0.08);
    rig.rightElbow.rotation.set(0.68, 0, 0);
  } else {
    // Low-ready investigative revolver hold
    rig.rightShoulder.rotation.set(0.38 + (moving ? s * 0.22 : 0) + fearJitter, 0, 0.06);
    rig.rightElbow.rotation.set(0.55, 0, 0);
  }
}

/**
 * First-person dual-hand viewmodel attached to SceneManager.camera:
 * Left hand holds the Brass Storm Lantern; Right hand holds the Silver-Salt Revolver.
 */
export function createFirstPersonHandsRig(): FirstPersonHandsRig {
  const root = new THREE.Group();

  const coatMat = new THREE.MeshStandardMaterial({
    map: getOvercoatTexture(),
    roughness: 0.84,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: 0x1c1d22,
    roughness: 0.75,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xdec6b2,
    roughness: 0.72,
  });

  // Left forearm + lantern (-X lower-left)
  const leftArmGroup = new THREE.Group();
  leftArmGroup.position.set(-0.29, -0.27, -0.46);
  root.add(leftArmGroup);

  const leftSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.054, 0.34, 9), coatMat);
  leftSleeve.rotation.x = Math.PI / 2.3;
  leftSleeve.rotation.z = -0.18;
  leftSleeve.position.set(-0.04, -0.06, 0.16);
  leftArmGroup.add(leftSleeve);

  const leftHand = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.054, 0.075), gloveMat);
  leftArmGroup.add(leftHand);
  const leftThumb = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.024, 0.042), skinMat);
  leftThumb.position.set(0.028, 0.014, -0.032);
  leftArmGroup.add(leftThumb);

  const lantern = buildStormLanternMesh(false);
  lantern.group.position.set(0.01, -0.01, -0.045);
  leftArmGroup.add(lantern.group);

  const relicOrb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.048, 0),
    new THREE.MeshStandardMaterial({
      color: 0x76b0ff,
      emissive: 0x3b7fff,
      emissiveIntensity: 1.7,
    }),
  );
  relicOrb.position.set(0.085, 0.065, -0.03);
  relicOrb.visible = false;
  leftArmGroup.add(relicOrb);

  // Right forearm + Antique Silver-Salt Revolver (+X lower-right)
  const rightArmGroup = new THREE.Group();
  rightArmGroup.position.set(0.27, -0.25, -0.46);
  root.add(rightArmGroup);

  const rightSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.054, 0.34, 9), coatMat);
  rightSleeve.rotation.x = Math.PI / 2.2;
  rightSleeve.rotation.z = 0.16;
  rightSleeve.position.set(0.04, -0.07, 0.17);
  rightArmGroup.add(rightSleeve);

  const rightHand = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.054, 0.075), gloveMat);
  rightArmGroup.add(rightHand);
  const rightFinger = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.026, 0.045), skinMat);
  rightFinger.position.set(0, 0.008, -0.044);
  rightArmGroup.add(rightFinger);

  const revolver = buildSilverSaltRevolverMesh();
  revolver.group.position.set(0, 0.028, -0.035);
  rightArmGroup.add(revolver.group);

  return {
    root,
    leftArmGroup,
    rightArmGroup,
    lanternCoreMat: lantern.coreMat,
    relicOrb,
    revolverCylinder: revolver.cylinder,
    muzzleFlash: revolver.muzzleFlash,
    muzzleLight: revolver.muzzleLight,
    bobPhase: 0,
    recoilTimer: 0,
    lanternDipTimer: 0,
    lastLanternState: true,
    swayX: 0,
    swayY: 0,
  };
}

export function triggerFirstPersonShotFX(fp: FirstPersonHandsRig): void {
  fp.recoilTimer = 0.16;
  fp.revolverCylinder.rotation.y += Math.PI / 3;
}

export function updateFirstPersonHandsRig(
  fp: FirstPersonHandsRig,
  params: {
    visible: boolean;
    moving: boolean;
    sprinting: boolean;
    crouching: boolean;
    aiming: boolean;
    reloading: boolean;
    lanternOn: boolean;
    carryingRelic: boolean;
    realm: Realm;
    sanity: number;
    yawDelta: number;
    pitchDelta: number;
  },
  dt: number,
  elapsedSec: number,
): void {
  fp.root.visible = params.visible;
  if (!params.visible) {
    fp.muzzleLight.intensity = 0;
    fp.muzzleFlash.visible = false;
    return;
  }

  if (params.lanternOn !== fp.lastLanternState) {
    fp.lastLanternState = params.lanternOn;
    fp.lanternDipTimer = 0.18;
  }
  if (fp.lanternDipTimer > 0) fp.lanternDipTimer = Math.max(0, fp.lanternDipTimer - dt);
  if (fp.recoilTimer > 0) fp.recoilTimer = Math.max(0, fp.recoilTimer - dt);

  // Smooth mouse-look inertia sway
  fp.swayX += (-params.yawDelta * 0.55 - fp.swayX) * Math.min(1, dt * 14);
  fp.swayY += (params.pitchDelta * 0.55 - fp.swayY) * Math.min(1, dt * 14);
  const clampedSwayX = Math.max(-0.045, Math.min(0.045, fp.swayX));
  const clampedSwayY = Math.max(-0.045, Math.min(0.045, fp.swayY));

  if (params.moving) {
    fp.bobPhase += dt * (params.sprinting ? 13 : params.crouching ? 6 : 8.5);
  } else {
    fp.bobPhase += dt * 1.8;
  }
  const bobAmp = params.moving ? (params.sprinting ? 0.024 : params.aiming ? 0.005 : 0.012) : 0.003;
  const bobX = Math.cos(fp.bobPhase * 0.5) * bobAmp;
  const bobY = Math.sin(fp.bobPhase) * bobAmp;
  const jitter = params.sanity < 32 ? Math.sin(elapsedSec * 33) * 0.0035 : 0;

  // Lantern glow & relic orb
  const lanternHex = params.realm === 'veil' ? 0x9fc2ff : 0xffe1b5;
  fp.lanternCoreMat.color.setHex(params.lanternOn ? lanternHex : 0x22201d);
  fp.relicOrb.visible = params.carryingRelic;
  if (params.carryingRelic) {
    fp.relicOrb.rotation.y += dt * 2.5;
  }

  // Left arm positioning
  const dip = Math.sin((fp.lanternDipTimer / 0.18) * Math.PI) * -0.055;
  const targetLeftX = params.aiming ? -0.34 : -0.28;
  const targetLeftY = (params.sprinting ? -0.31 : -0.26) + dip;
  fp.leftArmGroup.position.x +=
    (targetLeftX + clampedSwayX + bobX - fp.leftArmGroup.position.x) * Math.min(1, dt * 16);
  fp.leftArmGroup.position.y +=
    (targetLeftY + clampedSwayY + bobY + jitter - fp.leftArmGroup.position.y) *
    Math.min(1, dt * 16);

  // Right arm (Revolver ADS, recoil, reload, sprint tuck)
  const recoilT = fp.recoilTimer / 0.16;
  const flashOn = fp.recoilTimer > 0.1;
  fp.muzzleFlash.visible = flashOn;
  fp.muzzleLight.intensity = flashOn ? 4.5 : 0;

  const targetRightX = params.reloading ? 0.14 : params.aiming ? 0.045 : 0.26;
  const targetRightY = params.reloading
    ? -0.29
    : params.aiming
      ? -0.175
      : params.sprinting
        ? -0.30
        : -0.245;
  const targetRightZ = (params.aiming ? -0.38 : -0.46) + recoilT * 0.065;

  fp.rightArmGroup.position.x +=
    (targetRightX + clampedSwayX - bobX - fp.rightArmGroup.position.x) * Math.min(1, dt * 18);
  fp.rightArmGroup.position.y +=
    (targetRightY + clampedSwayY + bobY + recoilT * 0.025 + jitter - fp.rightArmGroup.position.y) *
    Math.min(1, dt * 18);
  fp.rightArmGroup.position.z +=
    (targetRightZ - fp.rightArmGroup.position.z) * Math.min(1, dt * 22);

  if (params.reloading) {
    fp.rightArmGroup.rotation.set(0.32, 0.25, -0.68);
    fp.revolverCylinder.rotation.y += dt * 12;
  } else {
    const targetPitch = recoilT * 0.42 + (params.sprinting ? -0.25 : 0);
    fp.rightArmGroup.rotation.x += (targetPitch - fp.rightArmGroup.rotation.x) * Math.min(1, dt * 22);
    fp.rightArmGroup.rotation.y += (0 - fp.rightArmGroup.rotation.y) * Math.min(1, dt * 16);
    fp.rightArmGroup.rotation.z += (0 - fp.rightArmGroup.rotation.z) * Math.min(1, dt * 16);
  }
}
