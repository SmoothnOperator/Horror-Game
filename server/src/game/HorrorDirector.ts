import { HOUSE_DOORS, type DoorState, type PlayerState } from '@tether/shared';

export interface ScareEvent {
  kind: 'whisper' | 'door_slam' | 'shadow_runner' | 'lightning_flash';
  message: string;
  x?: number;
  y?: number;
  z?: number;
  doorIdToSlam?: string;
}

const AMBIENT_WHISPERS = [
  'Three sharp knocks echo from inside the Parlor wall...',
  'The grandfather clock strikes once from nowhere.',
  'Cold air brushes the back of your neck.',
  'A floorboard creaks directly behind the archway.',
  'Someone whispers your name from the Occult Study.',
  'A faint lullaby drifts down from the ceiling rafters.',
];

/**
 * Procedural Horror Director (Left-4-Dead style pacing).
 * Tracks team tension and schedules synced ambient scares without spamming.
 */
export class HorrorDirector {
  public tension = 0; // 0..100
  private cooldownSec = 24; // first-24s breathing room after spawn
  private scareCount = 0;
  private lastWhisperIdx = -1;

  public tick(
    dt: number,
    elapsedSec: number,
    players: PlayerState[],
    doors: DoorState[],
    relicsDeposited: number,
    entityDistToNearest: number,
  ): ScareEvent | null {
    const alive = players.filter((p) => p.alive);
    if (alive.length === 0) return null;

    const avgSanity = alive.reduce((sum, p) => sum + p.sanity, 0) / alive.length;
    const veilCount = alive.filter((p) => p.realm === 'veil').length;
    const proximityStress = Math.max(0, 100 - entityDistToNearest * 6);

    const targetTension = Math.min(
      100,
      (100 - avgSanity) * 0.45 +
        veilCount * 16 +
        relicsDeposited * 14 +
        proximityStress * 0.35,
    );
    this.tension += (targetTension - this.tension) * Math.min(1, dt * 0.5);

    this.cooldownSec -= dt;
    if (elapsedSec < 20 || this.cooldownSec > 0) return null;

    // Higher tension shortens quiet windows, but keeps minimum pacing gap
    const nextMin = Math.max(11, 28 - this.tension * 0.14);
    this.cooldownSec = nextMin + Math.random() * 10;
    this.scareCount += 1;

    // 25% chance: sudden lightning flash illuminating the entire house + thunder
    const roll = Math.random();
    if (roll < 0.25) {
      return {
        kind: 'lightning_flash',
        message: 'Lightning cracks above the manor...',
        x: 0,
        y: 3,
        z: 0,
      };
    }

    // 25% chance: eerie shadow runner darts across the central corridor
    if (roll < 0.5) {
      return {
        kind: 'shadow_runner',
        message: 'A shadow darted across the corridor!',
        x: 0,
        y: 0,
        z: 1.5,
      };
    }

    // 25% chance to violently slam an open door as a synced scare
    const openDoors = doors.filter(
      (d) => d.isOpen && !d.locked && d.id !== 'door_double_lift_lobby' && d.id !== 'door_double_grand_stair_lift_lobby',
    );
    if (openDoors.length > 0 && roll < 0.75) {
      const door = openDoors[Math.floor(Math.random() * openDoors.length)];
      const def = HOUSE_DOORS.find((d) => d.id === door.id);
      if (def) {
        return {
          kind: 'door_slam',
          message: 'A door slams violently somewhere in the house!',
          x: def.x,
          y: 1,
          z: def.z,
          doorIdToSlam: door.id,
        };
      }
    }

    // Otherwise emit a non-repeating ambient whisper
    let idx = Math.floor(Math.random() * AMBIENT_WHISPERS.length);
    if (idx === this.lastWhisperIdx) {
      idx = (idx + 1) % AMBIENT_WHISPERS.length;
    }
    this.lastWhisperIdx = idx;

    const targetPlayer = alive[Math.floor(Math.random() * alive.length)];
    return {
      kind: 'whisper',
      message: AMBIENT_WHISPERS[idx],
      x: targetPlayer.x,
      y: 1.5,
      z: targetPlayer.z,
    };
  }

  public getStats(): { tension: number; scareCount: number } {
    return { tension: Math.round(this.tension), scareCount: this.scareCount };
  }
}
