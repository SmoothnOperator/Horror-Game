import crypto from 'node:crypto';
import type { Server } from 'socket.io';
import {
  BREAKER_BOX_POS,
  DEFAULT_CHARACTER_ID,
  DEFAULT_LOCKED_DOOR_IDS,
  DEFAULT_OPEN_DOOR_IDS,
  GAME_CONSTANTS,
  HIDING_SPOTS,
  HOUSE_DOORS,
  PLAYER_SPAWNS,
  RECALL_BELL_POS,
  RELIC_SPAWNS,
  REVOLVER_CONFIG,
  SEANCE_CIRCLE,
  clampRayToWalls,
  distanceSegmentToPoint,
  getCharacterDef,
  getCharacterVoiceLines,
  resolveCollision,
  type BodyState,
  type CharacterId,
  type ClientToServerEvents,
  type Difficulty,
  type DoorState,
  type MatchMutators,
  type MatchOutcome,
  type PingType,
  type PlayerInput,
  type PlayerSavedRun,
  type PlayerState,
  type RelicState,
  type RoomSnapshot,
  type RoomStatus,
  type SaltBarrier,
  type ServerToClientEvents,
  type SocketData,
  type WorldPing,
} from '@tether/shared';
import {
  clearPlayerRun,
  isGuestUserId,
  recordMatchEnd,
  recordMatchEvent,
  recordMatchStart,
  savePlayerRun,
} from '../db/repositories.js';
import { EntityAI } from './EntityAI.js';
import { HorrorDirector } from './HorrorDirector.js';

type TypedIO = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

interface PendingInput {
  input: PlayerInput;
  receivedAt: number;
}

export class GameRoom {
  public readonly roomCode: string;
  public hostId: string;
  public status: RoomStatus = 'lobby';
  public difficulty: Difficulty;
  public mutators: MatchMutators = { pitchBlack: false, noRecallBell: false, oneLife: false };
  public powerOn = true;
  public countdownSec: number | null = null;
  public matchId: string | null = null;
  public matchSeed: number;
  public outcome: MatchOutcome | null = null;
  public tickCount = 0;
  public elapsedSec = 0;
  public relicsDeposited = 0;

  public players = new Map<string, PlayerState>();
  public bodies = new Map<string, BodyState>();
  public relics: RelicState[] = [];
  public doors: DoorState[] = [];
  public pings: WorldPing[] = [];
  public saltBarriers: SaltBarrier[] = [];
  public entityAI: EntityAI;
  public director: HorrorDirector;

  private pendingInputs = new Map<string, PendingInput>();
  private tickHandle: NodeJS.Timeout | null = null;
  private lastTickAt = Date.now();
  private io: TypedIO | null;
  private disconnectTimers = new Map<string, NodeJS.Timeout>();
  private watcherCooldowns = new Map<string, number>();
  private shootCooldowns = new Map<string, number>();
  private playerVy = new Map<string, number>();
  private lastAutoSaveSec = 0;

  constructor(roomCode: string, hostId: string, difficulty: Difficulty, io: TypedIO | null) {
    this.roomCode = roomCode;
    this.hostId = hostId;
    this.difficulty = difficulty;
    this.matchSeed = Math.floor(Math.random() * 1_000_000);
    this.io = io;
    this.entityAI = new EntityAI(difficulty);
    this.director = new HorrorDirector();
    this.resetWorldEntities();
  }

  public kickPlayer(hostId: string, targetUserId: string, onEmpty: () => void): { ok: boolean; error?: string } {
    if (this.hostId !== hostId) return { ok: false, error: 'Only the host can kick players.' };
    if (targetUserId === hostId) return { ok: false, error: 'Cannot kick yourself.' };
    if (!this.players.has(targetUserId)) return { ok: false, error: 'Player not found.' };
    this.removePlayer(targetUserId, onEmpty);
    return { ok: true };
  }

  public setMutators(hostId: string, patch: Partial<MatchMutators>): { ok: boolean; error?: string } {
    if (this.hostId !== hostId) return { ok: false, error: 'Only the host can change mutators.' };
    if (this.status !== 'lobby') return { ok: false, error: 'Cannot change mutators mid-match.' };
    this.mutators = {
      pitchBlack: patch.pitchBlack ?? this.mutators.pitchBlack,
      noRecallBell: patch.noRecallBell ?? this.mutators.noRecallBell,
      oneLife: patch.oneLife ?? this.mutators.oneLife,
    };
    this.broadcastSnapshot();
    return { ok: true };
  }

  public resetWorldEntities(): void {
    this.bodies.clear();
    this.shootCooldowns.clear();
    this.pings = [];
    this.saltBarriers = [];
    this.relicsDeposited = 0;
    if (this.difficulty === 'insanity') {
      this.mutators = { pitchBlack: true, noRecallBell: true, oneLife: true };
    }
    this.powerOn = !this.mutators.pitchBlack;
    this.countdownSec = null;
    this.elapsedSec = 0;
    this.tickCount = 0;
    this.outcome = null;
    this.entityAI = new EntityAI(this.difficulty);
    this.director = new HorrorDirector();

    this.doors = HOUSE_DOORS.map((d) => ({
      id: d.id,
      isOpen: DEFAULT_OPEN_DOOR_IDS.has(d.id),
      locked: DEFAULT_LOCKED_DOOR_IDS.has(d.id),
    }));

    // Seeded shuffle of relic spawns
    const pool = [...RELIC_SPAWNS];
    let seed = this.matchSeed || 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    this.relics = pool.slice(0, GAME_CONSTANTS.RELICS_REQUIRED).map((r) => ({
      id: r.id,
      label: r.label,
      x: r.pos.x,
      y: r.pos.y,
      z: r.pos.z,
      realm: 'veil',
      carrierId: null,
      deposited: false,
    }));
  }

  public addPlayer(userId: string, username: string): PlayerState {
    const existing = this.players.get(userId);
    if (existing) {
      existing.connected = true;
      existing.username = username;
      const timer = this.disconnectTimers.get(userId);
      if (timer) {
        clearTimeout(timer);
        this.disconnectTimers.delete(userId);
      }
      return existing;
    }

    const idx = this.players.size % PLAYER_SPAWNS.length;
    const spawn = PLAYER_SPAWNS[idx];
    const charDef = getCharacterDef(DEFAULT_CHARACTER_ID);
    const player: PlayerState = {
      id: userId,
      userId,
      username,
      characterId: charDef.id,
      role: 'investigator',
      x: spawn.x,
      y: 0,
      z: spawn.z,
      yaw: 0, // face -Z (north, straight into the house)
      pitch: 0,
      realm: 'house',
      lanternOn: true,
      crouching: false,
      sprinting: false,
      aiming: false,
      hidingSpotId: null,
      stamina: 100,
      battery: 100,
      saltCharges: charDef.modifiers.startingSaltCharges,
      ammoInClip: REVOLVER_CONFIG.CLIP_SIZE,
      ammoReserve: REVOLVER_CONFIG.STARTING_RESERVE,
      reloadingUntilSec: 0,
      sanity: 100,
      tetherIntegrity: 100,
      alive: true,
      carryingRelicId: null,
      ready: userId === this.hostId,
      connected: true,
      relicsCollected: 0,
      rescues: 0,
      lastProcessedInput: 0,
    };
    this.players.set(userId, player);
    return player;
  }

