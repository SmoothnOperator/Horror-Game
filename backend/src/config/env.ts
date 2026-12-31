import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";

function loadDotEnv(): void {
  const envPath = resolve(process.cwd(), ".env");
  if (!existsSync(envPath)) return;
  const content = readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadDotEnv();

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().default("0.0.0.0"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  CORS_ORIGIN: z.string().default("*"),
  STORAGE_MODE: z.enum(["dev", "postgres"]).default("dev"),
  DEV_DATA_FILE: z.string().default("./data/dev-store.json"),
  DATABASE_URL: z.string().default("postgres://horror:horror_dev_password@localhost:5432/horror_game"),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  JWT_ACCESS_SECRET: z.string().min(16).default("dev-only-access-secret-change-in-production-0001"),
  JWT_REFRESH_SECRET: z.string().min(16).default("dev-only-refresh-secret-change-in-production-0002"),
  ADMIN_API_KEY: z.string().min(8).default("dev-admin-key-change-me"),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).default(900),
  REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().int().min(300).default(2_592_000),
  RECONNECT_GRACE_SECONDS: z.coerce.number().int().min(5).default(90),
  MAX_LOBBY_PLAYERS: z.coerce.number().int().min(2).max(6).default(6),
  MAX_SAVE_PAYLOAD_BYTES: z.coerce.number().int().min(1024).default(524_288),
  MAX_TELEMETRY_BATCH_SIZE: z.coerce.number().int().min(1).max(1000).default(200),
});

export type EnvConfig = z.infer<typeof envSchema>;

export function loadEnv(overrides: Partial<Record<string, string>> = {}): EnvConfig {
  const parsed = envSchema.safeParse({ ...process.env, ...overrides });
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${parsed.error.message}`);
  }
  const cfg = parsed.data;
  if (cfg.NODE_ENV === "production") {
    if (
      cfg.JWT_ACCESS_SECRET.includes("dev-only") ||
      cfg.JWT_REFRESH_SECRET.includes("dev-only") ||
      cfg.ADMIN_API_KEY.includes("dev-admin")
    ) {
      throw new Error("Production mode requires custom JWT secrets and ADMIN_API_KEY.");
    }
  }
  return cfg;
}
