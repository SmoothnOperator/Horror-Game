import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { EnvConfig } from "../config/env.js";
import { createAuthGuard } from "../plugins/auth-guard.js";
import type { DataStore } from "../store/interfaces.js";
import type { JsonObject } from "../types/domain.js";
import { computeCanonicalChecksum } from "../utils/crypto.js";

const slotParamSchema = z.object({
  slot: z.coerce.number().int().min(0).max(99),
});

const putSaveSchema = z.object({
  schemaVersion: z.number().int().min(1).default(1),
  expectedRevision: z.number().int().min(0).optional(),
  statePayload: z.record(z.unknown()),
  checksum: z.string().min(16).max(128).optional(),
  unlockedEndings: z.array(z.string().min(1).max(64)).max(100).default([]),
});

export async function registerSaveRoutes(
  app: FastifyInstance,
  deps: { store: DataStore; env: EnvConfig }
): Promise<void> {
  const { store, env } = deps;
  const requireAuth = createAuthGuard(env);

  app.get(
    "/v1/saves",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["Saves"],
        summary: "List all cloud save slots for the authenticated player",
        security: [{ bearerAuth: [] }],
      },
    },
    async (request) => {
      const saves = await store.listSaveSlots(request.playerId!);
      return { saves };
    }
  );

  app.get(
    "/v1/saves/:slot",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["Saves"],
        summary: "Fetch a single cloud save slot",
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = slotParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ error: "INVALID_SLOT" });
      }
      const save = await store.getSaveSlot(request.playerId!, params.data.slot);
      if (!save) return reply.code(404).send({ error: "SAVE_NOT_FOUND" });
      return reply.send({ save });
    }
  );

  app.put(
    "/v1/saves/:slot",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["Saves"],
        summary: "Upload a versioned cloud save with optimistic conflict check and checksum",
        security: [{ bearerAuth: [] }],
        body: {
          type: "object",
          required: ["statePayload"],
          properties: {
            schemaVersion: { type: "integer" },
            expectedRevision: { type: "integer" },
            statePayload: { type: "object" },
            checksum: { type: "string" },
            unlockedEndings: { type: "array", items: { type: "string" } },
          },
        },
      },
    },
    async (request, reply) => {
      const params = slotParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ error: "INVALID_SLOT" });
      }
      const parsed = putSaveSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: "VALIDATION_ERROR", details: parsed.error.flatten() });
      }

      const payloadBytes = Buffer.byteLength(JSON.stringify(parsed.data.statePayload), "utf8");
      if (payloadBytes > env.MAX_SAVE_PAYLOAD_BYTES) {
        return reply.code(413).send({
          error: "SAVE_TOO_LARGE",
          message: `Save payload exceeds ${env.MAX_SAVE_PAYLOAD_BYTES} bytes.`,
        });
      }

      const computedChecksum = computeCanonicalChecksum(parsed.data.statePayload);
      if (parsed.data.checksum && parsed.data.checksum !== computedChecksum) {
        return reply.code(400).send({
          error: "CHECKSUM_MISMATCH",
          message: "Provided checksum does not match canonical state payload.",
        });
      }

      const result = await store.upsertSaveSlot({
        playerId: request.playerId!,
        slotIndex: params.data.slot,
        schemaVersion: parsed.data.schemaVersion,
        expectedRevision: parsed.data.expectedRevision,
        statePayload: parsed.data.statePayload as JsonObject,
        checksum: computedChecksum,
        unlockedEndings: parsed.data.unlockedEndings,
      });

      if (!result.ok) {
        return reply.code(409).send({
          error: "SAVE_CONFLICT",
          message: "Cloud save revision differs from expectedRevision.",
          current: result.current,
        });
      }

      return reply.send({ save: result.save });
    }
  );

  app.delete(
    "/v1/saves/:slot",
    {
      preHandler: requireAuth,
      schema: {
        tags: ["Saves"],
        summary: "Delete a cloud save slot",
        security: [{ bearerAuth: [] }],
      },
    },
    async (request, reply) => {
      const params = slotParamSchema.safeParse(request.params);
      if (!params.success) {
        return reply.code(400).send({ error: "INVALID_SLOT" });
      }
      const deleted = await store.deleteSaveSlot(request.playerId!, params.data.slot);
      if (!deleted) return reply.code(404).send({ error: "SAVE_NOT_FOUND" });
      return reply.send({ deleted: true });
    }
  );
}