  public handleDisconnect(userId: string, onEmpty: () => void): void {
    const player = this.players.get(userId);
    if (!player) return;

    player.connected = false;
    if (this.status === 'playing' && player.alive && !isGuestUserId(userId)) {
      this.persistPlayerCheckpoint(userId);
    }
    if (this.status === 'lobby') {
      this.removePlayer(userId, onEmpty);
      return;
    }

    // Reconnect grace window during active match
    const timer = setTimeout(() => {
      this.disconnectTimers.delete(userId);
      const stillGone = this.players.get(userId);
      if (stillGone && !stillGone.connected) {
        this.dropRelic(stillGone);
        this.removePlayer(userId, onEmpty);
      }
    }, GAME_CONSTANTS.RECONNECT_GRACE_MS);

    this.disconnectTimers.set(userId, timer);
    this.broadcastSnapshot();
  }

  public removePlayer(userId: string, onEmpty: () => void, saveBeforeLeave = true): void {
    const p = this.players.get(userId);
    if (p && saveBeforeLeave && this.status === 'playing' && p.alive && !isGuestUserId(userId)) {
      this.persistPlayerCheckpoint(userId);
    }
    if (p) this.dropRelic(p);
    this.players.delete(userId);
    this.bodies.delete(userId);
    this.pendingInputs.delete(userId);

    if (this.hostId === userId) {
      const next = [...this.players.values()].find((pl) => pl.connected) ?? [...this.players.values()][0];
      if (next) this.hostId = next.id;
    }

    if (this.players.size === 0) {
      this.stopLoop();
      if (this.matchId && this.status === 'playing') {
        recordMatchEnd({
          matchId: this.matchId,
          outcome: 'aborted',
          relicsDeposited: this.relicsDeposited,
          elapsedSec: this.elapsedSec,
          players: [],
        });
      }
      onEmpty();
      return;
    }
    this.broadcastSnapshot();
  }

  public returnToLobby(): { ok: boolean } {
    this.stopLoop();
    this.status = 'lobby';
    this.outcome = null;
    this.matchId = null;
    this.resetWorldEntities();
    for (const p of this.players.values()) {
      const charDef = getCharacterDef(p.characterId);
      p.alive = true;
      p.realm = 'house';
      p.aiming = false;
      p.hidingSpotId = null;
      p.carryingRelicId = null;
      p.ready = p.id === this.hostId;
      p.sanity = 100;
      p.tetherIntegrity = 100;
      p.stamina = 100;
      p.battery = 100;
      p.saltCharges = charDef.modifiers.startingSaltCharges;
      p.ammoInClip = REVOLVER_CONFIG.CLIP_SIZE;
      p.ammoReserve = REVOLVER_CONFIG.STARTING_RESERVE;
      p.reloadingUntilSec = 0;
    }
    this.broadcastSnapshot();
    return { ok: true };
  }

  public startMatch(): { ok: boolean; error?: string } {
    if (this.status === 'playing') return { ok: false, error: 'Match already in progress.' };

    this.matchSeed = Math.floor(Math.random() * 1_000_000);
    this.resetWorldEntities();
    this.matchId = crypto.randomUUID();
    this.status = 'playing';

    let i = 0;
    for (const p of this.players.values()) {
      const spawn = PLAYER_SPAWNS[i % PLAYER_SPAWNS.length];
      const charDef = getCharacterDef(p.characterId);
      i++;
      p.x = spawn.x;
      p.z = spawn.z;
      p.y = 0;
      p.yaw = 0;
      p.pitch = 0;
      p.realm = 'house';
      p.lanternOn = true;
      p.crouching = false;
      p.sprinting = false;
      p.aiming = false;
      p.hidingSpotId = null;
      p.stamina = 100;
      p.battery = 100;
      p.saltCharges = charDef.modifiers.startingSaltCharges;
      p.ammoInClip = REVOLVER_CONFIG.CLIP_SIZE;
      p.ammoReserve = REVOLVER_CONFIG.STARTING_RESERVE;
      p.reloadingUntilSec = 0;
      p.sanity = 100;
      p.tetherIntegrity = 100;
      p.alive = true;
      p.carryingRelicId = null;
      p.relicsCollected = 0;
      p.rescues = 0;
      p.lastProcessedInput = 0;
    }

    this.lastAutoSaveSec = 0;
    if (this.hasPersistentPlayers()) {
      recordMatchStart({
        matchId: this.matchId,
        roomCode: this.roomCode,
        difficulty: this.difficulty,
        matchSeed: this.matchSeed,
      });
    }

    this.startLoop();
    this.broadcastSnapshot();
    this.emitAlert('whisper', 'The house breathes. Enter the Seance Chamber to project into The Veil.');
    return { ok: true };
  }

  public hasPersistentPlayers(): boolean {
    return [...this.players.values()].some((p) => !isGuestUserId(p.userId));
  }

  public buildSavedRunForPlayer(userId: string): PlayerSavedRun | null {
    if (this.status !== 'playing' || isGuestUserId(userId)) return null;
    const p = this.players.get(userId);
    if (!p || !p.alive) return null;
    const body = this.bodies.get(userId) ?? null;
    return {
      savedAt: Date.now(),
      difficulty: this.difficulty,
      mutators: { ...this.mutators },
      powerOn: this.powerOn,
      matchSeed: this.matchSeed,
      elapsedSec: Math.round(this.elapsedSec * 10) / 10,
      relicsDeposited: this.relicsDeposited,
      player: {
        characterId: p.characterId,
        x: Math.round(p.x * 100) / 100,
        y: p.y,
        z: Math.round(p.z * 100) / 100,
        yaw: p.yaw,
        pitch: p.pitch,
        realm: p.realm,
        lanternOn: p.lanternOn,
        crouching: p.crouching,
        hidingSpotId: p.hidingSpotId,
        stamina: Math.round(p.stamina * 10) / 10,
        battery: Math.round(p.battery * 10) / 10,
        saltCharges: p.saltCharges,
        ammoInClip: p.ammoInClip,
        ammoReserve: p.ammoReserve,
        sanity: Math.round(p.sanity * 10) / 10,
        tetherIntegrity: Math.round(p.tetherIntegrity * 10) / 10,
        carryingRelicId: p.carryingRelicId,
        relicsCollected: p.relicsCollected,
        rescues: p.rescues,
      },
      body: body ? { ...body } : null,
      relics: this.relics.map((r) => ({ ...r })),
      doors: this.doors.map((d) => ({ ...d })),
      saltBarriers: this.saltBarriers.map((s) => ({ ...s })),
      entity: { ...this.entityAI.state },
    };
  }

