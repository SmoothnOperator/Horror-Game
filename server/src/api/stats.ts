import { Router } from 'express';
import {
  getLeaderboard,
  getMatchEvents,
  getPlayerStats,
  getUserAchievements,
} from '../db/repositories.js';

export function createStatsRouter(): Router {
  const router = Router();

  router.get('/leaderboard', (req, res) => {
    const limitRaw = Number(req.query.limit ?? 15);
    const limit = Number.isFinite(limitRaw) ? Math.min(50, Math.max(1, limitRaw)) : 15;
    res.json({ entries: getLeaderboard(limit) });
  });

  router.get('/player/:userId', (req, res) => {
    const stats = getPlayerStats(req.params.userId);
    if (!stats) {
      res.status(404).json({ error: 'Player stats not found.' });
      return;
    }
    res.json({ stats, achievements: getUserAchievements(req.params.userId) });
  });

  router.get('/achievements/:userId', (req, res) => {
    res.json({ achievements: getUserAchievements(req.params.userId) });
  });

  router.get('/match/:matchId/events', (req, res) => {
    res.json({ events: getMatchEvents(req.params.matchId) });
  });

  return router;
}
