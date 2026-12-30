import {
  PATROL_WAYPOINTS,
  resolveCollision,
  type Difficulty,
  type EntityAIState,
  type EntityState,
  type PlayerState,
  type Vec3,
} from '@tether/shared';
import { findPathAStar } from './pathfinding.js';

export interface NoiseEvent {
  x: number;
  z: number;
  radius: number;
  intensity: number;
}

export class EntityAI {
  public state: EntityState;
  private waypointIndex = 0;
  private stateTimer = 0;
  private repathTimer = 0;
  private path: Vec3[] = [];
  private lastHeard: { x: number; z: number } | null = null;
  private readonly patrolSpeed: number;
  private readonly huntSpeed: number;

  constructor(difficulty: Difficulty) {
    const speedTable: Record<Difficulty, { patrol: number; hunt: number }> = {
      story: { patrol: 1.5, hunt: 3.1 },
      normal: { patrol: 2.1, hunt: 4.25 },
      hard: { patrol: 2.5, hunt: 4.8 },
      nightmare: { patrol: 2.9, hunt: 5.3 },
      insanity: { patrol: 3.2, hunt: 5.7 },
      endless: { patrol: 3.0, hunt: 5.5 },
    };
    const cfg = speedTable[difficulty] ?? speedTable.normal;
    this.patrolSpeed = cfg.patrol;
    this.huntSpeed = cfg.hunt;
    const start = PATROL_WAYPOINTS[5] ?? PATROL_WAYPOINTS[0]; // Deep Cellar Vault so EMF is calm at Foyer spawn
    this.state = {
      x: start.x,
      y: 0,
      z: start.z,
      yaw: 0,
      aiState: 'dormant',
      realm: 'veil',
      targetPlayerId: null,
    };
    this.stateTimer = 8.0;
  }

  public notifyNoise(event: NoiseEvent): void {
    const dist = Math.hypot(event.x - this.state.x, event.z - this.state.z);
    if (dist <= event.radius) {
      this.lastHeard = { x: event.x, z: event.z };
      if (this.state.aiState === 'patrol' || this.state.aiState === 'dormant') {
        this.transition('investigate', 8.0);
      }
    }
  }

  public triggerCooldown(seconds = 6.0): void {
    this.state.targetPlayerId = null;
    this.lastHeard = null;
    this.transition('cooldown', seconds);
  }

  public tick(
    dt: number,
    players: PlayerState[],
    closedDoorIds: Set<string>,
  ): { stateChanged: boolean; caughtPlayerIds: string[] } {
    const prevState = this.state.aiState;
    this.stateTimer -= dt;
    const caughtPlayerIds: string[] = [];

    const veilPlayers = players.filter((p) => p.alive && p.realm === 'veil');
    const huntPool = veilPlayers.length > 0 ? veilPlayers : players.filter((p) => p.alive);

    // Detection check (stronger in The Veil or when player's lantern is on)
    let closestTarget: PlayerState | null = null;
    let closestDist = Infinity;
    for (const p of huntPool) {
      if (p.hidingSpotId) continue; // Hidden inside wardrobe
      const dist = Math.hypot(p.x - this.state.x, p.z - this.state.z);
      const detectRange =
        p.realm === 'veil'
          ? p.lanternOn
            ? 11.5
            : 6.5
          : p.sprinting
            ? 5.5
            : 3.0;
      if (dist <= detectRange && dist < closestDist) {
        closestDist = dist;
        closestTarget = p;
      }
    }

    switch (this.state.aiState) {
      case 'dormant':
        if (this.stateTimer <= 0) {
          this.transition('patrol', 18.0);
        }
        break;

      case 'cooldown':
        if (this.stateTimer <= 0) {
          this.transition('patrol', 15.0);
        }
        break;

      case 'patrol': {
        if (closestTarget && closestTarget.realm === 'veil') {
          this.state.targetPlayerId = closestTarget.id;
          this.state.realm = closestTarget.realm;
          this.transition('hunt', 14.0);
          break;
        }
        const wp = PATROL_WAYPOINTS[this.waypointIndex];
        const moved = this.moveToward(wp.x, wp.z, this.patrolSpeed, dt, closedDoorIds);
        if (moved.dist < 0.8) {
          this.waypointIndex = (this.waypointIndex + 1) % PATROL_WAYPOINTS.length;
        }
        break;
      }

      case 'investigate': {
        if (closestTarget) {
          this.state.targetPlayerId = closestTarget.id;
          this.state.realm = closestTarget.realm;
          this.transition('hunt', 12.0);
          break;
        }
        if (this.lastHeard) {
          const moved = this.moveToward(
            this.lastHeard.x,
            this.lastHeard.z,
            this.patrolSpeed * 1.25,
            dt,
            closedDoorIds,
          );
          if (moved.dist < 1.0 || this.stateTimer <= 0) {
            this.lastHeard = null;
            this.transition('patrol', 16.0);
          }
        } else if (this.stateTimer <= 0) {
          this.transition('patrol', 16.0);
        }
        break;
      }

      case 'hunt': {
        const target =
          players.find((p) => p.id === this.state.targetPlayerId && p.alive) ?? closestTarget;
        if (!target || this.stateTimer <= 0) {
          this.triggerCooldown(5.5);
          break;
        }
        this.state.targetPlayerId = target.id;
        this.state.realm = target.realm;
        const moved = this.moveToward(target.x, target.z, this.huntSpeed, dt, closedDoorIds);
        if (moved.dist < 1.15) {
          caughtPlayerIds.push(target.id);
          this.triggerCooldown(6.5);
        }
        break;
      }
    }

    return {
      stateChanged: prevState !== this.state.aiState,
      caughtPlayerIds,
    };
  }

  private transition(next: EntityAIState, durationSec: number): void {
    this.state.aiState = next;
    this.stateTimer = durationSec;
    this.repathTimer = 0;
    this.path = [];
  }

  private moveToward(
    tx: number,
    tz: number,
    speed: number,
    dt: number,
    closedDoorIds: Set<string>,
  ): { dist: number } {
    const goalDist = Math.hypot(tx - this.state.x, tz - this.state.z);
    if (goalDist <= 0.1) return { dist: goalDist };

    this.repathTimer -= dt;
    if (this.path.length === 0 || this.repathTimer <= 0) {
      this.path = findPathAStar(this.state.x, this.state.z, tx, tz);
      this.repathTimer = 0.55;
    }

    const nextNode = this.path[0] ?? { x: tx, y: 0, z: tz };
    const dx = nextNode.x - this.state.x;
    const dz = nextNode.z - this.state.z;
    const stepDist = Math.hypot(dx, dz);

    if (stepDist < 0.45 && this.path.length > 1) {
      this.path.shift();
    }

    if (stepDist > 0.01) {
      const step = Math.min(stepDist, speed * dt);
      const nx = this.state.x + (dx / stepDist) * step;
      const nz = this.state.z + (dz / stepDist) * step;
      const resolved = resolveCollision(nx, nz, 0.5, closedDoorIds);
      this.state.x = resolved.x;
      this.state.z = resolved.z;
      this.state.yaw = Math.atan2(dx, dz);
    }
    return { dist: goalDist };
  }
}
