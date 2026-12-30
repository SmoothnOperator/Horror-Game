import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  DEFAULT_REMOTE_CONFIGS,
  type HeatmapBucket,
  type JsonObject,
  type JsonValue,
  type Lobby,
  type Player,
  type RefreshTokenRecord,
  type RemoteConfigEntry,
  type SaveSlot,
  type TelemetryEvent,
  type TelemetryEventInput,
} from "../types/domain.js";
import { safeEqualString } from "../utils/crypto.js";
import type { DataStore, HeatmapQuery, UpsertSaveInput, UpsertSaveResult } from "./interfaces.js";

interface PersistedState {
  players: Player[];
  refreshTokens: RefreshTokenRecord[];
  saveSlots: SaveSlot[];
  lobbies: Lobby[];
  telemetryEvents: TelemetryEvent[];
  nextTelemetryId: number;
  remoteConfigs: RemoteConfigEntry[];
}

function defaultState(): PersistedState {
  const now = new Date().toISOString();
  return {
    players: [],
    refreshTokens: [],
    saveSlots: [],
    lobbies: [],
    telemetryEvents: [],
    nextTelemetryId: 1,
    remoteConfigs: DEFAULT_REMOTE_CONFIGS.map((cfg) => ({
      ...cfg,
      updatedAt: now,
    })),
  };
}

export class DevMemoryStore implements DataStore {
  public readonly mode = "dev" as const;
  private state: PersistedState = defaultState();
  private readonly filePath: string | null;

  constructor(dataFile?: string) {
    this.filePath = dataFile ? resolve(process.cwd(), dataFile) : null;
  }

  async init(): Promise<void> {
    if (this.filePath && existsSync(this.filePath)) {
      try {
        const raw = readFileSync(this.filePath, "utf8");
        const parsed = JSON.parse(raw) as Partial<PersistedState>;
        this.state = {
          ...defaultState(),
          ...parsed,
        };
      } catch {
        this.state = defaultState();
      }
    }
    if (this.state.remoteConfigs.length === 0) {
      const now = new Date().toISOString();
      this.state.remoteConfigs = DEFAULT_REMOTE_CONFIGS.map((cfg) => ({
        ...cfg,
        updatedAt: now,
      }));
    }
    this.persist();
  }

  async close(): Promise<void> {
    this.persist();
  }

  async healthCheck(): Promise<{ ok: boolean; details?: string }> {
    return { ok: true, details: this.filePath ? `json:${this.filePath}` : "in-memory" };
  }

  private persist(): void {
    if (!this.filePath) return;
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(this.filePath, JSON.stringify(this.state, null, 2), "utf8");
  }

  private clone<T>(value: T): T {
    return structuredClone(value);
  }

  // Players & Auth
  async createPlayer(input: {
    email?: string | null;
    passwordHash?: string | null;
    displayName: string;
    isGuest: boolean;
    settings?: JsonObject;
  }): Promise<Player> {
    const email = input.email ? input.email.toLowerCase() : null;
    if (email && this.state.players.some((p) => p.email === email)) {
      throw new Error("EMAIL_EXISTS");
    }
    const now = new Date().toISOString();
    const player: Player = {
      id: randomUUID(),
      email,
      passwordHash: input.passwordHash ?? null,
      displayName: input.displayName,
      isGuest: input.isGuest,
      settings: input.settings ?? {},
      createdAt: now,
      updatedAt: now,
    };
    this.state.players.push(player);
    this.persist();
    return this.clone(player);
  }

  async getPlayerById(id: string): Promise<Player | null> {
    const found = this.state.players.find((p) => p.id === id);
    return found ? this.clone(found) : null;
  }

  async getPlayerByEmail(email: string): Promise<Player | null> {
    const norm = email.toLowerCase();
    const found = this.state.players.find((p) => p.email === norm);
    return found ? this.clone(found) : null;
  }

  async upgradeGuestPlayer(input: {
    playerId: string;
    email: string;
    passwordHash: string;
    displayName?: string;
  }): Promise<Player | null> {
    const email = input.email.toLowerCase();
    if (this.state.players.some((p) => p.email === email && p.id !== input.playerId)) {
      throw new Error("EMAIL_EXISTS");
    }
    const player = this.state.players.find((p) => p.id === input.playerId);
    if (!player) return null;
    player.email = email;
    player.passwordHash = input.passwordHash;
    player.isGuest = false;
    if (input.displayName) {
      player.displayName = input.displayName;
    }
    player.updatedAt = new Date().toISOString();
    this.persist();
    return this.clone(player);
  }

