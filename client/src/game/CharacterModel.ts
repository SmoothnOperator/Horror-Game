import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { getCharacterDef, type CharacterId, type Realm } from '@tether/shared';
import {
  ELENA_CUFF_HEX,
  ELENA_SKIN_HEX,
  ELENA_WATCH_HEX,
  buildElenaCustomRig,
  getElenaJacketTextures,
} from './ElenaModel.js';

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
  jumping?: boolean;
  verticalVel?: number;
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
  characterId: CharacterId;
  root: THREE.Group;
  proceduralRoot: THREE.Group;
  pelvis: THREE.Group;
  torso: THREE.Group;
  headPivot: THREE.Group;
  jaw: THREE.Mesh;
  locketMat: THREE.MeshStandardMaterial;
  emfLedMat: THREE.MeshBasicMaterial;
  holsteredRevolver: THREE.Group;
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
  ponytailPivot?: THREE.Group;
  ponytailLower?: THREE.Group;
  walkPhase: number;
  recoilTimer: number;
  shootPoseTimer: number;
  activityTimer: number;
  activeActivity: CharacterActivityKind;
  talkingTimer: number;
  customMixer: THREE.AnimationMixer | null;
  customActions?: {
    idle?: THREE.AnimationAction;
    walk?: THREE.AnimationAction;
    run?: THREE.AnimationAction;
  };
  activeCustomClip?: string;
}

