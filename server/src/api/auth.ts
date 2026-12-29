import { Router } from 'express';
import { z } from 'zod';
import {
  createGuestUser,
  getUserByToken,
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

export function createAuthRouter(): Router {
  const router = Router();

  router.post('/guest', (req, res) => {
    const parsed = guestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Username must be between 2 and 20 characters.' });
      return;
    }

    const { user, token } = createGuestUser(parsed.data.username);
    res.status(201).json({ user, token });
  });

  router.post('/register', (req, res) => {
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

  router.post('/login', (req, res) => {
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

  router.get('/me', (req, res) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
    const user = getUserByToken(token);
    if (!user) {
      res.status(401).json({ error: 'Invalid or expired session token.' });
      return;
    }
    res.json({ user });
  });

  return router;
}
