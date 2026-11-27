import 'dotenv/config';
import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const databaseUrl = process.env.DATABASE_URL ?? 'file:./prisma/dev.db';
if (!databaseUrl.startsWith('file:') || databaseUrl === 'file::memory:') {
  throw new Error('DATABASE_URL must point to a local SQLite file.');
}

const databasePath = fileURLToPath(new URL(databaseUrl, `file://${process.cwd()}/`));
mkdirSync(dirname(databasePath), { recursive: true });
new Database(databasePath).close();