export interface FirstPersonHandsRig {
  root: THREE.Group;
  leftArmGroup: THREE.Group;
  rightArmGroup: THREE.Group;
  leftSleeveMat: THREE.MeshStandardMaterial;
  rightSleeveMat: THREE.MeshStandardMaterial;
  leftHandMat: THREE.MeshStandardMaterial;
  rightHandMat: THREE.MeshStandardMaterial;
  elenaDecorations: THREE.Object3D[];
  appliedCharacterId: CharacterId | null;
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
let cachedIraFaceTex: THREE.CanvasTexture | null = null;
let cachedCoatTex: THREE.CanvasTexture | null = null;
let cachedBlazerTex: THREE.CanvasTexture | null = null;
let cachedLeatherTex: THREE.CanvasTexture | null = null;
let cachedMistTex: THREE.CanvasTexture | null = null;

function getIraFaceTexture(): THREE.CanvasTexture {
  if (cachedIraFaceTex) return cachedIraFaceTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  // Warm golden-brown South Asian skin tone matching Ira's portrait
  ctx.fillStyle = '#bb845b';
  ctx.fillRect(0, 0, 256, 256);

  const grad = ctx.createRadialGradient(128, 122, 20, 128, 130, 118);
  grad.addColorStop(0, 'rgba(222, 166, 124, 0.44)');
  grad.addColorStop(0.65, 'rgba(176, 118, 82, 0.14)');
  grad.addColorStop(1, 'rgba(92, 58, 40, 0.52)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Soft warm cheek blush
  ctx.fillStyle = 'rgba(196, 108, 92, 0.22)';
  ctx.beginPath();
  ctx.ellipse(96, 136, 16, 10, 0, 0, Math.PI * 2);
  ctx.ellipse(160, 136, 16, 10, 0, 0, Math.PI * 2);
  ctx.fill();

  // Expressive almond eyes + dark-brown irises + winged upper lash line
  ctx.fillStyle = '#f2ece6';
  ctx.beginPath();
  ctx.ellipse(104, 116, 10.5, 5.6, 0, 0, Math.PI * 2);
  ctx.ellipse(152, 116, 10.5, 5.6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#20130e';
  ctx.beginPath();
  ctx.arc(104, 116, 5.2, 0, Math.PI * 2);
  ctx.arc(152, 116, 5.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(102.3, 114.2, 1.6, 0, Math.PI * 2);
  ctx.arc(150.3, 114.2, 1.6, 0, Math.PI * 2);
  ctx.fill();

  // Crisp dark upper lash liner
  ctx.strokeStyle = '#120d0e';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(92, 115);
  ctx.quadraticCurveTo(104, 109, 114, 116);
  ctx.moveTo(142, 116);
  ctx.quadraticCurveTo(152, 109, 164, 115);
  ctx.stroke();

  // Full dark softly arched eyebrows
  ctx.strokeStyle = '#171110';
  ctx.lineWidth = 4.2;
  ctx.beginPath();
  ctx.moveTo(89, 105);
  ctx.quadraticCurveTo(102, 101, 116, 106);
  ctx.moveTo(167, 105);
  ctx.quadraticCurveTo(154, 101, 140, 106);
  ctx.stroke();

  // Subtle sculpted nose contour
  ctx.strokeStyle = 'rgba(92, 56, 38, 0.45)';
  ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.moveTo(128, 115);
  ctx.lineTo(126.5, 141);
  ctx.lineTo(131.5, 142.5);
  ctx.stroke();

  // Full natural dusky-rose lips (no mustache or stubble)
  ctx.fillStyle = '#9e5856';
  ctx.beginPath();
  ctx.ellipse(128, 159, 12.5, 4.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ba706c';
  ctx.beginPath();
  ctx.ellipse(128, 161.5, 10.5, 3.2, 0, 0, Math.PI);
  ctx.fill();
  ctx.strokeStyle = '#683434';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(115, 159.5);
  ctx.quadraticCurveTo(128, 161, 141, 159.5);
  ctx.stroke();

  cachedIraFaceTex = new THREE.CanvasTexture(c);
  return cachedIraFaceTex;
}

function getCharcoalBlazerTexture(): THREE.CanvasTexture {
  if (cachedBlazerTex) return cachedBlazerTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#36383b';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(225, 225, 230, 0.05)';
  ctx.lineWidth = 1;
  for (let y = 0; y < 128; y += 4) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y + 2);
    ctx.stroke();
  }
  cachedBlazerTex = new THREE.CanvasTexture(c);
  cachedBlazerTex.wrapS = THREE.RepeatWrapping;
  cachedBlazerTex.wrapT = THREE.RepeatWrapping;
  return cachedBlazerTex;
}

function getJulianFaceTexture(): THREE.CanvasTexture {
  if (cachedFaceTex) return cachedFaceTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  // Warm medium-brown skin tone matching the investigator turnaround sheet
  ctx.fillStyle = '#b6825c';
  ctx.fillRect(0, 0, 256, 256);

  // Natural cheekbone highlight & temple/jaw contour shading (u=0.5 -> x=128)
  const grad = ctx.createRadialGradient(128, 124, 22, 128, 130, 118);
  grad.addColorStop(0, 'rgba(208, 154, 114, 0.42)');
  grad.addColorStop(0.65, 'rgba(165, 112, 76, 0.12)');
  grad.addColorStop(1, 'rgba(84, 52, 34, 0.56)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle under-eye intensity shadow
  ctx.fillStyle = 'rgba(66, 40, 28, 0.34)';
  ctx.beginPath();
  ctx.ellipse(104, 122, 13, 5.5, 0.08, 0, Math.PI * 2);
  ctx.ellipse(152, 122, 13, 5.5, -0.08, 0, Math.PI * 2);
  ctx.fill();

  // Sclera & deep dark-brown irises
  ctx.fillStyle = '#ede7e1';
  ctx.beginPath();
  ctx.ellipse(104, 116, 10, 5.2, 0, 0, Math.PI * 2);
  ctx.ellipse(152, 116, 10, 5.2, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#1b110d';
  ctx.beginPath();
  ctx.arc(104, 116, 4.9, 0, Math.PI * 2);
  ctx.arc(152, 116, 4.9, 0, Math.PI * 2);
  ctx.fill();

  // Crisp eye catchlight
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(102.5, 114.5, 1.4, 0, Math.PI * 2);
  ctx.arc(150.5, 114.5, 1.4, 0, Math.PI * 2);
  ctx.fill();

  // Sharp dark eyebrows
  ctx.strokeStyle = '#140f0d';
  ctx.lineWidth = 4.6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(90, 105);
  ctx.lineTo(116, 107);
  ctx.moveTo(166, 105);
  ctx.lineTo(140, 107);
  ctx.stroke();

  // Sculpted nose bridge & nostril shadow
  ctx.strokeStyle = 'rgba(84, 52, 34, 0.5)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(128, 114);
  ctx.lineTo(126, 141);
  ctx.lineTo(132, 143);
  ctx.stroke();

  // Neat thin dark mustache matching reference portrait
  ctx.strokeStyle = 'rgba(22, 16, 14, 0.85)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(113, 155);
  ctx.quadraticCurveTo(122, 151, 128, 153);
  ctx.quadraticCurveTo(134, 151, 143, 155);
  ctx.stroke();

  // Composed mouth & light chin stubble shadow
  ctx.strokeStyle = '#6f4138';
  ctx.lineWidth = 3.1;
  ctx.beginPath();
  ctx.moveTo(116, 163);
  ctx.quadraticCurveTo(128, 165.5, 140, 163);
  ctx.stroke();

  ctx.fillStyle = 'rgba(46, 28, 20, 0.16)';
  ctx.beginPath();
  ctx.ellipse(128, 180, 18, 9, 0, 0, Math.PI * 2);
  ctx.fill();

  cachedFaceTex = new THREE.CanvasTexture(c);
  return cachedFaceTex;
}

function getOvercoatTexture(): THREE.CanvasTexture {
  if (cachedCoatTex) return cachedCoatTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  // Weathered olive-charcoal heavy wool trenchcoat matching turnaround sheet
  ctx.fillStyle = '#2b2d2a';
  ctx.fillRect(0, 0, 128, 128);

  // Fine tweed/wool herringbone weave & subtle dust weathering near hem
  ctx.strokeStyle = 'rgba(218, 210, 194, 0.045)';
  ctx.lineWidth = 1;
  for (let y = 0; y < 128; y += 5) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(128, y + 3);
    ctx.stroke();
  }
  const dust = ctx.createLinearGradient(0, 88, 0, 128);
  dust.addColorStop(0, 'rgba(92, 74, 56, 0)');
  dust.addColorStop(1, 'rgba(92, 74, 56, 0.28)');
  ctx.fillStyle = dust;
  ctx.fillRect(0, 88, 128, 40);

  ctx.fillStyle = 'rgba(12, 13, 12, 0.42)';
  ctx.fillRect(62, 0, 3, 128);

  cachedCoatTex = new THREE.CanvasTexture(c);
  cachedCoatTex.wrapS = THREE.RepeatWrapping;
  cachedCoatTex.wrapT = THREE.RepeatWrapping;
  return cachedCoatTex;
}

function getLeatherTexture(): THREE.CanvasTexture {
  if (cachedLeatherTex) return cachedLeatherTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#5c3a23';
  ctx.fillRect(0, 0, 128, 128);

  // Worn distressed saddle-leather grain & creases
  for (let i = 0; i < 45; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(138, 94, 58, 0.14)' : 'rgba(34, 19, 10, 0.22)';
    const x = (i * 29) % 128;
    const y = (i * 43) % 128;
    ctx.fillRect(x, y, 18, 6);
  }
  cachedLeatherTex = new THREE.CanvasTexture(c);
  cachedLeatherTex.wrapS = THREE.RepeatWrapping;
  cachedLeatherTex.wrapT = THREE.RepeatWrapping;
  return cachedLeatherTex;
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
  const charDef = getCharacterDef(options?.characterId);
  const isKenji = charDef.id === 'kenji';
  const isIra = charDef.id === 'ira';
  const isSophia = charDef.id === 'sophia';
  const isSam = charDef.id === 'sam';
  const isElena = charDef.id === 'elena';
  const isAlex = charDef.id === 'julian_vance';
  const isFemale = isIra || isSophia || isElena;
  const root = new THREE.Group();
  const proceduralRoot = new THREE.Group();
  if (isFemale) {
    // Proportionate 1.68m female investigator stature
    proceduralRoot.scale.set(0.92, 0.96, 0.93);
  }
  root.add(proceduralRoot);

  const coatMat = isIra
    ? new THREE.MeshStandardMaterial({
        map: getCharcoalBlazerTexture(),
        color: 0xffffff,
        roughness: 0.82,
        metalness: 0.04,
      })
    : isSophia
      ? new THREE.MeshStandardMaterial({
          color: 0x18191c,
          roughness: 0.42,
          metalness: 0.18,
        })
      : isElena
        ? new THREE.MeshStandardMaterial({
            color: 0x3b4038,
            roughness: 0.62,
            metalness: 0.1,
          })
        : isSam
          ? new THREE.MeshStandardMaterial({
              map: getOvercoatTexture(),
              color: 0xc2c8bd,
              roughness: 0.88,
              metalness: 0.04,
            })
          : isKenji
            ? new THREE.MeshStandardMaterial({
                color: 0x1d1e20,
                roughness: 0.92,
                metalness: 0.02,
              })
            : isAlex
              ? new THREE.MeshStandardMaterial({
                  color: 0x4a4f3f,
                  roughness: 0.86,
                  metalness: 0.04,
                })
              : new THREE.MeshStandardMaterial({
                  map: getOvercoatTexture(),
                  color: 0xffffff,
                  roughness: 0.88,
                  metalness: 0.04,
                });
  const hoodieMat = new THREE.MeshStandardMaterial({
    color: isElena ? 0x626668 : isSam ? 0x45423a : isAlex ? 0x323437 : isIra || isSophia ? 0x181a1c : isKenji ? 0x1c1d20 : 0x222423,
    roughness: 0.92,
  });
  const trouserMat = new THREE.MeshStandardMaterial({
    color: isSophia ? 0x191a1d : isAlex ? 0x1e2532 : isElena ? 0x2a2c2e : isSam ? 0x272a28 : isIra ? 0x242423 : isKenji ? 0x262729 : 0x202221,
    roughness: isSophia ? 0.44 : 0.9,
    metalness: isSophia ? 0.14 : 0,
  });
  const leatherMat = new THREE.MeshStandardMaterial({
    map: isKenji || isSophia ? undefined : getLeatherTexture(),
    color: isKenji || isSophia ? 0x18191b : isElena ? 0x3c342b : 0xffffff,
    roughness: isSophia ? 0.52 : isKenji ? 0.82 : 0.66,
    metalness: isSophia ? 0.16 : 0.08,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: isKenji || isSophia ? 0x3a3d42 : 0xb28a44,
    metalness: 0.82,
    roughness: 0.3,
  });
  const pouchMat = new THREE.MeshStandardMaterial({
    color: 0xd8cdb8,
    roughness: 0.92,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: isIra || isKenji || isSophia ? 0x141517 : isAlex ? 0x3a2c22 : isElena ? 0x352c25 : 0x2b231d,
    roughness: isSophia ? 0.52 : isIra || isKenji ? 0.76 : 0.68,
    metalness: isSophia ? 0.14 : 0.1,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: isSam ? 0xdeb99b : isElena ? 0xd2a482 : isSophia ? 0xbe8963 : isIra ? 0xbb845b : isKenji ? 0xddb696 : 0xb6825c,
    roughness: 0.72,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: isSam ? 0x3a2a20 : isIra || isSophia || isElena ? 0x171211 : 0x120f0e,
    roughness: 0.74,
  });
  const gloveMat = new THREE.MeshStandardMaterial({
    color: isElena ? 0xd2a482 : isSophia ? 0xbe8963 : isIra ? 0xbb845b : 0x22201e,
    roughness: 0.74,
  });
  const locketMat = new THREE.MeshStandardMaterial({
    color: 0xd5deea,
    emissive: 0x224477,
    emissiveIntensity: 0.35,
    metalness: 0.9,
    roughness: 0.2,
  });
  const emfLedMat = new THREE.MeshBasicMaterial({ color: 0x68b074 });

  // Dedicated bespoke high-detail rig for Elena (built strictly from her 4-view turnaround sheet)
  if (isElena) {
    const elenaPelvis = new THREE.Group();
    elenaPelvis.position.y = 0.92;
    proceduralRoot.add(elenaPelvis);

    const elenaTorso = new THREE.Group();
    elenaTorso.position.y = 0.06;
    elenaPelvis.add(elenaTorso);

    const elenaHeadPivot = new THREE.Group();
    elenaHeadPivot.position.set(0, 0.52, 0);
    elenaTorso.add(elenaHeadPivot);

    const elenaLeftShoulder = new THREE.Group();
    elenaLeftShoulder.position.set(-0.205, 0.435, 0);
    elenaTorso.add(elenaLeftShoulder);
    const elenaLeftElbow = new THREE.Group();
    elenaLeftElbow.position.y = -0.255;
    elenaLeftShoulder.add(elenaLeftElbow);

    const elenaRightShoulder = new THREE.Group();
    elenaRightShoulder.position.set(0.205, 0.435, 0);
    elenaTorso.add(elenaRightShoulder);
    const elenaRightElbow = new THREE.Group();
    elenaRightElbow.position.y = -0.255;
    elenaRightShoulder.add(elenaRightElbow);

    const elenaLeftHip = new THREE.Group();
    elenaLeftHip.position.set(-0.092, -0.03, 0);
    elenaPelvis.add(elenaLeftHip);
    const elenaLeftKnee = new THREE.Group();
    elenaLeftKnee.position.y = -0.43;
    elenaLeftHip.add(elenaLeftKnee);

    const elenaRightHip = new THREE.Group();
    elenaRightHip.position.set(0.092, -0.03, 0);
    elenaPelvis.add(elenaRightHip);
    const elenaRightKnee = new THREE.Group();
    elenaRightKnee.position.y = -0.43;
    elenaRightHip.add(elenaRightKnee);

    const elenaLantern = buildStormLanternMesh(options?.withLanternLight ?? true);
    const elenaRevolver = buildSilverSaltRevolverMesh();
    const elenaBuilt = buildElenaCustomRig({
      pelvis: elenaPelvis,
      torso: elenaTorso,
      headPivot: elenaHeadPivot,
      leftShoulder: elenaLeftShoulder,
      leftElbow: elenaLeftElbow,
      rightShoulder: elenaRightShoulder,
      rightElbow: elenaRightElbow,
      leftHip: elenaLeftHip,
      leftKnee: elenaLeftKnee,
      rightHip: elenaRightHip,
      rightKnee: elenaRightKnee,
      locketMat,
      lanternGroup: elenaLantern.group,
      revolverGroup: elenaRevolver.group,
      isKneelingBody: Boolean(options?.isKneelingBody),
    });

    const elenaRelic = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.11, 0),
      new THREE.MeshStandardMaterial({
        color: 0x76b0ff,
        emissive: 0x3b7fff,
        emissiveIntensity: 1.6,
      }),
    );
    elenaRelic.position.set(-0.22, 0.06, -0.14);
    elenaRelic.visible = false;
    elenaTorso.add(elenaRelic);

    const elenaBreathPuffs: THREE.Sprite[] = [];
    const elenaMistTex = getMistTexture();
    for (let i = 0; i < 3; i++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: elenaMistTex,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        }),
      );
      sp.scale.set(0.11, 0.11, 0.11);
      sp.position.set(0, 0.11, -0.16);
      elenaHeadPivot.add(sp);
      elenaBreathPuffs.push(sp);
    }

