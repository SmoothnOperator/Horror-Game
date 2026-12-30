-- Co-op Horror Game Backend — PostgreSQL Schema (001_init.sql)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS players (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE,
    password_hash TEXT,
    display_name TEXT NOT NULL,
    is_guest BOOLEAN NOT NULL DEFAULT TRUE,
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TIMESTAMPTZ NOT NULL,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_player_id ON refresh_tokens(player_id);

CREATE TABLE IF NOT EXISTS save_slots (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    slot_index INTEGER NOT NULL CHECK (slot_index >= 0 AND slot_index <= 99),
    schema_version INTEGER NOT NULL DEFAULT 1,
    revision INTEGER NOT NULL DEFAULT 1,
    state_payload JSONB NOT NULL,
    checksum TEXT NOT NULL,
    unlocked_endings TEXT[] NOT NULL DEFAULT '{}',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (player_id, slot_index)
);

CREATE INDEX IF NOT EXISTS idx_save_slots_player_id ON save_slots(player_id);

CREATE TABLE IF NOT EXISTS lobbies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code CHAR(6) NOT NULL UNIQUE,
    host_player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'in_game', 'closed')),
    max_players INTEGER NOT NULL DEFAULT 4 CHECK (max_players BETWEEN 2 AND 4),
    seed TEXT NOT NULL,
    region TEXT NOT NULL DEFAULT 'global',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    started_at TIMESTAMPTZ,
    closed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_lobbies_status_code ON lobbies(status, code);

CREATE TABLE IF NOT EXISTS lobby_members (
    lobby_id UUID NOT NULL REFERENCES lobbies(id) ON DELETE CASCADE,
    player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
    display_name TEXT NOT NULL,
    is_ready BOOLEAN NOT NULL DEFAULT FALSE,
    is_connected BOOLEAN NOT NULL DEFAULT TRUE,
    reconnect_token_hash TEXT,
    disconnected_at TIMESTAMPTZ,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (lobby_id, player_id)
);

CREATE INDEX IF NOT EXISTS idx_lobby_members_player_id ON lobby_members(player_id);

CREATE TABLE IF NOT EXISTS telemetry_events (
    id BIGSERIAL PRIMARY KEY,
    player_id UUID REFERENCES players(id) ON DELETE SET NULL,
    lobby_id UUID REFERENCES lobbies(id) ON DELETE SET NULL,
    session_id TEXT NOT NULL,
    scene_id TEXT NOT NULL,
    event_type TEXT NOT NULL CHECK (
        event_type IN (
            'death',
            'chase_start',
            'chase_end',
            'jumpscare',
            'quit',
            'puzzle_solved',
            'item_pickup',
            'ending_reached',
            'custom'
        )
    ),
    pos_x DOUBLE PRECISION NOT NULL DEFAULT 0,
    pos_y DOUBLE PRECISION NOT NULL DEFAULT 0,
    pos_z DOUBLE PRECISION NOT NULL DEFAULT 0,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    occurred_at TIMESTAMPTZ NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_telemetry_scene_type ON telemetry_events(scene_id, event_type, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_telemetry_session ON telemetry_events(session_id);

CREATE TABLE IF NOT EXISTS remote_configs (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO remote_configs (key, value, description) VALUES
    ('maintenanceMode', 'false'::jsonb, 'When true, clients should show maintenance banner and pause matchmaking.'),
    ('minClientVersion', '"0.1.0"'::jsonb, 'Minimum supported game client version string.'),
    ('scareCooldownSeconds', '45'::jsonb, 'Minimum quiet window between major jumpscare events.'),
    ('enemyBaseSpeed', '3.6'::jsonb, 'Base monster movement speed multiplier.'),
    ('flashlightDrainPerSec', '0.35'::jsonb, 'Battery drain rate per second while flashlight is on.'),
    ('maxTensionLevel', '100'::jsonb, 'Upper bound for AI director tension meter.'),
    ('coOpReviveWindowSeconds', '25'::jsonb, 'Seconds teammates have to revive a downed player.'),
    ('contentWarningsEnabled', 'true'::jsonb, 'Show opt-in content sensitivity screen on first launch.')
ON CONFLICT (key) DO NOTHING;
