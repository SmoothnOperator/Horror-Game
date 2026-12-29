import crypto from 'node:crypto';
import type { Difficulty, LeaderboardEntry, MatchOutcome } from '@tether/shared';
import { getDb } from './index.js';

export interface UserRecord {
  id: string;
  username: string;
  isGuest: boolean;
  createdAt: number;
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(key, 'hex');
  return derived.length === storedBuf.length && crypto.timingSafeEqual(derived, storedBuf);
}

export function createGuestUser(rawUsername: string): { user: UserRecord; token: string } {
  const db = getDb();
  const now = Date.now();
  const id = crypto.randomUUID();

  let base = rawUsername.trim().replace(/[^a-zA-Z0-9_\- ]/g, '').slice(0, 18) || 'Investigator';
  let username = base;

  const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (existing) {
    username = `${base.slice(0, 13)}_${crypto.randomBytes(2).toString('hex')}`;
  }

  db.prepare(
    'INSERT INTO users (id, username, is_guest, created_at) VALUES (?, ?, 1, ?)',
  ).run(id, username, now);

  db.prepare(
    `INSERT OR IGNORE INTO player_stats (user_id, matches_played, matches_won, total_relics, total_rescues)
     VALUES (?, 0, 0, 0, 0)`,
  ).run(id);

  const token = createSession(id);
  return {
    user: { id, username, isGuest: true, createdAt: now },
    token,
  };
}

export function registerAccount(params: {
  username: string;
  email: string;
  password: string;
}): { ok: true; user: UserRecord; token: string } | { ok: false; error: string } {
  const db = getDb();
  const now = Date.now();
  const cleanEmail = params.email.trim().toLowerCase();
  const cleanUser = params.username.trim();

  const emailTaken = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
  if (emailTaken) return { ok: false, error: 'Email is already registered.' };

  const userTaken = db.prepare('SELECT id FROM users WHERE username = ?').get(cleanUser);
  if (userTaken) return { ok: false, error: 'Username is already taken.' };

  const id = crypto.randomUUID();
  const pwHash = hashPassword(params.password);

  db.prepare(
    'INSERT INTO users (id, username, email, password_hash, is_guest, created_at) VALUES (?, ?, ?, ?, 0, ?)',
  ).run(id, cleanUser, cleanEmail, pwHash, now);

  db.prepare(
    `INSERT OR IGNORE INTO player_stats (user_id, matches_played, matches_won, total_relics, total_rescues)
     VALUES (?, 0, 0, 0, 0)`,
  ).run(id);

  const token = createSession(id);
  return {
    ok: true,
    user: { id, username: cleanUser, isGuest: false, createdAt: now },
    token,
  };
}

export function loginWithPassword(params: {
  email: string;
  password: string;
}): { ok: true; user: UserRecord; token: string } | { ok: false; error: string } {
  const db = getDb();
  const cleanEmail = params.email.trim().toLowerCase();

  const row = db
    .prepare('SELECT id, username, password_hash, is_guest, created_at FROM users WHERE email = ?')
    .get(cleanEmail);

  if (!row || !row.password_hash) {
    return { ok: false, error: 'Invalid email or password.' };
  }

  if (!verifyPassword(params.password, String(row.password_hash))) {
    return { ok: false, error: 'Invalid email or password.' };
  }

  const userId = String(row.id);
  const token = createSession(userId);
  return {
    ok: true,
    user: {
      id: userId,
      username: String(row.username),
      isGuest: Boolean(row.is_guest),
      createdAt: Number(row.created_at),
    },
    token,
  };
}

export function createSession(userId: string): string {
  const db = getDb();
  const now = Date.now();
  const ttlHours = Number(process.env.SESSION_TTL_HOURS || 168);
  const expiresAt = now + ttlHours * 60 * 60 * 1000;
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);

  db.prepare(
    'INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)',
  ).run(crypto.randomUUID(), userId, tokenHash, expiresAt, now);

  return rawToken;
}

