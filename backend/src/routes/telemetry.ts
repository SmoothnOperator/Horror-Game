import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { EnvConfig } from "../config/env.js";
import { createAdminGuard, createOptionalAuth } from "../plugins/auth-guard.js";
import type { DataStore } from "../store/interfaces.js";
import { TELEMETRY_EVENT_TYPES, type JsonObject, type TelemetryEventInput } from "../types/domain.js";

const eventSchema = z.object({
  sessionId: z.string().trim().min(1).max(128),
  lobbyId: z.string().uuid().nullable().optional(),
  sceneId: z.string().trim().min(1).max(128),
  eventType: z.enum(TELEMETRY_EVENT_TYPES),
  posX: z.number().finite().default(0),
  posY: z.number().finite().default(0),
  posZ: z.number().finite().default(0),
  metadata: z.record(z.unknown()).optional(),
  occurredAt: z.string().datetime().optional(),
});

const heatmapQuerySchema = z.object({
  sceneId: z.string().trim().min(1).max(128).optional(),
  eventType: z.enum(TELEMETRY_EVENT_TYPES).optional(),
  cellSize: z.coerce.number().positive().max(1000).default(2),
  since: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

export async function registerTelemetryRoutes(
  app: FastifyInstance,
  deps: { store: DataStore; env: EnvConfig }
): Promise<void> {
  const { store, env } = deps;
  const optionalAuth = createOptionalAuth(env);
  const requireAdmin = createAdminGuard(env);

  const batchSchema = z.object({
    events: z.array(eventSchema).min(1).max(env.MAX_TELEMETRY_BATCH_SIZE),
  });

  app.post(
    "/v1/telemetry/batch",
    {
      preHandler: optionalAuth,
      schema: {
        tags: ["Telemetry"],
        summary: "Ingest a batch of scare/death/chase/quit gameplay events",
        body: {
          type: "object",
          required: ["events"],
          properties: {
            events: {
              type: "array",
              items: {
                type: "object",
                required: ["sessionId", "sceneId", "eventType"],
                properties: {
                  sessionId: { type: "string" },
                  lobbyId: { type: "string", nullable: true },
                  sceneId: { type: "string" },
                  eventType: { type: "string", enum: [...TELEMETRY_EVENT_TYPES] },
                  posX: { type: "number" },
                  posY: { type: "number" },
                  posZ: { type: "number" },
                  metadata: { type: "object" },
                  occurredAt: { type: "string" },
                },
              },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const parsed = batchSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      }
      const events: TelemetryEventInput[] = parsed.data.events.map((e) => ({
        ...e,
        metadata: (e.metadata ?? {}) as JsonObject,
      }));
      const inserted = await store.insertTelemetryBatch(request.playerId ?? null, events);
      return reply.code(202).send({ accepted: inserted.length });
    }
  );

  app.get(
    "/v1/telemetry/heatmap",
    {
      preHandler: requireAdmin,
      schema: {
        tags: ["Telemetry"],
        summary: "Aggregate spatial death/scare heatmap buckets (requires x-admin-api-key)",
        security: [{ adminApiKey: [] }],
      },
    },
    async (request, reply) => {
      const parsed = heatmapQuerySchema.safeParse(request.query);
      if (!parsed.success) {
        return reply.code(400).send({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      }
      const buckets = await store.getHeatmap(parsed.data);
      return reply.send({
        cellSize: parsed.data.cellSize,
        count: buckets.length,
        buckets,
      });
    }
  );
}