  async updatePlayerSettings(playerId: string, settings: JsonObject): Promise<Player | null> {
    const player = this.state.players.find((p) => p.id === playerId);
    if (!player) return null;
    player.settings = { ...player.settings, ...settings };
    player.updatedAt = new Date().toISOString();
    this.persist();
    return this.clone(player);
  }

  async deletePlayer(playerId: string): Promise<boolean> {
    const idx = this.state.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return false;
    this.state.players.splice(idx, 1);
    this.state.refreshTokens = this.state.refreshTokens.filter((t) => t.playerId !== playerId);
    this.state.saveSlots = this.state.saveSlots.filter((s) => s.playerId !== playerId);
    for (const lobby of this.state.lobbies) {
      lobby.members = lobby.members.filter((m) => m.playerId !== playerId);
      if (lobby.members.length === 0 && lobby.status !== "closed") {
        lobby.status = "closed";
        lobby.closedAt = new Date().toISOString();
      } else if (lobby.hostPlayerId === playerId && lobby.members.length > 0) {
        lobby.hostPlayerId = lobby.members[0].playerId;
      }
    }
    for (const evt of this.state.telemetryEvents) {
      if (evt.playerId === playerId) evt.playerId = null;
    }
    this.persist();
    return true;
  }

  // Refresh tokens
  async storeRefreshToken(input: {
    playerId: string;
    tokenHash: string;
    expiresAt: string;
  }): Promise<RefreshTokenRecord> {
    const record: RefreshTokenRecord = {
      id: randomUUID(),
      playerId: input.playerId,
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
      revokedAt: null,
      createdAt: new Date().toISOString(),
    };
    this.state.refreshTokens.push(record);
    this.persist();
    return this.clone(record);
  }

