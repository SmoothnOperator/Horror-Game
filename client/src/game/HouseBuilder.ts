import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import {
  BREAKER_BOX_POS,
  HIDING_SPOTS,
  HOUSE_BOUNDS,
  HOUSE_DOORS,
  HOUSE_WALLS,
  RECALL_BELL_POS,
  SEANCE_CIRCLE,
  type DoorState,
} from '@tether/shared';

export const WORLD_LORE_SPOTS = [
  { id: 'note_foyer_01', title: 'Warning on the Front Door', x: 3.1, z: 12.2 },
  { id: 'note_parlor_02', title: "Mrs. Vance's Last Entry", x: -11.0, z: 6.2 },
  { id: 'note_study_03', title: 'On The Tether', x: -11.0, z: -8.6 },
  { id: 'note_cellar_04', title: 'Three Anchors', x: 11.2, z: -7.8 },
] as const;

export interface BuiltHouse {
  group: THREE.Group;
  doorMeshes: Map<string, THREE.Group>;
  seanceRing: THREE.Mesh;
  bellMesh: THREE.Group;
  relicSockets: THREE.Mesh[];
  loreMeshes: Map<string, THREE.Mesh>;
  candleFlames: THREE.Mesh[];
  candleLights: THREE.PointLight[];
  secondaryLights: THREE.PointLight[];
  cursedDollHead: THREE.Group;
  cursedDollRoot: THREE.Group;
  dollMixer: THREE.AnimationMixer | null;
  chandelier: THREE.Group;
  wallMat: THREE.MeshStandardMaterial;
  floorMat: THREE.MeshStandardMaterial;
}

function makeCanvas(w = 512, h = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function createWoodFloorTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(512, 512);

  ctx.fillStyle = '#1d1411';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#404040';
  bctx.fillRect(0, 0, 512, 512);

  const planks = 8;
  const h = 512 / planks;
  for (let i = 0; i < planks; i++) {
    const base = 28 + ((i * 19) % 20);
    ctx.fillStyle = `rgb(${base + 18}, ${base + 4}, ${base - 4})`;
    ctx.fillRect(0, i * h + 2, 512, h - 4);
    bctx.fillStyle = '#b5b5b5';
    bctx.fillRect(0, i * h + 2, 512, h - 4);

    // Fine wood grain lines
    for (let g = 0; g < 18; g++) {
      const gy = i * h + 3 + Math.random() * (h - 6);
      ctx.strokeStyle = `rgba(10, 6, 4, ${0.12 + Math.random() * 0.22})`;
      ctx.lineWidth = 1 + Math.random() * 1.5;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(170, gy + (Math.random() - 0.5) * 6, 340, gy + (Math.random() - 0.5) * 6, 512, gy);
      ctx.stroke();

      bctx.strokeStyle = 'rgba(20,20,20,0.22)';
      bctx.beginPath();
      bctx.moveTo(0, gy);
      bctx.lineTo(512, gy);
      bctx.stroke();
    }

    // Dark plank bevel & end seam
    ctx.fillStyle = '#090605';
    ctx.fillRect(0, i * h, 512, 2.5);
    bctx.fillStyle = '#111111';
    bctx.fillRect(0, i * h, 512, 3);
    const seam = (i * 137 + 60) % 460;
    ctx.fillRect(seam, i * h, 2.5, h);
    bctx.fillRect(seam, i * h, 3, h);

    // Subtle nail dots
    ctx.fillStyle = '#121010';
    ctx.fillRect(seam + 10, i * h + 12, 3, 3);
    ctx.fillRect(seam + 10, i * h + h - 14, 3, 3);
  }

  // Subtle grime patches
  for (let s = 0; s < 14; s++) {
    const gx = Math.random() * 512;
    const gy = Math.random() * 512;
    const gr = ctx.createRadialGradient(gx, gy, 5, gx, gy, 70);
    gr.addColorStop(0, 'rgba(8, 5, 4, 0.28)');
    gr.addColorStop(1, 'rgba(8, 5, 4, 0)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 512, 512);
  }

  const map = new THREE.CanvasTexture(c);
  const bumpMap = new THREE.CanvasTexture(bc);
  for (const t of [map, bumpMap]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(8, 7);
  }
  return { map, bumpMap };
}

function createDamaskWallTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 512);
  const [bc, bctx] = makeCanvas(512, 512);

  // Aged burgundy-brown Victorian wall upper
  ctx.fillStyle = '#2d2120';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#707070';
  bctx.fillRect(0, 0, 512, 512);

  for (let x = 0; x < 512; x += 64) {
    ctx.fillStyle = 'rgba(18, 10, 10, 0.34)';
    ctx.fillRect(x, 0, 22, 340);
    ctx.fillStyle = 'rgba(145, 102, 92, 0.09)';
    ctx.fillRect(x + 28, 0, 8, 340);
    // Diamond damask motif
    ctx.strokeStyle = 'rgba(165, 122, 106, 0.12)';
    ctx.lineWidth = 2;
    for (let y = 32; y < 320; y += 64) {
      ctx.beginPath();
      ctx.moveTo(x + 32, y - 18);
      ctx.lineTo(x + 48, y);
      ctx.lineTo(x + 32, y + 18);
      ctx.lineTo(x + 16, y);
      ctx.closePath();
      ctx.stroke();
    }
  }

  // Water stain streaks dripping from crown molding
  for (let s = 0; s < 16; s++) {
    const sx = Math.random() * 512;
    const sh = 60 + Math.random() * 140;
    const grad = ctx.createLinearGradient(sx, 0, sx, sh);
    grad.addColorStop(0, 'rgba(6, 4, 4, 0.55)');
    grad.addColorStop(1, 'rgba(6, 4, 4, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(sx - 12, 0, 24, sh);
  }

  // Dark carved wood wainscoting lower third
  ctx.fillStyle = '#18110f';
  ctx.fillRect(0, 340, 512, 172);
  ctx.fillStyle = '#3b2b24';
  ctx.fillRect(0, 332, 512, 12);
  bctx.fillStyle = '#d0d0d0';
  bctx.fillRect(0, 332, 512, 12);
  for (let x = 24; x < 512; x += 96) {
    ctx.strokeStyle = '#2c1f1a';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, 362, 68, 118);
    bctx.strokeStyle = '#303030';
    bctx.lineWidth = 6;
    bctx.strokeRect(x, 362, 68, 118);
  }

  // Floor baseboard shadow
  ctx.fillStyle = '#090606';
  ctx.fillRect(0, 492, 512, 20);

  const map = new THREE.CanvasTexture(c);
  const bumpMap = new THREE.CanvasTexture(bc);
  for (const t of [map, bumpMap]) {
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 1);
  }
  return { map, bumpMap };
}

function createPlasterCeilingTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#191415';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 16; i++) {
    const gx = Math.random() * 256;
    const gy = Math.random() * 256;
    const gr = ctx.createRadialGradient(gx, gy, 4, gx, gy, 55);
    gr.addColorStop(0, 'rgba(5, 4, 4, 0.4)');
    gr.addColorStop(1, 'rgba(5, 4, 4, 0)');
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, 256, 256);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 5);
  return tex;
}

function createSeanceChalkTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.clearRect(0, 0, 512, 512);
  ctx.translate(256, 256);

  ctx.strokeStyle = 'rgba(225, 86, 86, 0.88)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(0, 0, 210, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 178, 0, Math.PI * 2);
  ctx.stroke();

  // Inner geometric star
  ctx.beginPath();
  for (let i = 0; i <= 5; i++) {
    const a = (i * 2 * Math.PI * 2) / 5 - Math.PI / 2;
    const x = Math.cos(a) * 172;
    const y = Math.sin(a) * 172;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Subtle chalk rune ticks between circles
  ctx.lineWidth = 4;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 184, Math.sin(a) * 184);
    ctx.lineTo(Math.cos(a) * 204, Math.sin(a) * 204);
    ctx.stroke();
  }

  return new THREE.CanvasTexture(c);
}

function createBloodyDollDressTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#ddd3c4';
  ctx.fillRect(0, 0, 256, 256);
  // Vintage lace hem stripe
  ctx.fillStyle = '#7d1414';
  ctx.fillRect(0, 145, 256, 18);
  // Heavy crimson blood splatters & drips
  for (let i = 0; i < 42; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const r = 4 + Math.random() * 20;
    ctx.fillStyle = `rgba(${110 + Math.floor(Math.random() * 65)}, 8, 8, ${0.55 + Math.random() * 0.4})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    // Vertical drip streak
    ctx.fillRect(x - 2, y, 4, 14 + Math.random() * 44);
  }
  return new THREE.CanvasTexture(c);
}

function createBloodyDollFaceTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#e8dfd5';
  ctx.fillRect(0, 0, 256, 256);

  // Blood smears across porcelain cheeks & forehead
  for (let i = 0; i < 20; i++) {
    ctx.fillStyle = `rgba(135, 10, 12, ${0.42 + Math.random() * 0.45})`;
    ctx.beginPath();
    ctx.arc(Math.random() * 256, Math.random() * 256, 6 + Math.random() * 14, 0, Math.PI * 2);
    ctx.fill();
  }

  // Hollow dark eyes + eerie pinpoint glint
  ctx.fillStyle = '#090606';
  ctx.beginPath();
  ctx.ellipse(92, 108, 19, 23, 0, 0, Math.PI * 2);
  ctx.ellipse(164, 108, 19, 23, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ff3333';
  ctx.beginPath();
  ctx.arc(92, 108, 4.5, 0, Math.PI * 2);
  ctx.arc(164, 108, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Blood tears dripping from eyes
  ctx.fillStyle = '#940a0a';
  ctx.fillRect(88, 126, 8, 52);
  ctx.fillRect(160, 126, 8, 46);

  // Creepy wide crimson smiley face
  ctx.strokeStyle = '#7a0606';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(128, 148, 54, 0.12 * Math.PI, 0.88 * Math.PI);
  ctx.stroke();

  // Stitched grin / bloody teeth ticks
  ctx.strokeStyle = '#240303';
  ctx.lineWidth = 3;
  for (let i = -3; i <= 3; i++) {
    const x = 128 + i * 14;
    ctx.beginPath();
    ctx.moveTo(x, 184 - Math.abs(i) * 4);
    ctx.lineTo(x, 204 - Math.abs(i) * 4);
    ctx.stroke();
  }

  // Cracks on porcelain face
  ctx.strokeStyle = 'rgba(20,12,12,0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(68, 40);
  ctx.lineTo(90, 82);
  ctx.lineTo(80, 100);
  ctx.stroke();

  return new THREE.CanvasTexture(c);
}

function buildCursedDoll(
  parent: THREE.Group,
  trimMat: THREE.MeshStandardMaterial,
  onMixerReady: (mixer: THREE.AnimationMixer) => void,
): { seat: THREE.Group; headGroup: THREE.Group } {
  const seat = new THREE.Group();
  seat.position.set(2.35, 0, 5.4); // Right in view along the Grand Hall entrance!
  seat.rotation.y = -0.35;

  // Small dark wooden parlor chair
  const chairSeat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.58), trimMat);
  chairSeat.position.y = 0.48;
  chairSeat.castShadow = true;
  seat.add(chairSeat);
  const chairBack = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.82, 0.07), trimMat);
  chairBack.position.set(0, 0.9, -0.25);
  seat.add(chairBack);
  for (const [lx, lz] of [[-0.25, -0.23], [0.25, -0.23], [-0.25, 0.23], [0.25, 0.23]]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.025, 0.48, 8), trimMat);
    leg.position.set(lx, 0.24, lz);
    seat.add(leg);
  }

  const dressMat = new THREE.MeshStandardMaterial({
    map: createBloodyDollDressTexture(),
    roughness: 0.78,
  });
  const bloodMat = new THREE.MeshStandardMaterial({
    color: 0x7c0808,
    roughness: 0.35,
    metalness: 0.15,
  });

  // Blood-soaked Victorian bell dress
  const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.62, 16), dressMat);
  skirt.position.set(0, 0.8, 0.04);
  skirt.castShadow = true;
  seat.add(skirt);

  // Arms & blood-stained porcelain hands
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.038, 0.36, 8), dressMat);
    arm.position.set(side * 0.22, 0.92, 0.12);
    arm.rotation.z = side * 0.38;
    arm.rotation.x = 0.6;
    seat.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), bloodMat);
    hand.position.set(side * 0.27, 0.8, 0.26);
    seat.add(hand);
  }

  // Head group (tracks the player's camera!)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.24, 0.03);

  const faceMat = new THREE.MeshStandardMaterial({
    map: createBloodyDollFaceTexture(),
    roughness: 0.42,
    metalness: 0.06,
  });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.21, 18, 18), faceMat);
  head.rotation.y = -Math.PI / 2; // Orient painted smiley face toward +Z
  head.castShadow = true;
  headGroup.add(head);

  // Braided pigtails + crimson bow ribbons
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x6e421e, roughness: 0.9 });
  for (const side of [-1, 1]) {
    const braid = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.04, 0.42, 8), hairMat);
    braid.position.set(side * 0.21, -0.05, -0.02);
    braid.rotation.z = side * 0.16;
    headGroup.add(braid);

    const bow = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.06, 0.05), bloodMat);
    bow.position.set(side * 0.22, 0.12, 0.02);
    headGroup.add(bow);
  }

  seat.add(headGroup);

  // Eerie red puddle beneath chair
  const puddle = new THREE.Mesh(
    new THREE.CircleGeometry(0.62, 18),
    new THREE.MeshBasicMaterial({ color: 0x5c0505, transparent: true, opacity: 0.78 }),
  );
  puddle.rotation.x = -Math.PI / 2;
  puddle.position.y = 0.02;
  seat.add(puddle);

  // Dedicated eerie warm light illuminating the doll (managed as a secondary light on low-end GPUs)
  const dollLight = new THREE.PointLight(0xffcfb8, 2.8, 6.2);
  dollLight.position.set(0.1, 1.55, 1.15);
  seat.add(dollLight);

  // Load the real uploaded FBX doll model + textures (replaces procedural placeholder seamlessly)
  const texLoader = new THREE.TextureLoader();
  const colorTex = texLoader.load('./models/doll_color.png');
  colorTex.colorSpace = THREE.SRGBColorSpace;
  const normalTex = texLoader.load('./models/doll_normal.png');

  const fbxLoader = new FBXLoader();
  fbxLoader.load(
    './models/doll.fbx',
    (fbx) => {
      // Auto-scale to realistic haunted doll height (~1.2m) and center on floor/chair
      const box = new THREE.Box3().setFromObject(fbx);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const targetHeight = 1.25;
      const scale = size.y > 0.001 ? targetHeight / size.y : 0.01;
      fbx.scale.setScalar(scale);

      const scaledBox = new THREE.Box3().setFromObject(fbx);
      const scaledCenter = new THREE.Vector3();
      scaledBox.getCenter(scaledCenter);
      fbx.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);

      fbx.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.castShadow = true;
          m.receiveShadow = true;
          m.material = new THREE.MeshStandardMaterial({
            map: colorTex,
            normalMap: normalTex,
            roughness: 0.62,
            metalness: 0.05,
          });
        }
      });

      // Clear procedural placeholder & mount real FBX model inside the seat group
      while (headGroup.children.length > 0) headGroup.remove(headGroup.children[0]);
      headGroup.position.set(0, 0.02, 0.02);
      headGroup.add(fbx);
      skirt.visible = false;
      chairSeat.visible = false;
      chairBack.visible = false;
      seat.children.forEach((child) => {
        if (child !== headGroup && child !== puddle && child !== dollLight) {
          child.visible = false;
        }
      });

      // Play any embedded skeletal animation clips from the FBX file automatically
      if (fbx.animations && fbx.animations.length > 0) {
        const mixer = new THREE.AnimationMixer(fbx);
        const action = mixer.clipAction(fbx.animations[0]);
        action.play();
        onMixerReady(mixer);
      }
    },
    undefined,
    (err) => {
      console.warn('[doll] Failed to load FBX model, keeping procedural fallback:', err);
    },
  );

  parent.add(seat);
  return { seat, headGroup };
}

export function buildVictorianHouse(): BuiltHouse {
  const group = new THREE.Group();

  const floorTex = createWoodFloorTextures();
  const wallTex = createDamaskWallTextures();

  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: wallTex.map,
    bumpMap: wallTex.bumpMap,
    bumpScale: 0.04,
    roughness: 0.88,
    metalness: 0.06,
  });

  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: floorTex.map,
    bumpMap: floorTex.bumpMap,
    bumpScale: 0.05,
    roughness: 0.72,
    metalness: 0.12,
  });

  const ceilingMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: createPlasterCeilingTexture(),
    roughness: 0.96,
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x1a120e,
    roughness: 0.78,
    metalness: 0.08,
  });

  const furnitureMat = new THREE.MeshStandardMaterial({
    color: 0x3b241a,
    roughness: 0.65,
    metalness: 0.08,
  });

  const doorMat = new THREE.MeshStandardMaterial({
    color: 0x42281c,
    roughness: 0.62,
    metalness: 0.15,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc29842,
    metalness: 0.9,
    roughness: 0.28,
  });

  const width = HOUSE_BOUNDS.maxX - HOUSE_BOUNDS.minX;
  const depth = HOUSE_BOUNDS.maxZ - HOUSE_BOUNDS.minZ;

  // Floor
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  group.add(floor);

  // Ceiling
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), ceilingMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = HOUSE_BOUNDS.wallHeight;
  group.add(ceiling);

  // Exposed dark oak ceiling beams for architectural depth
  for (let bz = -10; bz <= 10; bz += 5) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(width, 0.22, 0.28), trimMat);
    beam.position.set(0, HOUSE_BOUNDS.wallHeight - 0.11, bz);
    beam.castShadow = true;
    group.add(beam);
  }

  // Walls & solid furniture from shared mapLayout
  for (const w of HOUSE_WALLS) {
    const sx = w.maxX - w.minX;
    const sz = w.maxZ - w.minZ;
    const isFurniture = w.height < 2.2;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(sx, w.height, sz),
      isFurniture ? furnitureMat : wallMat,
    );
    mesh.position.set((w.minX + w.maxX) / 2, w.height / 2, (w.minZ + w.maxZ) / 2);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // Detailed Victorian doors with recessed panel, brighter trim frame + brass doorknob
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x5c3c2b,
    roughness: 0.62,
    metalness: 0.12,
  });
  const doorMeshes = new Map<string, THREE.Group>();
  for (const d of HOUSE_DOORS) {
    const dg = new THREE.Group();
    const isX = d.axis === 'x';
    const leafGeo = isX
      ? new THREE.BoxGeometry(d.width, d.height, 0.16)
      : new THREE.BoxGeometry(0.16, d.height, d.width);
    const leaf = new THREE.Mesh(leafGeo, doorMat);
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    dg.add(leaf);

    const knobOffset = isX ? [d.width * 0.34, -0.15, 0.13] : [0.13, -0.15, d.width * 0.34];
    const knob1 = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), brassMat);
    knob1.position.set(knobOffset[0], knobOffset[1], knobOffset[2]);
    const knob2 = knob1.clone();
    if (isX) knob2.position.z = -0.13;
    else knob2.position.x = -0.13;
    dg.add(knob1, knob2);

    dg.position.set(d.x, d.height / 2, d.z);
    dg.userData = { closedX: d.x, closedZ: d.z, axis: d.axis };
    group.add(dg);
    doorMeshes.set(d.id, dg);

    // Static doorway archway trim so open passages clearly stand out against walls
    const jambH = d.height;
    const halfW = d.width / 2 + 0.08;
    const lintelGeo = isX
      ? new THREE.BoxGeometry(d.width + 0.34, 0.18, 0.44)
      : new THREE.BoxGeometry(0.44, 0.18, d.width + 0.34);
    const lintel = new THREE.Mesh(lintelGeo, frameMat);
    lintel.position.set(d.x, jambH + 0.09, d.z);
    group.add(lintel);

    const jambGeo = isX
      ? new THREE.BoxGeometry(0.16, jambH, 0.42)
      : new THREE.BoxGeometry(0.42, jambH, 0.16);
    for (const side of [-1, 1]) {
      const jamb = new THREE.Mesh(jambGeo, frameMat);
      jamb.position.set(
        isX ? d.x + side * halfW : d.x,
        jambH / 2,
        isX ? d.z : d.z + side * halfW,
      );
      group.add(jamb);
    }
  }

  // Painted occult chalk Seance Circle
  const seanceRing = new THREE.Mesh(
    new THREE.PlaneGeometry(4.4, 4.4),
    new THREE.MeshBasicMaterial({
      map: createSeanceChalkTexture(),
      transparent: true,
      depthWrite: false,
    }),
  );
  seanceRing.rotation.x = -Math.PI / 2;
  seanceRing.position.set(SEANCE_CIRCLE.x, 0.025, SEANCE_CIRCLE.z);
  group.add(seanceRing);

  const circleGlow = new THREE.PointLight(0xd94646, 2.8, 10);
  circleGlow.position.set(SEANCE_CIRCLE.x, 1.15, SEANCE_CIRCLE.z);
  group.add(circleGlow);

  // Wax candles with flickering emissive flames around the Seance Circle
  // (No extra per-candle PointLights: the central circleGlow light handles the warm bounce cheaply!)
  const candleFlames: THREE.Mesh[] = [];
  const candleLights: THREE.PointLight[] = [];
  const secondaryLights: THREE.PointLight[] = [];
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const cx = SEANCE_CIRCLE.x + Math.cos(angle) * 2.15;
    const cz = SEANCE_CIRCLE.z + Math.sin(angle) * 2.15;
    const candle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.072, 0.3 + (i % 2) * 0.08, 10),
      new THREE.MeshStandardMaterial({ color: 0xe6dac3, roughness: 0.7 }),
    );
    candle.position.set(cx, 0.16, cz);
    group.add(candle);

    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.032, 0.11, 6),
      new THREE.MeshBasicMaterial({ color: 0xffc668 }),
    );
    flame.position.set(cx, 0.39 + (i % 2) * 0.04, cz);
    group.add(flame);
    candleFlames.push(flame);
  }
  candleLights.push(circleGlow);

  // Recall Bell pedestal
  const bellMesh = new THREE.Group();
  const stand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.22, 0.32, 1.08, 12),
    trimMat,
  );
  stand.position.y = 0.54;
  stand.castShadow = true;
  bellMesh.add(stand);

  const bell = new THREE.Mesh(
    new THREE.ConeGeometry(0.22, 0.34, 18),
    brassMat,
  );
  bell.position.y = 1.24;
  bell.castShadow = true;
  bellMesh.add(bell);
  bellMesh.position.set(RECALL_BELL_POS.x, 0, RECALL_BELL_POS.z);
  group.add(bellMesh);

  // Warm dim foyer ceiling light (covers spawn + doll entrance cleanly even in Smooth mode)
  const foyerLight = new THREE.PointLight(0xffbe80, 2.2, 18);
  foyerLight.position.set(0.6, 3.0, 8.8);
  group.add(foyerLight);

  // Pale cold moonlight spill (secondary on low-end GPUs)
  const moonLight = new THREE.PointLight(0x7aa0e8, 0.85, 14);
  moonLight.position.set(0, 2.7, 13.4);
  group.add(moonLight);
  secondaryLights.push(moonLight);

  // Red carpet runner leading from Foyer toward Seance Chamber
  const carpet = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 19.5),
    new THREE.MeshStandardMaterial({ color: 0x451215, roughness: 0.98 }),
  );
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.set(0, 0.014, 3.2);
  carpet.receiveShadow = true;
  group.add(carpet);

  // Swinging overhead chandelier in Central Corridor (with ceiling canopy & bounce fill)
  const chandelier = new THREE.Group();
  const canopy = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.16, 0.1, 14),
    brassMat,
  );
  canopy.position.y = -0.05;
  chandelier.add(canopy);
  const chain = new THREE.Mesh(
    new THREE.CylinderGeometry(0.025, 0.025, 0.95, 6),
    new THREE.MeshStandardMaterial({ color: 0x3b3634, metalness: 0.8 }),
  );
  chain.position.y = -0.48;
  chandelier.add(chain);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.04, 10, 24), brassMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.95;
  chandelier.add(ring);
  const ceilingBounce = new THREE.PointLight(0xffb468, 1.15, 7.5);
  ceilingBounce.position.y = -0.42;
  chandelier.add(ceilingBounce);
  secondaryLights.push(ceilingBounce);
  const cLight = new THREE.PointLight(0xffca80, 2.6, 17);
  cLight.position.y = -1.1;
  chandelier.add(cLight);
  chandelier.position.set(0, HOUSE_BOUNDS.wallHeight, 0.5);
  group.add(chandelier);

  // Subtle wing sconces so side rooms and doorways remain readable (toggled automatically on Smooth tier)
  for (const [sx, sz, color] of [
    [-11, 7.5, 0xffaa66],
    [11, 7.5, 0xffbc7a],
    [-11, -7.5, 0x9ab0ff],
    [11, -7.5, 0x80a898],
  ] as const) {
    const sconce = new THREE.PointLight(color, 1.0, 12);
    sconce.position.set(sx, 2.6, sz);
    group.add(sconce);
    secondaryLights.push(sconce);
  }

  // Parlor fireplace warm ember glow (secondary on Smooth tier)
  const emberGlow = new THREE.PointLight(0xff5a22, 2.2, 11);
  emberGlow.position.set(-15.1, 0.75, 7.0);
  group.add(emberGlow);
  secondaryLights.push(emberGlow);

  // Scattered flickering hallway floor candles & hanging iron chains for haunted dread
  const chainMat = new THREE.MeshStandardMaterial({ color: 0x262426, metalness: 0.85, roughness: 0.4 });
  const hallCandles: Array<[number, number]> = [
    [-2.4, 9.6],
    [2.8, 8.8],
    [-2.5, 4.2],
    [2.6, 2.4],
    [-2.2, -1.8],
    [2.2, -2.6],
  ];
  for (const [hx, hz] of hallCandles) {
    const c = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.065, 0.24, 8),
      new THREE.MeshStandardMaterial({ color: 0xd9cbb2, roughness: 0.8 }),
    );
    c.position.set(hx, 0.12, hz);
    group.add(c);
    const fl = new THREE.Mesh(
      new THREE.ConeGeometry(0.028, 0.095, 6),
      new THREE.MeshBasicMaterial({ color: 0xffb34d }),
    );
    fl.position.set(hx, 0.29, hz);
    group.add(fl);
    candleFlames.push(fl);
  }
  for (const [chx, chz] of [[-4.2, 3.0], [4.2, 3.0], [-4.2, -2.0], [4.2, -2.0]]) {
    const ironChain = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.35, 6), chainMat);
    ironChain.position.set(chx, HOUSE_BOUNDS.wallHeight - 0.68, chz);
    group.add(ironChain);
  }
  // Distant eerie crimson bleed spilling through the Seance archway
  const archBleed = new THREE.PointLight(0x9e1818, 2.2, 9.5);
  archBleed.position.set(0, 1.8, -4.6);
  group.add(archBleed);
  secondaryLights.push(archBleed);

  // Framed vintage portraits along Central Corridor
  const canvasMat = new THREE.MeshStandardMaterial({ color: 0x241c1d, roughness: 0.88 });
  for (const [px, pz, ry] of [
    [-5.78, 1.5, Math.PI / 2],
    [5.78, 1.5, -Math.PI / 2],
    [-5.78, -1.5, Math.PI / 2],
    [5.78, -1.5, -Math.PI / 2],
  ] as const) {
    const pGroup = new THREE.Group();
    pGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.25, 0.08), brassMat));
    const art = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 1.04), canvasMat);
    art.position.z = 0.045;
    pGroup.add(art);
    pGroup.position.set(px, 1.95, pz);
    pGroup.rotation.y = ry;
    group.add(pGroup);
  }

  // Three Relic Pedestal Sockets around the Seance Circle
  const relicSockets: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const ang = -Math.PI / 2 + (i - 1) * 1.15;
    const sx = SEANCE_CIRCLE.x + Math.cos(ang) * 2.55;
    const sz = SEANCE_CIRCLE.z + Math.sin(ang) * 2.55;
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.85, 10), trimMat);
    ped.position.set(sx, 0.42, sz);
    ped.castShadow = true;
    group.add(ped);

    const orb = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22, 0),
      new THREE.MeshStandardMaterial({
        color: 0x33405a,
        emissive: 0x102040,
        emissiveIntensity: 0.2,
      }),
    );
    orb.position.set(sx, 1.05, sz);
    group.add(orb);
    relicSockets.push(orb);
  }

  // Collectible glowing parchment lore notes
  const loreMeshes = new Map<string, THREE.Mesh>();
  const noteMat = new THREE.MeshStandardMaterial({
    color: 0xf4e3c1,
    emissive: 0x7c5a20,
    emissiveIntensity: 0.65,
    side: THREE.DoubleSide,
  });
  for (const spot of WORLD_LORE_SPOTS) {
    const page = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.48), noteMat.clone());
    page.position.set(spot.x, 1.05, spot.z);
    page.rotation.y = Math.PI / 4;
    group.add(page);
    loreMeshes.set(spot.id, page);
  }

  // Tall wooden hiding wardrobes with front double-door trim
  for (const h of HIDING_SPOTS) {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.3, 0.88), furnitureMat);
    cab.position.set(h.x, 1.15, h.z);
    cab.castShadow = true;
    cab.receiveShadow = true;
    group.add(cab);
  }

  // Cellar Breaker Box (emissive LED panel keeps it visible without an extra dynamic light on Smooth tier)
  const breakerBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.72, 0.25),
    new THREE.MeshStandardMaterial({ color: 0x3b4248, metalness: 0.75, roughness: 0.32 }),
  );
  breakerBox.position.set(BREAKER_BOX_POS.x, 1.4, BREAKER_BOX_POS.z);
  group.add(breakerBox);
  const breakerLedDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x4eff7a }),
  );
  breakerLedDot.position.set(BREAKER_BOX_POS.x - 0.23, 1.5, BREAKER_BOX_POS.z);
  group.add(breakerLedDot);
  const breakerLed = new THREE.PointLight(0x4eff7a, 1.2, 4.5);
  breakerLed.position.set(BREAKER_BOX_POS.x - 0.3, 1.45, BREAKER_BOX_POS.z);
  group.add(breakerLed);
  secondaryLights.push(breakerLed);

  let dollMixer: THREE.AnimationMixer | null = null;
  const { seat: cursedDollRoot, headGroup: cursedDollHead } = buildCursedDoll(
    group,
    trimMat,
    (m) => { dollMixer = m; },
  );

  return {
    group,
    doorMeshes,
    seanceRing,
    bellMesh,
    relicSockets,
    loreMeshes,
    candleFlames,
    candleLights,
    secondaryLights,
    cursedDollHead,
    cursedDollRoot,
    dollMixer,
    chandelier,
    wallMat,
    floorMat,
  };
}

export function syncDoorMeshes(house: BuiltHouse, doors: DoorState[], dt: number): void {
  for (const d of doors) {
    const mesh = house.doorMeshes.get(d.id);
    if (!mesh) continue;
    const { closedX, closedZ, axis } = mesh.userData as {
      closedX: number;
      closedZ: number;
      axis: 'x' | 'z';
    };
    const targetX = d.isOpen && axis === 'x' ? closedX + 1.9 : closedX;
    const targetZ = d.isOpen && axis === 'z' ? closedZ + 1.9 : closedZ;
    mesh.position.x += (targetX - mesh.position.x) * Math.min(1, dt * 8);
    mesh.position.z += (targetZ - mesh.position.z) * Math.min(1, dt * 8);
  }
}

export function syncHouseVisuals(
  house: BuiltHouse,
  relicsDeposited: number,
  elapsed: number,
  entityHunting: boolean,
): void {
  const swayAmp = entityHunting ? 0.16 : 0.035;
  house.chandelier.rotation.z = Math.sin(elapsed * (entityHunting ? 3.2 : 1.1)) * swayAmp;

  // Flicker candle flames & lights organically
  house.candleFlames.forEach((f, idx) => {
    const flicker = 0.9 + Math.sin(elapsed * 14 + idx * 2.1) * 0.18;
    f.scale.set(1, flicker, 1);
  });
  house.candleLights.forEach((l, idx) => {
    l.intensity = 2.55 + Math.sin(elapsed * 9 + idx * 3.7) * 0.28;
  });

  house.relicSockets.forEach((orb, idx) => {
    const lit = idx < relicsDeposited;
    const mat = orb.material as THREE.MeshStandardMaterial;
    mat.color.setHex(lit ? 0x8cc4ff : 0x33405a);
    mat.emissive.setHex(lit ? 0x3b86ff : 0x102040);
    mat.emissiveIntensity = lit ? 1.8 : 0.15;
    orb.rotation.y = elapsed * (lit ? 2.2 : 0.4);
  });
}

function angleDelta(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Animates the cursed doll walking along a creepy Foyer patrol with smooth angle wrapping,
 * limping step bob, eerie head tilt/twitches, and freezing to stare when the player steps close.
 */
export function updateCursedDollAnimation(
  house: BuiltHouse,
  elapsed: number,
  dt: number,
  playerPos?: { x: number; z: number },
): void {
  house.dollMixer?.update(dt);

  const root = house.cursedDollRoot;
  const head = house.cursedDollHead;

  const distToPlayer = playerPos
    ? Math.hypot(playerPos.x - root.position.x, playerPos.z - root.position.z)
    : 99;

  // Sudden eerie freeze-and-stare when player gets within 4.5m
  if (playerPos && distToPlayer < 4.5) {
    const lookYaw = Math.atan2(playerPos.x - root.position.x, playerPos.z - root.position.z);
    root.rotation.y += angleDelta(root.rotation.y, lookYaw) * Math.min(1, dt * 5);
    head.position.y = 0.02 + Math.sin(elapsed * 2.4) * 0.015;
    const twitch = Math.sin(elapsed * 19) * Math.cos(elapsed * 7.3) > 0.92 ? 0.16 : 0.04;
    head.rotation.z += (twitch - head.rotation.z) * Math.min(1, dt * 6);
    return;
  }

  // Slow haunted walking patrol across the Foyer carpet
  const walkSpeed = 0.34;
  const targetX = 1.65 + Math.sin(elapsed * walkSpeed) * 1.4;
  const targetZ = 5.65 + Math.sin(elapsed * walkSpeed * 2) * 0.8;
  const dx = targetX - root.position.x;
  const dz = targetZ - root.position.z;

  root.position.x += dx * Math.min(1, dt * 2.0);
  root.position.z += dz * Math.min(1, dt * 2.0);

  if (Math.hypot(dx, dz) > 0.05) {
    const moveYaw = Math.atan2(dx, dz);
    root.rotation.y += angleDelta(root.rotation.y, moveYaw) * Math.min(1, dt * 3.2);
  }

  // Smooth limping walk bob & subtle side-to-side sway
  head.position.y = 0.02 + Math.abs(Math.sin(elapsed * 4.0)) * 0.045;
  head.rotation.z += (Math.sin(elapsed * 2.0) * 0.055 - head.rotation.z) * Math.min(1, dt * 6);
  head.rotation.x += (Math.sin(elapsed * 4.0) * 0.03 - head.rotation.x) * Math.min(1, dt * 6);
}
