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

/**
 * In a packaged build the engine is a single executable, so better-sqlite3
 * cannot find its native binding by walking its own package directory. The
 * packager ships the one prebuild it needs and points here.
 */
function nativeBindingOption(): { nativeBinding: string } | undefined {
  const binding = process.env['VELUM_SQLITE_BINDING'];
  return binding === undefined || binding.length === 0 ? undefined : { nativeBinding: binding };
}

/** Open (creating if absent) an instance database and apply pending migrations. */
export function openDatabase(dbPath: string): DatabaseHandle {
  const sqlite = new Database(dbPath, nativeBindingOption());
  sqlite.pragma('journal_mode = WAL');
  sqlite.pragma('foreign_keys = ON');
  const db = drizzle(sqlite, { schema });
  migrate(db, { migrationsFolder: migrationsFolder() });
  return { db, sqlite, close: () => sqlite.close() };
}

/**
 * The committed migrations directory lives at the engine package root; resolve
 * it relative to this module so it works from src (vitest) and dist alike. A
 * packaged build has no module tree to walk, so the packager states the path.
 */
function migrationsFolder(): string {
  const packaged = process.env['VELUM_MIGRATIONS'];
  if (packaged !== undefined && packaged.length > 0) return packaged;

  // A bundled build has no module URL to walk from; the packager is expected
  // to have set VELUM_MIGRATIONS above, so reaching here means it did not.
  const moduleUrl = import.meta.url;
  if (moduleUrl === undefined || moduleUrl === '') {
    throw new Error(
      'VELUM_MIGRATIONS must be set in a packaged build: the engine cannot locate its migrations',
    );
  }
  let dir = dirname(fileURLToPath(moduleUrl));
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