  async getRefreshTokenByHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    const found = this.state.refreshTokens.find((t) => t.tokenHash === tokenHash);
    return found ? this.clone(found) : null;
  }

  async revokeRefreshToken(tokenHash: string): Promise<void> {
    const found = this.state.refreshTokens.find((t) => t.tokenHash === tokenHash);
    if (found && !found.revokedAt) {
      found.revokedAt = new Date().toISOString();
      this.persist();
    }
  }

  async revokeAllPlayerRefreshTokens(playerId: string): Promise<void> {
    const now = new Date().toISOString();
    let changed = false;
    for (const token of this.state.refreshTokens) {
      if (token.playerId === playerId && !token.revokedAt) {
        token.revokedAt = now;
        changed = true;
      }
    }
    if (changed) this.persist();
  }

  // Cloud saves
  async listSaveSlots(playerId: string): Promise<SaveSlot[]> {
    return this.state.saveSlots
      .filter((s) => s.playerId === playerId)
      .sort((a, b) => a.slotIndex - b.slotIndex)
      .map((s) => this.clone(s));
  }

  async getSaveSlot(playerId: string, slotIndex: number): Promise<SaveSlot | null> {
    const found = this.state.saveSlots.find(
      (s) => s.playerId === playerId && s.slotIndex === slotIndex
    );
    return found ? this.clone(found) : null;
  }

  async upsertSaveSlot(input: UpsertSaveInput): Promise<UpsertSaveResult> {
    const existing = this.state.saveSlots.find(
      (s) => s.playerId === input.playerId && s.slotIndex === input.slotIndex
    );
    const now = new Date().toISOString();

    if (existing) {
      if (input.expectedRevision !== undefined && existing.revision !== input.expectedRevision) {
        return { ok: false, reason: "conflict", current: this.clone(existing) };
      }
      existing.schemaVersion = input.schemaVersion;
      existing.revision += 1;
      existing.statePayload = this.clone(input.statePayload);
      existing.checksum = input.checksum;
      existing.unlockedEndings = Array.from(
        new Set([...existing.unlockedEndings, ...input.unlockedEndings])
      );
      existing.updatedAt = now;
      this.persist();
      return { ok: true, save: this.clone(existing) };
    }

    if (input.expectedRevision !== undefined && input.expectedRevision !== 0) {
      const dummy: SaveSlot = {
        id: "",
        playerId: input.playerId,
        slotIndex: input.slotIndex,
        schemaVersion: input.schemaVersion,
        revision: 0,
        statePayload: {},
        checksum: "",
        unlockedEndings: [],
        updatedAt: now,
      };
      return { ok: false, reason: "conflict", current: dummy };
    }

    const created: SaveSlot = {
      id: randomUUID(),
      playerId: input.playerId,
      slotIndex: input.slotIndex,
      schemaVersion: input.schemaVersion,
      revision: 1,
      statePayload: this.clone(input.statePayload),
      checksum: input.checksum,
      unlockedEndings: Array.from(new Set(input.unlockedEndings)),
      updatedAt: now,
    };
    this.state.saveSlots.push(created);
    this.persist();
    return { ok: true, save: this.clone(created) };
  }

  async deleteSaveSlot(playerId: string, slotIndex: number): Promise<boolean> {
    const idx = this.state.saveSlots.findIndex(
      (s) => s.playerId === playerId && s.slotIndex === slotIndex
    );
    if (idx === -1) return false;
    this.state.saveSlots.splice(idx, 1);
    this.persist();
    return true;
  }

  // Lobbies
  async createLobby(input: {
    hostPlayerId: string;
    hostDisplayName: string;
    maxPlayers: number;
    region: string;
    code: string;
    seed: string;
    reconnectTokenHash: string;
  }): Promise<Lobby> {
    const now = new Date().toISOString();
    const id = randomUUID();
    const lobby: Lobby = {
      id,
      code: input.code.toUpperCase(),
      hostPlayerId: input.hostPlayerId,
      status: "waiting",
      maxPlayers: input.maxPlayers,
      seed: input.seed,
      region: input.region,
      members: [
        {
          lobbyId: id,
          playerId: input.hostPlayerId,
          displayName: input.hostDisplayName,
          isReady: false,
          isConnected: true,
          reconnectTokenHash: input.reconnectTokenHash,
          disconnectedAt: null,
          joinedAt: now,
        },
      ],
      createdAt: now,
      updatedAt: now,
      startedAt: null,
      closedAt: null,
    };
    this.state.lobbies.push(lobby);
    this.persist();
    return this.clone(lobby);
  }

  async getLobbyById(lobbyId: string): Promise<Lobby | null> {
    const found = this.state.lobbies.find((l) => l.id === lobbyId);
    return found ? this.clone(found) : null;
  }

  async getLobbyByCode(code: string): Promise<Lobby | null> {
    const norm = code.toUpperCase();
    const found = this.state.lobbies.find((l) => l.code === norm && l.status !== "closed");
    return found ? this.clone(found) : null;
  }

  async addLobbyMember(input: {
    lobbyId: string;
    playerId: string;
    displayName: string;
    reconnectTokenHash: string;
  }): Promise<
    { ok: true; lobby: Lobby } | { ok: false; reason: "not_found" | "closed" | "in_game" | "full" }
  > {
    const lobby = this.state.lobbies.find((l) => l.id === input.lobbyId);
    if (!lobby) return { ok: false, reason: "not_found" };
    if (lobby.status === "closed") return { ok: false, reason: "closed" };

    const existing = lobby.members.find((m) => m.playerId === input.playerId);
    if (existing) {
      existing.displayName = input.displayName;
      existing.isConnected = true;
      existing.disconnectedAt = null;
      existing.reconnectTokenHash = input.reconnectTokenHash;
      lobby.updatedAt = new Date().toISOString();
      this.persist();
      return { ok: true, lobby: this.clone(lobby) };
    }

    if (lobby.status === "in_game") return { ok: false, reason: "in_game" };
    if (lobby.members.length >= lobby.maxPlayers) return { ok: false, reason: "full" };

    const now = new Date().toISOString();
    lobby.members.push({
      lobbyId: lobby.id,
      playerId: input.playerId,
      displayName: input.displayName,
      isReady: false,
      isConnected: true,
      reconnectTokenHash: input.reconnectTokenHash,
      disconnectedAt: null,
      joinedAt: now,
    });
    lobby.updatedAt = now;
    this.persist();
    return { ok: true, lobby: this.clone(lobby) };
  }

  async setLobbyMemberReady(
    lobbyId: string,
    playerId: string,
    isReady: boolean
  ): Promise<Lobby | null> {
    const lobby = this.state.lobbies.find((l) => l.id === lobbyId && l.status !== "closed");
    if (!lobby) return null;
    const member = lobby.members.find((m) => m.playerId === playerId);
    if (!member) return null;
    member.isReady = isReady;
    lobby.updatedAt = new Date().toISOString();
    this.persist();
    return this.clone(lobby);
  }

  async setLobbyMemberConnection(
    lobbyId: string,
    playerId: string,
    isConnected: boolean
  ): Promise<Lobby | null> {
    const lobby = this.state.lobbies.find((l) => l.id === lobbyId && l.status !== "closed");
    if (!lobby) return null;
    const member = lobby.members.find((m) => m.playerId === playerId);
    if (!member) return null;
    const now = new Date().toISOString();
    member.isConnected = isConnected;
    member.disconnectedAt = isConnected ? null : now;
    lobby.updatedAt = now;
    this.persist();
    return this.clone(lobby);
  }

  async reconnectLobbyMember(input: {
    lobbyId: string;
    playerId: string;
    reconnectTokenHash: string;
    graceSeconds: number;
  }): Promise<
    { ok: true; lobby: Lobby } | { ok: false; reason: "not_found" | "invalid_token" | "expired" }
  > {
    const lobby = this.state.lobbies.find((l) => l.id === input.lobbyId && l.status !== "closed");
    if (!lobby) return { ok: false, reason: "not_found" };
    const member = lobby.members.find((m) => m.playerId === input.playerId);
    if (!member) return { ok: false, reason: "not_found" };
    if (
      !member.reconnectTokenHash ||
      !safeEqualString(member.reconnectTokenHash, input.reconnectTokenHash)
    ) {
      return { ok: false, reason: "invalid_token" };
    }
    if (member.disconnectedAt) {
      const elapsedSec = (Date.now() - Date.parse(member.disconnectedAt)) / 1000;
      if (elapsedSec > input.graceSeconds) {
        return { ok: false, reason: "expired" };
      }
    }
    const now = new Date().toISOString();
    member.isConnected = true;
    member.disconnectedAt = null;
    lobby.updatedAt = now;
    this.persist();
    return { ok: true, lobby: this.clone(lobby) };
  }

  async startLobby(
    lobbyId: string,
    hostPlayerId: string
  ): Promise<
    { ok: true; lobby: Lobby } | { ok: false; reason: "not_found" | "forbidden" | "invalid_state" }
  > {
    const lobby = this.state.lobbies.find((l) => l.id === lobbyId);
    if (!lobby) return { ok: false, reason: "not_found" };
    if (lobby.hostPlayerId !== hostPlayerId) return { ok: false, reason: "forbidden" };
    if (lobby.status !== "waiting") return { ok: false, reason: "invalid_state" };
    const now = new Date().toISOString();
    lobby.status = "in_game";
    lobby.startedAt = now;
    lobby.updatedAt = now;
    this.persist();
    return { ok: true, lobby: this.clone(lobby) };
  }

  async removeLobbyMember(lobbyId: string, playerId: string): Promise<Lobby | null> {
    const lobby = this.state.lobbies.find((l) => l.id === lobbyId);
    if (!lobby) return null;
    lobby.members = lobby.members.filter((m) => m.playerId !== playerId);
    const now = new Date().toISOString();
    lobby.updatedAt = now;
    if (lobby.members.length === 0) {
      lobby.status = "closed";
      lobby.closedAt = now;
    } else if (lobby.hostPlayerId === playerId) {
      lobby.hostPlayerId = lobby.members[0].playerId;
    }
    this.persist();
    return this.clone(lobby);
  }

  async pruneExpiredDisconnectedMembers(
    graceSeconds: number
  ): Promise<Array<{ lobby: Lobby; removedPlayerIds: string[] }>> {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const updates: Array<{ lobby: Lobby; removedPlayerIds: string[] }> = [];

    for (const lobby of this.state.lobbies) {
      if (lobby.status === "closed") continue;
      const expired = lobby.members.filter(
        (m) =>
          !m.isConnected &&
          m.disconnectedAt &&
          (nowMs - Date.parse(m.disconnectedAt)) / 1000 > graceSeconds
      );
      if (expired.length === 0) continue;

      const removedPlayerIds = expired.map((m) => m.playerId);
      lobby.members = lobby.members.filter((m) => !removedPlayerIds.includes(m.playerId));
      lobby.updatedAt = nowIso;
      if (lobby.members.length === 0) {
        lobby.status = "closed";
        lobby.closedAt = nowIso;
      } else if (removedPlayerIds.includes(lobby.hostPlayerId)) {
        lobby.hostPlayerId = lobby.members[0].playerId;
      }
      updates.push({ lobby: this.clone(lobby), removedPlayerIds });
    }

    if (updates.length > 0) this.persist();
    return updates;
  }

  // Telemetry & Heatmaps
  async insertTelemetryBatch(
    playerId: string | null,
    events: TelemetryEventInput[]
  ): Promise<TelemetryEvent[]> {
    const receivedAt = new Date().toISOString();
    const inserted: TelemetryEvent[] = [];
    for (const item of events) {
      const evt: TelemetryEvent = {
        id: this.state.nextTelemetryId++,
        playerId,
        lobbyId: item.lobbyId ?? null,
        sessionId: item.sessionId,
        sceneId: item.sceneId,
        eventType: item.eventType,
        posX: item.posX ?? 0,
        posY: item.posY ?? 0,
        posZ: item.posZ ?? 0,
        metadata: item.metadata ?? {},
        occurredAt: item.occurredAt ?? receivedAt,
        receivedAt,
      };
      this.state.telemetryEvents.push(evt);
      inserted.push(evt);
    }
    this.persist();
    return inserted.map((e) => this.clone(e));
  }

  async getHeatmap(query: HeatmapQuery): Promise<HeatmapBucket[]> {
    const sinceMs = query.since ? Date.parse(query.since) : 0;
    const buckets = new Map<
      string,
      {
        sceneId: string;
        eventType: TelemetryEvent["eventType"];
        cellX: number;
        cellZ: number;
        count: number;
        sumY: number;
        lastOccurredAt: string;
      }
    >();

    for (const evt of this.state.telemetryEvents) {
      if (query.sceneId && evt.sceneId !== query.sceneId) continue;
      if (query.eventType && evt.eventType !== query.eventType) continue;
      if (sinceMs && Date.parse(evt.occurredAt) < sinceMs) continue;

      const cellX = Math.floor(evt.posX / query.cellSize) * query.cellSize;
      const cellZ = Math.floor(evt.posZ / query.cellSize) * query.cellSize;
      const key = `${evt.sceneId}|${evt.eventType}|${cellX}|${cellZ}`;
      const existing = buckets.get(key);
      if (existing) {
        existing.count += 1;
        existing.sumY += evt.posY;
        if (evt.occurredAt > existing.lastOccurredAt) {
          existing.lastOccurredAt = evt.occurredAt;
        }
      } else {
        buckets.set(key, {
          sceneId: evt.sceneId,
          eventType: evt.eventType,
          cellX,
          cellZ,
          count: 1,
          sumY: evt.posY,
          lastOccurredAt: evt.occurredAt,
        });
      }
    }

    return Array.from(buckets.values())
      .map((b) => ({
        sceneId: b.sceneId,
        eventType: b.eventType,
        cellX: b.cellX,
        cellZ: b.cellZ,
        count: b.count,
        avgY: Number((b.sumY / b.count).toFixed(3)),
        lastOccurredAt: b.lastOccurredAt,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, query.limit);
  }

  async listPlayerTelemetry(playerId: string, limit: number): Promise<TelemetryEvent[]> {
    return this.state.telemetryEvents
      .filter((e) => e.playerId === playerId)
      .slice(-limit)
      .map((e) => this.clone(e));
  }

  // Remote config
  async listRemoteConfigs(): Promise<RemoteConfigEntry[]> {
    return this.state.remoteConfigs
      .slice()
      .sort((a, b) => a.key.localeCompare(b.key))
      .map((c) => this.clone(c));
  }

  async upsertRemoteConfig(
    key: string,
    value: JsonValue,
    description?: string
  ): Promise<RemoteConfigEntry> {
    const now = new Date().toISOString();
    const existing = this.state.remoteConfigs.find((c) => c.key === key);
    if (existing) {
      existing.value = this.clone(value);
      if (description !== undefined) existing.description = description;
      existing.updatedAt = now;
      this.persist();
      return this.clone(existing);
    }
    const created: RemoteConfigEntry = {
      key,
      value: this.clone(value),
      description: description ?? "",
      updatedAt: now,
    };
    this.state.remoteConfigs.push(created);
    this.persist();
    return this.clone(created);
  }
}
