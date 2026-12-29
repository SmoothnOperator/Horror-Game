/**
 * Headless multiplayer bot simulator.
 * Usage (with server running on http://localhost:3001):
 *   npm run bots -- <ROOM_CODE> [count=3]
 */
// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore -- hoisted from workspace root (client dependency)
import { io } from 'socket.io-client';

const SERVER_URL = process.env.SERVER_URL || 'http://localhost:3001';
const roomCode = (process.argv[2] || '').trim().toUpperCase();
const botCount = Math.min(3, Math.max(1, Number(process.argv[3] || 3)));

if (!roomCode) {
  console.error('Usage: npm run bots -- <ROOM_CODE> [count=1..3]');
  process.exit(1);
}

async function spawnBot(index: number): Promise<void> {
  const name = `Bot_${index}_${Math.floor(Math.random() * 90 + 10)}`;
  const res = await fetch(`${SERVER_URL}/api/auth/guest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: name }),
  });
  if (!res.ok) throw new Error(`Bot ${name} login failed: ${res.status}`);
  const { token } = (await res.json()) as { token: string };

  const socket = io(SERVER_URL, { auth: { token } });
  let seq = 0;
  let yaw = Math.PI;
  let moving = false;

  socket.on('connect', () => {
    socket.emit('room:join', { roomCode }, (ack: { ok: boolean; error?: string }) => {
      if (!ack.ok) {
        console.error(`[${name}] Failed to join ${roomCode}: ${ack.error}`);
        socket.disconnect();
        return;
      }
      console.log(`[${name}] Joined ${roomCode} and readying up.`);
      socket.emit('room:ready', { ready: true });
    });
  });

  socket.on('room:state', (snapshot: { status: string }) => {
    if (snapshot.status === 'playing' && !moving) {
      moving = true;
      console.log(`[${name}] Match started — wandering inside the house.`);
      const timer = setInterval(() => {
        yaw += (Math.random() - 0.5) * 0.45;
        socket.emit('player:input', {
          seq: ++seq,
          forward: Math.random() > 0.25 ? 1 : 0,
          right: 0,
          yaw,
          pitch: 0,
          sprint: Math.random() > 0.85,
          crouch: false,
          lanternOn: true,
        });
      }, 150);
      socket.on('disconnect', () => clearInterval(timer));
    }
  });
}

(async () => {
  console.log(`[bots] Spawning ${botCount} bot(s) into room ${roomCode} at ${SERVER_URL}...`);
  await Promise.all(Array.from({ length: botCount }, (_, i) => spawnBot(i + 1)));
})();
