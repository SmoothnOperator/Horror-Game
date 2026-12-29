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
  { id: 'note_foyer_01', title: 'Warning on the Front Door', x: 3.1, z: 12.2 },
  { id: 'note_parlor_02', title: "Mrs. Vance's Last Entry", x: -11.0, z: 6.2 },
  { id: 'note_study_03', title: 'On The Tether', x: -11.0, z: -8.6 },
  { id: 'note_cellar_04', title: 'Three Anchors', x: 11.2, z: -7.8 },
] as const;

export interface BuiltHouse {
  group: THREE.Group;
  doorMeshes: Map<string, THREE.Mesh>;
  seanceRing: THREE.Mesh;
  bellMesh: THREE.Group;
  relicSockets: THREE.Mesh[];
  loreMeshes: Map<string, THREE.Mesh>;
  chandelier: THREE.Group;
  wallMat: THREE.MeshStandardMaterial;
  floorMat: THREE.MeshStandardMaterial;
}

function createWoodFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#241a16';
  ctx.fillRect(0, 0, 256, 256);
  const planks = 8;
  const h = 256 / planks;
  for (let i = 0; i < planks; i++) {
    const shade = 26 + ((i * 17) % 18);
    ctx.fillStyle = `rgb(${shade + 12}, ${shade + 2}, ${shade - 4})`;
    ctx.fillRect(0, i * h + 1, 256, h - 2);
    ctx.fillStyle = '#120c0a';
    ctx.fillRect(0, i * h, 256, 1.5);
    const seam = (i * 73) % 240;
    ctx.fillRect(seam, i * h, 1.5, h);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 7);
  return tex;
}

function createWallpaperTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#332928';
  ctx.fillRect(0, 0, 256, 256);
  // Subtle Victorian vertical stripes & wear
  for (let x = 0; x < 256; x += 32) {
    ctx.fillStyle = 'rgba(20, 12, 12, 0.28)';
    ctx.fillRect(x, 0, 10, 256);
    ctx.fillStyle = 'rgba(130, 96, 86, 0.08)';
    ctx.fillRect(x + 14, 0, 4, 256);
  }
  // Lower wainscoting panel
  ctx.fillStyle = '#201816';
  ctx.fillRect(0, 180, 256, 76);
  ctx.fillStyle = '#473632';
  ctx.fillRect(0, 176, 256, 6);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 1);
  return tex;
}

