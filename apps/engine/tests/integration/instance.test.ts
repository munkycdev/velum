import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { simpleGit } from 'simple-git';
import { afterEach, describe, expect, it } from 'vitest';

import { listEvents } from '../../src/db/events.js';
import { InstanceError, initInstance, openInstance } from '../../src/instance/instance.js';
import { makeTempDir, writeFixturePack, type TempDir } from '../helpers/fixtures.js';

const temps: TempDir[] = [];

function tempDir(): string {
  const t = makeTempDir();
  temps.push(t);
  return t.path;
}

afterEach(() => {
  while (temps.length > 0) temps.pop()?.cleanup();
});

async function initFixtureInstance(base: string) {
  const packDir = writeFixturePack(join(base, 'pack'));
  return initInstance({ dir: join(base, 'instance'), packDir });
}

describe('velum init', () => {
  it('produces a valid instance from a schema pack', async () => {
    const base = tempDir();
    const instance = await initFixtureInstance(base);
    try {
      // Layout
      expect(existsSync(join(instance.wikiRoot, 'schema', 'pack.yaml'))).toBe(true);
      expect(existsSync(join(instance.wikiRoot, 'sources'))).toBe(true);
      expect(existsSync(join(instance.wikiRoot, 'wiki'))).toBe(true);
      expect(existsSync(instance.dbPath)).toBe(true);
      expect(existsSync(join(instance.dir, 'velum.json'))).toBe(true);

      // Wiki root is a git repo with the init commit
      const log = await simpleGit(instance.wikiRoot).log();
      expect(log.latest?.message).toBe('velum init: fixture-pack@1.0.0');

      // Init is on the event log
      const events = listEvents(instance.db.db, 'instance_initialized');
      expect(events).toHaveLength(1);
      expect(events[0]?.payload).toMatchObject({ packName: 'fixture-pack' });
    } finally {
      instance.close();
    }
  });

  it('refuses to initialize twice', async () => {
    const base = tempDir();
    const instance = await initFixtureInstance(base);
    instance.close();
    await expect(
      initInstance({ dir: join(base, 'instance'), packDir: join(base, 'pack') }),
    ).rejects.toThrow(InstanceError);
  });

  it('rejects an invalid pack before touching disk', async () => {
    const base = tempDir();
    const packDir = join(base, 'pack');
    writeFixturePack(packDir, 'name: broken\n');
    const dir = join(base, 'instance');
    await expect(initInstance({ dir, packDir })).rejects.toThrow(/invalid schema pack/);
    expect(existsSync(dir)).toBe(false);
  });
});

describe('openInstance', () => {
  it('reopens an initialized instance', async () => {
    const base = tempDir();
    const created = await initFixtureInstance(base);
    created.close();

    const opened = openInstance(join(base, 'instance'));
    try {
      expect(opened.pack.name).toBe('fixture-pack');
      expect(listEvents(opened.db.db)).toHaveLength(1);
    } finally {
      opened.close();
    }
  });

  it('fails loudly on a non-instance directory', () => {
    const base = tempDir();
    expect(() => openInstance(base)).toThrow(/not a velum instance/);
  });

  it('fails loudly on corrupt config', async () => {
    const base = tempDir();
    const created = await initFixtureInstance(base);
    created.close();
    writeFileSync(join(base, 'instance', 'velum.json'), '{"version": 99}', 'utf8');
    expect(() => openInstance(join(base, 'instance'))).toThrow(/invalid instance config/);
  });
});
