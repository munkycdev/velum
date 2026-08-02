/**
 * Instance layout and lifecycle.
 *
 * An instance directory holds the SQLite database *beside* the wiki root
 * (TechnicalDesign.md storage split — the database is not part of the git
 * repo):
 *
 *   <instance>/
 *     velum.json     — instance config (written last; marks init complete)
 *     velum.db       — SQLite, migrations applied
 *     wiki-root/     — one git repository
 *       schema/      — the schema pack (copied at init)
 *       sources/     — file-backed source content
 *       wiki/        — derived pages
 */

import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import type { PackManifest } from '@velum/core';
import { simpleGit, type SimpleGit } from 'simple-git';
import { z } from 'zod';

import { openDatabase, type DatabaseHandle } from '../db/connection.js';
import { appendEvent } from '../db/events.js';
import { loadPackFromDir, loadSchemaPack } from '../schema-pack/loader.js';

export const INSTANCE_CONFIG_FILENAME = 'velum.json';

const instanceConfigSchema = z.strictObject({
  version: z.literal(1),
  wikiRoot: z.string().min(1),
  db: z.string().min(1),
  /** Attribution for commits made on the user's behalf by the file watcher. */
  user: z
    .strictObject({
      name: z.string().min(1),
      email: z.string().min(1),
    })
    .optional(),
});

export type InstanceConfig = z.output<typeof instanceConfigSchema>;

export class InstanceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InstanceError';
  }
}

export interface Instance {
  dir: string;
  wikiRoot: string;
  dbPath: string;
  db: DatabaseHandle;
  pack: PackManifest;
  git: SimpleGit;
  config: InstanceConfig;
  /**
   * Depth counter for engine-originated filesystem writes; the file watcher
   * ignores events while it is non-zero (they are not human edits).
   */
  engineWrites: { depth: number };
  /** Serializes wiki-mutating work; see withEngineWrite. */
  repoLock: { chain: Promise<unknown> };
  close(): void;
}

/**
 * Run a wiki-mutating engine operation.
 *
 * Two jobs, both structural: the operation is serialized against every other
 * engine write (git allows exactly one index operation at a time, and the API,
 * the job runner, and the watcher all run concurrently in a live engine), and
 * it is marked so the file watcher does not mistake the engine's own output
 * for a human edit.
 *
 * Not re-entrant: never call this from inside another withEngineWrite.
 */
export function withEngineWrite<T>(instance: Instance, fn: () => Promise<T>): Promise<T> {
  const run = async (): Promise<T> => {
    instance.engineWrites.depth += 1;
    try {
      return await fn();
    } finally {
      instance.engineWrites.depth -= 1;
    }
  };
  // Chain regardless of whether the previous operation succeeded.
  const result = instance.repoLock.chain.then(run, run);
  instance.repoLock.chain = result.catch(() => undefined);
  return result;
}

export interface InitInstanceOptions {
  dir: string;
  packDir: string;
}

/**
 * `velum init` — produce a valid instance from a schema pack.
 * The pack is validated before anything touches disk.
 */
export async function initInstance(options: InitInstanceOptions): Promise<Instance> {
  const dir = resolve(options.dir);
  const pack = loadPackFromDir(resolve(options.packDir));

  const configPath = join(dir, INSTANCE_CONFIG_FILENAME);
  if (existsSync(configPath)) {
    throw new InstanceError(`instance already initialized: ${configPath} exists`);
  }
  const wikiRoot = join(dir, 'wiki-root');
  if (existsSync(wikiRoot)) {
    throw new InstanceError(`refusing to initialize: ${wikiRoot} already exists`);
  }

  mkdirSync(wikiRoot, { recursive: true });
  cpSync(resolve(options.packDir), join(wikiRoot, 'schema'), { recursive: true });
  for (const keep of ['sources', 'wiki']) {
    mkdirSync(join(wikiRoot, keep), { recursive: true });
    writeFileSync(join(wikiRoot, keep, '.gitkeep'), '', 'utf8');
  }
  // The watched capture file: jot lines in any editor; the engine drains them.
  writeFileSync(join(wikiRoot, 'inbox.md'), '', 'utf8');

  const git = simpleGit(wikiRoot);
  await git.init();
  // Engine commits are attributed to the engine; human attribution is the
  // file watcher's job (Stage 2).
  await git.addConfig('user.name', 'Velum Engine');
  await git.addConfig('user.email', 'engine@velum.local');
  await git.add('.');
  await git.commit(`velum init: ${pack.name}@${pack.version}`);

  const dbPath = join(dir, 'velum.db');
  const db = openDatabase(dbPath);
  appendEvent(db.db, {
    kind: 'instance_initialized',
    payload: { packName: pack.name, packVersion: pack.version },
  });

  const config: InstanceConfig = { version: 1, wikiRoot: 'wiki-root', db: 'velum.db' };
  writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8');

  return {
    dir,
    wikiRoot,
    dbPath,
    db,
    pack,
    git,
    config,
    engineWrites: { depth: 0 },
    repoLock: { chain: Promise.resolve() },
    close: () => db.close(),
  };
}

/** Open an initialized instance, failing loudly on anything missing or invalid. */
export function openInstance(dir: string): Instance {
  const resolved = resolve(dir);
  const configPath = join(resolved, INSTANCE_CONFIG_FILENAME);
  if (!existsSync(configPath)) {
    throw new InstanceError(
      `not a velum instance: ${configPath} not found (run \`velum init\` first)`,
    );
  }
  let config: InstanceConfig;
  try {
    config = instanceConfigSchema.parse(JSON.parse(readFileSync(configPath, 'utf8')));
  } catch (error) {
    throw new InstanceError(`invalid instance config ${configPath}: ${(error as Error).message}`);
  }
  const wikiRoot = join(resolved, config.wikiRoot);
  if (!existsSync(wikiRoot)) {
    throw new InstanceError(`wiki root missing: ${wikiRoot}`);
  }
  const pack = loadSchemaPack(wikiRoot);
  const dbPath = join(resolved, config.db);
  const db = openDatabase(dbPath);
  return {
    dir: resolved,
    wikiRoot,
    dbPath,
    db,
    pack,
    git: simpleGit(wikiRoot),
    config,
    engineWrites: { depth: 0 },
    repoLock: { chain: Promise.resolve() },
    close: () => db.close(),
  };
}