    const elenaSpeakingRing = new THREE.Mesh(
      new THREE.RingGeometry(0.14, 0.175, 20),
      new THREE.MeshBasicMaterial({
        color: 0x9fc2ff,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
      }),
    );
    elenaSpeakingRing.rotation.x = -Math.PI / 2;
    elenaSpeakingRing.position.set(0, 0.39, 0);
    elenaSpeakingRing.visible = false;
    elenaHeadPivot.add(elenaSpeakingRing);

    const dummyTail = new THREE.Mesh(new THREE.BoxGeometry(0.001, 0.001, 0.001));
    dummyTail.visible = false;
    elenaTorso.add(dummyTail);

    let elenaTetherBeam: THREE.Mesh | null = null;
    if (options?.isKneelingBody) {
      elenaTetherBeam = new THREE.Mesh(
        new THREE.CylinderGeometry(0.025, 0.025, 3.2, 8),
        new THREE.MeshBasicMaterial({ color: 0x6ea6ff, transparent: true, opacity: 0.52 }),
      );
      elenaTetherBeam.position.y = 1.6;
      root.add(elenaTetherBeam);
    }

    return {
      characterId: charDef.id,
      root,
      proceduralRoot,
      pelvis: elenaPelvis,
      torso: elenaTorso,
      headPivot: elenaHeadPivot,
      jaw: elenaBuilt.jaw,
      locketMat,
      emfLedMat,
      holsteredRevolver: elenaBuilt.holsteredRevolver,
      coatTailBack: dummyTail,
      coatTailLeft: dummyTail,
      coatTailRight: dummyTail,
      leftShoulder: elenaLeftShoulder,
      leftElbow: elenaLeftElbow,
      rightShoulder: elenaRightShoulder,
      rightElbow: elenaRightElbow,
      leftHip: elenaLeftHip,
      leftKnee: elenaLeftKnee,
      rightHip: elenaRightHip,
      rightKnee: elenaRightKnee,
      lanternCoreMat: elenaLantern.coreMat,
      lanternPointLight: elenaLantern.light,
      relicMesh: elenaRelic,
      revolverCylinder: elenaRevolver.cylinder,
      muzzleFlash: elenaRevolver.muzzleFlash,
      muzzleLight: elenaRevolver.muzzleLight,
      breathPuffs: elenaBreathPuffs,
      speakingRing: elenaSpeakingRing,
      tetherBeam: elenaTetherBeam,
      ponytailPivot: elenaBuilt.ponytailPivot,
      ponytailLower: elenaBuilt.ponytailLower,
      walkPhase: Math.random() * Math.PI * 2,
      recoilTimer: 0,
      shootPoseTimer: 0,
      activityTimer: 0,
      activeActivity: options?.isKneelingBody ? 'kneeling_trance' : 'none',
      talkingTimer: 0,
      customMixer: null,
    };
  }

  // Pelvis root at standing hip height (0.92m) — smooth organic human contour
  const pelvis = new THREE.Group();
  pelvis.position.y = 0.92;
  proceduralRoot.add(pelvis);

  const hipBlock = new THREE.Mesh(new THREE.CapsuleGeometry(0.105, 0.13, 6, 12), trouserMat);
  hipBlock.rotation.z = Math.PI / 2;
  hipBlock.scale.set(1.0, 1.0, 0.88);
  hipBlock.castShadow = true;
  pelvis.add(hipBlock);

  // Articulated upper torso
  const torso = new THREE.Group();
  torso.position.y = 0.06;
  pelvis.add(torso);

  // Contoured V-taper inner charcoal hoodie chest
  const innerChest = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.145, 0.48, 14), hoodieMat);
  innerChest.scale.set(1.0, 1.0, 0.68);
  innerChest.position.y = 0.24;
  innerChest.castShadow = true;
  torso.add(innerChest);

  // Draped hoodie hood resting on upper back (hidden on Ira's tailored blazer + turtleneck)
  const backHood = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), hoodieMat);
  backHood.scale.set(1.18, 0.68, 0.78);
  backHood.position.set(0, 0.46, 0.11);
  backHood.visible = !isFemale && !isSam && !isAlex;
  torso.add(backHood);

  // Tailored dark wool overcoat shell (curved cylindrical wrap open down center-front -Z)
  const coatShell = new THREE.Mesh(
    new THREE.CylinderGeometry(0.205, 0.185, 0.50, 16, 1, false, -Math.PI * 0.76, Math.PI * 1.52),
    coatMat,
  );
  coatShell.rotation.y = Math.PI;
  coatShell.scale.set(1.0, 1.0, 0.74);
  coatShell.position.set(0, 0.245, 0.005);
  coatShell.castShadow = true;
  torso.add(coatShell);

  const lapelLeft = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.42, 5, 8), coatMat);
  lapelLeft.position.set(-0.088, 0.245, -0.115);
  lapelLeft.rotation.z = -0.06;
  const lapelRight = lapelLeft.clone();
  lapelRight.position.x = 0.088;
  lapelRight.rotation.z = 0.06;
  lapelLeft.visible = !isKenji && !isSophia;
  lapelRight.visible = !isKenji && !isSophia;
  torso.add(lapelLeft, lapelRight);

  // Rounded anatomical coat shoulders
  const leftCoatShoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.064, 10, 10), coatMat);
  leftCoatShoulderCap.position.set(-0.215, 0.445, 0);
  const rightCoatShoulderCap = leftCoatShoulderCap.clone();
  rightCoatShoulderCap.position.x = 0.215;
  torso.add(leftCoatShoulderCap, rightCoatShoulderCap);

  // Raised storm collar
  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.125, 0.145, 0.09, 12, 1, true, -Math.PI * 0.75, Math.PI * 1.5),
    coatMat,
  );
  collar.rotation.y = Math.PI;
  collar.position.set(0, 0.50, 0.01);
  collar.visible = !isKenji && !isSophia;
  torso.add(collar);

  // Circular silver medallion pendant (or Ira's Investigator ID Lanyard Badge) on chest (-Z front)
  const locket = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.008, 14), locketMat);
  locket.rotation.x = Math.PI / 2;
  locket.position.set(0, 0.34, -0.122);
  locket.visible = !isKenji && !isIra && !isSophia;
  torso.add(locket);

  if (isIra) {
    // High-neck black ribbed turtleneck collar + hanging dark leather Investigator ID Badge
    const idBadge = new THREE.Mesh(
      new THREE.BoxGeometry(0.044, 0.068, 0.008),
      new THREE.MeshStandardMaterial({ color: 0x3b2a20, roughness: 0.65, metalness: 0.12 }),
    );
    idBadge.position.set(0, 0.25, -0.126);
    torso.add(idBadge);
  }

  for (const side of [-1, 1]) {
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.14, 5), hoodieMat);
    cord.position.set(side * 0.032, 0.41, -0.118);
    cord.rotation.z = side * 0.24;
    torso.add(cord);

    const drawstring = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.13, 5), hoodieMat);
    drawstring.position.set(side * 0.048, 0.36, -0.114);
    torso.add(drawstring);
  }

  // Diagonal worn brown leather crossbody satchel strap (Right Shoulder +X -> Left Hip -X)
  const strapFront = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.56, 0.014), leatherMat);
  strapFront.position.set(0.01, 0.24, -0.128);
  strapFront.rotation.z = -0.62;
  torso.add(strapFront);

  const strapBack = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.56, 0.014), leatherMat);
  strapBack.position.set(-0.01, 0.24, 0.128);
  strapBack.rotation.z = 0.62;
  torso.add(strapBack);

  const strapBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.032, 0.018), brassMat);
  strapBuckle.position.set(0.04, 0.28, -0.132);
  strapBuckle.rotation.z = -0.62;
  torso.add(strapBuckle);

  // Clip-on EMF Detector / Radio on Left Chest (-X, matching turnaround sheet)
  const emfGroup = new THREE.Group();
  emfGroup.position.set(-0.115, 0.36, -0.132);
  emfGroup.rotation.z = 0.14;
  const emfBody = new THREE.Mesh(
    new THREE.BoxGeometry(0.068, 0.105, 0.034),
    new THREE.MeshStandardMaterial({ color: 0x343532, roughness: 0.72, metalness: 0.25 }),
  );
  emfGroup.add(emfBody);
  const emfMeter = new THREE.Mesh(
    new THREE.PlaneGeometry(0.046, 0.028),
    new THREE.MeshBasicMaterial({ color: 0xd8d0be }),
  );
  emfMeter.position.set(0, 0.024, -0.018);
  emfMeter.rotation.y = Math.PI;
  emfGroup.add(emfMeter);
  const emfLed = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.008, 0.006), emfLedMat);
  emfLed.position.set(0, -0.004, -0.018);
  emfGroup.add(emfLed);
  const emfDial = new THREE.Mesh(
    new THREE.CylinderGeometry(0.011, 0.011, 0.01, 10),
    new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.5 }),
  );
  emfDial.rotation.x = Math.PI / 2;
  emfDial.position.set(0, -0.028, -0.018);
  emfGroup.add(emfDial);
  const emfAntenna = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0025, 0.003, 0.11, 6),
    new THREE.MeshStandardMaterial({ color: 0x8e939a, metalness: 0.85, roughness: 0.3 }),
  );
  emfAntenna.position.set(-0.02, 0.10, 0);
  emfGroup.add(emfAntenna);
  emfGroup.visible = !isKenji && !isIra && !isSophia && !isElena;
  torso.add(emfGroup);

  if (isElena) {
    // Utility belt pouch on right hip matching turnaround sheet
    const elenaPouch = new THREE.Mesh(
      new THREE.BoxGeometry(0.085, 0.09, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x4b3b2c, roughness: 0.74 }),
    );
    elenaPouch.position.set(0.18, 0.01, -0.02);
    pelvis.add(elenaPouch);
  }

  if (isSophia) {
    // Sleek black crossbody sling pack across chest (-Z front) matching turnaround sheet
    const slingPack = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.048, 0.11, 6, 10),
      new THREE.MeshStandardMaterial({ color: 0x16171a, roughness: 0.48, metalness: 0.18 }),
    );
    slingPack.position.set(-0.072, 0.17, -0.132);
    slingPack.rotation.z = 0.88;
    slingPack.scale.set(1.0, 1.0, 0.7);
    torso.add(slingPack);

    // Clipped ID badge on left hip & field radio on right hip
    const hipBadge = new THREE.Mesh(
      new THREE.BoxGeometry(0.042, 0.068, 0.008),
      new THREE.MeshStandardMaterial({ color: 0xd9e0e8, roughness: 0.5 }),
    );
    hipBadge.position.set(-0.19, -0.05, -0.06);
    hipBadge.rotation.y = 0.25;
    pelvis.add(hipBadge);

    const hipRadio = new THREE.Mesh(
      new THREE.BoxGeometry(0.044, 0.11, 0.032),
      new THREE.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.6, metalness: 0.3 }),
    );
    hipRadio.position.set(0.185, 0.03, 0.04);
    pelvis.add(hipRadio);
  }

  if (isKenji) {
    // Kangaroo front hoodie pocket
    const kangarooPocket = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.12, 0.032),
      new THREE.MeshStandardMaterial({ color: 0x17181b, roughness: 0.94 }),
    );
    kangarooPocket.position.set(0, 0.11, -0.124);
    torso.add(kangarooPocket);

    // Tactical pump shotgun slung diagonally across the back (+Z rear) matching turnaround sheet
    const shotgunGroup = new THREE.Group();
    const gunMat = new THREE.MeshStandardMaterial({
      color: 0x191a1d,
      roughness: 0.45,
      metalness: 0.65,
    });
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.52, 8), gunMat);
    barrel.position.set(0, 0.06, 0);
    shotgunGroup.add(barrel);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.40, 8), gunMat);
    tube.position.set(0, 0.02, 0.025);
    shotgunGroup.add(tube);
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.16, 0.056), gunMat);
    receiver.position.set(0, -0.18, 0.015);
    shotgunGroup.add(receiver);
    const pumpForend = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.023, 0.16, 8), gunMat);
    pumpForend.position.set(0, 0.09, 0.026);
    shotgunGroup.add(pumpForend);
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.24, 0.088), gunMat);
    stock.position.set(0, -0.34, 0.022);
    stock.rotation.x = 0.2;
    shotgunGroup.add(stock);

    shotgunGroup.position.set(0.02, 0.27, 0.165);
    shotgunGroup.rotation.z = -2.55; // stock peeking up over left shoulder (-X/+Y)
    torso.add(shotgunGroup);
  }

  // Waist Brown Leather Utility Belt, Brass Buckle & Silver-Salt Cartridge Loops
  const waistBelt = new THREE.Mesh(new THREE.CylinderGeometry(0.168, 0.172, 0.048, 16), leatherMat);
  waistBelt.scale.set(1.0, 1.0, 0.78);
  waistBelt.position.set(0, 0.02, 0);
  pelvis.add(waistBelt);

  const beltBuckle = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.052, 0.02), brassMat);
  beltBuckle.position.set(0.01, 0.02, -0.135);
  pelvis.add(beltBuckle);

  for (let i = 0; i < 6; i++) {
    const round = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.036, 6), locketMat);
    round.position.set(0.055 + i * 0.017, 0.02, -0.128 + i * 0.006);
    pelvis.add(round);
  }

  // Left-Hip Aged Leather Messenger Satchel + Tied Off-White Cloth Salt Pouch
  const satchelGroup = new THREE.Group();
  satchelGroup.position.set(-0.21, -0.04, 0.05);
  satchelGroup.rotation.y = 0.28;
  const satchelBody = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.22, 0.21), leatherMat);
  satchelBody.castShadow = true;
  satchelGroup.add(satchelBody);
  const satchelFlap = new THREE.Mesh(new THREE.BoxGeometry(0.102, 0.12, 0.215), leatherMat);
  satchelFlap.position.set(-0.004, 0.052, 0);
  satchelGroup.add(satchelFlap);
  for (const bz of [-0.055, 0.055]) {
    const sb = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.024, 0.022), brassMat);
    sb.position.set(-0.052, -0.012, bz);
    satchelGroup.add(sb);
  }
  // Tied off-white salt pouch strapped to front of satchel
  const saltPouch = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.085, 6, 10), pouchMat);
  saltPouch.position.set(-0.012, -0.01, -0.125);
  saltPouch.rotation.x = 0.12;
  satchelGroup.add(saltPouch);
  const pouchTie = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.005, 5, 10), leatherMat);
  pouchTie.rotation.x = Math.PI / 2;
  pouchTie.position.set(-0.012, 0.032, -0.122);
  satchelGroup.add(pouchTie);
  satchelGroup.visible = !isKenji && !isSophia && !isElena;
  pelvis.add(satchelGroup);

  // Decorative Hip Lantern Clip (small brass hook at front-left belt)
  const hipLanternHook = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.005, 6, 10), brassMat);
  hipLanternHook.position.set(-0.08, -0.02, -0.132);
  pelvis.add(hipLanternHook);

  // Right-Thigh Brown Leather Revolver Drop-Holster & Leg Strap
  const holsterGroup = new THREE.Group();
  holsterGroup.position.set(0.185, -0.14, -0.02);
  const holsterPouch = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.026, 0.21, 8), leatherMat);
  holsterPouch.scale.set(0.72, 1.0, 1.15);
  holsterGroup.add(holsterPouch);
  const holsterThighStrap = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.011, 5, 14), leatherMat);
  holsterThighStrap.rotation.x = Math.PI / 2;
  holsterThighStrap.position.set(-0.085, -0.05, 0.01);
  holsterGroup.add(holsterThighStrap);
  const holsteredRevolver = new THREE.Group();
  const hGrip = new THREE.Mesh(
    new THREE.BoxGeometry(0.032, 0.085, 0.044),
    new THREE.MeshStandardMaterial({ color: 0x3c2317, roughness: 0.72 }),
  );
  hGrip.position.set(0, 0.115, 0.022);
  hGrip.rotation.x = -0.35;
  holsteredRevolver.add(hGrip);
  holsterGroup.add(holsteredRevolver);
  pelvis.add(holsterGroup);

  // Articulated swaying lower weathered trenchcoat tails (hidden for Kenji hoodie & Ira hip-length blazer)
  const coatTailBack = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.56, 0.045), coatMat);
  coatTailBack.position.set(0, -0.25, 0.118);
  coatTailBack.castShadow = true;
  coatTailBack.visible = !isKenji && !isFemale && !isAlex;
  torso.add(coatTailBack);

  const coatTailLeft = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.52, 0.22), coatMat);
  coatTailLeft.position.set(-0.145, -0.23, 0.0);
  coatTailLeft.visible = !isKenji && !isFemale && !isAlex;
  const coatTailRight = coatTailLeft.clone();
  coatTailRight.position.x = 0.145;
  coatTailRight.visible = !isKenji && !isFemale && !isAlex;
  torso.add(coatTailLeft, coatTailRight);

  // Neck & 20-year-old head facing -Z
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.52, 0);
  torso.add(headPivot);

  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.064, 0.105, 10),
    isIra ? hoodieMat : skinMat,
  );
  neck.position.y = 0.04;
  headPivot.add(neck);

  const headMat = new THREE.MeshStandardMaterial({
    map: isFemale ? getIraFaceTexture() : getJulianFaceTexture(),
    roughness: 0.72,
  });
  const headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.125, 18, 16), headMat);
  headMesh.scale.set(isFemale ? 0.89 : 0.92, 1.06, 0.96);
  // Rotate sphere so UV center (u=0.5, +X by default in Three.js SphereGeometry) faces -Z!
  headMesh.rotation.y = Math.PI / 2;
  headMesh.position.y = 0.175;
  headMesh.castShadow = true;
  headPivot.add(headMesh);

  // Rounded lower jaw/chin, 3D nose bridge & ears for natural human silhouette
  const jaw = new THREE.Mesh(new THREE.CapsuleGeometry(isFemale ? 0.038 : 0.044, 0.028, 6, 10), skinMat);
  jaw.rotation.z = Math.PI / 2;
  jaw.position.set(0, 0.098, -0.042);
  headPivot.add(jaw);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(isFemale ? 0.014 : 0.016, 0.04, 6), skinMat);
  nose.rotation.x = -Math.PI / 2.3;
  nose.position.set(0, 0.168, -0.123);
  headPivot.add(nose);

  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 8), skinMat);
    ear.scale.set(0.45, 1.15, 0.72);
    ear.position.set(side * 0.114, 0.17, -0.005);
    headPivot.add(ear);
  }

  // Hair: Center-parted collar-length dark wavy hair for Ira, or short swept-back hair for Julian/Kenji
  const hairCrown = new THREE.Mesh(
    new THREE.SphereGeometry(0.132, 16, 14, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat,
  );
  hairCrown.scale.set(0.96, 1.05, 1.04);
  hairCrown.position.set(0, 0.192, 0.012);
  hairCrown.rotation.x = -0.22;
  headPivot.add(hairCrown);

  if (isSam) {
    // Dark-rimmed glasses matching turnaround sheet
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x151517, roughness: 0.4, metalness: 0.35 });
    for (const side of [-1, 1]) {
      const lensFrame = new THREE.Mesh(new THREE.TorusGeometry(0.026, 0.004, 6, 14), frameMat);
      lensFrame.position.set(side * 0.042, 0.188, -0.118);
      headPivot.add(lensFrame);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.006), frameMat);
    bridge.position.set(0, 0.19, -0.119);
    headPivot.add(bridge);

    // Shoulder-length swept brown hair
    const samBackHair = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.132, 0.22, 12, 1, false, -Math.PI * 0.68, Math.PI * 1.36), hairMat);
    samBackHair.position.set(0, 0.12, 0.026);
    headPivot.add(samBackHair);
    for (const side of [-1, 1]) {
      const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.14, 5, 8), hairMat);
      lock.position.set(side * 0.106, 0.12, -0.022);
      lock.rotation.z = side * -0.1;
      headPivot.add(lock);
    }
  } else if (isSophia || isElena) {
    // Sleek pulled-back hair + ponytail with band matching turnaround sheet
    const hairBackCap = new THREE.Mesh(new THREE.SphereGeometry(0.118, 12, 10), hairMat);
    hairBackCap.scale.set(0.95, 0.98, 0.78);
    hairBackCap.position.set(0, 0.175, 0.056);
    headPivot.add(hairBackCap);

    const ponyTie = new THREE.Mesh(
      new THREE.TorusGeometry(0.028, 0.008, 6, 10),
      new THREE.MeshStandardMaterial({ color: 0x101012, roughness: 0.7 }),
    );
    ponyTie.position.set(0, 0.178, 0.145);
    ponyTie.rotation.x = 0.25;
    headPivot.add(ponyTie);

    const ponytail = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.19, 6, 10), hairMat);
    ponytail.position.set(0, 0.095, 0.175);
    ponytail.rotation.x = 0.22;
    ponytail.castShadow = true;
    headPivot.add(ponytail);
  } else if (isIra) {
    // Flowing collar-length back hair volume + left/right face-framing wavy locks resting on blazer shoulders
    const backLob = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.136, 0.24, 14, 1, false, -Math.PI * 0.65, Math.PI * 1.3), hairMat);
    backLob.position.set(0, 0.11, 0.022);
    backLob.castShadow = true;
    headPivot.add(backLob);

    for (const side of [-1, 1]) {
      const topWave = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.17, 6, 10), hairMat);
      topWave.position.set(side * 0.105, 0.135, -0.03);
      topWave.rotation.z = side * -0.14;
      topWave.rotation.x = 0.08;
      headPivot.add(topWave);

      const lowerWave = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.13, 6, 10), hairMat);
      lowerWave.position.set(side * 0.116, 0.045, -0.036);
      lowerWave.rotation.z = side * 0.12;
      headPivot.add(lowerWave);
    }
  } else {
    // Swept top quiff volume (parted slightly to one side)
    const hairQuiff = new THREE.Mesh(new THREE.SphereGeometry(0.088, 12, 10), hairMat);
    hairQuiff.scale.set(1.18, 0.58, 1.08);
    hairQuiff.position.set(-0.012, 0.282, -0.025);
    hairQuiff.rotation.set(0.18, 0.15, -0.12);
    headPivot.add(hairQuiff);

    // Tapered back nape & sideburns
    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.118, 12, 10), hairMat);
    hairBack.scale.set(0.92, 0.92, 0.65);
    hairBack.position.set(0, 0.168, 0.072);
    headPivot.add(hairBack);

    for (const side of [-1, 1]) {
      const sideBurn = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.055, 0.036), hairMat);
      sideBurn.position.set(side * 0.112, 0.185, -0.018);
      headPivot.add(sideBurn);
    }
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

  const leftUpperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.19, 6, 10), coatMat);
  leftUpperArm.position.y = -0.135;
  leftUpperArm.castShadow = true;
  leftShoulder.add(leftUpperArm);

  const leftElbow = new THREE.Group();
  leftElbow.position.y = -0.26;
  leftShoulder.add(leftElbow);

  const leftForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.041, 0.17, 6, 10), coatMat);
  leftForearm.position.y = -0.12;
  leftElbow.add(leftForearm);

  if (isKenji) {
    // Dark matte smartwatch on left wrist
    const watchBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.036, 0.022, 10),
      new THREE.MeshStandardMaterial({ color: 0x151618, roughness: 0.6, metalness: 0.3 }),
    );
    watchBand.position.y = -0.22;
    leftElbow.add(watchBand);
    const watchFace = new THREE.Mesh(
      new THREE.BoxGeometry(0.028, 0.032, 0.012),
      new THREE.MeshStandardMaterial({ color: 0x202b36, emissive: 0x102438, emissiveIntensity: 0.4, roughness: 0.25 }),
    );
    watchFace.position.set(-0.032, -0.22, -0.008);
    watchFace.rotation.y = Math.PI / 2;
    leftElbow.add(watchFace);
  }

  const leftGlove = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.026, 5, 8), gloveMat);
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

  const rightUpperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.19, 6, 10), coatMat);
  rightUpperArm.position.y = -0.135;
  rightUpperArm.castShadow = true;
  rightShoulder.add(rightUpperArm);

  const rightElbow = new THREE.Group();
  rightElbow.position.y = -0.26;
  rightShoulder.add(rightElbow);

  const rightForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.041, 0.17, 6, 10), coatMat);
  rightForearm.position.y = -0.12;
  rightElbow.add(rightForearm);

  const rightGlove = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.026, 5, 8), gloveMat);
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
  const tightsMat = isSophia
    ? new THREE.MeshStandardMaterial({ color: 0x2d2523, roughness: 0.78 })
    : trouserMat;

  const makeLeg = (xOffset: number) => {
    const hip = new THREE.Group();
    hip.position.set(xOffset, -0.03, 0);
    pelvis.add(hip);

    if (isSophia) {
      // Leather utility shorts cuff + sheer dark tights below
      const shortsLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.09, 6, 10), trouserMat);
      shortsLeg.position.y = -0.09;
      shortsLeg.castShadow = true;
      hip.add(shortsLeg);

      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.057, 0.25, 6, 10), tightsMat);
      thigh.position.y = -0.25;
      thigh.castShadow = true;
      hip.add(thigh);
    } else {
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.062, 0.33, 6, 10), trouserMat);
      thigh.position.y = -0.22;
      thigh.castShadow = true;
      hip.add(thigh);
    }

    // Side cargo pocket on outer thigh (higher on Sophia's shorts)
    const sideSign = xOffset < 0 ? -1 : 1;
    const cargoPocket = new THREE.Mesh(
      new THREE.BoxGeometry(0.024, isSophia ? 0.075 : 0.11, isSophia ? 0.075 : 0.085),
      trouserMat,
    );
    cargoPocket.position.set(sideSign * (isSophia ? 0.062 : 0.056), isSophia ? -0.09 : -0.23, 0.005);
    hip.add(cargoPocket);

    const knee = new THREE.Group();
    knee.position.y = -0.44;
    hip.add(knee);

    const calf = new THREE.Mesh(new THREE.CapsuleGeometry(isSophia ? 0.047 : 0.050, 0.30, 6, 10), tightsMat);
    calf.position.y = -0.195;
    calf.castShadow = true;
    knee.add(calf);

    // Laced weathered combat boot + thick tread sole
    const bootAnkle = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.054, 0.13, 10), bootMat);
    bootAnkle.position.set(0, -0.38, 0);
    knee.add(bootAnkle);

    const bootToe = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.115, 5, 10), bootMat);
    bootToe.rotation.x = Math.PI / 2;
    bootToe.scale.set(1.06, 1.0, 0.72);
    bootToe.position.set(0, -0.415, -0.048);
    bootToe.castShadow = true;
    knee.add(bootToe);

    const bootSole = new THREE.Mesh(
      new THREE.BoxGeometry(0.095, 0.022, 0.21),
      new THREE.MeshStandardMaterial({ color: 0x12100f, roughness: 0.92 }),
    );
    bootSole.position.set(0, -0.442, -0.036);
    knee.add(bootSole);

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
    characterId: charDef.id,
    root,
    proceduralRoot,
    pelvis,
    torso,
    headPivot,
    jaw,
    locketMat,
    emfLedMat,
    holsteredRevolver,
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
  if (charDef.customModelUrl) {
    loadOptionalCustomModel(rig, charDef.customModelUrl);
  }

  return rig;
}