export function getUserByToken(token: string | undefined): UserRecord | null {
  if (!token) return null;
  const db = getDb();
  const now = Date.now();
  const tokenHash = hashToken(token);

  const row = db
    .prepare(
      `SELECT u.id, u.username, u.is_guest, u.created_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .get(tokenHash);

  if (!row) return null;
  if (Number(row.expires_at) < now) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  return {
    id: String(row.id),
    username: String(row.username),
    isGuest: Boolean(row.is_guest),
    createdAt: Number(row.created_at),
  };
}

export function recordMatchStart(params: {
  matchId: string;
  roomCode: string;
  difficulty: Difficulty;
  matchSeed: number;
}): void {
  const db = getDb();
  db.prepare(
    `INSERT OR IGNORE INTO matches (id, room_code, difficulty, match_seed, status, started_at)
     VALUES (?, ?, ?, ?, 'active', ?)`,
  ).run(params.matchId, params.roomCode, params.difficulty, params.matchSeed, Date.now());
}

export interface MatchPlayerResult {
  userId: string;
  survived: boolean;
  relicsCollected: number;
  rescues: number;
  sanityFinal: number;
}

/**
 * Idempotent match-end persistence: only updates player_stats if match transitions from 'active'.
 */
export function recordMatchEnd(params: {
  matchId: string;
  outcome: MatchOutcome;
  relicsDeposited: number;
  elapsedSec: number;
  players: MatchPlayerResult[];
}): boolean {
  const db = getDb();
  const now = Date.now();

  db.exec('BEGIN IMMEDIATE TRANSACTION');
  try {
    const updateRes = db
      .prepare(
        `UPDATE matches
         SET status = ?, outcome = ?, relics_deposited = ?, ended_at = ?
         WHERE id = ? AND status = 'active'`,
      )
      .run(params.outcome, params.outcome, params.relicsDeposited, now, params.matchId);

    if (Number(updateRes.changes) === 0) {
      db.exec('ROLLBACK');
      return false;
    }

    const insertPlayer = db.prepare(
      `INSERT OR REPLACE INTO match_players
       (match_id, user_id, role, survived, relics_collected, rescues, sanity_final)
       VALUES (?, ?, 'investigator', ?, ?, ?, ?)`,
    );

    const ensureStats = db.prepare(
      `INSERT OR IGNORE INTO player_stats (user_id, matches_played, matches_won, total_relics, total_rescues)
       VALUES (?, 0, 0, 0, 0)`,
    );

    const won = params.outcome === 'escaped' ? 1 : 0;
    const roundedSec = Math.max(1, Math.round(params.elapsedSec));

    for (const p of params.players) {
      insertPlayer.run(
        params.matchId,
        p.userId,
        p.survived ? 1 : 0,
        p.relicsCollected,
        p.rescues,
        Math.round(p.sanityFinal),
      );
      ensureStats.run(p.userId);

      const xpEarned =
        (won ? 120 : 35) +
        (p.survived ? 40 : 0) +
        p.relicsCollected * 35 +
        p.rescues * 45;

      if (won && p.survived) {
        db.prepare(
          `UPDATE player_stats
           SET matches_played = matches_played + 1,
               matches_won = matches_won + 1,
               total_relics = total_relics + ?,
               total_rescues = total_rescues + ?,
               xp = xp + ?,
               level = 1 + ((xp + ?) / 250),
               fastest_escape_sec = CASE
                 WHEN fastest_escape_sec IS NULL OR ? < fastest_escape_sec THEN ?
                 ELSE fastest_escape_sec
               END
           WHERE user_id = ?`,
        ).run(p.relicsCollected, p.rescues, xpEarned, xpEarned, roundedSec, roundedSec, p.userId);
      } else {
        db.prepare(
          `UPDATE player_stats
           SET matches_played = matches_played + 1,
               matches_won = matches_won + ?,
               total_relics = total_relics + ?,
               total_rescues = total_rescues + ?,
               xp = xp + ?,
               level = 1 + ((xp + ?) / 250)
           WHERE user_id = ?`,
        ).run(won, p.relicsCollected, p.rescues, xpEarned, xpEarned, p.userId);
      }

      // Auto-unlock match achievements
      const unlockAch = db.prepare(
        'INSERT OR IGNORE INTO user_achievements (user_id, achievement_id, unlocked_at) VALUES (?, ?, ?)',
      );
      if (won && p.survived) unlockAch.run(p.userId, 'first_escape', now);
      if (won && roundedSec <= 90) unlockAch.run(p.userId, 'speedrunner', now);
      if (p.rescues >= 1) unlockAch.run(p.userId, 'keeper_of_the_bell', now);
      if (p.relicsCollected >= 2) unlockAch.run(p.userId, 'relic_hunter', now);
      if (won && p.sanityFinal >= 60) unlockAch.run(p.userId, 'iron_nerves', now);
    }

    db.exec('COMMIT');
    return true;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getLeaderboard(limit = 15): LeaderboardEntry[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT u.id as user_id, u.username,
              s.matches_played, s.matches_won, s.total_relics, s.total_rescues, s.fastest_escape_sec
       FROM player_stats s
       JOIN users u ON u.id = s.user_id
       ORDER BY s.matches_won DESC, s.fastest_escape_sec ASC, s.total_rescues DESC
       LIMIT ?`,
    )
    .all(Math.max(1, Math.min(50, limit)));

  return rows.map((r) => ({
    userId: String(r.user_id),
    username: String(r.username),
    matchesPlayed: Number(r.matches_played),
    matchesWon: Number(r.matches_won),
    totalRelics: Number(r.total_relics),
    totalRescues: Number(r.total_rescues),
    fastestEscapeSec: r.fastest_escape_sec === null ? null : Number(r.fastest_escape_sec),
  }));
}

