import { Router } from 'express';
import { z } from 'zod';
import { getUnlockedLore, getUserByToken, unlockLoreNote } from '../db/repositories.js';

export const LORE_CATALOG = [
  {
    id: 'note_foyer_01',
    room: 'Foyer & Grand Hall',
    title: 'Warning on the Front Door',
    body: 'Do not leave a body unguarded while the circle burns. It hears the bell, and it hates the bell.',
  },
  {
    id: 'note_parlor_02',
    room: 'Parlor',
    title: 'Mrs. Vance’s Last Entry',
    body: 'At 3:14 AM the shadows stepped away from the lamps. They were not ours anymore.',
  },
  {
    id: 'note_study_03',
    room: 'Occult Study',
    title: 'On The Tether',
    body: 'A soul crossed into The Veil trails a silver thread. Follow the thread home before it frays.',
  },
  {
    id: 'note_cellar_04',
    room: 'Cellar Vault',
    title: 'Three Anchors',
    body: 'Three relics keep the house open between realms. Anchor all three inside the Seance Circle to seal it.',
  },
] as const;

const unlockSchema = z.object({
  noteId: z.string().min(1).max(64),
});

export function createLoreRouter(): Router {
  const router = Router();

  router.get('/', (req, res) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
    const user = getUserByToken(token);
    const unlockedIds = user ? new Set(getUnlockedLore(user.id)) : new Set<string>();

    res.json({
      notes: LORE_CATALOG.map((note) => ({
        id: note.id,
        room: note.room,
        title: note.title,
        unlocked: unlockedIds.has(note.id),
        body: unlockedIds.has(note.id) ? note.body : 'Locked — discover inside the house.',
      })),
    });
  });

  router.post('/unlock', (req, res) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
    const user = getUserByToken(token);
    if (!user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const parsed = unlockSchema.safeParse(req.body);
    if (!parsed.success || !LORE_CATALOG.some((n) => n.id === parsed.data.noteId)) {
      res.status(400).json({ error: 'Unknown lore note id.' });
      return;
    }

    if (user.isGuest) {
      // Guests can read the note during the current session, but nothing is persisted to the DB.
      res.json({ ok: true, persisted: false, noteId: parsed.data.noteId });
      return;
    }

    unlockLoreNote(user.id, parsed.data.noteId);
    res.json({ ok: true, persisted: true, noteId: parsed.data.noteId });
  });

  return router;
}
