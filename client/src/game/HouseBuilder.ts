import * as THREE from 'three';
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
  { id: 'note_foyer_01', title: 'Warning on the Grand Stair', x: -1.6, z: -2.4 },
  { id: 'note_parlor_02', title: "Mrs. Vance's Last Entry", x: -14.8, z: -4.8 },
  { id: 'note_study_03', title: 'On The Tether', x: 0.0, z: 3.1 },
  { id: 'note_cellar_04', title: 'Three Anchors', x: -14.8, z: 4.8 },
] as const;

export interface MaterialSwapEntry {
  mesh: THREE.Mesh;
  std: THREE.MeshStandardMaterial;
  lambert: THREE.MeshLambertMaterial;
}

export interface BuiltHouse {
  group: THREE.Group;
  doorMeshes: Map<string, THREE.Group>;
  seanceRing: THREE.Mesh;
  bellMesh: THREE.Group;
  relicSockets: THREE.Mesh[];
  loreMeshes: Map<string, THREE.Mesh>;
  candleFlames: THREE.Mesh[];
  candleLights: THREE.PointLight[];
  heroLights: THREE.PointLight[];
  secondaryLights: THREE.PointLight[];
  chandelier: THREE.Group;
  wallMatStd: THREE.MeshStandardMaterial;
  wallMatLambert: THREE.MeshLambertMaterial;
  floorMatStd: THREE.MeshStandardMaterial;
  floorMatLambert: THREE.MeshLambertMaterial;
  wallMat: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
  floorMat: THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
  wallBumpMap: THREE.CanvasTexture;
  floorBumpMap: THREE.CanvasTexture;
  materialSwaps: MaterialSwapEntry[];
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

  ctx.fillStyle = '#5c4132';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#505050';
  bctx.fillRect(0, 0, 512, 512);

  const planks = 8;
  const h = 512 / planks;
  for (let i = 0; i < planks; i++) {
    const base = 92 + ((i * 17) % 24);
    ctx.fillStyle = `rgb(${base + 28}, ${base + 8}, ${base - 12})`;
    ctx.fillRect(0, i * h + 2, 512, h - 4);
    bctx.fillStyle = '#b5b5b5';
    bctx.fillRect(0, i * h + 2, 512, h - 4);

    // Fine wood grain lines
    for (let g = 0; g < 18; g++) {
      const gy = i * h + 3 + Math.random() * (h - 6);
      ctx.strokeStyle = `rgba(48, 28, 18, ${0.09 + Math.random() * 0.14})`;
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

    // Plank bevel & end seam
    ctx.fillStyle = '#3b281c';
    ctx.fillRect(0, i * h, 512, 2.5);
    bctx.fillStyle = '#111111';
    bctx.fillRect(0, i * h, 512, 3);
    const seam = (i * 137 + 60) % 460;
    ctx.fillRect(seam, i * h, 2.5, h);
    bctx.fillRect(seam, i * h, 3, h);

    // Subtle nail dots
    ctx.fillStyle = '#2f2018';
    ctx.fillRect(seam + 10, i * h + 12, 3, 3);
    ctx.fillRect(seam + 10, i * h + h - 14, 3, 3);
  }

  // Subtle aging patches
  for (let s = 0; s < 10; s++) {
    const gx = Math.random() * 512;
    const gy = Math.random() * 512;
    const gr = ctx.createRadialGradient(gx, gy, 5, gx, gy, 70);
    gr.addColorStop(0, 'rgba(35, 22, 16, 0.12)');
    gr.addColorStop(1, 'rgba(35, 22, 16, 0)');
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

  // Warm aged Victorian damask wall upper (clearly readable)
  ctx.fillStyle = '#755c54';
  ctx.fillRect(0, 0, 512, 512);
  bctx.fillStyle = '#707070';
  bctx.fillRect(0, 0, 512, 512);

  for (let x = 0; x < 512; x += 64) {
    ctx.fillStyle = 'rgba(72, 46, 40, 0.24)';
    ctx.fillRect(x, 0, 22, 340);
    ctx.fillStyle = 'rgba(218, 185, 168, 0.14)';
    ctx.fillRect(x + 28, 0, 8, 340);
    // Diamond damask motif
    ctx.strokeStyle = 'rgba(225, 194, 174, 0.22)';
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

  // Light weathering streaks near crown molding
  for (let s = 0; s < 10; s++) {
    const sx = Math.random() * 512;
    const sh = 40 + Math.random() * 100;
    const grad = ctx.createLinearGradient(sx, 0, sx, sh);
    grad.addColorStop(0, 'rgba(42, 28, 24, 0.22)');
    grad.addColorStop(1, 'rgba(42, 28, 24, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(sx - 12, 0, 24, sh);
  }

  // Carved oak wood wainscoting lower third
  ctx.fillStyle = '#523b30';
  ctx.fillRect(0, 340, 512, 172);
  ctx.fillStyle = '#876550';
  ctx.fillRect(0, 332, 512, 12);
  bctx.fillStyle = '#d0d0d0';
  bctx.fillRect(0, 332, 512, 12);
  for (let x = 24; x < 512; x += 96) {
    ctx.strokeStyle = '#6c4e3e';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, 362, 68, 118);
    bctx.strokeStyle = '#303030';
    bctx.lineWidth = 6;
    bctx.strokeRect(x, 362, 68, 118);
  }

  // Floor baseboard shadow
  ctx.fillStyle = '#32231c';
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
  ctx.fillStyle = '#8b8078';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 12; i++) {
    const gx = Math.random() * 256;
    const gy = Math.random() * 256;
    const gr = ctx.createRadialGradient(gx, gy, 4, gx, gy, 55);
    gr.addColorStop(0, 'rgba(62, 52, 46, 0.14)');
    gr.addColorStop(1, 'rgba(62, 52, 46, 0)');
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

export function buildVictorianHouse(): BuiltHouse {
  const group = new THREE.Group();

  const floorTex = createWoodFloorTextures();
  const wallTex = createDamaskWallTextures();
  const ceilTex = createPlasterCeilingTexture();

  const wallMatStd = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: wallTex.map,
    bumpMap: wallTex.bumpMap,
    bumpScale: 0.04,
    roughness: 0.88,
    metalness: 0.06,
  });
  const wallMatLambert = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    map: wallTex.map,
  });