  public persistPlayerCheckpoint(userId: string): boolean {
    const savedRun = this.buildSavedRunForPlayer(userId);
    if (!savedRun) return false;
    try {
      const ok = savePlayerRun(userId, savedRun);
      if (ok && this.io) {
        for (const s of this.io.sockets.sockets.values()) {
          if (s.data.userId === userId && s.data.roomCode === this.roomCode) {
            s.emit('save:status', { savedAt: savedRun.savedAt, ok: true });
          }
        }
      }
      return ok;
    } catch {
      return false;
    }
  }

  public persistAllCheckpoints(): void {
    for (const p of this.players.values()) {
      if (!isGuestUserId(p.userId) && p.alive) {
        this.persistPlayerCheckpoint(p.userId);
      }
    }
  }

  public restoreFromSavedRun(saved: PlayerSavedRun, userId: string, username: string): { ok: boolean } {
    this.difficulty = saved.difficulty;
    this.mutators = { ...saved.mutators };
    this.powerOn = saved.powerOn;
    this.matchSeed = saved.matchSeed;
    this.elapsedSec = saved.elapsedSec;
    this.relicsDeposited = saved.relicsDeposited;
    this.lastAutoSaveSec = saved.elapsedSec;
    this.outcome = null;
    this.status = 'playing';
    this.matchId = crypto.randomUUID();
    this.pings = [];

    this.doors = saved.doors.map((d) => ({ ...d }));
    this.relics = saved.relics.map((r) => ({
      ...r,
      carrierId: r.carrierId ? userId : null,
    }));
    this.saltBarriers = saved.saltBarriers.map((s) => ({ ...s }));
    this.entityAI = new EntityAI(this.difficulty);
    this.entityAI.state = {
      ...saved.entity,
      targetPlayerId: null,
    };
    this.director = new HorrorDirector();

    const p = this.addPlayer(userId, username);
    p.characterId = getCharacterDef(saved.player.characterId).id;
    p.x = saved.player.x;
    p.y = saved.player.y;
    p.z = saved.player.z;
    p.yaw = saved.player.yaw;
    p.pitch = saved.player.pitch;
    p.realm = saved.player.realm;
    p.lanternOn = saved.player.lanternOn;
    p.crouching = saved.player.crouching;
    p.aiming = false;
    p.hidingSpotId = saved.player.hidingSpotId;
    p.stamina = saved.player.stamina;
    p.battery = saved.player.battery;
    p.saltCharges = saved.player.saltCharges;
    p.ammoInClip =
      typeof saved.player.ammoInClip === 'number'
        ? saved.player.ammoInClip
        : REVOLVER_CONFIG.CLIP_SIZE;
    p.ammoReserve =
      typeof saved.player.ammoReserve === 'number'
        ? saved.player.ammoReserve
        : REVOLVER_CONFIG.STARTING_RESERVE;
    p.reloadingUntilSec = 0;
    p.sanity = saved.player.sanity;
    p.tetherIntegrity = saved.player.tetherIntegrity;
    p.carryingRelicId = saved.player.carryingRelicId;
    p.relicsCollected = saved.player.relicsCollected;
    p.rescues = saved.player.rescues;
    p.alive = true;
    p.ready = true;
    p.connected = true;

    this.bodies.clear();
    if (saved.body && p.realm === 'veil') {
      this.bodies.set(userId, {
        ...saved.body,
        playerId: userId,
        username,
        characterId: saved.body.characterId ?? p.characterId,
      });
    }

    if (!isGuestUserId(userId)) {
      recordMatchStart({
        matchId: this.matchId,
        roomCode: this.roomCode,
        difficulty: this.difficulty,
        matchSeed: this.matchSeed,
      });
    }

    this.startLoop();
    this.broadcastSnapshot();
    this.emitAlert('whisper', 'Welcome back. Resumed from your last auto-save checkpoint.');
    return { ok: true };
  }

  public setReady(userId: string, ready: boolean): void {
    const p = this.players.get(userId);
    if (!p) return;
    p.ready = ready;
    this.broadcastSnapshot();
  }

  public setRole(userId: string, role: 'investigator' | 'watcher'): { ok: boolean; error?: string } {
    if (this.status !== 'lobby') return { ok: false, error: 'Cannot switch roles mid-match.' };
    const p = this.players.get(userId);
    if (!p) return { ok: false, error: 'Player not found.' };
    if (role === 'watcher') {
      // Only one player can play The Watcher at a time
      for (const other of this.players.values()) {
        if (other.id !== userId && other.role === 'watcher') {
          other.role = 'investigator';
        }
      }
    }
    p.role = role;
    this.broadcastSnapshot();
    return { ok: true };
  }

  public setCharacter(userId: string, characterId: CharacterId): { ok: boolean; error?: string } {
    if (this.status !== 'lobby') return { ok: false, error: 'Cannot change character mid-match.' };
    const p = this.players.get(userId);
    if (!p) return { ok: false, error: 'Player not found.' };
    const def = getCharacterDef(characterId);
    p.characterId = def.id;
    p.saltCharges = def.modifiers.startingSaltCharges;
    this.broadcastSnapshot();
    return { ok: true };
  }

  public queueInput(userId: string, input: PlayerInput): void {
    if (this.status !== 'playing') return;
    this.pendingInputs.set(userId, { input, receivedAt: Date.now() });
  }

