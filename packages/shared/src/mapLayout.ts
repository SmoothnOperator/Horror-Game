import type { Vec3 } from './types.js';

export interface WallBox {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  height: number;
}

export interface DoorDef {
  id: string;
  x: number;
  z: number;
  width: number;
  height: number;
  axis: 'x' | 'z'; // door leaf spans along x or z when closed
}

export interface RoomZone {
  id: string;
  name: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/**
 * Shared Victorian House layout (Single Source of Truth for Three.js & Server Collisions).
 * Dimensions: 32m x 28m centered at (0, 0).
 */
export const HOUSE_BOUNDS = {
  minX: -16,
  maxX: 16,
  minZ: -14,
  maxZ: 14,
  wallHeight: 3.6,
};

export const ROOM_ZONES: RoomZone[] = [
  { id: 'foyer', name: 'Foyer & Grand Hall', minX: -6, maxX: 6, minZ: 4, maxZ: 14 },
  { id: 'living', name: 'Parlor', minX: -16, maxX: -6, minZ: 0, maxZ: 14 },
  { id: 'dining', name: 'Dining Room', minX: 6, maxX: 16, minZ: 0, maxZ: 14 },
  { id: 'corridor', name: 'Central Corridor', minX: -6, maxX: 6, minZ: -4, maxZ: 4 },
  { id: 'study', name: 'Occult Study', minX: -16, maxX: -6, minZ: -14, maxZ: 0 },
  { id: 'cellar', name: 'Cellar Vault', minX: 6, maxX: 16, minZ: -14, maxZ: 0 },
  { id: 'seance', name: 'Seance Chamber', minX: -6, maxX: 6, minZ: -14, maxZ: -4 },
];

const T = 0.35; // wall thickness
const H = HOUSE_BOUNDS.wallHeight;

function wall(id: string, x1: number, z1: number, x2: number, z2: number, height = H): WallBox {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minZ = Math.min(z1, z2);
  const maxZ = Math.max(z1, z2);
  return {
    id,
    minX: minX === maxX ? minX - T / 2 : minX,
    maxX: minX === maxX ? maxX + T / 2 : maxX,
    minZ: minZ === maxZ ? minZ - T / 2 : minZ,
    maxZ: minZ === maxZ ? maxZ + T / 2 : maxZ,
    height,
  };
}

export const HOUSE_WALLS: WallBox[] = [
  // Outer perimeter
  wall('outer_north', -16, -14, 16, -14),
  wall('outer_south', -16, 14, 16, 14),
  wall('outer_west', -16, -14, -16, 14),
  wall('outer_east', 16, -14, 16, 14),

  // West inner spine (x = -6) with doorways into Parlor (z=7..9) and Study (z=-9..-7)
  wall('west_spine_s', -6, 9, -6, 14),
  wall('west_spine_m', -6, -7, -6, 7),
  wall('west_spine_n', -6, -14, -6, -9),

  // East inner spine (x = 6) with doorways into Dining (z=7..9) and Cellar (z=-9..-7)
  wall('east_spine_s', 6, 9, 6, 14),
  wall('east_spine_m', 6, -7, 6, 7),
  wall('east_spine_n', 6, -14, 6, -9),

  // Horizontal dividers in side wings (z = 0) with pass-through doors
  wall('west_div_l', -16, 0, -12, 0),
  wall('west_div_r', -10, 0, -6, 0),
  wall('east_div_l', 6, 0, 10, 0),
  wall('east_div_r', 12, 0, 16, 0),

  // Seance Chamber south wall (z = -4) with wide archway/door (x=-1..1)
  wall('seance_s_l', -6, -4, -1, -4),
  wall('seance_s_r', 1, -4, 6, -4),

  // Foyer interior pillars/screens for creepy sightlines
  wall('foyer_p1', -3.5, 6.2, -3.5, 8.2),
  wall('foyer_p2', 3.5, 6.2, 3.5, 8.2),

  // Parlor & Dining furniture blocks (solid AABBs for hiding)
  { id: 'parlor_table', minX: -12.2, maxX: -9.8, minZ: 6.2, maxZ: 7.8, height: 1.0 },
  { id: 'dining_table', minX: 9.5, maxX: 12.5, minZ: 5.5, maxZ: 8.5, height: 1.0 },
  { id: 'study_desk', minX: -12.5, maxX: -9.5, minZ: -10.8, maxZ: -9.2, height: 1.1 },
  { id: 'cellar_crate', minX: 10.2, maxX: 12.4, minZ: -10.6, maxZ: -8.8, height: 1.6 },
];

export const HOUSE_DOORS: DoorDef[] = [
  { id: 'door_parlor', x: -6, z: 8, width: 2.0, height: 2.6, axis: 'z' },
  { id: 'door_dining', x: 6, z: 8, width: 2.0, height: 2.6, axis: 'z' },
  { id: 'door_study', x: -6, z: -8, width: 2.0, height: 2.6, axis: 'z' },
  { id: 'door_cellar', x: 6, z: -8, width: 2.0, height: 2.6, axis: 'z' },
  { id: 'door_seance', x: 0, z: -4, width: 2.0, height: 2.8, axis: 'x' },
  { id: 'door_west_wing', x: -11, z: 0, width: 2.0, height: 2.6, axis: 'x' },
  { id: 'door_east_wing', x: 11, z: 0, width: 2.0, height: 2.6, axis: 'x' },
];

export const SEANCE_CIRCLE: Vec3 = { x: 0, y: 0, z: -9.5 };
export const RECALL_BELL_POS: Vec3 = { x: 0, y: 0, z: -6.2 };
export const BREAKER_BOX_POS: Vec3 = { x: 15.2, y: 0, z: -12.6 };

export interface HidingSpotDef {
  id: string;
  label: string;
  x: number;
  z: number;
}

export const HIDING_SPOTS: HidingSpotDef[] = [
  { id: 'wardrobe_parlor', label: 'Parlor Wardrobe', x: -14.8, z: 12.2 },
  { id: 'wardrobe_dining', label: 'Dining Cabinet', x: 14.8, z: 12.2 },
  { id: 'wardrobe_study', label: 'Study Armoire', x: -14.8, z: -2.2 },
  { id: 'wardrobe_cellar', label: 'Cellar Locker', x: 14.8, z: -2.2 },
];

export const PLAYER_SPAWNS: Vec3[] = [
  { x: -1.6, y: 0, z: 11.2 },
  { x: 1.6, y: 0, z: 11.2 },
  { x: -1.6, y: 0, z: 9.2 },
  { x: 1.6, y: 0, z: 9.2 },
  { x: -2.4, y: 0, z: 10.2 },
  { x: 2.4, y: 0, z: 10.2 },
];

export const RELIC_SPAWNS: Array<{ id: string; label: string; pos: Vec3 }> = [
  { id: 'relic_locket', label: 'Silver Locket', pos: { x: -13.6, y: 0.9, z: 11.0 } },
  { id: 'relic_musicbox', label: 'Broken Music Box', pos: { x: 13.5, y: 0.9, z: 11.2 } },
  { id: 'relic_lantern', label: 'Warden Key', pos: { x: -13.5, y: 0.9, z: -12.0 } },
  { id: 'relic_mirror', label: 'Blackened Mirror', pos: { x: 13.8, y: 0.9, z: -11.8 } },
  { id: 'relic_diary', label: 'Red Journal', pos: { x: -11.0, y: 0.9, z: 3.0 } },
];

export const PATROL_WAYPOINTS: Vec3[] = [
  { x: 0, y: 0, z: 1.5 },
  { x: -11, y: 0, z: 11 },
  { x: -11, y: 0, z: -4 },
  { x: -11, y: 0, z: -12 },
  { x: 0, y: 0, z: -9 },
  { x: 11, y: 0, z: -12 },
  { x: 11, y: 0, z: -4 },
  { x: 11, y: 0, z: 11 },
  { x: 0, y: 0, z: 9 },
];

export function getDoorBox(door: DoorDef): WallBox {
  const half = door.width / 2;
  const thick = 0.2;
  if (door.axis === 'x') {
    return {
      id: door.id,
      minX: door.x - half,
      maxX: door.x + half,
      minZ: door.z - thick,
      maxZ: door.z + thick,
      height: door.height,
    };
  }
  return {
    id: door.id,
    minX: door.x - thick,
    maxX: door.x + thick,
    minZ: door.z - half,
    maxZ: door.z + half,
    height: door.height,
  };
}

/**
 * Push a circle (player/entity) out of all solid AABB walls and closed doors.
 */
export function resolveCollision(
  x: number,
  z: number,
  radius: number,
  closedDoorIds: Set<string>,
): { x: number; z: number } {
  let rx = x;
  let rz = z;

  const boxes: WallBox[] = [...HOUSE_WALLS];
  for (const door of HOUSE_DOORS) {
    if (closedDoorIds.has(door.id)) {
      boxes.push(getDoorBox(door));
    }
  }

  for (let pass = 0; pass < 2; pass++) {
    for (const b of boxes) {
      const closestX = Math.max(b.minX, Math.min(rx, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(rz, b.maxZ));
      const dx = rx - closestX;
      const dz = rz - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        if (distSq > 0.00001) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          rx += (dx / dist) * overlap;
          rz += (dz / dist) * overlap;
        } else {
          // Inside box center: push out along shallowest axis
          const penLeft = Math.abs(rx - b.minX);
          const penRight = Math.abs(b.maxX - rx);
          const penTop = Math.abs(rz - b.minZ);
          const penBottom = Math.abs(b.maxZ - rz);
          const m = Math.min(penLeft, penRight, penTop, penBottom);
          if (m === penLeft) rx = b.minX - radius;
          else if (m === penRight) rx = b.maxX + radius;
          else if (m === penTop) rz = b.minZ - radius;
          else rz = b.maxZ + radius;
        }
      }
    }
  }

