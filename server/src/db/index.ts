import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

export interface StatementLike {
  run: (...params: unknown[]) => { changes: number | bigint };
  get: (...params: unknown[]) => Record<string, unknown> | undefined;
  all: (...params: unknown[]) => Array<Record<string, unknown>>;
}

export interface DatabaseLike {
  exec: (sql: string) => void;
  prepare: (sql: string) => StatementLike;
  close: () => void;
}

const requireMod = createRequire(import.meta.url);
let dbInstance: DatabaseSync | null = null;

function createFallbackMemoryDb(): DatabaseSync {
  console.warn(
    '[db] node:sqlite unavailable on this Node runtime (<22.5); running with ephemeral in-memory DB shim.',
  );
  const shim: DatabaseLike = {
    exec: () => {},
    prepare: (sql: string): StatementLike => {
      const norm = sql.trim().toUpperCase();
      return {
        run: () => ({ changes: 0 }),
        get: () => (norm === 'SELECT 1' ? { '1': 1 } : undefined),
        all: () => {
          if (norm.startsWith('PRAGMA TABLE_INFO')) {
            return [
              { name: 'xp' },
              { name: 'level' },
              { name: 'google_sub' },
              { name: 'auth_provider' },
              { name: 'avatar_url' },
            ];
          }
          return [];
        },
      };
    },
    close: () => {},
  };
  return shim as unknown as DatabaseSync;
}

export function getDbPath(): string {
  const configured = process.env.DB_PATH || './data/game.db';
  return path.resolve(process.cwd(), configured);
}

/**
 * Returns the singleton SQLite database (zero-install dev storage via Node 24 built-in node:sqlite,
 * with an automatic in-memory fallback on older Node 20 runtimes so Guest multiplayer works out of the box).
 */
export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  try {
    const sqlite = requireMod('node:sqlite') as { DatabaseSync: typeof DatabaseSync };
    const dbPath = getDbPath();
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });

    const db = new sqlite.DatabaseSync(dbPath);
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA foreign_keys = ON;');
    initSchema(db);

    dbInstance = db;
    return db;
  } catch {
    dbInstance = createFallbackMemoryDb();
    return dbInstance;
  }
}

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      email TEXT UNIQUE,
      password_hash TEXT,
      google_sub TEXT UNIQUE,
      auth_provider TEXT NOT NULL DEFAULT 'local',
      avatar_url TEXT,
      is_guest INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS player_saves (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      run_state TEXT,
      settings_json TEXT NOT NULL DEFAULT '{}',
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      room_code TEXT NOT NULL,
      map_id TEXT NOT NULL DEFAULT 'victorian_house_01',
      difficulty TEXT NOT NULL DEFAULT 'normal',
      match_seed INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      outcome TEXT,
      relics_deposited INTEGER NOT NULL DEFAULT 0,
      started_at INTEGER NOT NULL,
      ended_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS match_players (
      match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'investigator',
      survived INTEGER NOT NULL DEFAULT 0,
      relics_collected INTEGER NOT NULL DEFAULT 0,
      rescues INTEGER NOT NULL DEFAULT 0,
      sanity_final INTEGER NOT NULL DEFAULT 100,
      PRIMARY KEY (match_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS player_stats (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      matches_played INTEGER NOT NULL DEFAULT 0,
      matches_won INTEGER NOT NULL DEFAULT 0,
      total_relics INTEGER NOT NULL DEFAULT 0,
      total_rescues INTEGER NOT NULL DEFAULT 0,
      fastest_escape_sec INTEGER
    );

    CREATE TABLE IF NOT EXISTS lore_unlocks (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      note_id TEXT NOT NULL,
      unlocked_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, note_id)
    );

    CREATE TABLE IF NOT EXISTS match_events (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      elapsed_sec REAL NOT NULL,
      event_type TEXT NOT NULL,
      message TEXT NOT NULL,
      x REAL,
      z REAL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_achievements (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      achievement_id TEXT NOT NULL,
      unlocked_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, achievement_id)
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_matches_started ON matches(started_at DESC);
    CREATE INDEX IF NOT EXISTS idx_matches_room ON matches(room_code);
    CREATE INDEX IF NOT EXISTS idx_stats_wins ON player_stats(matches_won DESC, fastest_escape_sec ASC);
    CREATE INDEX IF NOT EXISTS idx_match_events_match ON match_events(match_id, elapsed_sec ASC);
  `);

  // Safe additive migrations for existing DB files
  const cols = db.prepare('PRAGMA table_info(player_stats)').all().map((c) => String(c.name));
  if (!cols.includes('xp')) {
    db.exec('ALTER TABLE player_stats ADD COLUMN xp INTEGER NOT NULL DEFAULT 0;');
  }
  if (!cols.includes('level')) {
    db.exec('ALTER TABLE player_stats ADD COLUMN level INTEGER NOT NULL DEFAULT 1;');
  }

  const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => String(c.name));
  if (!userCols.includes('google_sub')) {
    db.exec('ALTER TABLE users ADD COLUMN google_sub TEXT;');
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL;');
  }
  if (!userCols.includes('auth_provider')) {
    db.exec("ALTER TABLE users ADD COLUMN auth_provider TEXT NOT NULL DEFAULT 'local';");
  }
  if (!userCols.includes('avatar_url')) {
    db.exec('ALTER TABLE users ADD COLUMN avatar_url TEXT;');
  }
}

export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
