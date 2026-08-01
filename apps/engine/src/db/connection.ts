import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';

import * as schema from './schema.js';

export type EngineDb = BetterSQLite3Database<typeof schema>;

export interface DatabaseHandle {
  db: EngineDb;
  sqlite: Database.Database;
  close(): void;
}

/** Open (creating if absent) an instance database and apply pending migrations. */
export function openDatabase(dbPath: string): DatabaseHandle {
  const sqlite = new Database(dbPath);
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: migrationsFolder() });
  return { db, sqlite, close: () => sqlite.close() };
}

/**
 * The committed migrations directory lives at the engine package root; resolve
 * it relative to this module so it works from both src (vitest) and dist.
 */
function migrationsFolder(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  for (let depth = 0; depth < 10; depth += 1) {
    const packageJson = join(dir, 'package.json');
    if (existsSync(packageJson)) {
      const name = (JSON.parse(readFileSync(packageJson, 'utf8')) as { name?: string }).name;
      if (name === '@velum/engine') {
        return join(dir, 'migrations');
      }
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error('could not locate @velum/engine package root for migrations');
}