  public handleInteract(userId: string): void {
    if (this.status !== 'playing') return;
    const p = this.players.get(userId);
    if (!p || !p.alive) return;

    // 0. Second-Chance Revive: if One Life mutator is OFF, revive a nearby downed teammate
    if (!this.mutators.oneLife && p.role === 'investigator') {
      const downed = [...this.players.values()].find(
        (other) =>
          other.id !== p.id &&
          !other.alive &&
          other.role === 'investigator' &&
          Math.hypot(other.x - p.x, other.z - p.z) <= GAME_CONSTANTS.INTERACT_RADIUS,
      );
      if (downed) {
        downed.alive = true;
        downed.realm = 'house';
        downed.sanity = 45;
        downed.tetherIntegrity = 65;
        p.rescues += 1;
        this.emitAlert(
          'tether_rescued',
          `${p.username} revived ${downed.username} from the dark!`,
          downed.x,
          0,
          downed.z,
        );
        this.broadcastSnapshot();
        return;
      }
    }

    // 1. Check nearby relic pickup (in The Veil)
    if (!p.carryingRelicId && p.realm === 'veil') {
      const relic = this.relics.find(
        (r) =>
          !r.deposited &&
          !r.carrierId &&
          Math.hypot(r.x - p.x, r.z - p.z) <= GAME_CONSTANTS.INTERACT_RADIUS,
      );
      if (relic) {
        relic.carrierId = p.id;
        p.carryingRelicId = relic.id;
        p.relicsCollected += 1;
        this.entityAI.notifyNoise({ x: p.x, z: p.z, radius: 18, intensity: 1 });
        this.emitAlert('relic_picked', `${p.username} seized the ${relic.label}!`, p.x, 0, p.z);
        this.emitCallout(p, getCharacterVoiceLines(p.characterId).pickupRelic);
        this.broadcastSnapshot();
        return;
      }
    }

    // 2. Check Seance Circle deposit if carrying a relic
    if (
      p.carryingRelicId &&
      Math.hypot(SEANCE_CIRCLE.x - p.x, SEANCE_CIRCLE.z - p.z) <= GAME_CONSTANTS.SEANCE_RADIUS + 0.8
    ) {
      const relic = this.relics.find((r) => r.id === p.carryingRelicId);
      if (relic && !relic.deposited) {
        relic.deposited = true;
        relic.carrierId = null;
        relic.x = SEANCE_CIRCLE.x;
        relic.z = SEANCE_CIRCLE.z;
        p.carryingRelicId = null;
        this.relicsDeposited += 1;
        // Reward alive investigators with silver-salt revolver reserve ammo on anchor
        for (const inv of this.players.values()) {
          if (inv.alive && inv.role === 'investigator') {
            inv.ammoReserve = Math.min(
              REVOLVER_CONFIG.MAX_RESERVE,
              inv.ammoReserve + REVOLVER_CONFIG.RELIC_AMMO_BONUS,
            );
          }
        }
        this.emitAlert(
          'relic_deposited',
          `${p.username} anchored a relic (${this.relicsDeposited}/${GAME_CONSTANTS.RELICS_REQUIRED})!`,
          SEANCE_CIRCLE.x,
          0,
          SEANCE_CIRCLE.z,
        );
        this.emitCallout(p, getCharacterVoiceLines(p.characterId).anchorRelic);

        if (this.relicsDeposited >= GAME_CONSTANTS.RELICS_REQUIRED) {
          this.endMatch('escaped');
          return;
        }
        this.broadcastSnapshot();
        return;
      }
    }

    // 3. Toggle hiding wardrobe if nearby (investigators only)
    if (p.role === 'investigator') {
      if (p.hidingSpotId) {
        p.hidingSpotId = null;
        this.emitAlert('whisper', `${p.username} stepped out of hiding.`, p.x, 0, p.z);
        this.broadcastSnapshot();
        return;
      }
      const spot = HIDING_SPOTS.find(
        (h) => Math.hypot(h.x - p.x, h.z - p.z) <= GAME_CONSTANTS.INTERACT_RADIUS,
      );
      if (spot) {
        const occupied = [...this.players.values()].some((o) => o.hidingSpotId === spot.id);
        if (!occupied) {
          p.hidingSpotId = spot.id;
          p.x = spot.x;
          p.z = spot.z;
          p.lanternOn = false;
          this.broadcastSnapshot();
          return;
        }
      }
    }

    // 4. Toggle Cellar Breaker Box to restore house power
    if (Math.hypot(BREAKER_BOX_POS.x - p.x, BREAKER_BOX_POS.z - p.z) <= GAME_CONSTANTS.INTERACT_RADIUS) {
      this.powerOn = !this.powerOn;
      this.emitAlert(
        'whisper',
        this.powerOn ? `${p.username} restored the breaker power!` : `${p.username} cut the breaker power.`,
        BREAKER_BOX_POS.x,
        0,
        BREAKER_BOX_POS.z,
      );
      this.broadcastSnapshot();
      return;
    }

    // 5. Toggle nearby door
    const doorDef = HOUSE_DOORS.find(
      (d) => Math.hypot(d.x - p.x, d.z - p.z) <= GAME_CONSTANTS.INTERACT_RADIUS,
    );
    if (doorDef) {
      const state = this.doors.find((d) => d.id === doorDef.id);
      if (state && !state.locked) {
        state.isOpen = !state.isOpen;
        this.entityAI.notifyNoise({ x: doorDef.x, z: doorDef.z, radius: 9, intensity: 0.5 });
        this.broadcastSnapshot();
      }
    }
  }

  public handleProjectAstral(userId: string): { ok: boolean; error?: string } {
    if (this.status !== 'playing') return { ok: false, error: 'Match not active.' };
    const p = this.players.get(userId);
    if (!p || !p.alive) return { ok: false, error: 'Unavailable.' };

    const distToCircle = Math.hypot(SEANCE_CIRCLE.x - p.x, SEANCE_CIRCLE.z - p.z);
    if (p.realm === 'house') {
      if (distToCircle > GAME_CONSTANTS.SEANCE_RADIUS) {
        return { ok: false, error: 'Stand inside the Seance Circle to enter The Veil.' };
      }
      p.realm = 'veil';
      this.bodies.set(p.id, {
        playerId: p.id,
        username: p.username,
        characterId: p.characterId,
        x: p.x,
        y: 0,
        z: p.z,
        yaw: p.yaw,
        disturbed: false,
      });
      this.io?.to(this.roomCode).emit('realm:switch', {
        realm: 'veil',
        reason: `${p.username} crossed into The Veil.`,
      });
      this.emitAlert('whisper', `${p.username} left their body in the Seance Chamber.`, p.x, 0, p.z);
      this.emitCallout(p, getCharacterVoiceLines(p.characterId).enterVeil);
      this.broadcastSnapshot();
      return { ok: true };
    }

    // Returning from The Veil back to physical body if near the Seance Circle
    if (distToCircle > GAME_CONSTANTS.SEANCE_RADIUS + 0.8) {
      return { ok: false, error: 'Return to the Seance Circle (or have a teammate ring the Recall Bell).' };
    }
    this.recallPlayerToBody(p, 'Returned safely to your physical body.');
    return { ok: true };
  }

  public handleRingBell(userId: string): { ok: boolean; error?: string } {
    if (this.status !== 'playing') return { ok: false, error: 'Match not active.' };
    if (this.mutators.noRecallBell) return { ok: false, error: 'Recall Bell is disabled by mutator!' };
    const ringer = this.players.get(userId);
    if (!ringer || !ringer.alive || ringer.realm !== 'house') {
      return { ok: false, error: 'Must be alive in the physical house to ring the Recall Bell.' };
    }

    const nearBell = Math.hypot(RECALL_BELL_POS.x - ringer.x, RECALL_BELL_POS.z - ringer.z) <= GAME_CONSTANTS.BELL_RESCUE_RADIUS;
    if (!nearBell) {
      return { ok: false, error: 'Move closer to the Recall Bell near the Seance Circle.' };
    }

    this.entityAI.notifyNoise({ x: RECALL_BELL_POS.x, z: RECALL_BELL_POS.z, radius: 22, intensity: 1 });
    this.emitAlert('bell', `${ringer.username} rang the Recall Bell!`, RECALL_BELL_POS.x, 0, RECALL_BELL_POS.z);
    this.emitCallout(ringer, getCharacterVoiceLines(ringer.characterId).ringBell);

    let rescuedCount = 0;
    for (const target of this.players.values()) {
      if (target.id !== ringer.id && target.realm === 'veil' && target.alive) {
        this.recallPlayerToBody(target, `Pulled back by ${ringer.username}'s Recall Bell!`);
        target.tetherIntegrity = Math.min(100, target.tetherIntegrity + 25);
        rescuedCount++;
      }
    }
    if (rescuedCount > 0) {
      ringer.rescues += rescuedCount;
      this.entityAI.triggerCooldown(4.5);
    }

    this.broadcastSnapshot();
    return { ok: true };
  }

