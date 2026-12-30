import { Router, type RequestHandler } from 'express';
import { z } from 'zod';
import {
  createGuestUser,
  deleteSession,
  deleteUserAccount,
  getUserByToken,
  loginOrCreateGoogleUser,
  loginWithPassword,
  registerAccount,
} from '../db/repositories.js';

const guestSchema = z.object({
  username: z.string().trim().min(2).max(20),
});

const registerSchema = z.object({
  username: z.string().trim().min(2).max(20),
  email: z.string().trim().email().max(100),
  password: z.string().min(6).max(100),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(100),
  password: z.string().min(1).max(100),
});

const googleSchema = z.object({
  credential: z.string().min(20).max(4096),
});

export interface VerifiedGoogleIdentity {
  sub: string;
  email: string;
  name?: string | null;
  picture?: string | null;
}

export type GoogleTokenVerifier = (
  credential: string,
  expectedClientId?: string,
) => Promise<VerifiedGoogleIdentity | null>;

/**
 * Verifies a Google Identity Services ID token using Google's tokeninfo endpoint.
 * Zero external dependencies; validates signature via Google, audience, expiry, and email_verified.
 */
export async function verifyGoogleIdToken(
  credential: string,
  expectedClientId?: string,
): Promise<VerifiedGoogleIdentity | null> {
  try {
    const url = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, string | undefined>;
    const sub = data.sub;
    const email = data.email;
    const emailVerified = data.email_verified === 'true';
    const aud = data.aud;
    const exp = Number(data.exp || 0);

    if (!sub || !email || !emailVerified) return null;
    if (exp <= Math.floor(Date.now() / 1000)) return null;
    if (expectedClientId && aud !== expectedClientId) return null;

    return {
      sub,
      email,
      name: data.name ?? data.given_name ?? null,
      picture: data.picture ?? null,
    };
  } catch {
    return null;
  }
}

function extractBearer(authHeader?: string): string | undefined {
  return authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
}

function createAuthRateLimiter(maxPerMinute = 30): RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req, res, next) => {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const entry = hits.get(ip);
    if (!entry || entry.resetAt <= now) {
      hits.set(ip, { count: 1, resetAt: now + 60_000 });
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > maxPerMinute) {
      res.status(429).json({ error: 'Too many authentication attempts. Try again in a minute.' });
      return;
    }
    next();
  };
}

export function createAuthRouter(options?: {
  googleVerifier?: GoogleTokenVerifier;
}): Router {
  const router = Router();
  const verifyGoogle = options?.googleVerifier ?? verifyGoogleIdToken;
  const authLimiter = createAuthRateLimiter(30);

  router.post('/guest', authLimiter, (req, res) => {
    const parsed = guestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Username must be between 2 and 20 characters.' });
      return;
    }

    const { user, token } = createGuestUser(parsed.data.username);
    res.status(201).json({ user, token });
  });

  router.post('/google', authLimiter, async (req, res) => {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || undefined;
    if (!clientId && !options?.googleVerifier) {
      res.status(503).json({
        error: 'Google Sign-In is not configured on the server yet (missing GOOGLE_CLIENT_ID).',
      });
      return;
    }

    const parsed = googleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Missing or invalid Google sign-in credential.' });
      return;
    }

    const identity = await verifyGoogle(parsed.data.credential, clientId);
    if (!identity) {
      res.status(401).json({ error: 'Google token verification failed or email is unverified.' });
      return;
    }

    const { user, token } = loginOrCreateGoogleUser({
      googleSub: identity.sub,
      email: identity.email,
      name: identity.name,
      avatarUrl: identity.picture,
    });
    res.json({ user, token });
  });

  router.post('/register', authLimiter, (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid username (2-20), email, and password (6+) required.' });
      return;
    }

    const result = registerAccount(parsed.data);
    if (!result.ok) {
      res.status(409).json({ error: result.error });
      return;
    }
    res.status(201).json({ user: result.user, token: result.token });
  });

  router.post('/login', authLimiter, (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and password required.' });
      return;
    }

    const result = loginWithPassword(parsed.data);
    if (!result.ok) {
      res.status(401).json({ error: result.error });
      return;
    }
    res.json({ user: result.user, token: result.token });
  });

  router.post('/logout', (req, res) => {
    const token = extractBearer(req.headers.authorization);
    deleteSession(token);
    res.json({ ok: true });
  });

  router.get('/me', (req, res) => {
    const token = extractBearer(req.headers.authorization);
    const user = getUserByToken(token);
    if (!user) {
      res.status(401).json({ error: 'Invalid or expired session token.' });
      return;
    }
    res.json({ user });
  });

  router.delete('/me', (req, res) => {
    const token = extractBearer(req.headers.authorization);
    const user = getUserByToken(token);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    deleteSession(token);
    deleteUserAccount(user.id);
    res.json({ ok: true, deleted: true });
  });

  return router;
}
