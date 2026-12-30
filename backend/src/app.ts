import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import websocket from "@fastify/websocket";
import Fastify, { type FastifyInstance } from "fastify";
import type { EnvConfig } from "./config/env.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerHealthRoutes } from "./routes/health.js";
import { registerLobbyRoutes } from "./routes/lobbies.js";
import { registerRemoteConfigRoutes } from "./routes/remote-config.js";
import { registerSaveRoutes } from "./routes/saves.js";
import { registerTelemetryRoutes } from "./routes/telemetry.js";
import { createStore } from "./store/index.js";
import type { DataStore } from "./store/interfaces.js";
import { toPublicLobby } from "./types/domain.js";
import { LobbyRoomHub, registerLobbyGateway } from "./ws/lobby-gateway.js";

export interface AppContext {
  app: FastifyInstance;
  store: DataStore;
  hub: LobbyRoomHub;
}

export async function buildApp(
  env: EnvConfig,
  customStore?: DataStore
): Promise<AppContext> {
  const store = customStore ?? createStore(env);
  await store.init();

  const hub = new LobbyRoomHub();

  const app = Fastify({
    logger: env.NODE_ENV === "test" ? false : { level: env.LOG_LEVEL },
    bodyLimit: 1024 * 1024,
  });

  await app.register(cors, {
    origin: env.CORS_ORIGIN === "*" ? true : env.CORS_ORIGIN.split(",").map((s) => s.trim()),
  });

  await app.register(rateLimit, {
    max: env.NODE_ENV === "test" ? 10_000 : 120,
    timeWindow: "1 minute",
  });

  await app.register(swagger, {
    openapi: {
      info: {
        title: "Co-op Horror Game Backend API",
        description:
          "Engine-agnostic REST + WebSocket API for 2-4 player co-op horror games (auth, cloud saves, lobbies/reconnect, scare/death heatmaps, and remote config).",
        version: "0.1.0",
      },
      components: {
        securitySchemes: {
          bearerAuth: {
            type: "http",
            scheme: "bearer",
            bearerFormat: "JWT",
          },
          adminApiKey: {
            type: "apiKey",
            in: "header",
            name: "x-admin-api-key",
          },
        },
      },
    },
  });

  await app.register(swaggerUi, {
    routePrefix: "/docs",
  });

  await app.register(websocket, {
    options: { maxPayload: 32 * 1024 },
  });

  await registerHealthRoutes(app, { store });
  await registerAuthRoutes(app, { store, env });
  await registerSaveRoutes(app, { store, env });
  await registerLobbyRoutes(app, { store, env, hub });
  await registerTelemetryRoutes(app, { store, env });
  await registerRemoteConfigRoutes(app, { store, env });
  await registerLobbyGateway(app, { store, env, hub });

  // Periodically evict players who stayed disconnected past RECONNECT_GRACE_SECONDS
  const pruneIntervalMs = Math.min(15_000, Math.max(5_000, env.RECONNECT_GRACE_SECONDS * 250));
  const pruneTimer = setInterval(async () => {
    try {
      const updates = await store.pruneExpiredDisconnectedMembers(env.RECONNECT_GRACE_SECONDS);
      for (const { lobby, removedPlayerIds } of updates) {
        hub.broadcast(lobby.id, {
          type: "players_expired",
          lobbyId: lobby.id,
          payload: { removedPlayerIds, lobby: toPublicLobby(lobby) },
          ts: new Date().toISOString(),
        });
      }
    } catch (err) {
      app.log.error(err, "Failed to prune expired lobby members");
    }
  }, pruneIntervalMs);
  pruneTimer.unref();

  app.addHook("onClose", async () => {
    clearInterval(pruneTimer);
    hub.closeAll();
    await store.close();
  });

  app.setErrorHandler((error, _request, reply) => {
    app.log.error(error);
    const errObj = error as { statusCode?: number; name?: string; message?: string };
    const statusCode =
      typeof errObj?.statusCode === "number" && errObj.statusCode >= 400
        ? errObj.statusCode
        : 500;
    reply.code(statusCode).send({
      error: statusCode === 500 ? "INTERNAL_SERVER_ERROR" : errObj?.name || "REQUEST_ERROR",
      message: statusCode === 500 ? "Unexpected server error." : errObj?.message || "Request failed.",
    });
  });

  return { app, store, hub };
}
