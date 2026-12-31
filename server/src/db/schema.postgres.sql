-- PostgreSQL schema for THE CURSED HOTEL (Supabase / Neon free tier)
-- Paste this into your Neon or Supabase SQL Editor to create all tables.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  email TEXT UNIQUE,
  password_hash TEXT,
  google_sub TEXT UNIQUE,
  auth_provider TEXT NOT NULL DEFAULT 'local',
  avatar_url TEXT,
  is_guest BOOLEAN NOT NULL DEFAULT TRUE,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at BIGINT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS player_saves (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  run_state JSONB,
  settings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at BIGINT NOT NULL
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
  started_at BIGINT NOT NULL,
  ended_at BIGINT
);

CREATE TABLE IF NOT EXISTS match_players (
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'investigator',
  survived BOOLEAN NOT NULL DEFAULT FALSE,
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
  xp INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 1,
  fastest_escape_sec INTEGER
);

CREATE TABLE IF NOT EXISTS lore_unlocks (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  note_id TEXT NOT NULL,
  unlocked_at BIGINT NOT NULL,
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
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_achievements (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL,
  unlocked_at BIGINT NOT NULL,
  PRIMARY KEY (user_id, achievement_id)
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_matches_started ON matches(started_at DESC);
CREATE INDEX IF NOT EXISTS idx_matches_room ON matches(room_code);
CREATE INDEX IF NOT EXISTS idx_stats_wins ON player_stats(matches_won DESC, fastest_escape_sec ASC);
CREATE INDEX IF NOT EXISTS idx_match_events_match ON match_events(match_id, elapsed_sec ASC);
