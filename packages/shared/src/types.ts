import type { CharacterId } from './characters.js';

export type Realm = 'house' | 'veil';

export type RoomStatus = 'lobby' | 'playing' | 'ended';

export type MatchOutcome = 'escaped' | 'failed' | 'aborted';

export type Difficulty = 'story' | 'normal' | 'hard' | 'nightmare' | 'insanity' | 'endless';

export type PlayerRole = 'investigator' | 'watcher';

export interface MatchMutators {
  pitchBlack: boolean;
  noRecallBell: boolean;
  oneLife: boolean;
}

export type EntityAIState =
  | 'dormant'
  | 'patrol'
  | 'investigate'
  | 'hunt'
  | 'cooldown';

export type PingType = 'relic' | 'watch_body' | 'danger' | 'come_here';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface PlayerInput {
  seq: number;
  forward: number; // -1..1
  right: number;   // -1..1
  yaw: number;
  pitch: number;
  sprint: boolean;
  crouch: boolean;
  jump?: boolean;
  lanternOn: boolean;
  aiming?: boolean;
}

export interface PlayerState {
  id: string;
  userId: string;
  username: string;
  characterId: CharacterId;
  role: PlayerRole;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  realm: Realm;
  lanternOn: boolean;
  crouching: boolean;
  sprinting: boolean;
  aiming: boolean;
  hidingSpotId: string | null;
  stamina: number;         // 0..100
  battery: number;         // 0..100
  saltCharges: number;     // remaining salt pouches
  ammoInClip: number;      // loaded silver-salt rounds (0..6)
  ammoReserve: number;     // reserve silver-salt rounds
  reloadingUntilSec: number; // match elapsedSec when active reload finishes (0 if idle)
  sanity: number;          // 0..100
  tetherIntegrity: number; // 0..100
  alive: boolean;
  carryingRelicId: string | null;
  ready: boolean;
  connected: boolean;
  relicsCollected: number;
  rescues: number;
  lastProcessedInput: number;
}

export interface BodyState {
  playerId: string;
  username: string;
  characterId: CharacterId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  disturbed: boolean;
}

export interface RelicState {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  realm: Realm;
  carrierId: string | null;
  deposited: boolean;
}

export interface DoorState {
  id: string;
  isOpen: boolean;
  locked: boolean;
}

export interface EntityState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  aiState: EntityAIState;
  realm: Realm;
  targetPlayerId: string | null;
}

export interface WorldPing {
  id: string;
  playerId: string;
  username: string;
  type: PingType;
  x: number;
  y: number;
  z: number;
  realm: Realm;
  expiresAt: number;
}

export interface SaltBarrier {
  id: string;
  x: number;
  z: number;
  broken: boolean;
}

export interface ChatMessage {
  id: string;
  playerId: string;
  username: string;
  text: string;
  realm: Realm;
  timestamp: number;
}

export interface RoomSnapshot {
  roomCode: string;
  hostId: string;
  status: RoomStatus;
  difficulty: Difficulty;
  mutators: MatchMutators;
  powerOn: boolean;
  countdownSec: number | null;
  matchId: string | null;
  matchSeed: number;
  tick: number;
  elapsedSec: number;
  relicsDeposited: number;
  relicsRequired: number;
  outcome: MatchOutcome | null;
  players: PlayerState[];
  bodies: BodyState[];
  relics: RelicState[];
  doors: DoorState[];
  entity: EntityState;
  pings: WorldPing[];
  saltBarriers: SaltBarrier[];
}

export interface LeaderboardEntry {
  userId: string;
  username: string;
  matchesPlayed: number;
  matchesWon: number;
  totalRelics: number;
  totalRescues: number;
  fastestEscapeSec: number | null;
}

export interface PlayerSettings {
  sensitivity: number;
  volume: number;
  brightness: number;
  muted: boolean;
  quality?: 'auto' | 'ultra' | 'smooth' | 'balanced' | 'high';
  fpsCap?: 'auto' | 24 | 30 | 45 | 60;
  cameraMode?: 'first' | 'third';
}

export interface PlayerSavedRun {
  savedAt: number;
  difficulty: Difficulty;
  mutators: MatchMutators;
  powerOn: boolean;
  matchSeed: number;
  elapsedSec: number;
  relicsDeposited: number;
  player: {
    characterId?: CharacterId;
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    realm: Realm;
    lanternOn: boolean;
    crouching: boolean;
    hidingSpotId: string | null;
    stamina: number;
    battery: number;
    saltCharges: number;
    ammoInClip?: number;
    ammoReserve?: number;
    sanity: number;
    tetherIntegrity: number;
    carryingRelicId: string | null;
    relicsCollected: number;
    rescues: number;
  };
  body: BodyState | null;
  relics: RelicState[];
  doors: DoorState[];
  saltBarriers: SaltBarrier[];
  entity: EntityState;
}

export interface SavedStateResponse {
  savedRun: PlayerSavedRun | null;
  settings: Partial<PlayerSettings>;
  updatedAt: number | null;
}

export interface AuthUserSummary {
  id: string;
  username: string;
  email?: string | null;
  avatarUrl?: string | null;
  authProvider: 'guest' | 'local' | 'google';
  isGuest: boolean;
  createdAt?: number;
}

export const GAME_CONSTANTS = {
  SERVER_TICK_HZ: 20,
  TICK_MS: 50,
  MAX_PLAYERS: 6,
  PLAYER_RADIUS: 0.42,
  WALK_SPEED: 3.8,
  SPRINT_SPEED: 6.2,
  CROUCH_SPEED: 2.0,
  RELICS_REQUIRED: 3,
  INTERACT_RADIUS: 2.6,
  SEANCE_RADIUS: 2.2,
  BELL_RESCUE_RADIUS: 3.0,
  RECONNECT_GRACE_MS: 60_000,
  MAX_CHAT_LENGTH: 180,
} as const;
