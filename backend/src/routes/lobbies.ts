import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { EnvConfig } from "../config/env.js";
import { createAuthGuard } from "../plugins/auth-guard.js";
import type { DataStore } from "../store/interfaces.js";
import { toPublicLobby } from "../types/domain.js";
import {
  generateLobbyCode,
  generateOpaqueToken,
  generateRunSeed,
  sha256Hex,
} from "../utils/crypto.js";
import type { LobbyRoomHub } from "../ws/lobby-gateway.js";

const createLobbySchema = z.object({
  maxPlayers: z.number().int().min(2).max(6).optional(),
  region: z.string().trim().min(2).max(32).default("global"),
  seed: z.string().trim().min(4).max(32).optional(),
});

const joinLobbySchema = z.object({
  code: z.string().trim().length(6),
});

const readySchema = z.object({
  isReady: z.boolean(),
});

const reconnectSchema = z.object({
  reconnectToken: z.string().min(16),
});

const idParamSchema = z.object({
  id: z.string().uuid(),
});

export async function registerLobbyRoutes(
  app: FastifyInstance,
  deps: { store: DataStore; env: EnvConfig; hub: LobbyRoomHub }
): Promise<void> {
  const { store, env, hub } = deps;
  const requireAuth = createAuthGuard(env);

  app.post(
    "/v1/lobbies",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["Lobbies"],
        summary: "Create a 2-6 player co-op lobby with room code and run seed",
        security: [{ bearerAuth: [] }],
        body: {
          type: "object",
          properties: {
            maxPlayers: { type: "integer", minimum: 2, maximum: 6 },
            region: { type: "string" },
            seed: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      const parsed = createLobbySchema.safeParse(request.body ?? {});
      if (!parsed.success) {
        return reply.code(400).send({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      }
      const player = await store.getPlayerById(request.playerId!);
      if (!player) return reply.code(404).send({ error: "PLAYER_NOT_FOUND" });

      let code = generateLobbyCode(6);
      for (let attempt = 0; attempt < 5; attempt++) {
        const existing = await store.getLobbyByCode(code);
        if (!existing) break;
        code = generateLobbyCode(6);
      }

      const reconnectToken = generateOpaqueToken();
      const maxPlayers = Math.min(parsed.data.maxPlayers ?? env.MAX_LOBBY_PLAYERS, env.MAX_LOBBY_PLAYERS);
      const lobby = await store.createLobby({
        hostPlayerId: player.id,
        hostDisplayName: player.displayName,
        maxPlayers,
        region: parsed.data.region,
        code,
        seed: parsed.data.seed ?? generateRunSeed(),
        reconnectTokenHash: sha256Hex(reconnectToken),
      });

      return reply.code(201).send({
        lobby: toPublicLobby(lobby),
        reconnectToken,
        reconnectGraceSeconds: env.RECONNECT_GRACE_SECONDS,
      });
    }
  );

  app.post(
    "/v1/lobbies/join",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["Lobbies"],
        summary: "Join a co-op lobby using its 6-character code",
        security: [{ bearerAuth: [] }],
        body: {
          type: "object",
          required: ["code"],
          properties: { code: { type: "string" } },
        },
      },
    },
    async (request, reply) => {
      const parsed = joinLobbySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      }
      const player = await store.getPlayerById(request.playerId!);
      if (!player) return reply.code(404).send({ error: "PLAYER_NOT_FOUND" });

      const target = await store.getLobbyByCode(parsed.data.code);
      if (!target) {
        return reply.code(404).send({ error: "LOBBY_NOT_FOUND", message: "No active lobby matches that code." });
      }

      const reconnectToken = generateOpaqueToken();
      const result = await store.addLobbyMember({
        lobbyId: target.id,
        playerId: player.id,
        displayName: player.displayName,
        reconnectTokenHash: sha256Hex(reconnectToken),
      });

      if (!result.ok) {
        const statusCode = result.reason === "not_found" ? 404 : 409;
        return reply.code(statusCode).send({ error: `LOBBY_${result.reason.toUpperCase()}` });
      }

      hub.broadcast(
        result.lobby.id,
        {
          type: "player_joined",
          lobbyId: result.lobby.id,
          playerId: player.id,
          payload: { lobby: toPublicLobby(result.lobby) },
          ts: new Date().toISOString(),
        },
        player.id
      );

      return reply.send({
        lobby: toPublicLobby(result.lobby),
        reconnectToken,
        reconnectGraceSeconds: env.RECONNECT_GRACE_SECONDS,
      });
    }
  );

  app.get(
    "/v1/lobbies/:id",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["Lobbies"],
        summary: "Get lobby status and members",
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = idParamSchema.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ error: "INVALID_LOBBY_ID" });
      const lobby = await store.getLobbyById(params.data.id);
      if (!lobby) return reply.code(404).send({ error: "LOBBY_NOT_FOUND" });
      return reply.send({ lobby: toPublicLobby(lobby) });
    }
  );

  app.post(
    "/v1/lobbies/:id/ready",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["Lobbies"],
        summary: "Toggle ready state in lobby",
        security: [{ bearerAuth: [] }],
        body: {
          type: "object",
          required: ["isReady"],
          properties: { isReady: { type: "boolean" } },
        },
      },
    },
    async (request, reply) => {
      const params = idParamSchema.safeParse(request.params);
      const parsed = readySchema.safeParse(request.body);
      if (!params.success || !parsed.success) {
        return reply.code(400).send({ error: "VALIDATION_ERROR" });
      }
      const updated = await store.setLobbyMemberReady(
        params.data.id,
        request.playerId!,
        parsed.data.isReady
      );
      if (!updated) return reply.code(404).send({ error: "LOBBY_OR_MEMBER_NOT_FOUND" });

      hub.broadcast(updated.id, {
        type: "player_ready",
        lobbyId: updated.id,
        playerId: request.playerId!,
        payload: { isReady: parsed.data.isReady, lobby: toPublicLobby(updated) },
        ts: new Date().toISOString(),
      });

      return reply.send({ lobby: toPublicLobby(updated) });
    }
  );

  app.post(
    "/v1/lobbies/:id/start",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["Lobbies"],
        summary: "Start the co-op run (host only)",
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = idParamSchema.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ error: "INVALID_LOBBY_ID" });
      const result = await store.startLobby(params.data.id, request.playerId!);
      if (!result.ok) {
        const code =
          result.reason === "not_found" ? 404 : result.reason === "forbidden" ? 403 : 409;
        return reply.code(code).send({ error: `START_${result.reason.toUpperCase()}` });
      }

      hub.broadcast(result.lobby.id, {
        type: "game_started",
        lobbyId: result.lobby.id,
        playerId: request.playerId!,
        payload: { seed: result.lobby.seed, lobby: toPublicLobby(result.lobby) },
        ts: new Date().toISOString(),
      });

      return reply.send({ lobby: toPublicLobby(result.lobby) });
    }
  );

  app.post(
    "/v1/lobbies/:id/reconnect",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["Lobbies"],
        summary: "Reclaim a disconnected seat within the grace period using reconnectToken",
        security: [{ bearerAuth: [] }],
        body: {
          type: "object",
          required: ["reconnectToken"],
          properties: { reconnectToken: { type: "string" } },
        },
      },
    },
    async (request, reply) => {
      const params = idParamSchema.safeParse(request.params);
      const parsed = reconnectSchema.safeParse(request.body);
      if (!params.success || !parsed.success) {
        return reply.code(400).send({ error: "VALIDATION_ERROR" });
      }

      const result = await store.reconnectLobbyMember({
        lobbyId: params.data.id,
        playerId: request.playerId!,
        reconnectTokenHash: sha256Hex(parsed.data.reconnectToken),
        graceSeconds: env.RECONNECT_GRACE_SECONDS,
      });

      if (!result.ok) {
        const status =
          result.reason === "not_found" ? 404 : result.reason === "invalid_token" ? 401 : 410;
        return reply.code(status).send({ error: `RECONNECT_${result.reason.toUpperCase()}` });
      }

      hub.broadcast(
        result.lobby.id,
        {
          type: "player_reconnected",
          lobbyId: result.lobby.id,
          playerId: request.playerId!,
          payload: { lobby: toPublicLobby(result.lobby) },
          ts: new Date().toISOString(),
        },
        request.playerId!
      );

      return reply.send({ lobby: toPublicLobby(result.lobby) });
    }
  );

  app.post(
    "/v1/lobbies/:id/leave",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["Lobbies"],
        summary: "Leave a lobby (transfers host automatically if host leaves)",
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = idParamSchema.safeParse(request.params);
      if (!params.success) return reply.code(400).send({ error: "INVALID_LOBBY_ID" });
      const updated = await store.removeLobbyMember(params.data.id, request.playerId!);
      if (!updated) return reply.code(404).send({ error: "LOBBY_NOT_FOUND" });

      hub.broadcast(updated.id, {
        type: "player_left",
        lobbyId: updated.id,
        playerId: request.playerId!,
        payload: { lobby: toPublicLobby(updated) },
        ts: new Date().toISOString(),
      });

      return reply.send({ lobby: toPublicLobby(updated) });
    }
  );
}
