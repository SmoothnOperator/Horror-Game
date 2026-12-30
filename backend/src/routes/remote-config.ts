import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { EnvConfig } from "../config/env.js";
import { createAdminGuard } from "../plugins/auth-guard.js";
import type { DataStore } from "../store/interfaces.js";
import type { JsonValue } from "../types/domain.js";

const keyParamSchema = z.object({
  key: z.string().trim().min(1).max(64).regex(/^[a-zA-Z0-9_.-]+$/),
});

const putConfigSchema = z.object({
  value: z.unknown(),
  description: z.string().max(256).optional(),
});

export async function registerRemoteConfigRoutes(
  app: FastifyInstance,
  deps: { store: DataStore; env: EnvConfig }
): Promise<void> {
  const { store, env } = deps;
  const requireAdmin = createAdminGuard(env);

  app.get(
    "/v1/config",
    {
      schema: {
        tags: ["Remote Config"],
        summary: "Fetch server-driven horror tuning parameters and feature flags",
      },
    },
    async () => {
      const entries = await store.listRemoteConfigs();
      const values: Record<string, JsonValue> = {};
      for (const entry of entries) {
        values[entry.key] = entry.value;
      }
      return { values, entries };
    }
  );

  app.put(
    "/v1/config/:key",
    {
      preHandler: requireAdmin,
      schema: {
        tags: ["Remote Config"],
        summary: "Update a remote config key (requires x-admin-api-key)",
        security: [{ adminApiKey: [] }],
        body: {
          type: "object",
          required: ["value"],
          properties: {
            value: {},
            description: { type: "string" },
          },
        },
      },
    },
    async (request, reply) => {
      const params = keyParamSchema.safeParse(request.params);
      const parsed = putConfigSchema.safeParse(request.body);
      if (!params.success || !parsed.success) {
        return reply.code(400).send({ error: "VALIDATION_ERROR" });
      }
      const entry = await store.upsertRemoteConfig(
        params.data.key,
        parsed.data.value as JsonValue,
        parsed.data.description
      );
      return reply.send({ entry });
    }
  );
}