  rx = Math.max(HOUSE_BOUNDS.minX + radius + 0.2, Math.min(HOUSE_BOUNDS.maxX - radius - 0.2, rx));
  rz = Math.max(HOUSE_BOUNDS.minZ + radius + 0.2, Math.min(HOUSE_BOUNDS.maxZ - radius - 0.2, rz));
  return { x: rx, z: rz };
}

export function getRoomName(x: number, z: number): string {
  for (const r of ROOM_ZONES) {
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
      return r.name;
    }
  }
  return 'Unknown Hall';
}

/**
 * Intersect a 2D ray segment (origin -> target) against all solid manor walls,
 * closed doors, and outer house bounds expanded by `margin`.
 * Reused for both 3rd-person camera pullback and authoritative revolver hitscan.
 */
export function clampRayToWalls(
  originX: number,
  originZ: number,
  targetX: number,
  targetZ: number,
  closedDoorIds: Set<string>,
  margin = 0.24,
): { x: number; z: number; hitWall: boolean; t: number } {
  const dx = targetX - originX;
  const dz = targetZ - originZ;
  if (Math.abs(dx) < 1e-7 && Math.abs(dz) < 1e-7) {
    return { x: originX, z: originZ, hitWall: false, t: 1 };
  }

  const boxes: WallBox[] = [...HOUSE_WALLS];
  for (const door of HOUSE_DOORS) {
    if (closedDoorIds.has(door.id)) {
      boxes.push(getDoorBox(door));
    }
  }

  let bestT = 1.0;
  let hitWall = false;

  for (const b of boxes) {
    const minX = b.minX - margin;
    const maxX = b.maxX + margin;
    const minZ = b.minZ - margin;
    const maxZ = b.maxZ + margin;

    // If origin is strictly inside raw unexpanded wall box, stop immediately
    if (originX > b.minX && originX < b.maxX && originZ > b.minZ && originZ < b.maxZ) {
      return { x: originX, z: originZ, hitWall: true, t: 0 };
    }

    let tMin = 0.0;
    let tMax = bestT;

    if (Math.abs(dx) < 1e-8) {
      if (originX < minX || originX > maxX) continue;
    } else {
      const invDx = 1.0 / dx;
      let t1 = (minX - originX) * invDx;
      let t2 = (maxX - originX) * invDx;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }

    if (Math.abs(dz) < 1e-8) {
      if (originZ < minZ || originZ > maxZ) continue;
    } else {
      const invDz = 1.0 / dz;
      let t1 = (minZ - originZ) * invDz;
      let t2 = (maxZ - originZ) * invDz;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tMin = Math.max(tMin, t1);
      tMax = Math.min(tMax, t2);
      if (tMin > tMax) continue;
    }

    // Ignore if origin was already slightly inside only the soft margin padding and moving out
    const insideExpanded =
      originX > minX && originX < maxX && originZ > minZ && originZ < maxZ;
    if (insideExpanded) {
      const cx = (b.minX + b.maxX) * 0.5;
      const cz = (b.minZ + b.maxZ) * 0.5;
      const movingTowardBox = dx * (cx - originX) + dz * (cz - originZ) > 0;
      if (movingTowardBox) {
        bestT = 0;
        hitWall = true;
        break;
      }
      continue;
    }

    if (tMin >= 0 && tMin < bestT) {
      bestT = Math.max(0, tMin - 0.005);
      hitWall = true;
    }
  }

  let x = originX + dx * bestT;
  let z = originZ + dz * bestT;

  const boundMinX = HOUSE_BOUNDS.minX + margin + 0.18;
  const boundMaxX = HOUSE_BOUNDS.maxX - margin - 0.18;
  const boundMinZ = HOUSE_BOUNDS.minZ + margin + 0.18;
  const boundMaxZ = HOUSE_BOUNDS.maxZ - margin - 0.18;

  if (x < boundMinX || x > boundMaxX || z < boundMinZ || z > boundMaxZ) {
    x = Math.max(boundMinX, Math.min(boundMaxX, x));
    z = Math.max(boundMinZ, Math.min(boundMaxZ, z));
    hitWall = true;
  }

  return { x, z, hitWall, t: bestT };
}

/**
 * Shortest distance from a 2D segment (ax, az)->(bx, bz) to a circle center (cx, cz).
 */
export function distanceSegmentToPoint(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
): { dist: number; closestX: number; closestZ: number; t: number } {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-8) {
    return { dist: Math.hypot(cx - ax, cz - az), closestX: ax, closestZ: az, t: 0 };
  }
  const t = Math.max(0, Math.min(1, ((cx - ax) * vx + (cz - az) * vz) / lenSq));
  const closestX = ax + vx * t;
  const closestZ = az + vz * t;
  return {
    dist: Math.hypot(cx - closestX, cz - closestZ),
    closestX,
    closestZ,
    t,
  };
}