function loadOptionalCustomModel(rig: JulianCharacterRig, modelUrl: string): void {
  const resolvedUrl = /^(https?:|data:|blob:)/i.test(modelUrl)
    ? modelUrl
    : `${import.meta.env.BASE_URL}${modelUrl.replace(/^\.?\//, '')}`;
  const lower = resolvedUrl.toLowerCase();
  const onLoaded = (obj: THREE.Object3D, animations: THREE.AnimationClip[]) => {
    obj.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });

    // Auto-normalize any dropped-in GLB/FBX to 1.78m height & ground feet at y = 0
    const box = new THREE.Box3().setFromObject(obj);
    const size = new THREE.Vector3();
    box.getSize(size);
    if (size.y > 0.01) {
      const scale = 1.78 / size.y;
      obj.scale.multiplyScalar(scale);
      const scaledBox = new THREE.Box3().setFromObject(obj);
      obj.position.y -= scaledBox.min.y;
    }
    // Standard GLTF characters face +Z; rotate 180° so character faces -Z matching Three.js camera forward
    obj.rotation.y = Math.PI;

    rig.proceduralRoot.visible = false;
    rig.root.add(obj);
    if (animations.length > 0) {
      rig.customMixer = new THREE.AnimationMixer(obj);
      const byName = (re: RegExp) => animations.find((a) => re.test(a.name));
      const idleClip = byName(/idle|stand|breath/i) ?? animations[0];
      const walkClip = byName(/walk|move/i);
      const runClip = byName(/run|sprint/i);
      rig.customActions = {
        idle: idleClip ? rig.customMixer.clipAction(idleClip) : undefined,
        walk: walkClip ? rig.customMixer.clipAction(walkClip) : undefined,
        run: runClip ? rig.customMixer.clipAction(runClip) : undefined,
      };
      rig.customActions.idle?.play();
      rig.activeCustomClip = 'idle';
    }
  };

  if (lower.endsWith('.fbx')) {
    const loader = new FBXLoader();
    loader.load(
      resolvedUrl,
      (fbx) => onLoaded(fbx, fbx.animations ?? []),
      undefined,
      () => {},
    );
  } else {
    const loader = new GLTFLoader();
    loader.load(
      resolvedUrl,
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
    if (rig.customActions) {
      const want =
        input.moveSpeed > 0.2
          ? input.sprinting && rig.customActions.run
            ? 'run'
            : rig.customActions.walk
              ? 'walk'
              : 'idle'
          : 'idle';
      if (want !== rig.activeCustomClip) {
        const prev = rig.activeCustomClip
          ? rig.customActions[rig.activeCustomClip as 'idle' | 'walk' | 'run']
          : undefined;
        const next = rig.customActions[want];
        if (next) {
          next.reset().fadeIn(0.2).play();
          prev?.fadeOut(0.2);
          rig.activeCustomClip = want;
        }
      }
    }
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

  // Reactive chest EMF meter LED (green = safe, amber = near, pulsing red = danger)
  if (input.entityDist < 7.5) {
    rig.emfLedMat.color.setHex(Math.sin(elapsedSec * 18) > 0 ? 0xff2e2e : 0x6b1212);
  } else if (input.entityDist < 14) {
    rig.emfLedMat.color.setHex(0xd4a44e);
  } else {
    rig.emfLedMat.color.setHex(0x68b074);
  }

  // Show revolver grip in right-thigh holster only when not actively aiming/firing
  rig.holsteredRevolver.visible = !input.aiming && rig.shootPoseTimer <= 0;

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
  const isJumping = Boolean(input.jumping);
  const vVel = input.verticalVel ?? 0;
  if (isJumping) {
    // Athletic jump pose: front knee tucked up, rear leg extended back, arms balanced
    const riseFactor = Math.max(-1, Math.min(1, vVel / 5.0));
    rig.leftHip.rotation.x = 0.62 + Math.max(0, riseFactor) * 0.25;
    rig.leftKnee.rotation.x = -1.05;
    rig.rightHip.rotation.x = -0.34;
    rig.rightKnee.rotation.x = -0.68;
  } else {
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
  }

  // Dynamic ponytail physics (Elena)
  if (rig.ponytailPivot && rig.ponytailLower) {
    const ponyLift = isJumping
      ? Math.max(-0.55, Math.min(0.65, -vVel * 0.14))
      : input.sprinting
        ? -0.45 - Math.abs(c) * 0.18
        : moving
          ? -0.16 - Math.abs(c) * 0.1
          : -0.02 + Math.sin(elapsedSec * 2.0) * 0.03;
    const ponySway = moving
      ? s * (input.sprinting ? 0.28 : 0.12)
      : Math.sin(elapsedSec * 1.4) * 0.03;
    rig.ponytailPivot.rotation.x += (ponyLift - rig.ponytailPivot.rotation.x) * Math.min(1, dt * 12);
    rig.ponytailPivot.rotation.z += (ponySway - rig.ponytailPivot.rotation.z) * Math.min(1, dt * 12);
    rig.ponytailLower.rotation.x += (ponyLift * 0.55 - rig.ponytailLower.rotation.x) * Math.min(1, dt * 10);
    rig.ponytailLower.rotation.z += (ponySway * 0.85 - rig.ponytailLower.rotation.z) * Math.min(1, dt * 10);
  }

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

  const leftSleeveMat = new THREE.MeshStandardMaterial({
    map: getOvercoatTexture(),
    roughness: 0.88,
  });
  const rightSleeveMat = new THREE.MeshStandardMaterial({
    map: getOvercoatTexture(),
    roughness: 0.88,
  });
  const leftHandMat = new THREE.MeshStandardMaterial({
    color: 0x22201e,
    roughness: 0.74,
  });
  const rightHandMat = new THREE.MeshStandardMaterial({
    color: 0x22201e,
    roughness: 0.74,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: 0xb6825c,
    roughness: 0.72,
  });

  // Elena-specific 1st-person details (rolled brown leather jacket cuffs + bare forearms + tactical wristwatch)
  const elenaDecorations: THREE.Object3D[] = [];
  const elenaCuffMat = new THREE.MeshStandardMaterial({
    color: ELENA_CUFF_HEX,
    roughness: 0.8,
  });
  const elenaSkinMat = new THREE.MeshStandardMaterial({
    color: ELENA_SKIN_HEX,
    roughness: 0.68,
  });
  const elenaWatchMat = new THREE.MeshStandardMaterial({
    color: ELENA_WATCH_HEX,
    roughness: 0.42,
    metalness: 0.35,
  });

  // Left forearm + lantern (-X lower-left)
  const leftArmGroup = new THREE.Group();
  leftArmGroup.position.set(-0.29, -0.27, -0.46);
  root.add(leftArmGroup);

  const leftSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.054, 0.34, 9), leftSleeveMat);
  leftSleeve.rotation.x = Math.PI / 2.3;
  leftSleeve.rotation.z = -0.18;
  leftSleeve.position.set(-0.04, -0.06, 0.16);
  leftArmGroup.add(leftSleeve);

  // Elena rolled cuff + bare tanned forearm + black tactical watch (left wrist)
  const elenaLeftForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.041, 0.24, 10), elenaSkinMat);
  elenaLeftForearm.rotation.x = Math.PI / 2.3;
  elenaLeftForearm.rotation.z = -0.18;
  elenaLeftForearm.position.set(-0.022, -0.028, 0.11);
  elenaLeftForearm.visible = false;
  leftArmGroup.add(elenaLeftForearm);
  const elenaLeftCuff = new THREE.Mesh(new THREE.TorusGeometry(0.047, 0.015, 8, 14), elenaCuffMat);
  elenaLeftCuff.rotation.x = Math.PI / 2.3 - Math.PI / 2;
  elenaLeftCuff.rotation.z = -0.18;
  elenaLeftCuff.position.set(-0.034, -0.046, 0.145);
  elenaLeftCuff.visible = false;
  leftArmGroup.add(elenaLeftCuff);
  const elenaWatchBand = new THREE.Mesh(new THREE.CylinderGeometry(0.039, 0.039, 0.028, 12), elenaWatchMat);
  elenaWatchBand.rotation.x = Math.PI / 2.3;
  elenaWatchBand.rotation.z = -0.18;
  elenaWatchBand.position.set(-0.004, -0.005, 0.04);
  elenaWatchBand.visible = false;
  leftArmGroup.add(elenaWatchBand);
  const elenaWatchFace = new THREE.Mesh(
    new THREE.CylinderGeometry(0.021, 0.021, 0.012, 12),
    elenaWatchMat,
  );
  elenaWatchFace.position.set(-0.004, 0.029, 0.04);
  elenaWatchFace.visible = false;
  leftArmGroup.add(elenaWatchFace);
  elenaDecorations.push(elenaLeftForearm, elenaLeftCuff, elenaWatchBand, elenaWatchFace);

  const leftHand = new THREE.Mesh(new THREE.BoxGeometry(0.058, 0.054, 0.075), leftHandMat);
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

  const rightSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.054, 0.34, 9), rightSleeveMat);
  rightSleeve.rotation.x = Math.PI / 2.2;
  rightSleeve.rotation.z = 0.16;
  rightSleeve.position.set(0.04, -0.07, 0.17);
  rightArmGroup.add(rightSleeve);

  const elenaRightForearm = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.041, 0.24, 10), elenaSkinMat);
  elenaRightForearm.rotation.x = Math.PI / 2.2;
  elenaRightForearm.rotation.z = 0.16;
  elenaRightForearm.position.set(0.022, -0.03, 0.11);
  elenaRightForearm.visible = false;
  rightArmGroup.add(elenaRightForearm);
  const elenaRightCuff = new THREE.Mesh(new THREE.TorusGeometry(0.047, 0.015, 8, 14), elenaCuffMat);
  elenaRightCuff.rotation.x = Math.PI / 2.2 - Math.PI / 2;
  elenaRightCuff.rotation.z = 0.16;
  elenaRightCuff.position.set(0.032, -0.048, 0.148);
  elenaRightCuff.visible = false;
  rightArmGroup.add(elenaRightCuff);
  elenaDecorations.push(elenaRightForearm, elenaRightCuff);

  const rightHand = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.054, 0.075), rightHandMat);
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
    leftSleeveMat,
    rightSleeveMat,
    leftHandMat,
    rightHandMat,
    elenaDecorations,
    appliedCharacterId: null,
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

