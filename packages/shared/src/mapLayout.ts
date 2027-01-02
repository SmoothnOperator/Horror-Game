import {
  FLOOR3_BOUNDS,
  FLOOR3_DOORS,
  FLOOR3_WALLS,
  type Floor3DoorDef,
} from './floor3Data.js';
import type { Vec3 } from './types.js';

export { FLOOR3_BOUNDS, FLOOR3_DOORS, FLOOR3_WALLS, type Floor3DoorDef };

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
 * Shared Halcyon Vale Castle Hotel — Third Floor layout (Sheet A-104 / third_floor.glb).
 * Single Source of Truth for Three.js client & multiplayer server collisions.
 * Dimensions: ~38m x 20m centered at (0, 0), walking floor at Y = 0, ceiling at Y = 3.2.
 */
export const HOUSE_BOUNDS = FLOOR3_BOUNDS;

export const ROOM_ZONES: RoomZone[] = [
  { id: 'crossing', name: 'Central Crossing', minX: -2.6, maxX: 2.6, minZ: -1.0, maxZ: 1.0 },
  { id: 'balcony', name: 'Overlook Balcony', minX: -3.0, maxX: 3.0, minZ: 7.4, maxZ: 10.0 },
  { id: 'gallery', name: 'Upper Gallery', minX: -2.6, maxX: 2.6, minZ: 1.0, maxZ: 7.4 },
  { id: 'grand_stairs', name: 'Grand Stairs Landing', minX: -2.6, maxX: 2.6, minZ: -9.8, maxZ: -1.0 },
  { id: 'housekeeping', name: 'Housekeeping', minX: 6.6, maxX: 8.8, minZ: -4.6, maxZ: -1.0 },
  { id: 'lift_lobby', name: 'Lift Lobby', minX: 2.6, maxX: 6.6, minZ: -4.6, maxZ: -1.0 },
  { id: 'west_corridor', name: 'West Corridor', minX: -13.8, maxX: -2.6, minZ: -1.0, maxZ: 1.0 },
  { id: 'east_corridor', name: 'East Corridor', minX: 2.6, maxX: 13.8, minZ: -1.0, maxZ: 1.0 },
  { id: 'suite_301', name: 'Royal Turret Suite 301', minX: -19.0, maxX: -12.4, minZ: -10.0, maxZ: -1.0 },
  { id: 'suite_302', name: 'Suite 302', minX: -12.4, maxX: -7.7, minZ: -7.6, maxZ: -1.0 },
  { id: 'suite_303', name: 'Suite 303', minX: -7.7, maxX: -2.6, minZ: -7.6, maxZ: -1.0 },
  { id: 'suite_304', name: 'Suite 304', minX: 8.8, maxX: 12.4, minZ: -7.6, maxZ: -1.0 },
  { id: 'suite_305', name: 'Tower Suite 305', minX: 12.4, maxX: 19.0, minZ: -10.0, maxZ: -1.0 },
  { id: 'suite_306', name: 'Grand Suite 306', minX: -19.0, maxX: -7.7, minZ: 1.0, maxZ: 10.0 },
  { id: 'suite_307', name: 'Suite 307', minX: -7.7, maxX: -2.6, minZ: 1.0, maxZ: 7.6 },
  { id: 'suite_308', name: 'Suite 308', minX: 2.6, maxX: 7.5, minZ: 1.0, maxZ: 7.6 },
  { id: 'suite_309', name: 'Suite 309', minX: 7.5, maxX: 12.4, minZ: 1.0, maxZ: 7.6 },
  { id: 'suite_310', name: 'Tower Suite 310', minX: 12.4, maxX: 19.0, minZ: 1.0, maxZ: 10.0 },
];

export const HOUSE_WALLS: WallBox[] = FLOOR3_WALLS;

export const HOUSE_DOORS: DoorDef[] = FLOOR3_DOORS;

export const DEFAULT_OPEN_DOOR_IDS: ReadonlySet<string> = new Set([
  'door_double_lift_lobby',
  'door_double_grand_stair_lift_lobby',
]);

export const DEFAULT_LOCKED_DOOR_IDS: ReadonlySet<string> = new Set(
  FLOOR3_DOORS.filter((d) => d.lockedByDefault).map((d) => d.id),
);

export const SEANCE_CIRCLE: Vec3 = { x: 0, y: 0, z: 4.1 };
export const RECALL_BELL_POS: Vec3 = { x: 0, y: 0, z: -2.5 };
export const BREAKER_BOX_POS: Vec3 = { x: 7.6, y: 0, z: -2.8 };

export interface HidingSpotDef {
  id: string;
  label: string;
  x: number;
  z: number;
}

export const HIDING_SPOTS: HidingSpotDef[] = [
  { id: 'closet_302', label: 'Suite 302 Closet', x: -11.6, z: -2.2 },
  { id: 'closet_303', label: 'Suite 303 Closet', x: -3.6, z: -2.2 },
  { id: 'closet_307', label: 'Suite 307 Closet', x: -3.6, z: 2.2 },
  { id: 'closet_309', label: 'Suite 309 Closet', x: 11.5, z: 2.2 },
];

export const PLAYER_SPAWNS: Vec3[] = [
  { x: 0, y: 0, z: 1.9 },
  { x: -1.0, y: 0, z: 0.0 },
  { x: 1.0, y: 0, z: 0.0 },
  { x: 0, y: 0, z: 0.0 },
  { x: -1.0, y: 0, z: 1.9 },
  { x: 1.0, y: 0, z: 1.9 },
];

export const RELIC_SPAWNS: Array<{ id: string; label: string; pos: Vec3 }> = [
  { id: 'relic_locket', label: 'Silver Locket', pos: { x: -15.5, y: 0.9, z: -6.6 } },
  { id: 'relic_musicbox', label: 'Broken Music Box', pos: { x: 15.5, y: 0.9, z: -6.6 } },
  { id: 'relic_lantern', label: 'Warden Key', pos: { x: -15.5, y: 0.9, z: 6.6 } },
  { id: 'relic_mirror', label: 'Blackened Mirror', pos: { x: 15.5, y: 0.9, z: 6.6 } },
  { id: 'relic_diary', label: 'Red Journal', pos: { x: 10.6, y: 0.9, z: -4.5 } },
];

export const PATROL_WAYPOINTS: Vec3[] = [
  { x: 0, y: 0, z: 0 },
  { x: -8.0, y: 0, z: 0 },
  { x: -13.0, y: 0, z: 0 },
  { x: 0, y: 0, z: 4.1 },
  { x: 0, y: 0, z: -2.6 },
  { x: 4.65, y: 0, z: -2.85 },
  { x: 8.0, y: 0, z: 0 },
  { x: 13.0, y: 0, z: 0 },
  { x: -5.3, y: 0, z: -5.2 },
  { x: 5.15, y: 0, z: 5.2 },
];

export function isFloor3DoorId(id: string): boolean {
  return id.startsWith('door_suite_') || id === 'door_double_lift_lobby' || id === 'door_double_overlook_balcony';
}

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

  for (let pass = 0; pass < 3; pass++) {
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
  return 'Third Floor Hall';
}

/**
 * Intersect a 2D ray segment (origin -> target) against all solid floor walls,
 * closed doors, and outer floor bounds expanded by `margin`.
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
