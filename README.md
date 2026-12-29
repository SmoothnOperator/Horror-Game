# THE TETHER

**Play Live:** https://smoothnoperator.github.io/Horror-Game/  
**Multiplayer Server:** https://the-tether-server.onrender.com/healthz

Original *Insidious*-inspired **2–4 player co-op & 1v4 3D horror game** built with:
- **Client:** Vite + TypeScript + Three.js + Procedural Web Audio
- **Server:** Node.js + Express + Socket.IO (20 Hz authoritative simulation)
- **Shared:** `packages/shared` (single source of truth for map layout, collisions & typed events)
- **Database:** Zero-setup SQLite (`node:sqlite` built into Node 24) stored at `server/data/game.db` — ready to swap to PostgreSQL for cloud production.

## Quick Start

```bash
npm install
npm run build
npm run dev
```

Open two browser tabs at `http://localhost:5173`:
1. Enter a name in both tabs.
2. **Create Room** in Tab 1 → copy the 6-character code.
3. **Join Room** in Tab 2 → click **Ready Up**.
4. Tab 1 clicks **Enter The House**.

## Controls
- `WASD` — Move (`Shift` Sprint, `C` Crouch)
- **Click canvas** — Lock mouse (or click-drag to look)
- `F` — Toggle lantern
- `E` — Interact (open/close doors, pick up/deposit relics)
- `Q` — Astral project / return inside the **Seance Circle**
- `R` — Ring the **Recall Bell** (pulls teammates back from *The Veil*)
- `G` — Drop a location ping

## Commands
- `npm run dev` — Start both server (`:3001`) and client (`:5173`)
- `npm run typecheck` — Type-check all workspaces
- `npm run build` — Build shared, server, and client
- `npm test` — Run server gameplay & SQLite persistence unit tests
- `npm run db:init` — Initialize `server/data/game.db` explicitly

## 4-Member Team Split
| Member | Role | Owned Folders |
| :--- | :--- | :--- |
| **Member 1** | Netcode & Multiplayer Server | `packages/shared/src/types.ts`, `events.ts`, `server/src/index.ts`, `server/src/game/RoomManager.ts`, `GameRoom.ts` |
| **Member 2** | Database, Auth, API & DevOps | `server/src/db/**`, `server/src/api/**`, root configs |
| **Member 3** | 3D World, Lighting & Audio | `packages/shared/src/mapLayout.ts`, `client/src/game/SceneManager.ts`, `HouseBuilder.ts`, `PlayerController.ts`, `AudioEngine.ts` |
| **Member 4** | Entity AI, Client UI & QA | `server/src/game/EntityAI.ts`, `client/src/net/socket.ts`, `RemoteEntities.ts`, `client/src/ui/**`, `client/src/main.ts` |