export function setFirstPersonHandsCharacter(
  fp: FirstPersonHandsRig,
  characterId: CharacterId,
): void {
  if (fp.appliedCharacterId === characterId) return;
  fp.appliedCharacterId = characterId;

  const isElena = characterId === 'elena';
  for (const obj of fp.elenaDecorations) {
    obj.visible = isElena;
  }

  if (isElena) {
    const jacketTex = getElenaJacketTextures();
    fp.leftSleeveMat.map = jacketTex.map;
    fp.rightSleeveMat.map = jacketTex.map;
    fp.leftSleeveMat.color.setHex(0xffffff);
    fp.rightSleeveMat.color.setHex(0xffffff);
    fp.leftSleeveMat.roughness = 0.64;
    fp.rightSleeveMat.roughness = 0.64;
    fp.leftHandMat.color.setHex(ELENA_SKIN_HEX);
    fp.rightHandMat.color.setHex(ELENA_SKIN_HEX);
  } else {
    const coatTex = getOvercoatTexture();
    fp.leftSleeveMat.map = coatTex;
    fp.rightSleeveMat.map = coatTex;
    fp.leftSleeveMat.color.setHex(0xffffff);
    fp.rightSleeveMat.color.setHex(0xffffff);
    fp.leftSleeveMat.roughness = 0.88;
    fp.rightSleeveMat.roughness = 0.88;
    fp.leftHandMat.color.setHex(0x22201e);
    fp.rightHandMat.color.setHex(0x22201e);
  }
  fp.leftSleeveMat.needsUpdate = true;
  fp.rightSleeveMat.needsUpdate = true;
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

  // Left arm positioning (raised cleanly above bottom-left HUD bars so watch, cuff & lantern stay visible)
  const dip = Math.sin((fp.lanternDipTimer / 0.18) * Math.PI) * -0.055;
  const targetLeftX = params.aiming ? -0.32 : -0.245;
  const targetLeftY = (params.sprinting ? -0.24 : -0.155) + dip;
  const targetLeftZ = params.aiming ? -0.54 : -0.52;
  fp.leftArmGroup.position.x +=
    (targetLeftX + clampedSwayX + bobX - fp.leftArmGroup.position.x) * Math.min(1, dt * 16);
  fp.leftArmGroup.position.y +=
    (targetLeftY + clampedSwayY + bobY + jitter - fp.leftArmGroup.position.y) *
    Math.min(1, dt * 16);
  fp.leftArmGroup.position.z +=
    (targetLeftZ - fp.leftArmGroup.position.z) * Math.min(1, dt * 16);

  // Right arm (Revolver ADS, recoil, reload, sprint tuck — framed to show sleeve cuff & forearm clearly)
  const recoilT = fp.recoilTimer / 0.16;
  const flashOn = fp.recoilTimer > 0.1;
  fp.muzzleFlash.visible = flashOn;
  fp.muzzleLight.intensity = flashOn ? 4.5 : 0;

  const targetRightX = params.reloading ? 0.14 : params.aiming ? 0.045 : 0.25;
  const targetRightY = params.reloading
    ? -0.24
    : params.aiming
      ? -0.165
      : params.sprinting
        ? -0.24
        : -0.19;
  const targetRightZ = (params.aiming ? -0.40 : -0.51) + recoilT * 0.065;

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
