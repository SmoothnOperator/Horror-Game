import { io, type Socket } from 'socket.io-client';
import type {
  AuthUserSummary,
  ClientToServerEvents,
  Difficulty,
  LeaderboardEntry,
  PlayerSettings,
  SavedStateResponse,
  ServerToClientEvents,
} from '@tether/shared';

export type GameSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export interface AuthSession {
  token: string;
  user: AuthUserSummary;
}

export interface PlayerProfileStats extends LeaderboardEntry {
  xp?: number;
  level?: number;
}

export interface ServerConfigInfo {
  version: string;
  googleClientId: string | null;
}

const SESSION_KEY = 'the_tether_session';
const API_BASE = (import.meta.env.VITE_SERVER_URL || '').replace(/\/+$/, '');

function apiUrl(path: string): string {
  return API_BASE ? `${API_BASE}${path}` : path;
}

export function loadSavedSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AuthSession;
    // Never restore a guest session from localStorage
    if (!parsed?.token || !parsed?.user || parsed.user.isGuest) {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearLocalSession(): void {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

function persistSignedInSession(session: AuthSession): void {
  if (session.user.isGuest) {
    clearLocalSession();
    return;
  }
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export async function fetchServerConfig(): Promise<ServerConfigInfo> {
  try {
    const res = await fetch(apiUrl('/api/config'));
    if (!res.ok) return { version: '0.1.0', googleClientId: null };
    const data = (await res.json()) as { version?: string; googleClientId?: string | null };
    return {
      version: data.version || '0.1.0',
      googleClientId: data.googleClientId || null,
    };
  } catch {
    return { version: '0.1.0', googleClientId: null };
  }
}

export async function fetchCurrentUser(token: string): Promise<AuthUserSummary | null> {
  try {
    const res = await fetch(apiUrl('/api/auth/me'), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { user: AuthUserSummary };
    return data.user;
  } catch {
    return null;
  }
}

export async function loginAsGuest(username: string): Promise<AuthSession> {
  // Always clear any prior stored session so guest mode stores zero local state
  clearLocalSession();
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
  return data;
}

export async function loginWithGoogle(credential: string): Promise<AuthSession> {
  const res = await fetch(apiUrl('/api/auth/google'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential }),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({ error: 'Google sign-in failed.' }));
    throw new Error(data.error || 'Google sign-in failed.');
  }
  const data = (await res.json()) as AuthSession;
  persistSignedInSession(data);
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
  persistSignedInSession(data);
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
  persistSignedInSession(data);
  return data;
}

export async function logoutOnServer(token: string): Promise<void> {
  try {
    await fetch(apiUrl('/api/auth/logout'), {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch {
    // non-fatal
  }
}

export async function deleteAccountOnServer(token: string): Promise<boolean> {
  const res = await fetch(apiUrl('/api/auth/me'), {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.ok;
}

export async function fetchSavedState(token: string): Promise<SavedStateResponse> {
  const res = await fetch(apiUrl('/api/saves/current'), {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return { savedRun: null, settings: {}, updatedAt: null };
  return (await res.json()) as SavedStateResponse;
}

export async function clearSavedRun(token: string): Promise<boolean> {
  const res = await fetch(apiUrl('/api/saves/current'), {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.ok;
}

export async function savePlayerSettings(
  token: string,
  settings: Partial<PlayerSettings>,
): Promise<boolean> {
  const res = await fetch(apiUrl('/api/saves/settings'), {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(settings),
  });
  return res.ok;
}

export function forceSaveKeepalive(token: string): void {
  try {
    void fetch(apiUrl('/api/saves/current/save'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ token }),
      keepalive: true,
    });
  } catch {
    // best-effort save on page close
  }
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
    const res = await fetch(apiUrl('/healthz'), { cache: 'no-store' });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) return null;
    const data = (await res.json()) as ServerHealth;
    return data && data.ok ? data : null;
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

export async function fetchPlayerProfileStats(
  userId: string,
): Promise<PlayerProfileStats | null> {
  const res = await fetch(apiUrl(`/api/stats/player/${encodeURIComponent(userId)}`));
  if (!res.ok) return null;
  const data = (await res.json()) as { stats: PlayerProfileStats };
  return data.stats;
}

export async function fetchMatchEvents(matchId: string): Promise<MatchTimelineEvent[]> {
  const res = await fetch(apiUrl(`/api/stats/match/${encodeURIComponent(matchId)}/events`));
  if (!res.ok) return [];
  const data = (await res.json()) as { events: MatchTimelineEvent[] };
  return data.events;
}

export async function unlockLoreOnServer(
  token: string,
  noteId: string,
): Promise<{ ok: boolean; persisted: boolean }> {
  const res = await fetch(apiUrl('/api/lore/unlock'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ noteId }),
  });
  if (!res.ok) return { ok: false, persisted: false };
  const data = (await res.json().catch(() => ({}))) as { persisted?: boolean };
  return { ok: true, persisted: data.persisted !== false };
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

export async function resumeRoomAsync(socket: GameSocket): Promise<string> {
  return new Promise((resolve, reject) => {
    socket.emit('room:resume', (res) => {
      if (res.ok && res.data?.roomCode) resolve(res.data.roomCode);
      else reject(new Error(res.error || 'Failed to resume saved run'));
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