  public handleDropSalt(userId: string): { ok: boolean; error?: string } {
    if (this.status !== 'playing') return { ok: false, error: 'Match not active.' };
    const p = this.players.get(userId);
    if (!p || !p.alive) return { ok: false, error: 'Unavailable.' };
    if (p.saltCharges <= 0) return { ok: false, error: 'No salt pouches remaining.' };

    p.saltCharges -= 1;
    this.saltBarriers.push({
      id: crypto.randomUUID(),
      x: p.x,
      z: p.z,
      broken: false,
    });
    this.emitAlert('whisper', `${p.username} poured a salt barrier.`, p.x, 0, p.z);
    this.emitCallout(p, getCharacterVoiceLines(p.characterId).pourSalt);
    this.broadcastSnapshot();
    return { ok: true };
  }

  public handleReload(userId: string): { ok: boolean; error?: string } {
    if (this.status !== 'playing') return { ok: false, error: 'Match not active.' };
    const p = this.players.get(userId);
    if (!p || !p.alive || p.role !== 'investigator') {
      return { ok: false, error: 'Unavailable.' };
    }
    if (p.reloadingUntilSec > this.elapsedSec) {
      return { ok: false, error: 'Already reloading cylinder...' };
    }
    if (p.ammoInClip >= REVOLVER_CONFIG.CLIP_SIZE) {
      return { ok: false, error: 'Cylinder is already full.' };
    }
    if (p.ammoReserve <= 0) {
      this.emitCallout(p, getCharacterVoiceLines(p.characterId).dryFire);
      return { ok: false, error: 'No reserve silver-salt rounds remaining.' };
    }
    p.reloadingUntilSec =
      Math.round((this.elapsedSec + REVOLVER_CONFIG.RELOAD_DURATION_SEC) * 100) / 100;
    p.aiming = false;
    this.emitCallout(p, getCharacterVoiceLines(p.characterId).reloading);
    this.broadcastSnapshot();
    return { ok: true };
  }

  public handleShoot(
    userId: string,
    yaw?: number,
    pitch?: number,
  ): { ok: boolean; hitEntity?: boolean; error?: string } {
    if (this.status !== 'playing') return { ok: false, error: 'Match not active.' };
    const p = this.players.get(userId);
    if (!p || !p.alive || p.role !== 'investigator') {
      return { ok: false, error: 'Unavailable.' };
    }
    if (p.hidingSpotId) {
      return { ok: false, error: 'Step out of hiding before firing.' };
    }
    if (p.reloadingUntilSec > this.elapsedSec) {
      return { ok: false, error: 'Reloading cylinder...' };
    }

    const lastShotSec = this.shootCooldowns.get(userId) ?? -99;
    if (this.elapsedSec - lastShotSec < REVOLVER_CONFIG.FIRE_COOLDOWN_MS / 1000) {
      return { ok: false, error: 'Cycling revolver hammer...' };
    }

    if (p.ammoInClip <= 0) {
      if (p.ammoReserve > 0) {
        this.handleReload(userId);
        return { ok: false, error: 'Cylinder empty — reloading!' };
      }
      this.emitCallout(p, getCharacterVoiceLines(p.characterId).dryFire);
      return { ok: false, error: 'Out of silver-salt rounds!' };
    }

    if (typeof yaw === 'number' && Number.isFinite(yaw)) p.yaw = yaw;
    if (typeof pitch === 'number' && Number.isFinite(pitch)) {
      p.pitch = Math.max(-1.35, Math.min(1.35, pitch));
    }

    p.ammoInClip -= 1;
    this.shootCooldowns.set(userId, this.elapsedSec);

    // Loud gunshot report attracts The Watcher if it misses
    this.entityAI.notifyNoise({
      x: p.x,
      z: p.z,
      radius: REVOLVER_CONFIG.GUNSHOT_NOISE_RADIUS,
      intensity: 1.0,
    });

    const dirX = -Math.sin(p.yaw);
    const dirZ = -Math.cos(p.yaw);
    const rawEndX = p.x + dirX * REVOLVER_CONFIG.RANGE;
    const rawEndZ = p.z + dirZ * REVOLVER_CONFIG.RANGE;
    const closedDoors = this.getClosedDoorIds();
    const wallClamp = clampRayToWalls(p.x, p.z, rawEndX, rawEndZ, closedDoors, 0.02);

    let hitX = wallClamp.x;
    let hitZ = wallClamp.z;
    let hitEntity = false;

    const watcherManifested =
      p.realm === 'veil' ||
      this.entityAI.state.aiState === 'hunt' ||
      [...this.players.values()].some((pl) => pl.role === 'watcher' && pl.alive);

    if (watcherManifested) {
      const seg = distanceSegmentToPoint(
        p.x,
        p.z,
        wallClamp.x,
        wallClamp.z,
        this.entityAI.state.x,
        this.entityAI.state.z,
      );
      if (seg.t > 0.01 && seg.dist <= REVOLVER_CONFIG.HIT_RADIUS) {
        hitEntity = true;
        hitX = Math.round(seg.closestX * 100) / 100;
        hitZ = Math.round(seg.closestZ * 100) / 100;
        this.entityAI.triggerCooldown(REVOLVER_CONFIG.STAGGER_COOLDOWN_SEC);

        const pushed = resolveCollision(
          this.entityAI.state.x + dirX * REVOLVER_CONFIG.KNOCKBACK_DIST,
          this.entityAI.state.z + dirZ * REVOLVER_CONFIG.KNOCKBACK_DIST,
          0.5,
          closedDoors,
        );
        this.entityAI.state.x = pushed.x;
        this.entityAI.state.z = pushed.z;

        for (const watcherPlayer of this.players.values()) {
          if (watcherPlayer.role === 'watcher' && watcherPlayer.alive) {
            watcherPlayer.x = pushed.x;
            watcherPlayer.z = pushed.z;
          }
        }

        this.emitAlert(
          'entity_staggered',
          `${p.username} staggered The Watcher with a silver-salt shot!`,
          hitX,
          0,
          hitZ,
        );
        this.emitCallout(p, getCharacterVoiceLines(p.characterId).staggerWatcher);
      }
    }

    this.io?.to(this.roomCode).emit('player:shot', {
      playerId: p.id,
      username: p.username,
      originX: Math.round(p.x * 100) / 100,
      originZ: Math.round(p.z * 100) / 100,
      hitX: Math.round(hitX * 100) / 100,
      hitZ: Math.round(hitZ * 100) / 100,
      hitEntity,
    });

    // Auto-start reload when emptying the final chamber if reserve rounds exist
    if (p.ammoInClip === 0 && p.ammoReserve > 0) {
      p.reloadingUntilSec =
        Math.round((this.elapsedSec + REVOLVER_CONFIG.RELOAD_DURATION_SEC) * 100) / 100;
    }

    this.broadcastSnapshot();
    return { ok: true, hitEntity };
  }

