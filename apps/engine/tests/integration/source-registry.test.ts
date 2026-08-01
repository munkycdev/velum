import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { CitationSyntaxError } from '@velum/core';
import { simpleGit } from 'simple-git';
import { afterEach, describe, expect, it } from 'vitest';

import { listEvents } from '../../src/db/events.js';
import { initInstance, type Instance } from '../../src/instance/instance.js';
import {
  SourceRegistrationError,
  getSourceByRef,
  registerSource,
} from '../../src/sources/registry.js';
import { makeTempDir, writeFixturePack, type TempDir } from '../helpers/fixtures.js';

let temp: TempDir | undefined;
let instance: Instance | undefined;

async function fixtureInstance(): Promise<Instance> {
  temp = makeTempDir();
  const packDir = writeFixturePack(join(temp.path, 'pack'));
  instance = await initInstance({ dir: join(temp.path, 'instance'), packDir });
  return instance;
}

afterEach(() => {
  instance?.close();
  instance = undefined;
  temp?.cleanup();
  temp = undefined;
});

describe('registerSource', () => {
  it('registers a journal source: file, git commit, row, event', async () => {
    const inst = await fixtureInstance();
    const registered = await registerSource(inst, {
      kind: 'journal',
      sourceRef: 'journal/2026-08-01',
      content: '# Journal\n\nWrote the Stage 1 substrate.\n',
    });

    expect(registered.contentLocation).toBe('sources/journal/2026-08-01.md');
    const contentPath = join(inst.wikiRoot, registered.contentLocation);
    expect(readFileSync(contentPath, 'utf8')).toContain('Stage 1 substrate');

    const log = await simpleGit(inst.wikiRoot).log();
    expect(log.latest?.message).toBe('register source journal/2026-08-01');

    expect(getSourceByRef(inst, 'journal/2026-08-01')?.kind).toBe('journal');
    expect(listEvents(inst.db.db, 'source_registered')).toHaveLength(1);
  });

  it('registers an imported source with a nested id', async () => {
    const inst = await fixtureInstance();
    const registered = await registerSource(inst, {
      kind: 'imported',
      sourceRef: 'imported/notes/2025/retro',
      content: 'old notes\n',
    });
    expect(registered.contentLocation).toBe('sources/imported/notes/2025/retro.md');
    expect(existsSync(join(inst.wikiRoot, registered.contentLocation))).toBe(true);
  });

  it('rejects duplicate refs — sources are immutable', async () => {
    const inst = await fixtureInstance();
    await registerSource(inst, {
      kind: 'journal',
      sourceRef: 'journal/2026-08-01',
      content: 'first\n',
    });
    await expect(
      registerSource(inst, {
        kind: 'journal',
        sourceRef: 'journal/2026-08-01',
        content: 'second\n',
      }),
    ).rejects.toThrow(SourceRegistrationError);
    // Original content untouched
    expect(
      readFileSync(join(inst.wikiRoot, 'sources/journal/2026-08-01.md'), 'utf8'),
    ).toBe('first\n');
  });

  it('rejects malformed refs', async () => {
    const inst = await fixtureInstance();
    await expect(
      registerSource(inst, { kind: 'journal', sourceRef: 'no-slash', content: 'x' }),
    ).rejects.toThrow(CitationSyntaxError);
  });

  it('rejects path-escaping and unsafe ids', async () => {
    const inst = await fixtureInstance();
    await expect(
      registerSource(inst, {
        kind: 'imported',
        sourceRef: 'imported/../../escape',
        content: 'x',
      }),
    ).rejects.toThrow(SourceRegistrationError);
    await expect(
      registerSource(inst, {
        kind: 'imported',
        sourceRef: 'imported/bad:name',
        content: 'x',
      }),
    ).rejects.toThrow(SourceRegistrationError);
  });

  it('rejects unknown kinds and acquisition kinds', async () => {
    const inst = await fixtureInstance();
    await expect(
      registerSource(inst, {
        // @ts-expect-error — exercising the runtime guard
        kind: 'mail',
        sourceRef: 'mail/abc',
        content: 'x',
      }),
    ).rejects.toThrow(/unknown source kind/);
    await expect(
      registerSource(inst, {
        kind: 'journal',
        sourceRef: 'journal/2026-08-02',
        content: 'x',
        // @ts-expect-error — exercising the runtime guard
        acquisitionKind: 'digest',
      }),
    ).rejects.toThrow(/unknown acquisition kind/);
  });

  it('database rejects mutation of registered sources', async () => {
    const inst = await fixtureInstance();
    await registerSource(inst, {
      kind: 'journal',
      sourceRef: 'journal/2026-08-01',
      content: 'entry\n',
    });
    expect(() =>
      inst.db.sqlite.prepare("UPDATE sources SET kind = 'imported'").run(),
    ).toThrow(/sources are immutable/);
  });
});