export function buildVictorianHouse(): BuiltHouse {
  const group = new THREE.Group();

  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: createWallpaperTexture(),
    roughness: 0.92,
    metalness: 0.04,
  });

  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: createWoodFloorTexture(),
    roughness: 0.88,
    metalness: 0.05,
  });

  const ceilingMat = new THREE.MeshStandardMaterial({
    color: 0x1a1617,
    roughness: 0.95,
  });

  const furnitureMat = new THREE.MeshStandardMaterial({
    color: 0x452d22,
    roughness: 0.78,
  });

  const doorMat = new THREE.MeshStandardMaterial({
    color: 0x523426,
    roughness: 0.72,
    metalness: 0.12,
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

  // Interactive doors
  const doorMeshes = new Map<string, THREE.Mesh>();
  for (const d of HOUSE_DOORS) {
    const geo =
      d.axis === 'x'
        ? new THREE.BoxGeometry(d.width, d.height, 0.18)
        : new THREE.BoxGeometry(0.18, d.height, d.width);
    const mesh = new THREE.Mesh(geo, doorMat);
    mesh.position.set(d.x, d.height / 2, d.z);
    mesh.userData = { closedX: d.x, closedZ: d.z, axis: d.axis };
    group.add(mesh);
    doorMeshes.set(d.id, mesh);
  }

  // Seance Circle in Seance Chamber
  const seanceRing = new THREE.Mesh(
    new THREE.RingGeometry(1.5, 2.05, 48),
    new THREE.MeshBasicMaterial({
      color: 0xd94646,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    }),
  );
  seanceRing.rotation.x = -Math.PI / 2;
  seanceRing.position.set(SEANCE_CIRCLE.x, 0.03, SEANCE_CIRCLE.z);
  group.add(seanceRing);

  const circleGlow = new THREE.PointLight(0xd94646, 3.0, 9);
  circleGlow.position.set(SEANCE_CIRCLE.x, 1.2, SEANCE_CIRCLE.z);
  group.add(circleGlow);

  // Small ritual candles around circle
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const candle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.07, 0.28, 8),
      new THREE.MeshStandardMaterial({ color: 0xe6dac3 }),
    );
    candle.position.set(
      SEANCE_CIRCLE.x + Math.cos(angle) * 2.1,
      0.14,
      SEANCE_CIRCLE.z + Math.sin(angle) * 2.1,
    );
    group.add(candle);
  }

  // Recall Bell pedestal
  const bellMesh = new THREE.Group();
  const stand = new THREE.Mesh(
    new THREE.CylinderGeometry(0.24, 0.3, 1.05, 12),
    new THREE.MeshStandardMaterial({ color: 0x3b2820 }),
  );
  stand.position.y = 0.52;
  bellMesh.add(stand);

  const bell = new THREE.Mesh(
    new THREE.ConeGeometry(0.22, 0.32, 16),
    new THREE.MeshStandardMaterial({
      color: 0xd4a942,
      metalness: 0.85,
      roughness: 0.25,
      emissive: 0x3b2a08,
    }),
  );
  bell.position.y = 1.22;
  bellMesh.add(bell);
  bellMesh.position.set(RECALL_BELL_POS.x, 0, RECALL_BELL_POS.z);
  group.add(bellMesh);

  // Warm dim foyer ceiling light
  const foyerLight = new THREE.PointLight(0xffb677, 1.8, 16);
  foyerLight.position.set(0, 3.1, 9.5);
  group.add(foyerLight);

  // Red carpet runner leading from Foyer toward Seance Chamber (visual signposting)
  const carpet = new THREE.Mesh(
    new THREE.PlaneGeometry(1.75, 19.5),
    new THREE.MeshStandardMaterial({ color: 0x4b1518, roughness: 0.96 }),
  );
  carpet.rotation.x = -Math.PI / 2;
  carpet.position.set(0, 0.015, 3.2);
  group.add(carpet);

  // Swinging overhead chandelier in Central Corridor
  const chandelier = new THREE.Group();
  const chain = new THREE.Mesh(
    new THREE.CylinderGeometry(0.03, 0.03, 0.95, 6),
    new THREE.MeshStandardMaterial({ color: 0x222022, metalness: 0.8 }),
  );
  chain.position.y = -0.45;
  chandelier.add(chain);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.52, 0.04, 8, 20),
    new THREE.MeshStandardMaterial({ color: 0x8f6b32, metalness: 0.85, roughness: 0.35 }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = -0.95;
  chandelier.add(ring);
  const cLight = new THREE.PointLight(0xffcc88, 1.5, 13);
  cLight.position.y = -1.1;
  chandelier.add(cLight);
  chandelier.position.set(0, HOUSE_BOUNDS.wallHeight, 0.5);
  group.add(chandelier);

  // Parlor fireplace warm ember glow
  const emberGlow = new THREE.PointLight(0xff5a22, 1.9, 10);
  emberGlow.position.set(-15.1, 0.7, 7.0);
  group.add(emberGlow);

  // Framed vintage portraits along Central Corridor
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x5c4223, metalness: 0.4, roughness: 0.5 });
  const canvasMat = new THREE.MeshStandardMaterial({ color: 0x272022, roughness: 0.9 });
  for (const [px, pz, ry] of [
    [-5.78, 1.5, Math.PI / 2],
    [5.78, 1.5, -Math.PI / 2],
    [-5.78, -1.5, Math.PI / 2],
    [5.78, -1.5, -Math.PI / 2],
  ] as const) {
    const pGroup = new THREE.Group();
    pGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.25, 0.08), frameMat));
    const art = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 1.02), canvasMat);
    art.position.z = 0.045;
    pGroup.add(art);
    pGroup.position.set(px, 1.95, pz);
    pGroup.rotation.y = ry;
    group.add(pGroup);
  }

  // Three Relic Pedestal Sockets around the Seance Circle (glow as relics are anchored)
  const relicSockets: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const ang = -Math.PI / 2 + (i - 1) * 1.15;
    const sx = SEANCE_CIRCLE.x + Math.cos(ang) * 2.55;
    const sz = SEANCE_CIRCLE.z + Math.sin(ang) * 2.55;
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.28, 0.85, 8),
      new THREE.MeshStandardMaterial({ color: 0x2b242a, roughness: 0.8 }),
    );
    ped.position.set(sx, 0.42, sz);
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

  // Collectible glowing parchment lore notes inside the house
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

  // Tall wooden hiding wardrobes in corners of the 4 main wings
  const wardrobeMat = new THREE.MeshStandardMaterial({ color: 0x2e1f18, roughness: 0.85 });
  for (const h of HIDING_SPOTS) {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.25, 0.85), wardrobeMat);
    cab.position.set(h.x, 1.12, h.z);
    group.add(cab);
  }

  // Cellar Breaker Box (toggleable power switch)
  const breakerBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.45, 0.72, 0.25),
    new THREE.MeshStandardMaterial({ color: 0x3b4248, metalness: 0.7, roughness: 0.35 }),
  );
  breakerBox.position.set(BREAKER_BOX_POS.x, 1.4, BREAKER_BOX_POS.z);
  group.add(breakerBox);
  const breakerLed = new THREE.PointLight(0x4eff7a, 1.1, 4.5);
  breakerLed.position.set(BREAKER_BOX_POS.x - 0.3, 1.45, BREAKER_BOX_POS.z);
  group.add(breakerLed);

  return { group, doorMeshes, seanceRing, bellMesh, relicSockets, loreMeshes, chandelier, wallMat, floorMat };
}

export function syncHouseVisuals(
  house: BuiltHouse,
  relicsDeposited: number,
  elapsed: number,
  entityHunting: boolean,
): void {
  const swayAmp = entityHunting ? 0.16 : 0.035;
  house.chandelier.rotation.z = Math.sin(elapsed * (entityHunting ? 3.2 : 1.1)) * swayAmp;

  house.relicSockets.forEach((orb, idx) => {
    const lit = idx < relicsDeposited;
    const mat = orb.material as THREE.MeshStandardMaterial;
    mat.color.setHex(lit ? 0x8cc4ff : 0x33405a);
    mat.emissive.setHex(lit ? 0x3b86ff : 0x102040);
    mat.emissiveIntensity = lit ? 1.8 : 0.15;
    orb.rotation.y = elapsed * (lit ? 2.2 : 0.4);
  });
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
