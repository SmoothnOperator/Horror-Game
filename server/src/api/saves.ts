import { Router } from 'express';
import { z } from 'zod';
import {
  clearPlayerRun,
  getPlayerSaveState,
  getUserByToken,
  updatePlayerSettings,
} from '../db/repositories.js';

const settingsSchema = z.object({
  sensitivity: z.number().finite().min(0.5).max(10).optional(),
  volume: z.number().finite().min(0).max(1).optional(),
  brightness: z.number().finite().min(0.4).max(2.5).optional(),
  muted: z.boolean().optional(),
  quality: z.enum(['auto', 'ultra', 'smooth', 'balanced', 'high']).optional(),
  fpsCap: z.union([z.literal('auto'), z.literal(24), z.literal(30), z.literal(45), z.literal(60)]).optional(),
  cameraMode: z.enum(['first', 'third']).optional(),
});

function extractToken(authHeader?: string): string | undefined {
  return authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
}

export function createSavesRouter(options?: {
  onForceSaveUser?: (userId: string) => boolean;
}): Router {
  const router = Router();

  router.get('/current', (req, res) => {
    const user = getUserByToken(extractToken(req.headers.authorization));
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (user.isGuest) {
      res.status(403).json({ error: 'Guest progress is not saved. Sign in with Gmail to auto-save.' });
      return;
    }
    res.json(getPlayerSaveState(user.id));
  });

  router.put('/settings', (req, res) => {
    const user = getUserByToken(extractToken(req.headers.authorization));
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (user.isGuest) {
      res.status(403).json({ error: 'Guest settings are temporary and not stored.' });
      return;
    }
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid settings payload.' });
      return;
    }
    const merged = updatePlayerSettings(user.id, parsed.data);
    res.json({ ok: true, settings: merged });
  });

  router.delete('/current', (req, res) => {
    const user = getUserByToken(extractToken(req.headers.authorization));
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (user.isGuest) {
      res.status(403).json({ error: 'Guest progress is not saved.' });
      return;
    }
    clearPlayerRun(user.id);
    res.json({ ok: true });
  });

  router.post('/current/save', (req, res) => {
    const token =
      extractToken(req.headers.authorization) ||
      (typeof req.body?.token === 'string' ? req.body.token : undefined);
    const user = getUserByToken(token);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (user.isGuest) {
      res.status(403).json({ error: 'Guest progress is not saved.' });
      return;
    }
    const saved = options?.onForceSaveUser ? options.onForceSaveUser(user.id) : false;
    res.json({ ok: true, saved, savedAt: Date.now() });
  });

  return router;
}
