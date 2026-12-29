# THE TETHER

**Play Live:** https://smoothnoperator.github.io/Horror-Game/  
**Multiplayer Server:** https://the-tether-server.onrender.com/healthz  
**CI:** GitHub Actions (`build` → `typecheck` → `13/13` tests) + auto-deploy to GitHub Pages

Original *Insidious*-inspired **2–4 player co-op & 1v4 3D survival-horror game** built with:
- **Client:** Vite + TypeScript + Three.js (`PCFSoftShadowMap`, PBR bump textures, FBX haunted doll with walking/stare animations, *ILL*-inspired gritty HUD, procedural Web Audio)
- **Server:** Node.js + Express + Socket.IO (20 Hz authoritative simulation, A\* pathfinding, Horror Director, WebRTC voice signaling)
- **Shared:** `packages/shared` (single source of truth for map layout, collisions & typed events)
- **Database:** Zero-setup SQLite (`node:sqlite` built into Node 24) stored at `server/data/game.db` + production schema in `server/src/db/schema.postgres.sql`

## Features
- **6 Game Modes:** `Story`, `Normal`, `Hard`, `Nightmare`, `Insanity` (Pitch Black + No Recall Bell + One Life), `Endless Haunt`
- **2–4 Player Co-op + 1v4 Playable *Watcher* Mode:** room codes, open lobby browser, `?room=` invite links, Copy Invite, lobby chat, host kick, custom mutators, `Play Again` rematch, and second-chance revive (`E`)
- **Dual-Realm Astral Projection:** project into *The Veil* (`Q`) leaving your physical body behind; teammates defend your body and ring the **Recall Bell (`R`)** to pull you back
- **Horror Systems:** grid **A\* pathfinding**, **Horror Director** (shadow runner, lightning flashes + thunder, door slams, whispers), **real 3D FBX haunted doll** with blood-splatter zoom scares, **EMF `1–5`**, **Salt Barriers (`Z`)**, **Wardrobe Hiding (`E`)**, **Lantern Battery (`F`)**, **Cellar Breaker Box (`E`)**, and collectible **Lore Journal** pages
- **Progression & Auth:** Guest / Email+Password (`scrypt`) auth, auto session recovery, XP/Leveling, Badges/Achievements, Global Leaderboard, and `match_events` post-match timeline
- **Comms:** cross-realm distorted text chat (`Enter`), slash commands (`/help`, `/stuck`), 3D pings (`G`), and WebRTC proximity voice client (`Esc` → **Enable Proximity Voice**)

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
- `Enter` — In-game chat · `M` — Mute audio · `Esc` — Pause & Settings

## Commands
- `npm run dev` — Start both server (`:3001`) and client (`:5173`)
- `npm run build` — Build shared, server, and client
- `npm run typecheck` — Type-check all workspaces
- `npm test` — Run unit tests (**13/13 passing**)
- `npm run db:init` / `npm run db:seed` — Initialize or seed `server/data/game.db`
- `npm run bots -- <ROOM_CODE> [count]` — Spawn headless multiplayer test bots

## 4-Member Team Split
| Member | Role | Owned Folders |
| :--- | :--- | :--- |
| **Member 1** | Netcode & Multiplayer Server | `packages/shared/src/types.ts`, `events.ts`, `server/src/index.ts`, `server/src/game/RoomManager.ts`, `GameRoom.ts` |
| **Member 2** | Database, Auth, API & DevOps | `server/src/db/**`, `server/src/api/**`, `Dockerfile`, `docker-compose.yml`, `render.yaml`, `vercel.json` |
| **Member 3** | 3D World, Lighting & Audio | `packages/shared/src/mapLayout.ts`, `client/src/game/SceneManager.ts`, `HouseBuilder.ts`, `PlayerController.ts`, `AudioEngine.ts` |
| **Member 4** | Entity AI, Client UI & QA | `server/src/game/EntityAI.ts`, `HorrorDirector.ts`, `client/src/net/**`, `RemoteEntities.ts`, `client/src/ui/**`, `client/src/main.ts` |