  public handleWatcherAbility(
    userId: string,
    ability: 'shadow_step' | 'snuff' | 'seal_door',
  ): { ok: boolean; error?: string } {
    if (this.status !== 'playing') return { ok: false, error: 'Match not active.' };
    const p = this.players.get(userId);
    if (!p || p.role !== 'watcher' || !p.alive) {
      return { ok: false, error: 'Only The Watcher can use this ability.' };
    }

    const now = Date.now();
    const readyAt = this.watcherCooldowns.get(ability) ?? 0;
    if (now < readyAt) {
      const wait = Math.ceil((readyAt - now) / 1000);
      return { ok: false, error: `Ability recharging (${wait}s).` };
    }

    if (ability === 'shadow_step') {
      const blinkDist = 4.2;
      const nx = p.x - Math.sin(p.yaw) * blinkDist;
      const nz = p.z - Math.cos(p.yaw) * blinkDist;
      const resolved = resolveCollision(nx, nz, GAME_CONSTANTS.PLAYER_RADIUS, this.getClosedDoorIds());
      p.x = resolved.x;
      p.z = resolved.z;
      this.entityAI.state.x = p.x;
      this.entityAI.state.z = p.z;
      this.watcherCooldowns.set(ability, now + 8000);
      this.emitAlert('whisper', 'A shadow darted through the fog...', p.x, 0, p.z);
    } else if (ability === 'snuff') {
      let snuffed = 0;
      for (const inv of this.players.values()) {
        if (inv.id !== p.id && inv.alive && Math.hypot(inv.x - p.x, inv.z - p.z) <= 10) {
          inv.lanternOn = false;
          snuffed++;
        }
      }
      this.watcherCooldowns.set(ability, now + 12000);
      this.emitAlert(
        'whisper',
        snuffed > 0 ? 'The lanterns flickered out in terror!' : 'A cold gust swept the hall.',
        p.x,
        0,
        p.z,
      );
    } else if (ability === 'seal_door') {
      const doorDef = HOUSE_DOORS.find(
        (d) => Math.hypot(d.x - p.x, d.z - p.z) <= 6.0,
      );
      if (!doorDef) return { ok: false, error: 'Move closer to a doorway to seal it.' };
      const state = this.doors.find((d) => d.id === doorDef.id);
      if (state) {
        state.isOpen = false;
        this.watcherCooldowns.set(ability, now + 15000);
        this.emitAlert('door_slam', 'A door slammed shut by an unseen force!', doorDef.x, 0, doorDef.z);
      }
    }

    this.broadcastSnapshot();
    return { ok: true };
  }

  public addPing(userId: string, type: PingType, x: number, y: number, z: number): void {
    const p = this.players.get(userId);
    if (!p) return;
    const ping: WorldPing = {
      id: crypto.randomUUID(),
      playerId: p.id,
      username: p.username,
      type,
      x,
      y,
      z,
      realm: p.realm,
      expiresAt: Date.now() + 8000,
    };
    this.pings.push(ping);
    this.io?.to(this.roomCode).emit('ping:created', ping);
    if (p.role === 'investigator' && p.alive) {
      this.emitCallout(
        p,
        type === 'danger'
          ? getCharacterVoiceLines(p.characterId).pingDanger
          : getCharacterVoiceLines(p.characterId).pingDefault,
      );
    }
  }

  private emitCallout(p: PlayerState, text: string): void {
    this.io?.to(this.roomCode).emit('player:callout', {
      playerId: p.id,
      username: p.username,
      text,
      realm: p.realm,
    });
  }

  private recallPlayerToBody(p: PlayerState, reason: string): void {
    const body = this.bodies.get(p.id);
    if (body) {
      p.x = body.x;
      p.z = body.z;
      p.yaw = body.yaw;
      this.bodies.delete(p.id);
    }
    p.realm = 'house';
    if (p.role === 'investigator') {
      const bonus = getCharacterDef(p.characterId).modifiers.recallTetherBonus;
      if (bonus > 0) {
        p.tetherIntegrity = Math.min(100, p.tetherIntegrity + bonus);
      }
      this.emitCallout(p, getCharacterVoiceLines(p.characterId).returnBody);
    }
    this.emitAlert('tether_rescued', `${p.username}: ${reason}`, p.x, 0, p.z);
    this.io?.to(this.roomCode).emit('realm:switch', { realm: 'house', reason });
    this.broadcastSnapshot();
  }

  private dropRelic(p: PlayerState): void {
    if (!p.carryingRelicId) return;
    const relic = this.relics.find((r) => r.id === p.carryingRelicId);
    if (relic && !relic.deposited) {
      relic.carrierId = null;
      relic.x = p.x;
      relic.z = p.z;
      relic.realm = 'veil';
    }
    p.carryingRelicId = null;
  }

  private getClosedDoorIds(): Set<string> {
    const set = new Set<string>();
    for (const d of this.doors) {
      if (!d.isOpen) set.add(d.id);
    }
    return set;
  }

