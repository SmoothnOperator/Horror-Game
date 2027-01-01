# THE CURSED HOTEL

**[Play Live:](https://smoothnoperator.github.io/Horror-Game/) **  
**Multiplayer Server:** https://the-tether-server.onrender.com/healthz  
**CI:** GitHub Actions (`npm ci` → `build` → `typecheck` → `21` unit tests on Node 24) + auto-deploy to GitHub Pages  
**Latest Milestone:** Halcyon Vale **Third Floor (`third_floor.glb`)** integrated with shared collisions, 6 playable characters, 6-member meetup room, procedural horror BGM, two-way WebRTC voice, and auto low-config performance tiering.

An *Insidious*-inspired **co-op (up to 6 players) & 1v4 3D survival-horror browser game** set inside the abandoned **Halcyon Vale Castle Hotel** (see [story.md](./story.md) and [floor_plan/floor_plans.md](./floor_plan/floor_plans.md)).

---

## Development Progress

### Completed & Live
- **Playable 3D Third Floor (`Sheet A-104`):** Replaced the legacy procedural Victorian house (`HouseBuilder.ts`, kept hidden for type safety) with the Blender-authored [`third_floor.glb`](./client/public/models/third_floor.glb) loaded via `Floor3Loader.ts`, tuned with `KHR_lights_punctual` lighting, realm visuals, and a glowing Seance Circle overlay.
- **Single-Source-of-Truth Collisions:** `packages/shared/src/floor3Data.ts` provides **617 wall colliders** and **35 interactive doors** auto-generated from `third_floor.glb` and shared across both client rendering/ray-clamping and server physics/A\* pathfinding.
- **Local Floor 3 Walkthrough Mode:** Client supports exploring the Third Floor map locally (`localExploreMode`) with interactive doors.
- **6 Playable Characters with Perks & Voice Lines:** Alex (20), Kenji (19), Ira (20), Sophia (20), Sam (21), and Elena (19) — each with portraits, bespoke lobby figures, details modal, character callouts, unique gameplay modifiers, and Ira's 3D `.glb` + animation assets.
- **6-Member Meetup Room & Lobby:** Red-and-black Free Fire–style meetup room with up to 6 slots (`GAME_CONSTANTS.MAX_PLAYERS = 6`), full-screen haunted hotel artwork, mic/speaker controls, BGM/speaker/mic volume settings popover, room codes, invite links (`?room=`), open lobby browser, custom mutators, host kick, and `Play Again` rematch.
- **Combat & Camera:** **Silver-Salt Revolver** (authoritative hitscan, closed-door blocking, entity stagger, knockback, reload, dry-fire feedback) + default **3rd-person over-the-shoulder camera** with wall/door ray clamping and **1st-person toggle (`V`)**.
- **Horror Systems & Dual-Realm Loop:** Astral projection into *The Veil* (`Q`), Seance Circle & Relic anchoring (3 required), Recall Bell (`R`), Salt Barriers (`Z`), Wardrobe/Closet Hiding (`E`), Lantern Battery (`F`), Breaker Box (`E`), EMF `1–5`, dynamic **Horror Director**, A\* Watcher AI, 1v4 playable *Watcher* role, and second-chance revives.
- **Procedural Horror Audio & Two-Way Voice:** Zero-external-dependency Web Audio soundtrack (`BgMusic.ts`: cathedral organ/cello drone, D-Phrygian/tritone music box, heartbeat, bowed string swells, wind/stingers), procedural SFX (`AudioEngine.ts`), and WebRTC proximity voice (`voice.ts`) with `getUserMedia` fallback constraints and clear permission error handling.
- **Auto Performance Tiering & Mobile Controls:** Automatic low-config detection across 4 tiers (`Ultra Low`, `Smooth`, `Balanced`, `High`), Lambert vs. Standard PBR shader switching, dynamic resolution scaling, FPS cap (`Auto`, `24`, `30`, `45`, `60`), and virtual touch controls (`TouchControls.ts`).
- **Auth, Persistence & Analytics:** Guest sessions (strictly ephemeral, never persisted), Email + Password (`scrypt`), Google / Gmail OAuth, auto-save resume (`Continue Saved Run`), XP/levels, achievements, global leaderboard, collectible Lore Journal notes, end-of-match scoreboard, and `match_events` post-match timeline.

### Floor Build Status (`Halcyon Vale Castle Hotel`)
All six 1973 architectural blueprint sheets are completed in [`floor_plan/`](./floor_plan/). See [`floor_plan/README.md`](./floor_plan/README.md) for the Blender + Antigravity MCP workflow and export rules (`floor_name_v1.glb`).

| Sheet | Floor | Status | Assigned Member |
| :--- | :--- | :--- | :--- |
| `A-101` | **Ground Floor** (Grand Lobby, Lobby Clock, Dining Hall) | Blueprint ready · 3D pending | Member 1 |
| `A-102` | **First Floor** (Guestrooms & Suites `101–115`) | Blueprint ready · 3D pending | Member 5 |
| `A-103` | **Second Floor** (Rooms `201–218`, **Room 217 — Sealed 1973**) | Blueprint ready · 3D pending | Member 4 |
| `A-104` | **Third Floor** (Penthouse & Tower Suites `301–310`) | **Done & integrated** (`third_floor.glb` + `floor3Data.ts`) | Member 3 |
| `A-105` | **Basement 1** (Commercial Kitchen, Wine Cellar, Boiler Room) | Blueprint ready · 3D pending | Member 2 |
| `A-106` | **Basement 2** (Underground Parking Garage `P1–P26`) | Blueprint ready · 3D pending | Member 6 |
| — | **Shared Hero Assets, Exterior & Morvath Chapel, Lightmap Baking & `.glb` Assembly** | Planned | Member 7 |

### Story & Lore Highlights (`story.md`)
Set in winter 2026, fifty-three years after **Elsa Varga** attempted a ritual in **Room 217** to reach **Morvath** (the gray afterlife). When the doors fuse shut and the lobby clock begins ticking at **3:17 a.m.**, players must confront the hotel's dead across two worlds at once—holding the salt circle in the hotel while crossing through fog to the chapel on the hill in Morvath.

---

## Next Milestone Plan

> *Planned scope only — tasks are intentionally not assigned to individual members yet.*

### 1. Integrate All Floors
- Build, optimize (`.glb`), and integrate the remaining Halcyon Vale Castle Hotel floors alongside the live **Third Floor (`A-104`)**:
  - **Ground Floor (`A-101`)** — Grand Lobby, Lobby Clock, Reception, Dining Hall & West Wing Seating
  - **First Floor (`A-102`)** — Guestrooms & Suites (`101–115`)
  - **Second Floor (`A-103`)** — Rooms `201–218` including **Room 217 (Sealed 1973)**
  - **Basement 1 (`A-105`)** — Commercial Kitchen, Wine Cellar, Storage & Mechanical/Boiler Room
  - **Basement 2 (`A-106`)** — Underground Parking Garage (`P1–P26`) & Entry Ramp
- Export and wire shared collision walls, doors, and room zones for every floor in `packages/shared/` so client and server stay synchronized.
- Connect all floors via the Grand Staircase, East/West Service Stairs, and lifts, plus the exterior approach and **Morvath Chapel**.

### 2. Manage Backend & Server Works
- Harden and maintain the live authoritative multiplayer server (`server/`) and keep its boundary clear from the standalone `backend/` template.
- Complete production PostgreSQL setup (`DATABASE_URL` + `schema.postgres.sql`) so accounts, saves, leaderboards, lore unlocks, and match timelines persist across Render redeploys.
- Improve Socket.IO state synchronization, room/reconnect reliability, server-side collision parity, and deployment health/monitoring.

### 3. Add Details & Atmosphere
- Populate rooms and corridors with 1970s haunted castle-hotel props, furniture, worn textures, dust/grime decals, and environmental storytelling details.
- Bring key lore elements from [story.md](./story.md) into the world (e.g., **Room 217** handprints & salt circle, windowsill *Mama* inscription, Lobby Clock ticking at **3:17 a.m.**, Dani's footage clues, and *Morvath* visuals).
- Bake lightmaps and refine lighting, flickering fixtures, fog transitions, ambient soundscapes, and character animations across all floors.

### 4. Gameplay Improvements & Bug Fixes
- **Room Entry in Real Multiplayer Matches:** Fix the issue where entering rooms currently works in the **Floor 3 trial/walkthrough mode** but is blocked or unavailable in the real multiplayer game — align doorway colliders, door open/close state, and server/client sync.
- **Closet & Hiding Place Stuck Fix:** Fix the bug where characters get stuck inside closets/wardrobes and other hiding spots, ensuring clean entry, safe exit positioning outside colliders, and reliable unhiding on both client and server.
- **Character Movement:** Improve movement feel and responsiveness — smoother camera/movement alignment, cleaner sliding along walls and doorframes, crouch/sprint transitions, and reduced client/server snagging or rubber-banding.
- **Ghost Arrival Time:** Tune **The Watcher**'s initial spawn delay, opening grace period, patrol pacing, and arrival timing across difficulties so players have fair time to orient, explore, and coordinate before the hunt escalates.

---

## Playable Characters

| Character | Age | Role Title | Perk | Key Modifiers |
| :--- | :---: | :--- | :--- | :--- |
| **Alex** | 20 | The Estranged Heir | **Bloodline Tether** | `-20%` Veil tether drain · `+5` Tether on recall |
| **Kenji** | 19 | The Night Scout | **Shadow Stride** | `-20%` Sprint stamina drain · `+15%` Crouch speed |
| **Ira** | 20 | The Lead Investigator | **Lantern Keeper** | `-25%` Battery drain · `-15%` Sanity drain · `3` starting salt |
| **Sophia** | 20 | The Field Tactician | **Steel Nerves** | `-25%` Sanity drain · `-15%` Sprint stamina drain |
| **Sam** | 21 | The Occult Archivist | **Ritual Prep** | `4` starting salt · `-15%` Veil tether drain |
| **Elena** | 19 | The Field Explorer | **Quiet Step** | `+20%` Crouch speed · `-20%` Battery drain |

All characters carry the **Silver-Salt Revolver** (`6` rounds in clip, `12` starting reserve, `24` max reserve, `+3` ammo per relic).

---

## Tech Stack

- **Client (`client/`):** Vite 6, TypeScript, Three.js (`0.172`), Socket.IO client, Web Audio API (procedural BGM & SFX), WebRTC proximity voice, responsive touch controls
- **Live Server (`server/`):** Node.js 24, Express 4, Socket.IO 4 (20 Hz authoritative simulation), Zod, A\* pathfinding, Horror Director, WebRTC signaling
- **Shared (`packages/shared/`):** `@tether/shared` workspace for types, Socket.IO events, character catalog, Floor 3 colliders/doors, map zones, and ray-clamping math
- **Database:** Zero-setup SQLite (`node:sqlite` built into Node 24) at `server/data/game.db` for local dev + production PostgreSQL schema at `server/src/db/schema.postgres.sql`
- **Reference Template (`backend/`):** Separate standalone Fastify 5 + PostgreSQL + Redis backend template with OpenAPI docs and a Godot 4 client helper (not used by the Vite web client)

---

## Repository Hierarchy

```text
Horror-Game/
├── .github/
│   └── workflows/
│       ├── ci.yml                  # Build, typecheck & unit tests (Node 24)
│       └── pages.yml               # Auto-deploy client to GitHub Pages
├── backend/                        # Standalone Fastify 5 + Postgres + Redis template (unused by Vite client)
│   ├── examples/godot4/            # Godot 4 GDScript backend client helper
│   ├── sql/001_init.sql
│   ├── src/                        # REST routes, WS lobby gateway, dev/postgres-redis stores
│   ├── tests/api.test.ts
│   └── docker-compose.yml
├── client/                         # Live Vite + TypeScript + Three.js web client
│   ├── index.html                  # Metadata, fonts, Google Sign-In script, audio toggle & credits
│   ├── package.json
│   ├── vite.config.ts
│   ├── public/
│   │   ├── characters/             # Portraits for Alex, Kenji, Ira, Sophia, Sam & Elena
│   │   ├── models/
│   │   │   ├── third_floor.glb     # Halcyon Vale Third Floor 3D model (~13.3 MB)
│   │   │   └── characters/         # Ira 3D model (ira.glb), full portrait & walk video
│   │   ├── ghost-face.mp4          # Animated title screen backdrop
│   │   ├── haunted-bg.jpg          # Lobby & OpenGraph background artwork
│   │   └── meetup-circle-bg.jpg    # 6-member meetup room centerpiece artwork
│   └── src/
│       ├── main.ts                 # Entry point, game loop, sockets, local Floor 3 mode & audio UI
│       ├── styles.css
│       ├── game/
│       │   ├── AudioEngine.ts      # Procedural Web Audio SFX
│       │   ├── BgMusic.ts          # Procedural horror soundtrack engine
│       │   ├── CharacterModel.ts   # 3D character models & first-person hands rig
│       │   ├── Floor3Loader.ts     # third_floor.glb loader, door animations & light tuning
│       │   ├── HouseBuilder.ts     # Legacy procedural Victorian house (kept hidden for type safety)
│       │   ├── PerformanceProfile.ts # Auto tiering (Ultra Low/Smooth/Balanced/High) & FPS cap
│       │   ├── PlayerController.ts # Keyboard, mouse, pointer-lock, aim/shoot & touch-drag controls
│       │   ├── RemoteEntities.ts   # Remote players, physical bodies, relics, salt & Watcher visuals
│       │   └── SceneManager.ts     # Three.js scene, camera, lighting, fog, dust & Floor 3 mount
│       ├── net/
│       │   ├── socket.ts           # Typed Socket.IO client & REST API helpers
│       │   └── voice.ts            # Two-way WebRTC proximity voice with fallback & gain control
│       └── ui/
│           ├── ChatOverlay.ts      # Cross-realm text chat & slash commands
│           ├── HudView.ts          # Objective tracker, ammo, EMF, stamina/sanity & end timeline
│           ├── LobbyView.ts        # Auth, character picker modal & 6-member meetup room
│           ├── PauseModal.ts       # Pause menu, audio/video/camera/graphics/FPS settings
│           ├── ToastManager.ts     # In-game toast notifications
│           └── TouchControls.ts    # Mobile/tablet virtual joystick & action buttons
├── floor_plan/                     # 1973 Halcyon Vale architectural blueprints & team workflow
│   ├── A-101_ground_floor.jpg      # Ground Floor blueprint
│   ├── A-102_first_floor.jpg       # First Floor blueprint
│   ├── A-103_second_floor.jpg      # Second Floor blueprint (Room 217 — Sealed 1973)
│   ├── A-104_third_floor.jpg       # Third Floor blueprint (built & integrated)
│   ├── A-105_basement_1.jpg        # Basement 1 blueprint
│   ├── A-106_basement_2.jpg        # Basement 2 blueprint
│   ├── floor_plans.md              # Visual blueprint gallery with lore notes
│   └── README.md                   # 7-member floor split & Blender-Antigravity MCP guide
├── packages/
│   └── shared/                     # Shared package (@tether/shared)
│       └── src/
│           ├── characters.ts       # 6 playable characters, perks, voice lines & revolver config
│           ├── events.ts           # Typed Socket.IO & WebRTC signaling event contracts
│           ├── floor3Data.ts       # Generated Floor 3 bounds, 617 walls & 35 door definitions
│           ├── index.ts            # Barrel exports
│           ├── mapLayout.ts        # Room zones, spawns, hiding spots, collisions & ray clamping
│           └── types.ts            # Shared state types, saves, settings & GAME_CONSTANTS
├── server/                         # Live authoritative game server (@tether/server)
│   └── src/
│       ├── index.ts                # Express + Socket.IO entrypoint & health endpoints
│       ├── api/
│       │   ├── auth.ts             # Guest, local (scrypt) & Google OAuth routes
│       │   ├── lore.ts             # Lore journal unlock routes
│       │   ├── saves.ts            # Auto-save run & settings routes
│       │   └── stats.ts            # Leaderboard, profile & achievements routes
│       ├── db/
│       │   ├── index.ts            # node:sqlite database connection
│       │   ├── migrate.ts          # Local SQLite migration script
│       │   ├── migrate-postgres.ts # PostgreSQL migration runner
│       │   ├── repositories.ts     # Data access for users, saves, stats, lore & match_events
│       │   ├── schema.postgres.sql # Production PostgreSQL schema
│       │   └── seed.ts             # Optional demo leaderboard seed script
│       ├── game/
│       │   ├── EntityAI.ts         # Watcher AI state machine
│       │   ├── GameRoom.ts         # 20 Hz match simulation, combat, relics, revives & mutators
│       │   ├── HorrorDirector.ts   # Ambient scare pacing
│       │   ├── RoomManager.ts      # Room codes, lifecycle & reconnect grace
│       │   ├── pathfinding.ts      # Grid A* pathfinding around Floor 3 walls
│       │   └── game.test.ts        # 21 unit tests for core systems & character perks
│       ├── tools/
│       │   └── bots.ts             # Headless multiplayer test bot CLI
│       └── types/node-sqlite.d.ts
├── .env.example                    # Environment configuration template
├── .gitignore
├── Dockerfile                      # Multi-stage Node 24 Docker image for server
├── docker-compose.yml              # Server + PostgreSQL + Redis stack
├── package.json                    # npm workspaces root (shared, server, client)
├── package-lock.json
├── README.md
├── render.yaml                     # Render Docker deployment config
├── story.md                        # Halcyon Vale Hotel / Morvath story & exorcism lore
├── tsconfig.base.json
└── vercel.json                     # Vercel static deployment config for client
```

---

## Game Modes & Multiplayer Features

- **6 Difficulty Modes:** `Story`, `Normal`, `Hard`, `Nightmare`, `Insanity` (Pitch Black + No Recall Bell + One Life), `Endless Haunt`
- **Co-op (up to 6 Players) + 1v4 *Watcher* Mode:** 6-character room codes, invite-link paste extraction, `?room=` auto-join links, open lobby browser, host kick, custom mutators, and `Play Again` rematch
- **Dual-Realm Loop:** Project into *The Veil* (`Q`) from the Seance Circle inside the Upper Gallery while teammates protect your physical body and ring the **Recall Bell (`R`)**
- **Silver-Salt Revolver:** Authoritative server raycast blocked by closed doors and walls; staggers and knocks back *The Watcher*
- **Comms:** Cross-realm distorted text chat (`Enter`), slash commands (`/help`, `/stuck`), 3D pings (`G`), and two-way WebRTC proximity voice with speaker/mic volume sliders

---

## Controls

| Action | Desktop | Mobile / Touch |
| :--- | :--- | :--- |
| Move | `WASD` / Arrow Keys (`Shift` Sprint, `C` Crouch) | Virtual Joystick |
| Look | Click canvas to lock mouse (or drag to look) | Drag screen |
| Aim / Fire Revolver | Hold **Right-Click** to aim · **Left-Click** (pointer-locked) or `Space` to fire | `FIRE` button |
| Reload Revolver | `T` | `T` button |
| Interact (doors, relics, closets, breaker, revive) | `E` | `E` button |
| Toggle Lantern | `F` | `F` button |
| Toggle Camera View (1st / 3rd Person) | `V` | `V` button |
| Astral Project / Return (Seance Circle) | `Q` | `Q` button |
| Ring Recall Bell | `R` | `R` button |
| Drop Salt Barrier | `Z` | `Z` button |
| Drop 3D Ping | `G` | — |
| *Watcher* Abilities (1v4) | `1` *Shadow Step* · `2` *Snuff Out* · `3` *Seal Door* | — |
| Chat / Sound / Pause | `Enter` Chat · **Sound: On/Off** button · `Esc` Pause & Settings | On-screen controls |

---

## Quick Start

Requires **Node.js 24+** (for built-in `node:sqlite`).

```bash
npm install
npm run build
npm run db:seed   # optional demo leaderboard data
npm run dev
```

Open two browser tabs at `http://localhost:5173`:
1. Sign in as **Guest** (or **Register** / **Google Sign-In**).
2. **Create Room** in Tab 1 → copy the 6-character code (or **Copy Invite**).
3. **Join** in Tab 2 → **Ready Up** inside the 6-member meetup room.
4. Host clicks **Start** to enter the Third Floor of Halcyon Vale Castle Hotel.

Spawn headless bots to test a multi-player match solo:
```bash
npm run bots -- <ROOM_CODE> 3
```

---

## Scripts & API Routes

### npm Scripts
- `npm run dev` — Start both server (`:3001`) and client (`:5173`)
- `npm run dev:server` / `npm run dev:client` — Run server or client individually
- `npm run build` — Build `packages/shared`, `server`, and `client`
- `npm run typecheck` — Type-check all three workspaces
- `npm test` — Run the 21 server unit tests (`server/src/game/game.test.ts`)
- `npm run db:init` / `npm run db:seed` — Initialize or seed local SQLite (`server/data/game.db`)
- `npm run db:init:pg --workspace=server` — Apply `server/src/db/schema.postgres.sql` to `DATABASE_URL`
- `npm run bots -- <ROOM_CODE> [count]` — Spawn headless test bots

### Live Server Endpoints (`server/src/index.ts`)
- `GET /healthz` · `GET /readyz` — Health & readiness probes
- `GET /api/config` · `GET /api/rooms` — Public config & open lobby list
- `/api/auth` — Guest, Email+Password (`scrypt`), and Google OAuth
- `/api/stats` — Leaderboard, player stats & achievements
- `/api/lore` — Collectible Lore Journal endpoints
- `/api/saves` — Auto-save run & settings endpoints

---

## Production Deployment

1. **Client (GitHub Pages / Vercel):**
   - `.github/workflows/pages.yml` builds `packages/shared` + `client` with `VITE_BASE=/Horror-Game/`, `VITE_SERVER_URL=https://the-tether-server.onrender.com`, and `VITE_GOOGLE_CLIENT_ID` (repo variable).
   - `vercel.json` is also configured for static deployment of `client/dist`.
2. **Server (Render / Docker):**
   - `render.yaml` deploys the multi-stage Node 24 `Dockerfile` as `the-tether-server` with `/healthz`.
   - Set `CLIENT_ORIGIN`, `DATABASE_URL` (PostgreSQL — e.g. Neon/Supabase), and `GOOGLE_CLIENT_ID` in Render environment variables.
   - Apply the schema once:
     ```bash
     DATABASE_URL="postgres://..." npm run db:init:pg --workspace=server
     ```
   - Alternatively, run the full stack locally/self-hosted with `docker compose up --build`.
3. **Note on `backend/`:** The live web game uses `server/`. `backend/` is a standalone Fastify/PostgreSQL/Redis template kept for reference and future Godot 4 / engine-agnostic clients.

---

## Team & Credits

From [`client/index.html`](./client/index.html) and [`floor_plan/README.md`](./floor_plan/README.md):
- **Nikhil** ([@SmoothnOperator](https://github.com/SmoothnOperator)) · Developer
- **Venu** ([@Venu277](https://github.com/Venu277)) · Storywriter, castle architect & Third Floor Integration
- **Harsh** ([@git-harshcode](https://github.com/git-harshcode)) · Backend & Performance Tiering

See [`floor_plan/README.md`](./floor_plan/README.md) for the **7-member 3D floor rendering assignment** (`A-101`–`A-106` + shared hero assets/Morvath chapel) and Blender MCP setup guide.
