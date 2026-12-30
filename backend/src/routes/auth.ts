import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { EnvConfig } from "../config/env.js";
import { createAuthGuard } from "../plugins/auth-guard.js";
import type { DataStore } from "../store/interfaces.js";
import { toPublicPlayer, type JsonObject } from "../types/domain.js";
import {
  generateOpaqueToken,
  hashPassword,
  sha256Hex,
  signJwt,
  verifyJwt,
  verifyPassword,
} from "../utils/crypto.js";

const guestSchema = z.object({
  displayName: z.string().trim().min(1).max(32).optional(),
});

const registerSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
  displayName: z.string().trim().min(1).max(32),
});

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1).max(128),
});

const upgradeSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
  displayName: z.string().trim().min(1).max(32).optional(),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

const settingsSchema = z.record(z.unknown());

async function issueTokens(store: DataStore, env: EnvConfig, playerId: string) {
  const accessToken = signJwt(
    { sub: playerId, typ: "access" },
    env.JWT_ACCESS_SECRET,
    env.ACCESS_TOKEN_TTL_SECONDS
  );
  const jti = generateOpaqueToken();
  const refreshToken = signJwt(
    { sub: playerId, typ: "refresh", jti },
    env.JWT_REFRESH_SECRET,
    env.REFRESH_TOKEN_TTL_SECONDS
  );
  await store.storeRefreshToken({
    playerId,
    tokenHash: sha256Hex(refreshToken),
    expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_SECONDS * 1000).toISOString(),
  });
  return {
    accessToken,
    refreshToken,
    expiresInSeconds: env.ACCESS_TOKEN_TTL_SECONDS,
  };
}

