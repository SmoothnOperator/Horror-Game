# THE CURSED HOTEL

**Play Live:** https://smoothnoperator.github.io/Horror-Game/  
**Multiplayer Server:** https://the-tether-server.onrender.com/healthz  
**CI:** GitHub Actions (`build` → `typecheck` → `14/14` tests) + auto-deploy to GitHub Pages

Original *Insidious*-inspired **2–4 player co-op & 1v4 3D survival-horror game** built with:
- **Client:** Vite + TypeScript + Three.js (`PCFSoftShadowMap`, PBR bump textures, **Resident Evil**–inspired wide-serif UI, animated haunted hallway backdrop, 35mm film grain & scanlines, chromatic glitch title, drifting ash/ember particles, cursor lantern glow, looping YouTube background music, procedural Web Audio)
- **Server:** Node.js + Express + Socket.IO (20 Hz authoritative simulation, A\* pathfinding, Horror Director, WebRTC voice signaling)
- **Shared:** `packages/shared` (single source of truth for map layout, collisions & typed events)
- **Database:** Zero-setup SQLite (`node:sqlite` built into Node 24) stored at `server/data/game.db` + production schema in `server/src/db/schema.postgres.sql`

## Features
- **6 Game Modes:** `Story`, `Normal`, `Hard`, `Nightmare`, `Insanity` (Pitch Black + No Recall Bell + One Life), `Endless Haunt` — with live mode descriptions and mutator tooltips
- **2–4 Player Co-op + 1v4 Playable *Watcher* Mode:** room codes, invite-link paste extraction, open lobby browser, `?room=` invite links, Copy Invite, lobby chat, host kick, custom mutators, `Play Again` rematch, and second-chance revive (`E`)
- **Dual-Realm Astral Projection:** project into *The Veil* (`Q`) leaving your physical body behind; teammates defend your body and ring the **Recall Bell (`R`)** to pull you back
- **Horror Systems & Atmosphere:** grid **A\* pathfinding**, **Horror Director** (shadow runner, lightning flashes + thunder, door slams, whispers), **EMF `1–5`** (`SAFE` / `NEAR` / `DANGER`), **Salt Barriers (`Z`)**, **Wardrobe Hiding (`E`)**, **Lantern Battery (`F`)** with low-battery warning, **Cellar Breaker Box (`E`)**, dynamic **`OBJECTIVE:` HUD tracker**, **Sound On/Off toggle**, and collectible **Lore Journal** pages
- **Auth, Auto-Save & Progression:** ephemeral **Guest** mode (never saved), **Gmail / Google Sign-In** (when `GOOGLE_CLIENT_ID` is set in server env), Email+Password (`scrypt`) auth, **auto-save resume** (`Continue Saved Run`), XP/Leveling, Badges/Achievements, Global Leaderboard, end-of-match scoreboard table, and `match_events` post-match timeline
- **Comms & Settings:** cross-realm distorted text chat (`Enter`), slash commands (`/help`, `/stuck`), 3D pings (`G`), WebRTC proximity voice client (`Esc` → **Enable Proximity Voice**), and live slider readouts with **Reset Defaults**

## Quick Start

```bash
npm install
npm run build
npm run db:seed   # optional demo leaderboard data
npm run dev
```

Open two browser tabs at `http://localhost:5173`:
1. Sign in as **Guest** (or **Register**).
2. **Create Room** in Tab 1 → copy the 6-character code (or use **Copy Invite**).
3. **Join** in Tab 2 → **Ready Up**.
4. Tab 1 clicks **Enter The House**.

Test a full **4-player** match solo with bots:
```bash
npm run bots -- <ROOM_CODE> 3
```

## Controls
- `WASD` / Arrows — Move (`Shift` Sprint, `C` Crouch)
- **Click canvas** — Lock mouse (or drag to look)
- `F` — Toggle lantern · `Z` — Drop salt barrier · `G` — Drop 3D ping
- `E` — Interact (doors, relics, wardrobes, lore notes, breaker box, revive downed teammate)
- `Q` — Astral project / return inside the **Seance Circle**
- `R` — Ring the **Recall Bell**
- `1` / `2` / `3` — *Watcher* abilities in 1v4 (*Shadow Step*, *Snuff Out*, *Seal Door*)
- `Enter` — In-game chat · `M` (or top-right **Sound: On/Off** button) — Mute audio · `Esc` — Pause & Settings

## Commands
- `npm run dev` — Start both server (`:3001`) and client (`:5173`)
- `npm run build` — Build shared, server, and client
- `npm run typecheck` — Type-check all workspaces
- `npm test` — Run unit tests (**14/14 passing**)
- `npm run db:init` / `npm run db:seed` — Initialize or seed `server/data/game.db`
- `npm run bots -- <ROOM_CODE> [count]` — Spawn headless multiplayer test bots

## Production Setup (Gmail OAuth & PostgreSQL)
1. **Google / Gmail Sign-In**
   - In Google Cloud Console, create an **OAuth 2.0 Web Client ID** and add `https://smoothnoperator.github.io` (and `http://localhost:5173` for local dev) under *Authorized JavaScript origins*.
   - Set `GOOGLE_CLIENT_ID` in Render (`the-tether-server`) environment variables.
   - Set `VITE_GOOGLE_CLIENT_ID` as a GitHub Actions repository **Variable** (already wired in `.github/workflows/pages.yml`).
2. **Persistent PostgreSQL Schema (Neon / Supabase)**
   - Create a free PostgreSQL database and set `DATABASE_URL` in your env (and on Render).
   - Apply the schema once:
     ```bash
     DATABASE_URL="postgres://..." npm run db:init:pg --workspace=server
     ```
   - *(Local dev keeps using zero-install SQLite at `server/data/game.db`; Render's free tier resets local disk on redeploy, so run against PostgreSQL before public launch.)*
3. **Repository Backend Note**
   - The **live** multiplayer game server is in `server/`. The `backend/` directory is a separate standalone Fastify reference template (not used by the Vite client).

## 4-Member Team Split
| Member | Role | Owned Folders |
| :--- | :--- | :--- |
| **Member 1** | Netcode & Multiplayer Server | `packages/shared/src/types.ts`, `events.ts`, `server/src/index.ts`, `server/src/game/RoomManager.ts`, `GameRoom.ts` |
| **Member 2** | Database, Auth, API & DevOps | `server/src/db/**`, `server/src/api/**`, `Dockerfile`, `docker-compose.yml`, `render.yaml`, `vercel.json` |
| **Member 3** | 3D World, Lighting & Audio | `packages/shared/src/mapLayout.ts`, `client/src/game/SceneManager.ts`, `HouseBuilder.ts`, `PlayerController.ts`, `AudioEngine.ts` |
| **Member 4** | Entity AI, Client UI & QA | `server/src/game/EntityAI.ts`, `HorrorDirector.ts`, `client/src/net/**`, `RemoteEntities.ts`, `client/src/ui/**`, `client/src/main.ts` |
