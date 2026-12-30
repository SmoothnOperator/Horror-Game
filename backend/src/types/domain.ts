export type JsonValue =
  | string
  | number
  | boolean
  | null
  | { [key: string]: JsonValue }
  | JsonValue[];

export type JsonObject = { [key: string]: JsonValue };

export interface Player {
  id: string;
  email: string | null;
  passwordHash: string | null;
  displayName: string;
  isGuest: boolean;
  settings: JsonObject;
  createdAt: string;
  updatedAt: string;
}

export interface PublicPlayer {
  id: string;
  email: string | null;
  displayName: string;
  isGuest: boolean;
  settings: JsonObject;
  createdAt: string;
  updatedAt: string;
}

export interface RefreshTokenRecord {
  id: string;
  playerId: string;
  tokenHash: string;
  expiresAt: string;
  revokedAt: string | null;
  createdAt: string;
}

export interface SaveSlot {
  id: string;
  playerId: string;
  slotIndex: number;
  schemaVersion: number;
  revision: number;
  statePayload: JsonObject;
  checksum: string;
  unlockedEndings: string[];
  updatedAt: string;
}

export type LobbyStatus = "waiting" | "in_game" | "closed";

export interface LobbyMember {
  lobbyId: string;
  playerId: string;
  displayName: string;
  isReady: boolean;
  isConnected: boolean;
  reconnectTokenHash: string | null;
  disconnectedAt: string | null;
  joinedAt: string;
}

export interface PublicLobbyMember {
  playerId: string;
  displayName: string;
  isReady: boolean;
  isConnected: boolean;
  disconnectedAt: string | null;
  joinedAt: string;
}

export interface Lobby {
  id: string;
  code: string;
  hostPlayerId: string;
  status: LobbyStatus;
  maxPlayers: number;
  seed: string;
  region: string;
  members: LobbyMember[];
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  closedAt: string | null;
}

export interface PublicLobby {
  id: string;
  code: string;
  hostPlayerId: string;
  status: LobbyStatus;
  maxPlayers: number;
  seed: string;
  region: string;
  members: PublicLobbyMember[];
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  closedAt: string | null;
}

export const TELEMETRY_EVENT_TYPES = [
  "death",
  "chase_start",
  "chase_end",
  "jumpscare",
  "quit",
  "puzzle_solved",
  "item_pickup",
  "ending_reached",
  "custom",
] as const;

export type TelemetryEventType = (typeof TELEMETRY_EVENT_TYPES)[number];

export interface TelemetryEventInput {
  sessionId: string;
  lobbyId?: string | null;
  sceneId: string;
  eventType: TelemetryEventType;
  posX?: number;
  posY?: number;
  posZ?: number;
  metadata?: JsonObject;
  occurredAt?: string;
}

export interface TelemetryEvent {
  id: number;
  playerId: string | null;
  lobbyId: string | null;
  sessionId: string;
  sceneId: string;
  eventType: TelemetryEventType;
  posX: number;
  posY: number;
  posZ: number;
  metadata: JsonObject;
  occurredAt: string;
  receivedAt: string;
}

export interface HeatmapBucket {
  sceneId: string;
  eventType: TelemetryEventType;
  cellX: number;
  cellZ: number;
  count: number;
  avgY: number;
  lastOccurredAt: string;
}

export interface RemoteConfigEntry {
  key: string;
  value: JsonValue;
  description: string;
  updatedAt: string;
}

export const DEFAULT_REMOTE_CONFIGS: Array<{
  key: string;
  value: JsonValue;
  description: string;
}> = [
  {
    key: "maintenanceMode",
    value: false,
    description: "When true, clients show a maintenance notice and pause matchmaking.",
  },
  {
    key: "minClientVersion",
    value: "0.1.0",
    description: "Minimum supported client version string.",
  },
  {
    key: "scareCooldownSeconds",
    value: 45,
    description: "Minimum quiet window between major jumpscare events.",
  },
  {
    key: "enemyBaseSpeed",
    value: 3.6,
    description: "Base monster movement speed multiplier.",
  },
  {
    key: "flashlightDrainPerSec",
    value: 0.35,
    description: "Battery drain rate per second while flashlight is on.",
  },
  {
    key: "maxTensionLevel",
    value: 100,
    description: "Upper bound for the AI director tension meter.",
  },
  {
    key: "coOpReviveWindowSeconds",
    value: 25,
    description: "Seconds teammates have to revive a downed player.",
  },
  {
    key: "contentWarningsEnabled",
    value: true,
    description: "Show opt-in content sensitivity screen on first launch.",
  },
];

export function toPublicPlayer(player: Player): PublicPlayer {
  return {
    id: player.id,
    email: player.email,
    displayName: player.displayName,
    isGuest: player.isGuest,
    settings: player.settings,
    createdAt: player.createdAt,
    updatedAt: player.updatedAt,
  };
}

export function toPublicLobby(lobby: Lobby): PublicLobby {
  return {
    id: lobby.id,
    code: lobby.code,
    hostPlayerId: lobby.hostPlayerId,
    status: lobby.status,
    maxPlayers: lobby.maxPlayers,
    seed: lobby.seed,
    region: lobby.region,
    members: lobby.members.map((m) => ({
      playerId: m.playerId,
      displayName: m.displayName,
      isReady: m.isReady,
      isConnected: m.isConnected,
      disconnectedAt: m.disconnectedAt,
      joinedAt: m.joinedAt,
    })),
    createdAt: lobby.createdAt,
    updatedAt: lobby.updatedAt,
    startedAt: lobby.startedAt,
    closedAt: lobby.closedAt,
  };
}
