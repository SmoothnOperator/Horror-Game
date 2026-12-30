import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  console.error('[db:init:pg] Missing DATABASE_URL environment variable.');
  process.exit(1);
}

const schemaPath = path.resolve(process.cwd(), 'src/db/schema.postgres.sql');
const sql = fs.readFileSync(schemaPath, 'utf8');

const pool = new pg.Pool({
  connectionString: databaseUrl,
  ssl: databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1')
    ? undefined
    : { rejectUnauthorized: false },
});

try {
  await pool.query(sql);
  console.log(`[db:init:pg] Applied PostgreSQL schema from ${schemaPath}`);
} finally {
  await pool.end();
}
