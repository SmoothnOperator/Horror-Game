import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Redis } from "ioredis";
import pg from "pg";
import type {
  HeatmapBucket,
  JsonObject,
  JsonValue,
  Lobby,
  LobbyMember,
  Player,
  RefreshTokenRecord,
  RemoteConfigEntry,
  SaveSlot,
  TelemetryEvent,
  TelemetryEventInput,
} from "../types/domain.js";
import { safeEqualString } from "../utils/crypto.js";
import type { DataStore, HeatmapQuery, UpsertSaveInput, UpsertSaveResult } from "./interfaces.js";

const { Pool } = pg;

function mapPlayer(row: Record<string, unknown>): Player {
  return {
    id: String(row.id),
    email: row.email ? String(row.email) : null,
    passwordHash: row.password_hash ? String(row.password_hash) : null,
    displayName: String(row.display_name),
    isGuest: Boolean(row.is_guest),
    settings: (row.settings ?? {}) as JsonObject,
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

function mapSave(row: Record<string, unknown>): SaveSlot {
  return {
    id: String(row.id),
    playerId: String(row.player_id),
    slotIndex: Number(row.slot_index),
    schemaVersion: Number(row.schema_version),
    revision: Number(row.revision),
    statePayload: (row.state_payload ?? {}) as JsonObject,
    checksum: String(row.checksum),
    unlockedEndings: Array.isArray(row.unlocked_endings)
      ? row.unlocked_endings.map(String)
      : [],
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

function mapMember(row: Record<string, unknown>): LobbyMember {
  return {
    lobbyId: String(row.lobby_id),
    playerId: String(row.player_id),
    displayName: String(row.display_name),
    isReady: Boolean(row.is_ready),
    isConnected: Boolean(row.is_connected),
    reconnectTokenHash: row.reconnect_token_hash ? String(row.reconnect_token_hash) : null,
    disconnectedAt: row.disconnected_at ? new Date(String(row.disconnected_at)).toISOString() : null,
    joinedAt: new Date(String(row.joined_at)).toISOString(),
  };
}

function mapTelemetry(row: Record<string, unknown>): TelemetryEvent {
  return {
    id: Number(row.id),
    playerId: row.player_id ? String(row.player_id) : null,
    lobbyId: row.lobby_id ? String(row.lobby_id) : null,
    sessionId: String(row.session_id),
    sceneId: String(row.scene_id),
    eventType: String(row.event_type) as TelemetryEvent["eventType"],
    posX: Number(row.pos_x),
    posY: Number(row.pos_y),
    posZ: Number(row.pos_z),
    metadata: (row.metadata ?? {}) as JsonObject,
    occurredAt: new Date(String(row.occurred_at)).toISOString(),
    receivedAt: new Date(String(row.received_at)).toISOString(),
  };
}

export class PostgresRedisStore implements DataStore {
  public readonly mode = "postgres" as const;
  private readonly pool: pg.Pool;
  private readonly redis: Redis;
  private readonly configCacheKey = "horror:remote_config:all";

  constructor(databaseUrl: string, redisUrl: string) {
    this.pool = new Pool({ connectionString: databaseUrl, max: 10 });
    this.redis = new Redis(redisUrl, { lazyConnect: true, maxRetriesPerRequest: 2 });
  }

  async init(): Promise<void> {
    await this.redis.connect();
    const schemaPath = resolve(process.cwd(), "sql", "001_init.sql");
    const ddl = readFileSync(schemaPath, "utf8");
    await this.pool.query(ddl);
  }

  async close(): Promise<void> {
    await Promise.allSettled([this.pool.end(), this.redis.quit()]);
  }

  async healthCheck(): Promise<{ ok: boolean; details?: string }> {
    try {
      await this.pool.query("SELECT 1");
      const pong = await this.redis.ping();
      return { ok: pong === "PONG", details: `pg:ok redis:${pong}` };
    } catch (err) {
      return { ok: false, details: err instanceof Error ? err.message : "connection error" };
    }
  }

  // Players & Auth
  async createPlayer(input: {
    email?: string | null;
    passwordHash?: string | null;
    displayName: string;
    isGuest: boolean;
    settings?: JsonObject;
  }): Promise<Player> {
    try {
      const res = await this.pool.query(
        `INSERT INTO players (email, password_hash, display_name, is_guest, settings)
         VALUES ($1, $2, $3, $4, $5::jsonb)
         RETURNING *`,
        [
          input.email ? input.email.toLowerCase() : null,
          input.passwordHash ?? null,
          input.displayName,
          input.isGuest,
          JSON.stringify(input.settings ?? {}),
        ]
      );
      return mapPlayer(res.rows[0]);
    } catch (err) {
      if ((err as { code?: string }).code === "23505") {
        throw new Error("EMAIL_EXISTS");
      }
      throw err;
    }
  }

  async getPlayerById(id: string): Promise<Player | null> {
    const res = await this.pool.query(`SELECT * FROM players WHERE id = $1`, [id]);
    return res.rows[0] ? mapPlayer(res.rows[0]) : null;
  }

  async getPlayerByEmail(email: string): Promise<Player | null> {
    const res = await this.pool.query(`SELECT * FROM players WHERE email = $1`, [
      email.toLowerCase(),
    ]);
    return res.rows[0] ? mapPlayer(res.rows[0]) : null;
  }

  async upgradeGuestPlayer(input: {
    playerId: string;
    email: string;
    passwordHash: string;
    displayName?: string;
  }): Promise<Player | null> {
    try {
      const res = await this.pool.query(
        `UPDATE players
         SET email = $2,
             password_hash = $3,
             display_name = COALESCE($4, display_name),
             is_guest = FALSE,
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [input.playerId, input.email.toLowerCase(), input.passwordHash, input.displayName ?? null]
      );
      return res.rows[0] ? mapPlayer(res.rows[0]) : null;
    } catch (err) {
      if ((err as { code?: string }).code === "23505") {
        throw new Error("EMAIL_EXISTS");
      }
      throw err;
    }
  }

  async updatePlayerSettings(playerId: string, settings: JsonObject): Promise<Player | null> {
    const res = await this.pool.query(
      `UPDATE players
       SET settings = settings || $2::jsonb, updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [playerId, JSON.stringify(settings)]
    );
    return res.rows[0] ? mapPlayer(res.rows[0]) : null;
  }

  async deletePlayer(playerId: string): Promise<boolean> {
    const res = await this.pool.query(`DELETE FROM players WHERE id = $1`, [playerId]);
    return (res.rowCount ?? 0) > 0;
  }

  // Refresh tokens
  async storeRefreshToken(input: {
    playerId: string;
    tokenHash: string;
    expiresAt: string;
  }): Promise<RefreshTokenRecord> {
    const res = await this.pool.query(
      `INSERT INTO refresh_tokens (player_id, token_hash, expires_at)
       VALUES ($1, $2, $3)
       RETURNING *`,
      [input.playerId, input.tokenHash, input.expiresAt]
    );
    const row = res.rows[0];
    return {
      id: String(row.id),
      playerId: String(row.player_id),
      tokenHash: String(row.token_hash),
      expiresAt: new Date(String(row.expires_at)).toISOString(),
      revokedAt: row.revoked_at ? new Date(String(row.revoked_at)).toISOString() : null,
      createdAt: new Date(String(row.created_at)).toISOString(),
    };
  }

  async getRefreshTokenByHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    const res = await this.pool.query(`SELECT * FROM refresh_tokens WHERE token_hash = $1`, [
      tokenHash,
    ]);
    if (!res.rows[0]) return null;
    const row = res.rows[0];
    return {
      id: String(row.id),
      playerId: String(row.player_id),
      tokenHash: String(row.token_hash),
      expiresAt: new Date(String(row.expires_at)).toISOString(),
      revokedAt: row.revoked_at ? new Date(String(row.revoked_at)).toISOString() : null,
      createdAt: new Date(String(row.created_at)).toISOString(),
    };
  }

  async revokeRefreshToken(tokenHash: string): Promise<void> {
    await this.pool.query(
      `UPDATE refresh_tokens SET revoked_at = NOW() WHERE token_hash = $1 AND revoked_at IS NULL`,
      [tokenHash]
    );
  }

  async revokeAllPlayerRefreshTokens(playerId: string): Promise<void> {
    await this.pool.query(
      `UPDATE refresh_tokens SET revoked_at = NOW() WHERE player_id = $1 AND revoked_at IS NULL`,
      [playerId]
    );
  }

  // Cloud saves
  async listSaveSlots(playerId: string): Promise<SaveSlot[]> {
    const res = await this.pool.query(
      `SELECT * FROM save_slots WHERE player_id = $1 ORDER BY slot_index ASC`,
      [playerId]
    );
    return res.rows.map(mapSave);
  }

  async getSaveSlot(playerId: string, slotIndex: number): Promise<SaveSlot | null> {
    const res = await this.pool.query(
      `SELECT * FROM save_slots WHERE player_id = $1 AND slot_index = $2`,
      [playerId, slotIndex]
    );
    return res.rows[0] ? mapSave(res.rows[0]) : null;
  }

  async upsertSaveSlot(input: UpsertSaveInput): Promise<UpsertSaveResult> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const existingRes = await client.query(
        `SELECT * FROM save_slots WHERE player_id = $1 AND slot_index = $2 FOR UPDATE`,
        [input.playerId, input.slotIndex]
      );
      if (existingRes.rows[0]) {
        const current = mapSave(existingRes.rows[0]);
        if (input.expectedRevision !== undefined && current.revision !== input.expectedRevision) {
          await client.query("ROLLBACK");
          return { ok: false, reason: "conflict", current };
        }
        const mergedEndings = Array.from(
          new Set([...current.unlockedEndings, ...input.unlockedEndings])
        );
        const updated = await client.query(
          `UPDATE save_slots
           SET schema_version = $3,
               revision = revision + 1,
               state_payload = $4::jsonb,
               checksum = $5,
               unlocked_endings = $6,
               updated_at = NOW()
           WHERE player_id = $1 AND slot_index = $2
           RETURNING *`,
          [
            input.playerId,
            input.slotIndex,
            input.schemaVersion,
            JSON.stringify(input.statePayload),
            input.checksum,
            mergedEndings,
          ]
        );
        await client.query("COMMIT");
        return { ok: true, save: mapSave(updated.rows[0]) };
      }

      if (input.expectedRevision !== undefined && input.expectedRevision !== 0) {
        await client.query("ROLLBACK");
        return {
          ok: false,
          reason: "conflict",
          current: {
            id: "",
            playerId: input.playerId,
            slotIndex: input.slotIndex,
            schemaVersion: input.schemaVersion,
            revision: 0,
            statePayload: {},
            checksum: "",
            unlockedEndings: [],
            updatedAt: new Date().toISOString(),
          },
        };
      }

      const inserted = await client.query(
        `INSERT INTO save_slots (player_id, slot_index, schema_version, revision, state_payload, checksum, unlocked_endings)
         VALUES ($1, $2, $3, 1, $4::jsonb, $5, $6)
         RETURNING *`,
        [
          input.playerId,
          input.slotIndex,
          input.schemaVersion,
          JSON.stringify(input.statePayload),
          input.checksum,
          Array.from(new Set(input.unlockedEndings)),
        ]
      );
      await client.query("COMMIT");
      return { ok: true, save: mapSave(inserted.rows[0]) };
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async deleteSaveSlot(playerId: string, slotIndex: number): Promise<boolean> {
    const res = await this.pool.query(
      `DELETE FROM save_slots WHERE player_id = $1 AND slot_index = $2`,
      [playerId, slotIndex]
    );
    return (res.rowCount ?? 0) > 0;
  }

  // Lobbies
  private async hydrateLobby(lobbyRow: Record<string, unknown>, client?: pg.PoolClient): Promise<Lobby> {
    const runner = client ?? this.pool;
    const membersRes = await runner.query(
      `SELECT * FROM lobby_members WHERE lobby_id = $1 ORDER BY joined_at ASC`,
      [lobbyRow.id]
    );
    return {
      id: String(lobbyRow.id),
      code: String(lobbyRow.code).trim(),
      hostPlayerId: String(lobbyRow.host_player_id),
      status: String(lobbyRow.status) as Lobby["status"],
      maxPlayers: Number(lobbyRow.max_players),
      seed: String(lobbyRow.seed),
      region: String(lobbyRow.region),
      members: membersRes.rows.map(mapMember),
      createdAt: new Date(String(lobbyRow.created_at)).toISOString(),
      updatedAt: new Date(String(lobbyRow.updated_at)).toISOString(),
      startedAt: lobbyRow.started_at ? new Date(String(lobbyRow.started_at)).toISOString() : null,
      closedAt: lobbyRow.closed_at ? new Date(String(lobbyRow.closed_at)).toISOString() : null,
    };
  }

  async createLobby(input: {
    hostPlayerId: string;
    hostDisplayName: string;
    maxPlayers: number;
    region: string;
    code: string;
    seed: string;
    reconnectTokenHash: string;
  }): Promise<Lobby> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const res = await client.query(
        `INSERT INTO lobbies (code, host_player_id, max_players, seed, region)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING *`,
        [input.code.toUpperCase(), input.hostPlayerId, input.maxPlayers, input.seed, input.region]
      );
      const lobbyRow = res.rows[0];
      await client.query(
        `INSERT INTO lobby_members (lobby_id, player_id, display_name, reconnect_token_hash)
         VALUES ($1, $2, $3, $4)`,
        [lobbyRow.id, input.hostPlayerId, input.hostDisplayName, input.reconnectTokenHash]
      );
      const lobby = await this.hydrateLobby(lobbyRow, client);
      await client.query("COMMIT");
      await this.redis.set(`horror:lobby:code:${lobby.code}`, lobby.id, "EX", 3600 * 6);
      return lobby;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async getLobbyById(lobbyId: string): Promise<Lobby | null> {
    const res = await this.pool.query(`SELECT * FROM lobbies WHERE id = $1`, [lobbyId]);
    if (!res.rows[0]) return null;
    return this.hydrateLobby(res.rows[0]);
  }

  async getLobbyByCode(code: string): Promise<Lobby | null> {
    const norm = code.toUpperCase();
    const cachedId = await this.redis.get(`horror:lobby:code:${norm}`);
    if (cachedId) {
      const lobby = await this.getLobbyById(cachedId);
      if (lobby && lobby.status !== "closed") return lobby;
    }
    const res = await this.pool.query(
      `SELECT * FROM lobbies WHERE code = $1 AND status <> 'closed'`,
      [norm]
    );
    if (!res.rows[0]) return null;
    return this.hydrateLobby(res.rows[0]);
  }

  async addLobbyMember(input: {
    lobbyId: string;
    playerId: string;
    displayName: string;
    reconnectTokenHash: string;
  }): Promise<
    { ok: true; lobby: Lobby } | { ok: false; reason: "not_found" | "closed" | "in_game" | "full" }
  > {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const lobbyRes = await client.query(`SELECT * FROM lobbies WHERE id = $1 FOR UPDATE`, [
        input.lobbyId,
      ]);
      if (!lobbyRes.rows[0]) {
        await client.query("ROLLBACK");
        return { ok: false, reason: "not_found" };
      }
      const lobbyRow = lobbyRes.rows[0];
      if (lobbyRow.status === "closed") {
        await client.query("ROLLBACK");
        return { ok: false, reason: "closed" };
      }
      const membersRes = await client.query(
        `SELECT * FROM lobby_members WHERE lobby_id = $1`,
        [input.lobbyId]
      );
      const already = membersRes.rows.find((r) => String(r.player_id) === input.playerId);
      if (already) {
        await client.query(
          `UPDATE lobby_members
           SET display_name = $3, is_connected = TRUE, disconnected_at = NULL, reconnect_token_hash = $4
           WHERE lobby_id = $1 AND player_id = $2`,
          [input.lobbyId, input.playerId, input.displayName, input.reconnectTokenHash]
        );
      } else {
        if (lobbyRow.status === "in_game") {
          await client.query("ROLLBACK");
          return { ok: false, reason: "in_game" };
        }
        if (membersRes.rows.length >= Number(lobbyRow.max_players)) {
          await client.query("ROLLBACK");
          return { ok: false, reason: "full" };
        }
        await client.query(
          `INSERT INTO lobby_members (lobby_id, player_id, display_name, reconnect_token_hash)
           VALUES ($1, $2, $3, $4)`,
          [input.lobbyId, input.playerId, input.displayName, input.reconnectTokenHash]
        );
      }
      await client.query(`UPDATE lobbies SET updated_at = NOW() WHERE id = $1`, [input.lobbyId]);
      const lobby = await this.hydrateLobby(lobbyRow, client);
      await client.query("COMMIT");
      return { ok: true, lobby };
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async setLobbyMemberReady(
    lobbyId: string,
    playerId: string,
    isReady: boolean
  ): Promise<Lobby | null> {
    const res = await this.pool.query(
      `UPDATE lobby_members SET is_ready = $3 WHERE lobby_id = $1 AND player_id = $2`,
      [lobbyId, playerId, isReady]
    );
    if ((res.rowCount ?? 0) === 0) return null;
    await this.pool.query(`UPDATE lobbies SET updated_at = NOW() WHERE id = $1`, [lobbyId]);
    return this.getLobbyById(lobbyId);
  }

  async setLobbyMemberConnection(
    lobbyId: string,
    playerId: string,
    isConnected: boolean
  ): Promise<Lobby | null> {
    const res = await this.pool.query(
      `UPDATE lobby_members
       SET is_connected = $3,
           disconnected_at = CASE WHEN $3 THEN NULL ELSE NOW() END
       WHERE lobby_id = $1 AND player_id = $2`,
      [lobbyId, playerId, isConnected]
    );
    if ((res.rowCount ?? 0) === 0) return null;
    await this.pool.query(`UPDATE lobbies SET updated_at = NOW() WHERE id = $1`, [lobbyId]);
    return this.getLobbyById(lobbyId);
  }

  async reconnectLobbyMember(input: {
    lobbyId: string;
    playerId: string;
    reconnectTokenHash: string;
    graceSeconds: number;
  }): Promise<
    { ok: true; lobby: Lobby } | { ok: false; reason: "not_found" | "invalid_token" | "expired" }
  > {
    const res = await this.pool.query(
      `SELECT * FROM lobby_members WHERE lobby_id = $1 AND player_id = $2`,
      [input.lobbyId, input.playerId]
    );
    if (!res.rows[0]) return { ok: false, reason: "not_found" };
    const member = mapMember(res.rows[0]);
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
    await this.pool.query(
      `UPDATE lobby_members SET is_connected = TRUE, disconnected_at = NULL WHERE lobby_id = $1 AND player_id = $2`,
      [input.lobbyId, input.playerId]
    );
    const lobby = await this.getLobbyById(input.lobbyId);
    if (!lobby || lobby.status === "closed") return { ok: false, reason: "not_found" };
    return { ok: true, lobby };
  }

  async startLobby(
    lobbyId: string,
    hostPlayerId: string
  ): Promise<
    { ok: true; lobby: Lobby } | { ok: false; reason: "not_found" | "forbidden" | "invalid_state" }
  > {
    const lobby = await this.getLobbyById(lobbyId);
    if (!lobby) return { ok: false, reason: "not_found" };
    if (lobby.hostPlayerId !== hostPlayerId) return { ok: false, reason: "forbidden" };
    if (lobby.status !== "waiting") return { ok: false, reason: "invalid_state" };
    await this.pool.query(
      `UPDATE lobbies SET status = 'in_game', started_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [lobbyId]
    );
    const updated = await this.getLobbyById(lobbyId);
    if (!updated) return { ok: false, reason: "not_found" };
    return { ok: true, lobby: updated };
  }

  async removeLobbyMember(lobbyId: string, playerId: string): Promise<Lobby | null> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const lobbyRes = await client.query(`SELECT * FROM lobbies WHERE id = $1 FOR UPDATE`, [
        lobbyId,
      ]);
      if (!lobbyRes.rows[0]) {
        await client.query("ROLLBACK");
        return null;
      }
      await client.query(`DELETE FROM lobby_members WHERE lobby_id = $1 AND player_id = $2`, [
        lobbyId,
        playerId,
      ]);
      const remRes = await client.query(
        `SELECT player_id FROM lobby_members WHERE lobby_id = $1 ORDER BY joined_at ASC`,
        [lobbyId]
      );
      if (remRes.rows.length === 0) {
        await client.query(
          `UPDATE lobbies SET status = 'closed', closed_at = NOW(), updated_at = NOW() WHERE id = $1`,
          [lobbyId]
        );
        await this.redis.del(`horror:lobby:code:${String(lobbyRes.rows[0].code).trim()}`);
      } else if (String(lobbyRes.rows[0].host_player_id) === playerId) {
        await client.query(
          `UPDATE lobbies SET host_player_id = $2, updated_at = NOW() WHERE id = $1`,
          [lobbyId, remRes.rows[0].player_id]
        );
      } else {
        await client.query(`UPDATE lobbies SET updated_at = NOW() WHERE id = $1`, [lobbyId]);
      }
      const updatedRes = await client.query(`SELECT * FROM lobbies WHERE id = $1`, [lobbyId]);
      const lobby = await this.hydrateLobby(updatedRes.rows[0], client);
      await client.query("COMMIT");
      return lobby;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async pruneExpiredDisconnectedMembers(
    graceSeconds: number
  ): Promise<Array<{ lobby: Lobby; removedPlayerIds: string[] }>> {
    const res = await this.pool.query(
      `SELECT lobby_id, player_id FROM lobby_members
       WHERE is_connected = FALSE
         AND disconnected_at IS NOT NULL
         AND disconnected_at < NOW() - ($1::text || ' seconds')::interval`,
      [graceSeconds]
    );
    const grouped = new Map<string, string[]>();
    for (const row of res.rows) {
      const lid = String(row.lobby_id);
      const list = grouped.get(lid) ?? [];
      list.push(String(row.player_id));
      grouped.set(lid, list);
    }
    const updates: Array<{ lobby: Lobby; removedPlayerIds: string[] }> = [];
    for (const [lobbyId, playerIds] of grouped.entries()) {
      let lastLobby: Lobby | null = null;
      for (const pid of playerIds) {
        lastLobby = await this.removeLobbyMember(lobbyId, pid);
      }
      if (lastLobby) updates.push({ lobby: lastLobby, removedPlayerIds: playerIds });
    }
    return updates;
  }

  // Telemetry & Heatmaps
  async insertTelemetryBatch(
    playerId: string | null,
    events: TelemetryEventInput[]
  ): Promise<TelemetryEvent[]> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const inserted: TelemetryEvent[] = [];
      for (const item of events) {
        const res = await client.query(
          `INSERT INTO telemetry_events
             (player_id, lobby_id, session_id, scene_id, event_type, pos_x, pos_y, pos_z, metadata, occurred_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, COALESCE($10::timestamptz, NOW()))
           RETURNING *`,
          [
            playerId,
            item.lobbyId ?? null,
            item.sessionId,
            item.sceneId,
            item.eventType,
            item.posX ?? 0,
            item.posY ?? 0,
            item.posZ ?? 0,
            JSON.stringify(item.metadata ?? {}),
            item.occurredAt ?? null,
          ]
        );
        inserted.push(mapTelemetry(res.rows[0]));
      }
      await client.query("COMMIT");
      return inserted;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async getHeatmap(query: HeatmapQuery): Promise<HeatmapBucket[]> {
    const conditions: string[] = [];
    const params: unknown[] = [query.cellSize];
    if (query.sceneId) {
      params.push(query.sceneId);
      conditions.push(`scene_id = $${params.length}`);
    }
    if (query.eventType) {
      params.push(query.eventType);
      conditions.push(`event_type = $${params.length}`);
    }
    if (query.since) {
      params.push(query.since);
      conditions.push(`occurred_at >= $${params.length}::timestamptz`);
    }
    params.push(query.limit);
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const res = await this.pool.query(
      `SELECT scene_id,
              event_type,
              FLOOR(pos_x / $1) * $1 AS cell_x,
              FLOOR(pos_z / $1) * $1 AS cell_z,
              COUNT(*)::int AS count,
              ROUND(AVG(pos_y)::numeric, 3)::float8 AS avg_y,
              MAX(occurred_at) AS last_occurred_at
       FROM telemetry_events
       ${whereClause}
       GROUP BY scene_id, event_type, cell_x, cell_z
       ORDER BY count DESC
       LIMIT $${params.length}`,
      params
    );

    return res.rows.map((row) => ({
      sceneId: String(row.scene_id),
      eventType: String(row.event_type) as HeatmapBucket["eventType"],
      cellX: Number(row.cell_x),
      cellZ: Number(row.cell_z),
      count: Number(row.count),
      avgY: Number(row.avg_y),
      lastOccurredAt: new Date(String(row.last_occurred_at)).toISOString(),
    }));
  }

  async listPlayerTelemetry(playerId: string, limit: number): Promise<TelemetryEvent[]> {
    const res = await this.pool.query(
      `SELECT * FROM telemetry_events
       WHERE player_id = $1
       ORDER BY occurred_at DESC
       LIMIT $2`,
      [playerId, limit]
    );
    return res.rows.map(mapTelemetry);
  }

  // Remote config
  async listRemoteConfigs(): Promise<RemoteConfigEntry[]> {
    const cached = await this.redis.get(this.configCacheKey);
    if (cached) {
      return JSON.parse(cached) as RemoteConfigEntry[];
    }
    const res = await this.pool.query(`SELECT * FROM remote_configs ORDER BY key ASC`);
    const entries = res.rows.map((row) => ({
      key: String(row.key),
      value: row.value as JsonValue,
      description: String(row.description),
      updatedAt: new Date(String(row.updated_at)).toISOString(),
    }));
    await this.redis.set(this.configCacheKey, JSON.stringify(entries), "EX", 60);
    return entries;
  }

  async upsertRemoteConfig(
    key: string,
    value: JsonValue,
    description?: string
  ): Promise<RemoteConfigEntry> {
    const res = await this.pool.query(
      `INSERT INTO remote_configs (key, value, description, updated_at)
       VALUES ($1, $2::jsonb, COALESCE($3, ''), NOW())
       ON CONFLICT (key) DO UPDATE
       SET value = EXCLUDED.value,
           description = CASE WHEN $3 IS NULL THEN remote_configs.description ELSE $3 END,
           updated_at = NOW()
       RETURNING *`,
      [key, JSON.stringify(value), description ?? null]
    );
    await this.redis.del(this.configCacheKey);
    const row = res.rows[0];
    return {
      key: String(row.key),
      value: row.value as JsonValue,
      description: String(row.description),
      updatedAt: new Date(String(row.updated_at)).toISOString(),
    };
  }
}
