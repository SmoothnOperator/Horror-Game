import type { Server } from 'socket.io';
import {
  GAME_CONSTANTS,
  type ClientToServerEvents,
  type Difficulty,
  type PlayerSavedRun,
  type ServerToClientEvents,
  type SocketData,
} from '@tether/shared';
import { GameRoom } from './GameRoom.js';

type TypedIO = Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>;

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export class RoomManager {
  private rooms = new Map<string, GameRoom>();
  private io: TypedIO;

  constructor(io: TypedIO) {
    this.io = io;
  }

  private generateCode(): string {
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    throw new Error('Failed to generate unique room code.');
  }

  public createRoom(hostId: string, username: string, difficulty: Difficulty = 'normal'): GameRoom {
    const code = this.generateCode();
    const room = new GameRoom(code, hostId, difficulty, this.io);
    room.addPlayer(hostId, username);
    this.rooms.set(code, room);
    return room;
  }

  public resumeRoom(hostId: string, username: string, savedRun: PlayerSavedRun): GameRoom {
    const code = this.generateCode();
    const room = new GameRoom(code, hostId, savedRun.difficulty, this.io);
    room.restoreFromSavedRun(savedRun, hostId, username);
    this.rooms.set(code, room);
    return room;
  }

  public forceSaveUser(userId: string): boolean {
    for (const room of this.rooms.values()) {
      if (room.status === 'playing' && room.players.has(userId)) {
        return room.persistPlayerCheckpoint(userId);
      }
    }
    return false;
  }

  public getRoom(roomCode: string): GameRoom | undefined {
    return this.rooms.get(roomCode.toUpperCase());
  }

  public joinRoom(
    roomCode: string,
    userId: string,
    username: string,
  ): { ok: boolean; error?: string; room?: GameRoom } {
    const room = this.getRoom(roomCode);
    if (!room) return { ok: false, error: 'Room code not found.' };

    const alreadyIn = room.players.has(userId);
    if (!alreadyIn && room.players.size >= GAME_CONSTANTS.MAX_PLAYERS) {
      return { ok: false, error: `Room is full (${GAME_CONSTANTS.MAX_PLAYERS}/${GAME_CONSTANTS.MAX_PLAYERS} players).` };
    }
    if (!alreadyIn && room.status === 'playing') {
      return { ok: false, error: 'Match already in progress.' };
    }

    room.addPlayer(userId, username);
    return { ok: true, room };
  }

  public deleteRoom(roomCode: string): void {
    const room = this.rooms.get(roomCode);
    if (room) {
      room.stopLoop();
      this.rooms.delete(roomCode);
    }
  }

  public listOpenRooms(): Array<{
    roomCode: string;
    difficulty: Difficulty;
    playerCount: number;
    maxPlayers: number;
    status: string;
  }> {
    const list = [];
    for (const r of this.rooms.values()) {
      if (r.status === 'lobby' && r.players.size < GAME_CONSTANTS.MAX_PLAYERS) {
        list.push({
          roomCode: r.roomCode,
          difficulty: r.difficulty,
          playerCount: r.players.size,
          maxPlayers: GAME_CONSTANTS.MAX_PLAYERS,
          status: r.status,
        });
      }
    }
    return list;
  }

  public getStats(): { activeRooms: number; connectedPlayers: number } {
    let connectedPlayers = 0;
    for (const r of this.rooms.values()) {
      for (const p of r.players.values()) {
        if (p.connected) connectedPlayers++;
      }
    }
    return { activeRooms: this.rooms.size, connectedPlayers };
  }

  public shutdown(): void {
    for (const room of this.rooms.values()) {
      room.stopLoop();
    }
    this.rooms.clear();
  }
}
