import 'dotenv/config';
import { closeDb, getDb } from './index.js';
import { createGuestUser, recordMatchEnd, recordMatchStart, unlockLoreNote } from './repositories.js';
import crypto from 'node:crypto';

getDb();

const demoNames = ['Elise_R', 'Josh_L', 'Renai_L', 'Specs_T', 'Tucker_P'];
const users = demoNames.map((n) => createGuestUser(n));

const matchId = crypto.randomUUID();
recordMatchStart({
  matchId,
  roomCode: 'SEED01',
  difficulty: 'normal',
  matchSeed: 31415,
});

recordMatchEnd({
  matchId,
  outcome: 'escaped',
  relicsDeposited: 3,
  elapsedSec: 184,
  players: users.map((u, idx) => ({
    userId: u.user.id,
    survived: idx < 4,
    relicsCollected: idx === 0 ? 2 : idx === 1 ? 1 : 0,
    rescues: idx === 2 ? 2 : 0,
    sanityFinal: 72 - idx * 8,
  })),
});

unlockLoreNote(users[0].user.id, 'note_foyer_01');
unlockLoreNote(users[0].user.id, 'note_study_03');

console.log(`[db:seed] Seeded ${users.length} investigators and 1 completed match.`);
closeDb();
