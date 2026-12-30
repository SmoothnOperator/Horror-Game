import type {
  HeatmapBucket,
  JsonObject,
  JsonValue,
  Lobby,
  Player,
  RefreshTokenRecord,
  RemoteConfigEntry,
  SaveSlot,
  TelemetryEvent,
  TelemetryEventInput,
  TelemetryEventType,
} from "../types/domain.js";

export interface UpsertSaveInput {
  playerId: string;
  slotIndex: number;
  schemaVersion: number;
  expectedRevision?: number;
  statePayload: JsonObject;
  checksum: string;
  unlockedEndings: string[];
}

export type UpsertSaveResult =
  | { ok: true; save: SaveSlot }
  | { ok: false; reason: "conflict"; current: SaveSlot };

export interface HeatmapQuery {
  sceneId?: string;
  eventType?: TelemetryEventType;
  cellSize: number;
  since?: string;
  limit: number;
}

export interface DataStore {
  readonly mode: "dev" | "postgres";
  init(): Promise<void>;
  close(): Promise<void>;
  healthCheck(): Promise<{ ok: boolean; details?: string }>;

  // Players & Auth
  createPlayer(input: {
    email?: string | null;
    passwordHash?: string | null;
    displayName: string;
    isGuest: boolean;
    settings?: JsonObject;
  }): Promise<Player>;
  getPlayerById(id: string): Promise<Player | null>;
  getPlayerByEmail(email: string): Promise<Player | null>;
  upgradeGuestPlayer(input: {
    playerId: string;
    email: string;
    passwordHash: string;
    displayName?: string;
  }): Promise<Player | null>;
  updatePlayerSettings(playerId: string, settings: JsonObject): Promise<Player | null>;
  deletePlayer(playerId: string): Promise<boolean>;

  // Refresh tokens
  storeRefreshToken(input: {
    playerId: string;
    tokenHash: string;
    expiresAt: string;
  }): Promise<RefreshTokenRecord>;
  getRefreshTokenByHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  revokeRefreshToken(tokenHash: string): Promise<void>;
  revokeAllPlayerRefreshTokens(playerId: string): Promise<void>;

  // Cloud saves
  listSaveSlots(playerId: string): Promise<SaveSlot[]>;
  getSaveSlot(playerId: string, slotIndex: number): Promise<SaveSlot | null>;
  upsertSaveSlot(input: UpsertSaveInput): Promise<UpsertSaveResult>;
  deleteSaveSlot(playerId: string, slotIndex: number): Promise<boolean>;

  // Lobbies (2-4 player co-op)
  createLobby(input: {
    hostPlayerId: string;
    hostDisplayName: string;
    maxPlayers: number;
    region: string;
    code: string;
    seed: string;
    reconnectTokenHash: string;
  }): Promise<Lobby>;
  getLobbyById(lobbyId: string): Promise<Lobby | null>;
  getLobbyByCode(code: string): Promise<Lobby | null>;
  addLobbyMember(input: {
    lobbyId: string;
    playerId: string;
    displayName: string;
    reconnectTokenHash: string;
  }): Promise<{ ok: true; lobby: Lobby } | { ok: false; reason: "not_found" | "closed" | "in_game" | "full" }>;
  setLobbyMemberReady(lobbyId: string, playerId: string, isReady: boolean): Promise<Lobby | null>;
  setLobbyMemberConnection(
    lobbyId: string,
    playerId: string,
    isConnected: boolean
  ): Promise<Lobby | null>;
  reconnectLobbyMember(input: {
    lobbyId: string;
    playerId: string;
    reconnectTokenHash: string;
    graceSeconds: number;
  }): Promise<
    | { ok: true; lobby: Lobby }
    | { ok: false; reason: "not_found" | "invalid_token" | "expired" }
  >;
  startLobby(lobbyId: string, hostPlayerId: string): Promise<{ ok: true; lobby: Lobby } | { ok: false; reason: "not_found" | "forbidden" | "invalid_state" }>;
  removeLobbyMember(lobbyId: string, playerId: string): Promise<Lobby | null>;
  pruneExpiredDisconnectedMembers(graceSeconds: number): Promise<Array<{ lobby: Lobby; removedPlayerIds: string[] }>>;

  // Telemetry & Heatmaps
  insertTelemetryBatch(
    playerId: string | null,
    events: TelemetryEventInput[]
  ): Promise<TelemetryEvent[]>;
  getHeatmap(query: HeatmapQuery): Promise<HeatmapBucket[]>;
  listPlayerTelemetry(playerId: string, limit: number): Promise<TelemetryEvent[]>;

  // Remote config
  listRemoteConfigs(): Promise<RemoteConfigEntry[]>;
  upsertRemoteConfig(key: string, value: JsonValue, description?: string): Promise<RemoteConfigEntry>;
}
