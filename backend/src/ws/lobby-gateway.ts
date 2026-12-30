import type { FastifyInstance } from "fastify";
import type { WebSocket } from "ws";
import type { EnvConfig } from "../config/env.js";
import type { DataStore } from "../store/interfaces.js";
import { toPublicLobby } from "../types/domain.js";
import { verifyJwt } from "../utils/crypto.js";

export interface RoomMessage {
  type: string;
  lobbyId?: string;
  playerId?: string;
  payload?: unknown;
  ts: string;
}

export class LobbyRoomHub {
  private readonly rooms = new Map<string, Map<string, Set<WebSocket>>>();

  addSocket(lobbyId: string, playerId: string, socket: WebSocket): void {
    let room = this.rooms.get(lobbyId);
    if (!room) {
      room = new Map();
      this.rooms.set(lobbyId, room);
    }
    let sockets = room.get(playerId);
    if (!sockets) {
      sockets = new Set();
      room.set(playerId, sockets);
    }
    sockets.add(socket);
  }

  removeSocket(lobbyId: string, playerId: string, socket: WebSocket): boolean {
    const room = this.rooms.get(lobbyId);
    if (!room) return false;
    const sockets = room.get(playerId);
    if (!sockets) return false;
    sockets.delete(socket);
    if (sockets.size === 0) {
      room.delete(playerId);
      if (room.size === 0) {
        this.rooms.delete(lobbyId);
      }
      return true;
    }
    return false;
  }

  broadcast(lobbyId: string, message: RoomMessage, excludePlayerId?: string): void {
    const room = this.rooms.get(lobbyId);
    if (!room) return;
    const serialized = JSON.stringify(message);
    for (const [memberId, sockets] of room.entries()) {
      if (excludePlayerId && memberId === excludePlayerId) continue;
      for (const socket of sockets) {
        if (socket.readyState === 1) {
          socket.send(serialized);
        }
      }
    }
  }

  sendToSocket(socket: WebSocket, message: RoomMessage): void {
    if (socket.readyState === 1) {
      socket.send(JSON.stringify(message));
    }
  }

  closeAll(): void {
    for (const room of this.rooms.values()) {
      for (const sockets of room.values()) {
        for (const socket of sockets) {
          socket.close(1001, "Server shutting down");
        }
      }
    }
    this.rooms.clear();
  }
}

export async function registerLobbyGateway(
  app: FastifyInstance,
  deps: { store: DataStore; env: EnvConfig; hub: LobbyRoomHub }
): Promise<void> {
  const { store, env, hub } = deps;

  app.get(
    "/ws",
    {
      websocket: true,
      schema: {
        tags: ["Realtime"],
        summary: "Co-op lobby WebSocket (pass ?token=<JWT>&lobbyId=<UUID>)",
      },
    },
    async (socket, request) => {
      const query = request.query as { token?: string; lobbyId?: string };
      const token = query.token;
      const lobbyId = query.lobbyId;

      if (!token || !lobbyId) {
        socket.close(4001, "Missing token or lobbyId");
        return;
      }

      const payload = verifyJwt(token, env.JWT_ACCESS_SECRET, "access");
      if (!payload) {
        socket.close(4002, "Invalid or expired token");
        return;
      }

      const playerId = payload.sub;
      const lobby = await store.getLobbyById(lobbyId);
      if (!lobby || lobby.status === "closed") {
        socket.close(4004, "Lobby not found or closed");
        return;
      }

      const isMember = lobby.members.some((m) => m.playerId === playerId);
      if (!isMember) {
        socket.close(4003, "Player is not a member of this lobby");
        return;
      }

      hub.addSocket(lobbyId, playerId, socket);
      const connectedLobby = await store.setLobbyMemberConnection(lobbyId, playerId, true);

      hub.sendToSocket(socket, {
        type: "welcome",
        lobbyId,
        playerId,
        payload: {
          lobby: connectedLobby ? toPublicLobby(connectedLobby) : toPublicLobby(lobby),
          reconnectGraceSeconds: env.RECONNECT_GRACE_SECONDS,
        },
        ts: new Date().toISOString(),
      });

      hub.broadcast(
        lobbyId,
        {
          type: "player_connected",
          lobbyId,
          playerId,
          payload: { lobby: connectedLobby ? toPublicLobby(connectedLobby) : toPublicLobby(lobby) },
          ts: new Date().toISOString(),
        },
        playerId
      );

      socket.on("message", (raw: Buffer | ArrayBuffer | Buffer[]) => {
        try {
          const text = raw.toString();
          if (text.length > 16_384) {
            hub.sendToSocket(socket, {
              type: "error",
              payload: { message: "Payload too large (max 16KB)." },
              ts: new Date().toISOString(),
            });
            return;
          }
          const msg = JSON.parse(text) as { type?: string; payload?: unknown };
          if (msg.type === "ping") {
            hub.sendToSocket(socket, { type: "pong", ts: new Date().toISOString() });
            return;
          }
          if (msg.type === "state" || msg.type === "voice_signal" || msg.type === "emote") {
            hub.broadcast(
              lobbyId,
              {
                type: msg.type,
                lobbyId,
                playerId,
                payload: msg.payload ?? {},
                ts: new Date().toISOString(),
              },
              playerId
            );
            return;
          }
          hub.sendToSocket(socket, {
            type: "error",
            payload: { message: `Unsupported message type: ${String(msg.type)}` },
            ts: new Date().toISOString(),
          });
        } catch {
          hub.sendToSocket(socket, {
            type: "error",
            payload: { message: "Malformed JSON message." },
            ts: new Date().toISOString(),
          });
        }
      });

      socket.on("close", async () => {
        const lastSocketClosed = hub.removeSocket(lobbyId, playerId, socket);
        if (!lastSocketClosed) return;
        const updated = await store.setLobbyMemberConnection(lobbyId, playerId, false);
        if (updated) {
          hub.broadcast(lobbyId, {
            type: "player_disconnected",
            lobbyId,
            playerId,
            payload: {
              graceSeconds: env.RECONNECT_GRACE_SECONDS,
              lobby: toPublicLobby(updated),
            },
            ts: new Date().toISOString(),
          });
        }
      });
    }
  );
}
