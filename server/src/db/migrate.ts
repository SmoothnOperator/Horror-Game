import 'dotenv/config';
import { closeDb, getDb, getDbPath } from './index.js';

getDb();
console.log(`[db:init] SQLite database initialized at ${getDbPath()}`);
closeDb();
