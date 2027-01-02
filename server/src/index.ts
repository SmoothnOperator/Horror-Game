import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import cors from 'cors';
import express from 'express';
import { Server } from 'socket.io';
import { z } from 'zod';
import {
  CHARACTER_IDS,
  GAME_CONSTANTS,
  type ClientToServerEvents,
  type ServerToClientEvents,
  type SocketData,
} from '@tether/shared';
import { createAuthRouter } from './api/auth.js';
import { createLoreRouter } from './api/lore.js';
import { createSavesRouter } from './api/saves.js';
import { createStatsRouter } from './api/stats.js';
import { closeDb, getDb } from './db/index.js';
import { getPlayerSaveState, getUserByToken } from './db/repositories.js';
import { RoomManager } from './game/RoomManager.js';

const PORT = Number(process.env.PORT || 3001);
const HOST = process.env.HOST || '0.0.0.0';
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

// Initialize DB immediately on startup
getDb();

const app = express();
const ALLOWED_ORIGINS = [
  CLIENT_ORIGIN,
  'https://smoothnoperator.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];
app.use(cors({ origin: ALLOWED_ORIGINS, credentials: true }));
app.use(express.json({ limit: '64kb' }));

// Lightweight security headers + request correlation ID
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Request-Id', crypto.randomUUID());
  next();
});

app.get('/api/config', (_req, res) => {
  res.json({
    version: '0.1.0',
    constants: GAME_CONSTANTS,
    googleClientId: process.env.GOOGLE_CLIENT_ID?.trim() || null,
  });
});

app.use('/api/auth', createAuthRouter());
app.use('/api/stats', createStatsRouter());
app.use('/api/lore', createLoreRouter());

const server = http.createServer(app);
const io = new Server<ClientToServerEvents, ServerToClientEvents, Record<string, never>, SocketData>(
  server,
  {
    cors: {
      origin: ALLOWED_ORIGINS,
      credentials: true,
    },
  },
);

const roomManager = new RoomManager(io);

app.use(
  '/api/saves',
  createSavesRouter({
    onForceSaveUser: (userId) => roomManager.forceSaveUser(userId),
  }),
);

const roomCreateSchema = z.object({
  difficulty: z.enum(['story', 'normal', 'hard', 'nightmare', 'insanity', 'endless']).optional(),
});

const roomJoinSchema = z.object({
  roomCode: z.string().trim().min(4).max(8),
});

const roomRoleSchema = z.object({
  role: z.enum(['investigator', 'watcher']),
});

const roomCharacterSchema = z.object({
  characterId: z.enum(CHARACTER_IDS),
});

const roomReadySchema = z.object({
  ready: z.boolean(),
});

const inputSchema = z.object({
  seq: z.number().int().nonnegative(),
  forward: z.number().finite().min(-1).max(1),
  right: z.number().finite().min(-1).max(1),
  yaw: z.number().finite().min(-1000).max(1000),
  pitch: z.number().finite().min(-2).max(2),
  sprint: z.boolean(),
  crouch: z.boolean(),
  jump: z.boolean().optional(),
  lanternOn: z.boolean(),
  aiming: z.boolean().optional(),
});

const shootSchema = z.object({
  yaw: z.number().finite().min(-1000).max(1000),
  pitch: z.number().finite().min(-2).max(2),
});

const watcherAbilitySchema = z.object({
  ability: z.enum(['shadow_step', 'snuff', 'seal_door']),
});

const pingSchema = z.object({
  type: z.enum(['relic', 'watch_body', 'danger', 'come_here']),
  x: z.number().finite().min(-50).max(50),
  y: z.number().finite().min(-10).max(20),
  z: z.number().finite().min(-50).max(50),
});

const chatSchema = z.object({
  text: z.string().trim().min(1).max(GAME_CONSTANTS.MAX_CHAT_LENGTH),
});

app.get('/api/rooms', (_req, res) => {
  res.json({ rooms: roomManager.listOpenRooms() });
});

app.get('/healthz', (_req, res) => {
  res.json({ ok: true, service: 'the-tether-server', ...roomManager.getStats() });
});

