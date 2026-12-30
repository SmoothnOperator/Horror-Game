import { io, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  Difficulty,
  LeaderboardEntry,
  ServerToClientEvents,
} from '@tether/shared';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export interface AuthSession {
  token: string;
  user: {
    id: string;
    username: string;
    isGuest: boolean;
  };
}

const SESSION_KEY = 'the_tether_session';
const API_BASE = (import.meta.env.VITE_SERVER_URL || '').replace(/\/+$/, '');

function apiUrl(path: string): string {
  return API_BASE ? `${API_BASE}${path}` : path;
}

export function loadSavedSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as AuthSession) : null;
  } catch {
    return null;
  }
}

export async function loginAsGuest(username: string): Promise<AuthSession> {
  const res = await fetch(apiUrl('/api/auth/guest'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({ error: 'Login failed.' }));
    throw new Error(data.error || 'Login failed.');
  }
  const data = (await res.json()) as AuthSession;
  localStorage.setItem(SESSION_KEY, JSON.stringify(data));
  return data;
}

export async function registerUser(
  username: string,
  email: string,
  password: string,
): Promise<AuthSession> {
  const res = await fetch(apiUrl('/api/auth/register'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, email, password }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({ error: 'Registration failed.' }));
    throw new Error(data.error || 'Registration failed.');
  }
  const data = (await res.json()) as AuthSession;
  localStorage.setItem(SESSION_KEY, JSON.stringify(data));
  return data;
}

export async function loginWithEmail(email: string, password: string): Promise<AuthSession> {
  const res = await fetch(apiUrl('/api/auth/login'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({ error: 'Invalid credentials.' }));
    throw new Error(data.error || 'Invalid credentials.');
  }
  const data = (await res.json()) as AuthSession;
  localStorage.setItem(SESSION_KEY, JSON.stringify(data));
  return data;
}

export interface OpenRoomInfo {
  roomCode: string;
  difficulty: Difficulty;
  playerCount: number;
  maxPlayers: number;
  status: string;
}

export interface LoreNoteItem {
  id: string;
  room: string;
  title: string;
  unlocked: boolean;
  body: string;
}

export interface ServerHealth {
  ok: boolean;
  activeRooms: number;
  connectedPlayers: number;
}

export async function fetchServerHealth(): Promise<ServerHealth | null> {
  try {
    const res = await fetch(apiUrl('/healthz'));
    if (!res.ok) return null;
    return (await res.json()) as ServerHealth;
  } catch {
    return null;
  }
}

export async function fetchOpenRooms(): Promise<OpenRoomInfo[]> {
  const res = await fetch(apiUrl('/api/rooms'));
  if (!res.ok) return [];
  const data = (await res.json()) as { rooms: OpenRoomInfo[] };
  return data.rooms;
}

export async function fetchLoreNotes(token: string): Promise<LoreNoteItem[]> {
  const res = await fetch(apiUrl('/api/lore'), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { notes: LoreNoteItem[] };
  return data.notes;
}

export interface MatchTimelineEvent {
  elapsedSec: number;
  eventType: string;
  message: string;
}

export interface AchievementItem {
  achievementId: string;
  unlockedAt: number;
}

export async function fetchAchievements(userId: string): Promise<AchievementItem[]> {
  const res = await fetch(apiUrl(`/api/stats/achievements/${encodeURIComponent(userId)}`));
  if (!res.ok) return [];
  const data = (await res.json()) as { achievements: AchievementItem[] };
  return data.achievements;
}

export async function fetchMatchEvents(matchId: string): Promise<MatchTimelineEvent[]> {
  const res = await fetch(apiUrl(`/api/stats/match/${encodeURIComponent(matchId)}/events`));
  if (!res.ok) return [];
  const data = (await res.json()) as { events: MatchTimelineEvent[] };
  return data.events;
}

export async function unlockLoreOnServer(token: string, noteId: string): Promise<boolean> {
  const res = await fetch(apiUrl('/api/lore/unlock'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ noteId }),
  });
  return res.ok;
}

export async function fetchLeaderboard(): Promise<LeaderboardEntry[]> {
  const res = await fetch(apiUrl('/api/stats/leaderboard?limit=10'));
  if (!res.ok) return [];
  const data = (await res.json()) as { entries: LeaderboardEntry[] };
  return data.entries;
}

export function connectSocket(token: string): GameSocket {
  return io(API_BASE || undefined, {
    auth: { token },
    autoConnect: true,
    reconnection: true,
  });
}

export async function createRoomAsync(
  socket: GameSocket,
  difficulty: Difficulty,
): Promise<string> {
  return new Promise((resolve, reject) => {
    socket.emit('room:create', { difficulty }, (res) => {
      if (res.ok && res.data?.roomCode) resolve(res.data.roomCode);
      else reject(new Error(res.error || 'Failed to create room'));
    });
  });
}

export async function joinRoomAsync(socket: GameSocket, roomCode: string): Promise<string> {
  return new Promise((resolve, reject) => {
    socket.emit('room:join', { roomCode }, (res) => {
      if (res.ok && res.data?.roomCode) resolve(res.data.roomCode);
      else reject(new Error(res.error || 'Failed to join room'));
    });
  });
}
