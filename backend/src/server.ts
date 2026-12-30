import { buildApp } from "./app.js";
import { loadEnv } from "./config/env.js";

async function main(): Promise<void> {
  const env = loadEnv();
  const { app } = await buildApp(env);

  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}, shutting down gracefully...`);
    await app.close();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  await app.listen({ port: env.PORT, host: env.HOST });
  app.log.info(`Horror backend listening on http://${env.HOST}:${env.PORT}`);
  app.log.info(`OpenAPI docs available at http://localhost:${env.PORT}/docs`);
  app.log.info(`Storage mode: ${env.STORAGE_MODE}`);
}

main().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
