import { HOUSE_BOUNDS, HOUSE_WALLS, type Vec3 } from '@tether/shared';

const CELL_SIZE = 0.5;
const GRID_MIN_X = HOUSE_BOUNDS.minX;
const GRID_MIN_Z = HOUSE_BOUNDS.minZ;
const COLS = Math.ceil((HOUSE_BOUNDS.maxX - HOUSE_BOUNDS.minX) / CELL_SIZE);
const ROWS = Math.ceil((HOUSE_BOUNDS.maxZ - HOUSE_BOUNDS.minZ) / CELL_SIZE);

const blockedGrid: Uint8Array = buildWalkabilityGrid();

function buildWalkabilityGrid(): Uint8Array {
  const grid = new Uint8Array(COLS * ROWS);
  const pad = 0.08;
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const wx = GRID_MIN_X + (c + 0.5) * CELL_SIZE;
      const wz = GRID_MIN_Z + (r + 0.5) * CELL_SIZE;
      for (const w of HOUSE_WALLS) {
        if (
          wx >= w.minX - pad &&
          wx <= w.maxX + pad &&
          wz >= w.minZ - pad &&
          wz <= w.maxZ + pad
        ) {
          grid[r * COLS + c] = 1;
          break;
        }
      }
    }
  }
  return grid;
}

function worldToCell(x: number, z: number): { c: number; r: number } {
  return {
    c: Math.max(0, Math.min(COLS - 1, Math.floor((x - GRID_MIN_X) / CELL_SIZE))),
    r: Math.max(0, Math.min(ROWS - 1, Math.floor((z - GRID_MIN_Z) / CELL_SIZE))),
  };
}

function cellToWorld(c: number, r: number): { x: number; z: number } {
  return {
    x: GRID_MIN_X + (c + 0.5) * CELL_SIZE,
    z: GRID_MIN_Z + (r + 0.5) * CELL_SIZE,
  };
}

function findNearestWalkable(c: number, r: number): { c: number; r: number } {
  if (!blockedGrid[r * COLS + c]) return { c, r };
  for (let radius = 1; radius <= 4; radius++) {
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && !blockedGrid[nr * COLS + nc]) {
          return { c: nc, r: nr };
        }
      }
    }
  }
  return { c, r };
}

/**
 * Grid A* pathfinding across the shared Victorian house layout (walls & furniture).
 * Returns world-space waypoints from start to goal (excluding the start cell itself).
 */
export function findPathAStar(startX: number, startZ: number, goalX: number, goalZ: number): Vec3[] {
  const s = findNearestWalkable(worldToCell(startX, startZ).c, worldToCell(startX, startZ).r);
  const g = findNearestWalkable(worldToCell(goalX, goalZ).c, worldToCell(goalX, goalZ).r);

  if (s.c === g.c && s.r === g.r) return [{ x: goalX, y: 0, z: goalZ }];

  const total = COLS * ROWS;
  const gScore = new Float32Array(total).fill(Infinity);
  const fScore = new Float32Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const openSet: number[] = [];

  const startIdx = s.r * COLS + s.c;
  const goalIdx = g.r * COLS + g.c;

  gScore[startIdx] = 0;
  fScore[startIdx] = Math.hypot(g.c - s.c, g.r - s.r);
  openSet.push(startIdx);

  const dirs = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
  ];

  let iterations = 0;
  while (openSet.length > 0 && iterations++ < 10000) {
    let bestPos = 0;
    let current = openSet[0];
    let bestF = fScore[current];
    for (let i = 1; i < openSet.length; i++) {
      const idx = openSet[i];
      if (fScore[idx] < bestF) {
        bestF = fScore[idx];
        current = idx;
        bestPos = i;
      }
    }

    if (current === goalIdx) {
      const path: Vec3[] = [];
      let cur = current;
      while (cur !== -1 && cur !== startIdx) {
        const cr = Math.floor(cur / COLS);
        const cc = cur % COLS;
        const w = cellToWorld(cc, cr);
        path.push({ x: w.x, y: 0, z: w.z });
        cur = cameFrom[cur];
      }
      path.reverse();
      return path;
    }

    openSet.splice(bestPos, 1);
    closed[current] = 1;

    const cr = Math.floor(current / COLS);
    const cc = current % COLS;

    for (const [dc, dr, cost] of dirs) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= COLS || nr < 0 || nr >= ROWS) continue;
      const nextIdx = nr * COLS + nc;
      if (closed[nextIdx] || blockedGrid[nextIdx]) continue;

      const tentativeG = gScore[current] + cost;
      if (tentativeG < gScore[nextIdx]) {
        cameFrom[nextIdx] = current;
        gScore[nextIdx] = tentativeG;
        fScore[nextIdx] = tentativeG + Math.hypot(g.c - nc, g.r - nr);
        if (!openSet.includes(nextIdx)) openSet.push(nextIdx);
      }
    }
  }

  return [{ x: goalX, y: 0, z: goalZ }];
}