  const floorMatStd = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: floorTex.map,
    bumpMap: floorTex.bumpMap,
    bumpScale: 0.05,
    roughness: 0.72,
    metalness: 0.12,
  });
  const floorMatLambert = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    map: floorTex.map,
  });

  const ceilingMatStd = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: ceilTex,
    roughness: 0.96,
  });
  const ceilingMatLambert = new THREE.MeshLambertMaterial({
    color: 0xffffff,
    map: ceilTex,
  });

  const trimMatStd = new THREE.MeshStandardMaterial({
    color: 0x52392b,
    roughness: 0.72,
    metalness: 0.08,
  });
  const trimMatLambert = new THREE.MeshLambertMaterial({ color: 0x52392b });

  const furnitureMatStd = new THREE.MeshStandardMaterial({
    color: 0x76523d,
    roughness: 0.62,
    metalness: 0.08,
  });
  const furnitureMatLambert = new THREE.MeshLambertMaterial({ color: 0x76523d });

  const doorMatStd = new THREE.MeshStandardMaterial({
    color: 0x82573e,
    roughness: 0.58,
    metalness: 0.12,
  });
  const doorMatLambert = new THREE.MeshLambertMaterial({ color: 0x82573e });

  const brassMatStd = new THREE.MeshStandardMaterial({
    color: 0xd4ac56,
    metalness: 0.82,
    roughness: 0.28,
  });
  const brassMatLambert = new THREE.MeshLambertMaterial({ color: 0xd4ac56 });

  const materialSwaps: MaterialSwapEntry[] = [];
  const registerSwap = (
    mesh: THREE.Mesh,
    std: THREE.MeshStandardMaterial,
    lambert: THREE.MeshLambertMaterial,
  ): THREE.Mesh => {
    materialSwaps.push({ mesh, std, lambert });
    return mesh;
  };

  const wallMat = wallMatStd;
  const floorMat = floorMatStd;
  const ceilingMat = ceilingMatStd;
  const trimMat = trimMatStd;
  const furnitureMat = furnitureMatStd;
  const doorMat = doorMatStd;
  const brassMat = brassMatStd;

  const freezeStatic = <T extends THREE.Object3D>(obj: T): T => {
    obj.matrixAutoUpdate = false;
    obj.updateMatrix();
    return obj;
  };

  const width = HOUSE_BOUNDS.maxX - HOUSE_BOUNDS.minX;
  const depth = HOUSE_BOUNDS.maxZ - HOUSE_BOUNDS.minZ;

  // Floor
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  registerSwap(floor, floorMatStd, floorMatLambert);
  group.add(freezeStatic(floor));

  // Ceiling
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), ceilingMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = HOUSE_BOUNDS.wallHeight;
  registerSwap(ceiling, ceilingMatStd, ceilingMatLambert);
  group.add(freezeStatic(ceiling));

  // Exposed oak ceiling beams for architectural depth
  for (let bz = -10; bz <= 10; bz += 5) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(width, 0.22, 0.28), trimMat);
    beam.position.set(0, HOUSE_BOUNDS.wallHeight - 0.11, bz);
    beam.castShadow = true;
    registerSwap(beam, trimMatStd, trimMatLambert);
    group.add(freezeStatic(beam));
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
    registerSwap(
      mesh,
      isFurniture ? furnitureMatStd : wallMatStd,
      isFurniture ? furnitureMatLambert : wallMatLambert,
    );
    group.add(freezeStatic(mesh));
  }

  // Detailed Victorian doors with recessed panel, brighter trim frame + brass doorknob
  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x9c7258,
    roughness: 0.58,
    metalness: 0.1,
  });
  const frameMatLambert = new THREE.MeshLambertMaterial({ color: 0x9c7258 });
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
    registerSwap(leaf, doorMatStd, doorMatLambert);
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
    registerSwap(lintel, frameMat, frameMatLambert);
    group.add(freezeStatic(lintel));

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
      registerSwap(jamb, frameMat, frameMatLambert);
      group.add(freezeStatic(jamb));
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
  const heroLights: THREE.PointLight[] = [];
  const secondaryLights: THREE.PointLight[] = [];
  heroLights.push(circleGlow);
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

  // Warm foyer ceiling light (covers spawn and main hall entrance clearly; disabled on Ultra Low)
  const foyerLight = new THREE.PointLight(0xffdfb8, 2.5, 22);
  foyerLight.position.set(0.6, 3.0, 8.8);
  group.add(foyerLight);
  heroLights.push(foyerLight);

  // Soft daylight/moonlight spill at front entrance (secondary on low-end GPUs)
  const moonLight = new THREE.PointLight(0xb2ccff, 1.15, 16);
  moonLight.position.set(0, 2.7, 13.4);
  group.add(moonLight);
  secondaryLights.push(moonLight);

  // Red carpet runner leading from Foyer toward Seance Chamber
  const carpetMatStd = new THREE.MeshStandardMaterial({ color: 0x7a2428, roughness: 0.94 });
  const carpetMatLambert = new THREE.MeshLambertMaterial({ color: 0x7a2428 });
  const carpet = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 19.5),
    carpetMatStd,
  );
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.set(0, 0.014, 3.2);
  carpet.receiveShadow = true;
  registerSwap(carpet, carpetMatStd, carpetMatLambert);
  group.add(freezeStatic(carpet));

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
  const cLight = new THREE.PointLight(0xffdcac, 2.8, 22);
  cLight.position.y = -1.1;
  chandelier.add(cLight);
  heroLights.push(cLight);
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
  const canvasMat = new THREE.MeshStandardMaterial({ color: 0x523f40, roughness: 0.82 });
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
    pGroup.updateMatrixWorld(true);
    pGroup.traverse((c) => {
      c.matrixAutoUpdate = false;
      c.updateMatrix();
    });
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
    registerSwap(cab, furnitureMatStd, furnitureMatLambert);
    group.add(freezeStatic(cab));
  }

  // Cellar Breaker Box (emissive LED panel keeps it visible without an extra dynamic light on Smooth tier)
  const breakerBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.72, 0.25),
    new THREE.MeshStandardMaterial({ color: 0x4f5a63, metalness: 0.7, roughness: 0.34 }),
  );
  breakerBox.position.set(BREAKER_BOX_POS.x, 1.4, BREAKER_BOX_POS.z);
  group.add(freezeStatic(breakerBox));
  const breakerLedDot = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x4eff7a }),
  );
  breakerLedDot.position.set(BREAKER_BOX_POS.x - 0.23, 1.5, BREAKER_BOX_POS.z);
  group.add(freezeStatic(breakerLedDot));
  const breakerLed = new THREE.PointLight(0x4eff7a, 1.2, 4.5);
  breakerLed.position.set(BREAKER_BOX_POS.x - 0.3, 1.45, BREAKER_BOX_POS.z);
  group.add(breakerLed);
  secondaryLights.push(breakerLed);

  return {
    group,
    doorMeshes,
    seanceRing,
    bellMesh,
    relicSockets,
    loreMeshes,
    candleFlames,
    candleLights,
    heroLights,
    secondaryLights,
    chandelier,
    wallMatStd,
    wallMatLambert,
    floorMatStd,
    floorMatLambert,
    wallMat,
    floorMat,
    wallBumpMap: wallTex.bumpMap,
    floorBumpMap: floorTex.bumpMap,
    materialSwaps,
  };
}

/**
 * Switches all large architectural surfaces between PBR MeshStandardMaterial
 * and fast MeshLambertMaterial so low-end integrated GPUs get 3x-5x faster fragment shading.
 */
export function setHouseShaderMode(house: BuiltHouse, usePbr: boolean): void {
  const prevWallColor = house.wallMat.color.getHex();
  const prevFloorColor = house.floorMat.color.getHex();

  for (const entry of house.materialSwaps) {
    const target = usePbr ? entry.std : entry.lambert;
    if (entry.mesh.material !== target) {
      entry.mesh.material = target;
    }
  }

  house.wallMat = usePbr ? house.wallMatStd : house.wallMatLambert;
  house.floorMat = usePbr ? house.floorMatStd : house.floorMatLambert;
  house.wallMat.color.setHex(prevWallColor);
  house.floorMat.color.setHex(prevFloorColor);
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