export function getPlayerStats(userId: string): LeaderboardEntry | null {
  const db = getDb();
  const r = db
    .prepare(
      `SELECT u.id as user_id, u.username,
              s.matches_played, s.matches_won, s.total_relics, s.total_rescues, s.fastest_escape_sec
       FROM player_stats s
       JOIN users u ON u.id = s.user_id
       WHERE u.id = ?`,
    )
    .get(userId);

  if (!r) return null;
  return {
    userId: String(r.user_id),
    username: String(r.username),
    matchesPlayed: Number(r.matches_played),
    matchesWon: Number(r.matches_won),
    totalRelics: Number(r.total_relics),
    totalRescues: Number(r.total_rescues),
    fastestEscapeSec: r.fastest_escape_sec === null ? null : Number(r.fastest_escape_sec),
  };
}

export function getUnlockedLore(userId: string): string[] {
  const db = getDb();
  const rows = db.prepare('SELECT note_id FROM lore_unlocks WHERE user_id = ?').all(userId);
  return rows.map((r) => String(r.note_id));
}

export function unlockLoreNote(userId: string, noteId: string): void {
  const db = getDb();
  db.prepare(
    'INSERT OR IGNORE INTO lore_unlocks (user_id, note_id, unlocked_at) VALUES (?, ?, ?)',
  ).run(userId, noteId, Date.now());
}

export function recordMatchEvent(params: {
  matchId: string;
  elapsedSec: number;
  eventType: string;
  message: string;
  x?: number;
  z?: number;
}): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO match_events (id, match_id, elapsed_sec, event_type, message, x, z, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    crypto.randomUUID(),
    params.matchId,
    Math.round(params.elapsedSec * 10) / 10,
    params.eventType,
    params.message,
    params.x ?? null,
    params.z ?? null,
    Date.now(),
  );
}

export function getMatchEvents(matchId: string): Array<{
  elapsedSec: number;
  eventType: string;
  message: string;
  x: number | null;
  z: number | null;
}> {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT elapsed_sec, event_type, message, x, z
       FROM match_events
       WHERE match_id = ?
       ORDER BY elapsed_sec ASC
       LIMIT 200`,
    )
    .all(matchId);

  return rows.map((r) => ({
    elapsedSec: Number(r.elapsed_sec),
    eventType: String(r.event_type),
    message: String(r.message),
    x: r.x === null ? null : Number(r.x),
    z: r.z === null ? null : Number(r.z),
  }));
}

export function getUserAchievements(userId: string): Array<{
  achievementId: string;
  unlockedAt: number;
}> {
  const db = getDb();
  const rows = db
    .prepare(
      'SELECT achievement_id, unlocked_at FROM user_achievements WHERE user_id = ? ORDER BY unlocked_at DESC',
    )
    .all(userId);
  return rows.map((r) => ({
    achievementId: String(r.achievement_id),
    unlockedAt: Number(r.unlocked_at),
  }));
}
