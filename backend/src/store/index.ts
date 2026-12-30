import type { EnvConfig } from "../config/env.js";
import { DevMemoryStore } from "./dev-memory.js";
import type { DataStore } from "./interfaces.js";
import { PostgresRedisStore } from "./postgres-redis.js";

export function createStore(env: EnvConfig): DataStore {
  if (env.STORAGE_MODE === "postgres") {
    return new PostgresRedisStore(env.DATABASE_URL, env.REDIS_URL);
  }
  return new DevMemoryStore(env.DEV_DATA_FILE);
}