export async function registerAuthRoutes(
  app: FastifyInstance,
  deps: { store: DataStore; env: EnvConfig }
): Promise<void> {
  const { store, env } = deps;
  const requireAuth = createAuthGuard(env);

  app.post(
    "/v1/auth/guest",
    {
      schema: {
        tags: ["Auth"],
        summary: "Create an instant guest player session",
        body: {
          type: "object",
          properties: { displayName: { type: "string" } },
        },
      },
    },
    async (request, reply) => {
      const parsed = guestSchema.safeParse(request.body ?? {});
      if (!parsed.success) {
        return reply.code(400).send({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      }
      const displayName =
        parsed.data.displayName ?? `Survivor-${Math.floor(1000 + Math.random() * 9000)}`;
      const player = await store.createPlayer({
        displayName,
        isGuest: true,
      });
      const tokens = await issueTokens(store, env, player.id);
      return reply.code(201).send({ player: toPublicPlayer(player), ...tokens });
    }
  );

  app.post(
    "/v1/auth/register",
    {
      schema: {
        tags: ["Auth"],
        summary: "Register a permanent player account",
        body: {
          type: "object",
          required: ["email", "password", "displayName"],
          properties: {
            email: { type: "string" },
            password: { type: "string" },
            displayName: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      const parsed = registerSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      }
      try {
        const player = await store.createPlayer({
          email: parsed.data.email,
          passwordHash: hashPassword(parsed.data.password),
          displayName: parsed.data.displayName,
          isGuest: false,
        });
        const tokens = await issueTokens(store, env, player.id);
        return reply.code(201).send({ player: toPublicPlayer(player), ...tokens });
      } catch (err) {
        if (err instanceof Error && err.message === "EMAIL_EXISTS") {
          return reply.code(409).send({ error: "EMAIL_EXISTS", message: "Email is already registered." });
        }
        throw err;
      }
    }
  );

  app.post(
    "/v1/auth/login",
    {
      schema: {
        tags: ["Auth"],
        summary: "Sign in with email and password",
        body: {
          type: "object",
          required: ["email", "password"],
          properties: {
            email: { type: "string" },
            password: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      const parsed = loginSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      }
      const player = await store.getPlayerByEmail(parsed.data.email);
      if (!player || !player.passwordHash || !verifyPassword(parsed.data.password, player.passwordHash)) {
        return reply.code(401).send({ error: "INVALID_CREDENTIALS", message: "Invalid email or password." });
      }
      const tokens = await issueTokens(store, env, player.id);
      return reply.send({ player: toPublicPlayer(player), ...tokens });
    }
  );

  app.post(
    "/v1/auth/upgrade",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["Auth"],
        summary: "Upgrade current guest account to email/password without losing saves",
        security: [{ bearerAuth: [] }],
        body: {
          type: "object",
          required: ["email", "password"],
          properties: {
            email: { type: "string" },
            password: { type: "string" },
            displayName: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      const parsed = upgradeSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      }
      try {
        const updated = await store.upgradeGuestPlayer({
          playerId: request.playerId!,
          email: parsed.data.email,
          passwordHash: hashPassword(parsed.data.password),
          displayName: parsed.data.displayName,
        });
        if (!updated) {
          return reply.code(404).send({ error: "NOT_FOUND", message: "Player not found." });
        }
        return reply.send({ player: toPublicPlayer(updated) });
      } catch (err) {
        if (err instanceof Error && err.message === "EMAIL_EXISTS") {
          return reply.code(409).send({ error: "EMAIL_EXISTS", message: "Email is already registered." });
        }
        throw err;
      }
    }
  );

  app.post(
    "/v1/auth/refresh",
    {
      schema: {
        tags: ["Auth"],
        summary: "Rotate a refresh token and issue a new access token",
        body: {
          type: "object",
          required: ["refreshToken"],
          properties: { refreshToken: { type: "string" } },
        },
      },
    },
    async (request, reply) => {
      const parsed = refreshSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      }
      const payload = verifyJwt(parsed.data.refreshToken, env.JWT_REFRESH_SECRET, "refresh");
      if (!payload) {
        return reply.code(401).send({ error: "INVALID_REFRESH_TOKEN" });
      }
      const tokenHash = sha256Hex(parsed.data.refreshToken);
      const record = await store.getRefreshTokenByHash(tokenHash);
      if (!record || record.revokedAt || Date.parse(record.expiresAt) <= Date.now()) {
        return reply.code(401).send({ error: "REFRESH_TOKEN_REVOKED" });
      }
      await store.revokeRefreshToken(tokenHash);
      const tokens = await issueTokens(store, env, record.playerId);
      return reply.send(tokens);
    }
  );

  app.post(
    "/v1/auth/logout",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["Auth"],
        summary: "Revoke one or all refresh tokens for the current player",
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const body = (request.body ?? {}) as { refreshToken?: string };
      if (body.refreshToken) {
        await store.revokeRefreshToken(sha256Hex(body.refreshToken));
      } else {
        await store.revokeAllPlayerRefreshTokens(request.playerId!);
      }
      return reply.send({ ok: true });
    }
  );

  app.get(
    "/v1/auth/me",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["Auth"],
        summary: "Get current player profile and settings",
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const player = await store.getPlayerById(request.playerId!);
      if (!player) return reply.code(404).send({ error: "NOT_FOUND" });
      return reply.send({ player: toPublicPlayer(player) });
    }
  );

  app.put(
    "/v1/auth/settings",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["Auth"],
        summary: "Update player accessibility/graphics/control settings",
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const parsed = settingsSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      }
      const updated = await store.updatePlayerSettings(
        request.playerId!,
        parsed.data as JsonObject
      );
      if (!updated) return reply.code(404).send({ error: "NOT_FOUND" });
      return reply.send({ player: toPublicPlayer(updated) });
    }
  );

  app.get(
    "/v1/auth/export",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["Auth"],
        summary: "Export all player data (GDPR/privacy self-service)",
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const playerId = request.playerId!;
      const player = await store.getPlayerById(playerId);
      if (!player) return reply.code(404).send({ error: "NOT_FOUND" });
      const saves = await store.listSaveSlots(playerId);
      const telemetry = await store.listPlayerTelemetry(playerId, 500);
      return reply.send({
        exportedAt: new Date().toISOString(),
        player: toPublicPlayer(player),
        saves,
        recentTelemetry: telemetry,
      });
    }
  );

  app.delete(
    "/v1/auth/me",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["Auth"],
        summary: "Delete current player account and cloud saves (GDPR deletion)",
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const deleted = await store.deletePlayer(request.playerId!);
      if (!deleted) return reply.code(404).send({ error: "NOT_FOUND" });
      return reply.send({ deleted: true });
    }
  );
}
