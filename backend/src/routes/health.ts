import type { FastifyInstance } from "fastify";
import type { DataStore } from "../store/interfaces.js";

export async function registerHealthRoutes(
  app: FastifyInstance,
  deps: { store: DataStore }
): Promise<void> {
  app.get(
    "/health",
    {
      schema: {
        tags: ["System"],
        summary: "Service health check",
      },
    },
    async (_request, reply) => {
      const storage = await deps.store.healthCheck();
      const status = storage.ok ? 200 : 503;
      return reply.code(status).send({
        status: storage.ok ? "ok" : "degraded",
        storageMode: deps.store.mode,
        storage,
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      });
    }
  );
}
