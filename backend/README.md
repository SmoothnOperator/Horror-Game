# Co-op Horror Game Backend *(Standalone Reference Template)*

> **Note:** The live **THE CURSED HOTEL** web game uses [`server/`](../server/), not this folder. Keep `backend/` only as a standalone Fastify/PostgreSQL/Redis reference template for future engine-agnostic/Godot clients.

Engine-agnostic **REST + WebSocket** backend built with **Node.js, TypeScript, Fastify 5, PostgreSQL, and Redis** for a **2–4 player co-op horror game**. Works with **Godot 4**, Unity, Unreal, Web/HTML5, mobile, and console clients via plain HTTPS/JSON + WebSockets and OpenAPI docs.

Includes a zero-install **`STORAGE_MODE=dev`** JSON persistence adapter so you can run and test on an 8 GB RAM Windows laptop without needing Docker, local PostgreSQL, or Redis running.

## Features
- **Auth & Identity**: Instant guest login, email/password register & login (`scrypt` hashed), guest-to-account upgrade without losing saves, rotating refresh tokens, logout, GDPR export & account deletion.
- **2–4 Player Co-op Lobbies**: 6-character room codes, deterministic run seeds, ready/start lifecycle, automatic host transfer on leave/expiry, and **90-second disconnect/reconnect grace window** with `reconnectToken`.
- **Realtime WebSocket Gateway (`/ws`)**: Authenticated room connections, presence events (`player_connected`, `player_disconnected`, `player_reconnected`, `game_started`), heartbeats (`ping`/`pong`), and lightweight `state` / `voice_signal` / `emote` relay.
- **Cloud Saves**: Versioned save slots (`0–99`), canonical **SHA-256 checksums**, optimistic concurrency conflict detection (`409 SAVE_CONFLICT` on stale `expectedRevision`), and merged `unlockedEndings`.
- **Scare & Death Heatmap Telemetry**: Batched offline-safe event ingestion (`death`, `chase_start`, `chase_end`, `jumpscare`, `quit`, `puzzle_solved`, `item_pickup`, `ending_reached`, `custom`) + spatial grid aggregation (`GET /v1/telemetry/heatmap`).
- **Remote Config**: Server-driven horror tuning (`scareCooldownSeconds`, `enemyBaseSpeed`, `flashlightDrainPerSec`, `maintenanceMode`, `minClientVersion`, etc.) with Redis caching in production and admin API key updates.
- **OpenAPI / Swagger UI**: Interactive API explorer at `/docs`.
- **Godot 4 Client Helper**: Ready-to-use GDScript client in [`examples/godot4/`](examples/godot4/).

## Quick Start (Zero-Install Dev Mode)
```powershell
copy .env.example .env
npm install
npm run dev
```
- API: `http://localhost:3000`
- Health check: `http://localhost:3000/health`
- Interactive OpenAPI docs: `http://localhost:3000/docs`

## Production Mode (PostgreSQL + Redis)
1. Start Postgres + Redis (via `docker compose up -d` on a server/dev machine, or use managed free tiers like Neon/Supabase + Upstash).
2. Update `.env`:
   - `NODE_ENV=production`
   - `STORAGE_MODE=postgres`
   - `DATABASE_URL=...`
   - `REDIS_URL=...`
   - Strong random `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `ADMIN_API_KEY`
3. Build and run:
```powershell
npm run build
npm start
```
The server automatically runs `sql/001_init.sql` on startup (idempotent `CREATE TABLE IF NOT EXISTS`).

## Scripts
- `npm run dev` — Start in watch mode with `tsx`
- `npm run typecheck` — Strict TypeScript check
- `npm run build` — Compile to `dist/`
- `npm start` — Run compiled production server
- `npm test` — Run end-to-end automated test suite

## Security Notes
- Change all default secrets in `.env` before deploying (`production` mode rejects placeholder secrets).
- Serve behind HTTPS/WSS (`reverse proxy` or cloud platform TLS) so mobile, desktop, and browser exports work seamlessly.