app.get('/readyz', (_req, res) => {
  try {
    getDb().prepare('SELECT 1').get();
    res.json({ ok: true, db: 'connected', ...roomManager.getStats() });
  } catch (err) {
    res.status(500).json({ ok: false, error: 'Database unavailable' });
  }
});

// Socket.IO auth handshake middleware
io.use((socket, next) => {
  const token = typeof socket.handshake.auth?.token === 'string'
    ? socket.handshake.auth.token
    : undefined;
  const user = getUserByToken(token);
  if (!user) {
    next(new Error('Unauthorized: sign in via /api/auth/guest first.'));
    return;
  }
  socket.data.userId = user.id;
  socket.data.username = user.username;
  socket.data.isGuest = user.isGuest;
  socket.data.roomCode = null;
  next();
});

io.on('connection', (socket) => {
  const { userId, username, isGuest } = socket.data;

  socket.on('room:create', (payload, ack) => {
    try {
      const parsed = roomCreateSchema.safeParse(payload ?? {});
      const difficulty = parsed.success && parsed.data.difficulty ? parsed.data.difficulty : 'normal';
      const room = roomManager.createRoom(userId, username, difficulty);
      socket.data.roomCode = room.roomCode;
      socket.join(room.roomCode);
      ack({ ok: true, data: { roomCode: room.roomCode } });
      io.to(room.roomCode).emit('room:state', room.getSnapshot());
    } catch (err) {
      ack({ ok: false, error: err instanceof Error ? err.message : 'Failed to create room.' });
    }
  });

  socket.on('room:join', (payload, ack) => {
    const parsed = roomJoinSchema.safeParse(payload ?? {});
    const code = parsed.success ? parsed.data.roomCode.toUpperCase() : '';
    if (!code) {
      ack({ ok: false, error: 'Enter a valid room code.' });
      return;
    }
    const result = roomManager.joinRoom(code, userId, username);
    if (!result.ok || !result.room) {
      ack({ ok: false, error: result.error || 'Could not join room.' });
      return;
    }
    socket.data.roomCode = result.room.roomCode;
    socket.join(result.room.roomCode);
    ack({ ok: true, data: { roomCode: result.room.roomCode } });
    io.to(result.room.roomCode).emit('room:state', result.room.getSnapshot());
  });

  socket.on('room:leave', () => {
    const code = socket.data.roomCode;
    if (!code) return;
    const room = roomManager.getRoom(code);
    if (room) {
      room.removePlayer(userId, () => roomManager.deleteRoom(code));
    }
    socket.leave(code);
    socket.data.roomCode = null;
  });

  socket.on('room:ready', (payload) => {
    const parsed = roomReadySchema.safeParse(payload);
    if (!parsed.success) return;
    const room = socket.data.roomCode ? roomManager.getRoom(socket.data.roomCode) : undefined;
    room?.setReady(userId, parsed.data.ready);
  });

  socket.on('room:set_role', (payload) => {
    const parsed = roomRoleSchema.safeParse(payload);
    if (!parsed.success) return;
    const room = socket.data.roomCode ? roomManager.getRoom(socket.data.roomCode) : undefined;
    if (!room) return;
    const res = room.setRole(userId, parsed.data.role);
    if (!res.ok && res.error) socket.emit('error:notice', { message: res.error });
  });

  socket.on('room:set_character', (payload) => {
    const parsed = roomCharacterSchema.safeParse(payload);
    if (!parsed.success) return;
    const room = socket.data.roomCode ? roomManager.getRoom(socket.data.roomCode) : undefined;
    if (!room) return;
    const res = room.setCharacter(userId, parsed.data.characterId);
    if (!res.ok && res.error) socket.emit('error:notice', { message: res.error });
  });

  socket.on('room:kick', (payload) => {
    const code = socket.data.roomCode;
    if (!code || !payload?.targetUserId) return;
    const room = roomManager.getRoom(code);
    if (!room) return;
    const res = room.kickPlayer(userId, payload.targetUserId, () => roomManager.deleteRoom(code));
    if (!res.ok && res.error) socket.emit('error:notice', { message: res.error });
  });

  socket.on('room:set_mutators', (payload) => {
    const room = socket.data.roomCode ? roomManager.getRoom(socket.data.roomCode) : undefined;
    if (!room || !payload?.mutators) return;
    const res = room.setMutators(userId, payload.mutators);
    if (!res.ok && res.error) socket.emit('error:notice', { message: res.error });
  });

  socket.on('room:rematch', () => {
    const room = socket.data.roomCode ? roomManager.getRoom(socket.data.roomCode) : undefined;
    if (!room || room.status !== 'ended') return;
    room.returnToLobby();
  });

  socket.on('room:start', (ack) => {
    const room = socket.data.roomCode ? roomManager.getRoom(socket.data.roomCode) : undefined;
    if (!room) {
      ack({ ok: false, error: 'Not in a room.' });
      return;
    }
    if (room.hostId !== userId) {
      ack({ ok: false, error: 'Only the host can start the match.' });
      return;
    }
    ack(room.startMatch());
  });

  socket.on('room:resume', (ack) => {
    if (isGuest) {
      ack({ ok: false, error: 'Guest progress is not saved. Sign in with Gmail to continue a run.' });
      return;
    }
    try {
      const saveState = getPlayerSaveState(userId);
      if (!saveState.savedRun) {
        ack({ ok: false, error: 'No saved run found to resume.' });
        return;
      }
      if (socket.data.roomCode) {
        const prev = roomManager.getRoom(socket.data.roomCode);
        prev?.removePlayer(userId, () => roomManager.deleteRoom(socket.data.roomCode!));
        socket.leave(socket.data.roomCode);
      }
      const room = roomManager.resumeRoom(userId, username, saveState.savedRun);
      socket.data.roomCode = room.roomCode;
      socket.join(room.roomCode);
      ack({ ok: true, data: { roomCode: room.roomCode } });
      io.to(room.roomCode).emit('room:state', room.getSnapshot());
    } catch (err) {
      ack({ ok: false, error: err instanceof Error ? err.message : 'Failed to resume saved run.' });
    }
  });

  socket.on('save:now', (ack) => {
    if (isGuest) {
      ack?.({ ok: false, error: 'Guest progress is not saved.' });
      return;
    }
    const ok = roomManager.forceSaveUser(userId);
    ack?.({ ok, data: { savedAt: Date.now() } });
  });

  socket.on('player:input', (input) => {
    const parsed = inputSchema.safeParse(input);
    if (!parsed.success) return;
    const room = socket.data.roomCode ? roomManager.getRoom(socket.data.roomCode) : undefined;
    room?.queueInput(userId, parsed.data);
  });

  socket.on('action:interact', () => {
    const room = socket.data.roomCode ? roomManager.getRoom(socket.data.roomCode) : undefined;
    room?.handleInteract(userId);
  });

  socket.on('action:project_astral', () => {
    const room = socket.data.roomCode ? roomManager.getRoom(socket.data.roomCode) : undefined;
    if (!room) return;
    const res = room.handleProjectAstral(userId);
    if (!res.ok && res.error) socket.emit('error:notice', { message: res.error });
  });

  socket.on('action:ring_bell', () => {
    const room = socket.data.roomCode ? roomManager.getRoom(socket.data.roomCode) : undefined;
    if (!room) return;
    const res = room.handleRingBell(userId);
    if (!res.ok && res.error) socket.emit('error:notice', { message: res.error });
  });

  socket.on('action:drop_salt', () => {
    const room = socket.data.roomCode ? roomManager.getRoom(socket.data.roomCode) : undefined;
    if (!room) return;
    const res = room.handleDropSalt(userId);
    if (!res.ok && res.error) socket.emit('error:notice', { message: res.error });
  });

  socket.on('action:shoot', (payload) => {
    const parsed = shootSchema.safeParse(payload);
    if (!parsed.success) return;
    const room = socket.data.roomCode ? roomManager.getRoom(socket.data.roomCode) : undefined;
    if (!room) return;
    const res = room.handleShoot(userId, parsed.data.yaw, parsed.data.pitch);
    if (!res.ok && res.error && res.error !== 'Cycling revolver hammer...') {
      socket.emit('error:notice', { message: res.error });
    }
  });

  socket.on('action:reload', () => {
    const room = socket.data.roomCode ? roomManager.getRoom(socket.data.roomCode) : undefined;
    if (!room) return;
    const res = room.handleReload(userId);
    if (!res.ok && res.error) socket.emit('error:notice', { message: res.error });
  });

  socket.on('action:watcher_ability', (payload) => {
    const parsed = watcherAbilitySchema.safeParse(payload);
    if (!parsed.success) return;
    const room = socket.data.roomCode ? roomManager.getRoom(socket.data.roomCode) : undefined;
    if (!room) return;
    const res = room.handleWatcherAbility(userId, parsed.data.ability);
    if (!res.ok && res.error) socket.emit('error:notice', { message: res.error });
  });

  // WebRTC proximity voice signaling relay (room-membership scoped)
  const relayRtc = (
    event: 'rtc:offer' | 'rtc:answer' | 'rtc:ice',
    payload: { targetUserId: string; sdp?: unknown; candidate?: unknown },
  ) => {
    const code = socket.data.roomCode;
    if (!code || !payload?.targetUserId) return;
    const room = roomManager.getRoom(code);
    if (!room || !room.players.has(payload.targetUserId)) return;
    for (const s of io.sockets.sockets.values()) {
      if (s.data.userId === payload.targetUserId && s.data.roomCode === code) {
        if (event === 'rtc:ice') {
          s.emit('rtc:ice', { fromUserId: userId, candidate: payload.candidate });
        } else {
          s.emit(event, { fromUserId: userId, sdp: payload.sdp });
        }
        break;
      }
    }
  };
  socket.on('rtc:offer', (p) => relayRtc('rtc:offer', p));
  socket.on('rtc:answer', (p) => relayRtc('rtc:answer', p));
  socket.on('rtc:ice', (p) => relayRtc('rtc:ice', p));

  let lastChatAt = 0;
  let lastPingAt = 0;

  socket.on('action:ping', (payload) => {
    const now = Date.now();
    if (now - lastPingAt < 1000) return;
    const parsed = pingSchema.safeParse(payload);
    if (!parsed.success) return;
    const room = socket.data.roomCode ? roomManager.getRoom(socket.data.roomCode) : undefined;
    if (!room) return;
    lastPingAt = now;
    room.addPing(userId, parsed.data.type, parsed.data.x, parsed.data.y, parsed.data.z);
  });

  socket.on('chat:send', (payload) => {
    const now = Date.now();
    if (now - lastChatAt < 450) return;
    const parsed = chatSchema.safeParse(payload);
    if (!parsed.success) return;
    const room = socket.data.roomCode ? roomManager.getRoom(socket.data.roomCode) : undefined;
    if (!room) return;
    lastChatAt = now;
    const player = room.players.get(userId);
    const msg = parsed.data.text;
    if (msg === '/help') {
      socket.emit('error:notice', { message: 'Commands: /help, /stuck (reset to Foyer)' });
      return;
    }
    if (msg === '/stuck' && player && player.alive && !player.hidingSpotId) {
      player.x = 0;
      player.z = 11;
      socket.emit('error:notice', { message: 'Returned to the Foyer spawn.' });
      return;
    }
    io.to(room.roomCode).emit('chat:message', {
      id: crypto.randomUUID(),
      playerId: userId,
      username,
      text: msg,
      realm: player?.realm ?? 'house',
      timestamp: now,
    });
  });

  socket.on('net:ping', (clientTimeMs, ack) => {
    ack(Date.now());
  });

  socket.on('disconnect', () => {
    const code = socket.data.roomCode;
    if (!code) return;
    const room = roomManager.getRoom(code);
    if (room) {
      room.handleDisconnect(userId, () => roomManager.deleteRoom(code));
    }
  });
});

function gracefulShutdown() {
  console.log('\n[server] Shutting down gracefully...');
  roomManager.shutdown();
  closeDb();
  server.close(() => process.exit(0));
}

process.on('SIGINT', gracefulShutdown);
process.on('SIGTERM', gracefulShutdown);

server.listen(PORT, HOST, () => {
  console.log(`[server] THE CURSED HOTEL multiplayer server listening on http://localhost:${PORT}`);
});