  public stepSimulation(dt: number): void {
    if (this.status !== 'playing') return;

    this.tickCount++;
    this.elapsedSec += dt;
    const closedDoors = this.getClosedDoorIds();

    // Update players from latest validated input
    for (const p of this.players.values()) {
      if (!p.alive) continue;

      const charMod =
        p.role === 'investigator' ? getCharacterDef(p.characterId).modifiers : null;

      // Complete cylinder reload when timer elapses
      if (p.reloadingUntilSec > 0 && this.elapsedSec >= p.reloadingUntilSec) {
        p.reloadingUntilSec = 0;
        const needed = Math.max(0, REVOLVER_CONFIG.CLIP_SIZE - p.ammoInClip);
        const loaded = Math.min(needed, p.ammoReserve);
        p.ammoInClip += loaded;
        p.ammoReserve -= loaded;
      }

      const pending = this.pendingInputs.get(p.id);
      if (pending) {
        const inp = pending.input;
        const mag = Math.hypot(inp.forward, inp.right);
        const f = mag > 1 ? inp.forward / mag : inp.forward;
        const r = mag > 1 ? inp.right / mag : inp.right;

        p.yaw = Number.isFinite(inp.yaw) ? inp.yaw : p.yaw;
        p.pitch = Number.isFinite(inp.pitch) ? Math.max(-1.35, Math.min(1.35, inp.pitch)) : p.pitch;
        // Battery drains slowly when lantern is on, recharges dimly when off
        p.lanternOn = Boolean(inp.lanternOn) && p.battery > 0.5;
        if (p.lanternOn) {
          p.battery = Math.max(0, p.battery - 0.55 * (charMod?.batteryDrainMult ?? 1) * dt);
        } else {
          p.battery = Math.min(100, p.battery + 0.9 * dt);
        }
        p.crouching = Boolean(inp.crouch);
        // Server-authoritative Jump (Space) with stamina cost and safe ceiling clamp
        let vy = this.playerVy.get(p.id) ?? 0;
        const grounded = p.y <= 0.001 && Math.abs(vy) <= 0.001;
        if (inp.jump && grounded && !p.hidingSpotId && p.stamina >= 6) {
          p.crouching = false;
          vy = 5.4;
          p.stamina = Math.max(0, p.stamina - 6);
          if (p.role === 'investigator') {
            this.entityAI.notifyNoise({ x: p.x, z: p.z, radius: 7.5, intensity: 0.45 });
          }
        }
        if (p.y > 0 || vy !== 0) {
          vy -= 15.5 * dt;
          p.y += vy * dt;
          if (p.y > 1.15) {
            p.y = 1.15;
            if (vy > 0) vy = 0;
          }
          if (p.y <= 0) {
            p.y = 0;
            vy = 0;
          }
          this.playerVy.set(p.id, vy);
        }
        const wantsSprint = Boolean(inp.sprint) && !p.crouching && !inp.aiming && mag > 0.1;
        p.sprinting = wantsSprint && p.stamina > 2;
        p.aiming =
          Boolean(inp.aiming) &&
          !p.sprinting &&
          !p.hidingSpotId &&
          p.role === 'investigator' &&
          p.reloadingUntilSec <= this.elapsedSec;

        if (p.sprinting) {
          p.stamina = Math.max(
            0,
            p.stamina - 24 * (charMod?.sprintStaminaDrainMult ?? 1) * dt,
          );
        } else {
          p.stamina = Math.min(100, p.stamina + (mag < 0.1 ? 22 : 11) * dt);
        }

        const speed = p.hidingSpotId
          ? 0
          : p.role === 'watcher'
            ? 5.0
            : p.crouching
              ? GAME_CONSTANTS.CROUCH_SPEED * (charMod?.crouchSpeedMult ?? 1)
              : p.sprinting
                ? GAME_CONSTANTS.SPRINT_SPEED
                : p.aiming
                  ? GAME_CONSTANTS.WALK_SPEED * 0.8
                  : GAME_CONSTANTS.WALK_SPEED;

        const sin = Math.sin(p.yaw);
        const cos = Math.cos(p.yaw);
        // Match Three.js camera forward (-sin, -cos) and right (cos, -sin)
        const vx = (-sin * f + cos * r) * speed;
        const vz = (-cos * f - sin * r) * speed;

        const next = resolveCollision(
          p.x + vx * dt,
          p.z + vz * dt,
          GAME_CONSTANTS.PLAYER_RADIUS,
          closedDoors,
        );
        p.x = next.x;
        p.z = next.z;
        p.lastProcessedInput = inp.seq;

        if (p.role === 'watcher') {
          this.entityAI.state.x = p.x;
          this.entityAI.state.z = p.z;
          this.entityAI.state.yaw = p.yaw;
          this.entityAI.state.aiState = 'hunt';
          p.realm = 'veil';
          for (const inv of this.players.values()) {
            if (inv.id !== p.id && inv.alive && inv.role === 'investigator') {
              if (Math.hypot(inv.x - p.x, inv.z - p.z) <= 1.25) {
                this.downPlayer(inv, 'Claimed by The Watcher!');
              }
            }
          }
        } else if (p.sprinting) {
          this.entityAI.notifyNoise({ x: p.x, z: p.z, radius: 10, intensity: 0.7 });
        }
      }

      // Sync carried relic position
      if (p.carryingRelicId) {
        const relic = this.relics.find((r) => r.id === p.carryingRelicId);
        if (relic) {
          relic.x = p.x;
          relic.z = p.z;
        }
      }

      // Sanity & tether drain (scaled by difficulty mode)
      const diffMult =
        this.difficulty === 'story'
          ? 0.55
          : this.difficulty === 'endless'
            ? 1.75
            : this.difficulty === 'insanity'
              ? 1.5
              : this.difficulty === 'nightmare'
                ? 1.35
                : this.difficulty === 'hard'
                  ? 1.15
                  : 1.0;
      const drainRate =
        (p.realm === 'veil' ? 2.1 : p.lanternOn ? 0.25 : 0.75) *
        diffMult *
        (charMod?.sanityDrainMult ?? 1);
      p.sanity = Math.max(0, p.sanity - drainRate * dt);
      if (p.realm === 'veil') {
        const veilTetherMult = charMod?.veilTetherDrainMult ?? 1.0;
        p.tetherIntegrity = Math.max(
          0,
          p.tetherIntegrity -
            (1.2 + (p.sanity < 25 ? 1.5 : 0)) * diffMult * veilTetherMult * dt,
        );
        if (p.tetherIntegrity <= 0) {
          this.downPlayer(p, 'Their tether snapped in The Veil!');
        }
      } else {
        p.tetherIntegrity = Math.min(100, p.tetherIntegrity + 2.5 * dt);
      }
    }

    // Salt barrier repel check: crossing an intact salt line banishes The Watcher into cooldown
    for (const salt of this.saltBarriers) {
      if (salt.broken) continue;
      if (Math.hypot(this.entityAI.state.x - salt.x, this.entityAI.state.z - salt.z) <= 1.25) {
        salt.broken = true;
        this.entityAI.triggerCooldown(7.5);
        this.emitAlert(
          'tether_rescued',
          'A salt barrier burned The Watcher and forced it back!',
          salt.x,
          0,
          salt.z,
        );
      }
    }

    // Update Entity AI
    const aiResult = this.entityAI.tick(dt, [...this.players.values()], closedDoors);
    if (aiResult.stateChanged && this.entityAI.state.aiState === 'hunt') {
      this.emitAlert(
        'entity_hunt',
        'The Watcher has caught a scent!',
        this.entityAI.state.x,
        0,
        this.entityAI.state.z,
      );
    }

    for (const caughtId of aiResult.caughtPlayerIds) {
      const victim = this.players.get(caughtId);
      if (victim && victim.alive) {
        this.downPlayer(victim, 'Claimed by The Watcher!');
      }
    }

    // Check if The Watcher passes close to any unguarded physical body
    for (const body of this.bodies.values()) {
      const dist = Math.hypot(
        this.entityAI.state.x - body.x,
        this.entityAI.state.z - body.z,
      );
      if (dist <= 2.4 && !body.disturbed) {
        body.disturbed = true;
        this.emitAlert(
          'whisper',
          `Something is touching ${body.username}'s body! Ring the Recall Bell!`,
          body.x,
          0,
          body.z,
        );
      } else if (dist > 4.2 && body.disturbed) {
        body.disturbed = false;
      }

      if (body.disturbed) {
        const owner = this.players.get(body.playerId);
        if (owner && owner.alive && owner.realm === 'veil') {
          owner.tetherIntegrity = Math.max(0, owner.tetherIntegrity - 3.2 * dt);
        }
      }
    }

    // Procedural Horror Director ambient scares
    let nearestDist = Infinity;
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      const d = Math.hypot(p.x - this.entityAI.state.x, p.z - this.entityAI.state.z);
      if (d < nearestDist) nearestDist = d;
    }
    const scare = this.director.tick(
      dt,
      this.elapsedSec,
      [...this.players.values()],
      this.doors,
      this.relicsDeposited,
      nearestDist,
    );
    if (scare) {
      if (scare.doorIdToSlam) {
        const door = this.doors.find((d) => d.id === scare.doorIdToSlam);
        if (door) door.isOpen = false;
      }
      this.emitAlert(scare.kind, scare.message, scare.x, scare.y, scare.z);
    }

    // Prune expired pings
    const now = Date.now();
    this.pings = this.pings.filter((ping) => ping.expiresAt > now);

    // Periodic auto-save checkpoint every 5 seconds for signed-in players
    if (this.elapsedSec - this.lastAutoSaveSec >= 5) {
      this.lastAutoSaveSec = this.elapsedSec;
      this.persistAllCheckpoints();
    }

    // Check failure condition (investigators defeated)
    const investigators = [...this.players.values()].filter((p) => p.role === 'investigator');
    const anyAlive = (investigators.length > 0 ? investigators : [...this.players.values()]).some((p) => p.alive);
    if (!anyAlive && this.players.size > 0) {
      this.endMatch('failed');
    }
  }

  private downPlayer(p: PlayerState, reason: string): void {
    this.dropRelic(p);
    p.alive = false;
    p.sanity = 0;
    p.tetherIntegrity = 0;
    this.bodies.delete(p.id);
    this.emitAlert('player_down', `${p.username}: ${reason}`, p.x, 0, p.z);
  }

  private endMatch(outcome: MatchOutcome): void {
    if (this.status === 'ended') return;
    this.status = 'ended';
    this.outcome = outcome;
    this.stopLoop();

    if (this.matchId) {
      // Clear mid-run checkpoint once match concludes so players don't resume a finished run
      for (const p of this.players.values()) {
        if (!isGuestUserId(p.userId)) {
          try {
            clearPlayerRun(p.userId);
          } catch {
            // Non-fatal
          }
        }
      }

      recordMatchEnd({
        matchId: this.matchId,
        outcome,
        relicsDeposited: this.relicsDeposited,
        elapsedSec: this.elapsedSec,
        players: [...this.players.values()].map((p) => ({
          userId: p.userId,
          survived: p.alive,
          relicsCollected: p.relicsCollected,
          rescues: p.rescues,
          sanityFinal: p.sanity,
        })),
      });
      this.io?.to(this.roomCode).emit('match:ended', {
        matchId: this.matchId,
        outcome,
        elapsedSec: Math.round(this.elapsedSec),
        relicsDeposited: this.relicsDeposited,
      });
    }

    this.broadcastSnapshot();
  }

  public getSnapshot(): RoomSnapshot {
    return {
      roomCode: this.roomCode,
      hostId: this.hostId,
      status: this.status,
      difficulty: this.difficulty,
      mutators: { ...this.mutators },
      powerOn: this.powerOn,
      countdownSec: this.countdownSec,
      matchId: this.matchId,
      matchSeed: this.matchSeed,
      tick: this.tickCount,
      elapsedSec: Math.round(this.elapsedSec * 10) / 10,
      relicsDeposited: this.relicsDeposited,
      relicsRequired: GAME_CONSTANTS.RELICS_REQUIRED,
      outcome: this.outcome,
      players: [...this.players.values()].map((p) => ({
        ...p,
        x: Math.round(p.x * 100) / 100,
        z: Math.round(p.z * 100) / 100,
        stamina: Math.round(p.stamina),
        battery: Math.round(p.battery),
        sanity: Math.round(p.sanity),
        tetherIntegrity: Math.round(p.tetherIntegrity),
      })),
      bodies: [...this.bodies.values()],
      relics: this.relics.map((r) => ({ ...r })),
      doors: this.doors.map((d) => ({ ...d })),
      entity: {
        ...this.entityAI.state,
        x: Math.round(this.entityAI.state.x * 100) / 100,
        z: Math.round(this.entityAI.state.z * 100) / 100,
      },
      pings: this.pings,
      saltBarriers: this.saltBarriers.map((s) => ({ ...s })),
    };
  }

  private emitAlert(
    kind: Parameters<ServerToClientEvents['world:alert']>[0]['kind'],
    message: string,
    x?: number,
    y?: number,
    z?: number,
  ): void {
    if (
      this.matchId &&
      (kind === 'relic_picked' ||
        kind === 'relic_deposited' ||
        kind === 'tether_rescued' ||
        kind === 'player_down' ||
        kind === 'entity_hunt' ||
        kind === 'entity_staggered')
    ) {
      try {
        recordMatchEvent({ matchId: this.matchId, elapsedSec: this.elapsedSec, eventType: kind, message, x, z });
      } catch {
        // Non-fatal: never interrupt the live game tick on telemetry write
      }
      if (kind === 'relic_picked' || kind === 'relic_deposited' || kind === 'tether_rescued') {
        this.persistAllCheckpoints();
      }
    }
    this.io?.to(this.roomCode).emit('world:alert', { kind, message, x, y, z });
  }

  private broadcastSnapshot(): void {
    this.io?.to(this.roomCode).emit('room:state', this.getSnapshot());
  }

  private startLoop(): void {
    this.stopLoop();
    this.lastTickAt = Date.now();
    this.tickHandle = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(0.1, (now - this.lastTickAt) / 1000);
      this.lastTickAt = now;
      this.stepSimulation(dt);
      this.broadcastSnapshot();
    }, GAME_CONSTANTS.TICK_MS);
  }

  public stopLoop(): void {
    if (this.tickHandle) {
      clearInterval(this.tickHandle);
      this.tickHandle = null;
    }
    for (const timer of this.disconnectTimers.values()) {
      clearTimeout(timer);
    }
    this.disconnectTimers.clear();
  }
}
