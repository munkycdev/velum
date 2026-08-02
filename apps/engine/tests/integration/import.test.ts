import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { listEvents } from '../../src/db/events.js';
import { jobs, sources } from '../../src/db/schema.js';
import { ImportError, importDirectory } from '../../src/sources/import.js';
import { makeTempDir, writeFile, type TempDir } from '../helpers/fixtures.js';
import { createFixtureInstance, type FixtureInstance } from '../helpers/instance.js';

let fixture: FixtureInstance | undefined;
let tree: TempDir | undefined;

afterEach(() => {
  fixture?.cleanup();
  fixture = undefined;
  tree?.cleanup();
  tree = undefined;
});

/** A predecessor-style note tree, including a private area and noise. */
function predecessorTree(): string {
  tree = makeTempDir('velum-import-');
  writeFile(tree.path, 'operating-models/rasci.md', '# RASCI\n\nAccountabilities.\n');
  writeFile(tree.path, 'private/people/jordan.md', '# Jordan\n\nPerformance context.\n');
  writeFile(tree.path, 'notes/2025/retro.md', '# Retro\n\nWhat we learned.\n');
  writeFile(tree.path, 'tracker.txt', 'row one\nrow two\n');
  writeFile(tree.path, 'assets/diagram.png', 'binary-ish');
  writeFile(tree.path, '.git/config', '[core]\n');
  writeFile(tree.path, 'node_modules/pkg/readme.md', 'ignore me');
  return tree.path;
}

describe('velum import', () => {
  it('registers every text file as an immutable imported source with bootstrap ingest', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    const result = await importDirectory(instance, predecessorTree());

    expect(result.imported.map((f) => f.sourceRef).sort()).toEqual([
      'imported/notes/2025/retro',
      'imported/operating-models/rasci',
      'imported/private/people/jordan',
      'imported/tracker',
    ]);
    // Binaries, .git, and node_modules are skipped, not registered
    expect(result.imported.some((f) => f.relativePath.includes('diagram.png'))).toBe(false);
    expect(result.imported.some((f) => f.relativePath.includes('node_modules'))).toBe(false);

    // Content copied into sources/, kind imported, original path retained
    const row = instance.db.db
      .select()
      .from(sources)
      .all()
      .find((s) => s.sourceRef === 'imported/notes/2025/retro');
    expect(row?.kind).toBe('imported');
    expect(row?.externalReference).toBe('notes/2025/retro.md');
    expect(readFileSync(join(instance.wikiRoot, row!.contentLocation), 'utf8')).toContain(
      'What we learned',
    );

    // Bootstrap ingest enqueued per file
    const ingestJobs = instance.db.db.select().from(jobs).all().filter((j) => j.type === 'ingest');
    expect(ingestJobs).toHaveLength(4);
    expect(listEvents(instance.db.db, 'import_completed')).toHaveLength(1);
  });

  it('assigns sensitivity classes by path mapping', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    const result = await importDirectory(instance, predecessorTree(), {
      sensitivityRules: [
        { pathPrefix: 'private/', sensitivity: 'private' },
        { pathPrefix: 'operating-models/', sensitivity: 'publishable' },
      ],
    });

    const byRef = new Map(result.imported.map((f) => [f.sourceRef, f.sensitivity]));
    expect(byRef.get('imported/private/people/jordan')).toBe('private');
    expect(byRef.get('imported/operating-models/rasci')).toBe('publishable');
    expect(byRef.get('imported/notes/2025/retro')).toBeUndefined();

    const row = instance.db.db
      .select()
      .from(sources)
      .all()
      .find((s) => s.sourceRef === 'imported/private/people/jordan');
    expect(row?.sensitivity).toBe('private');
  });

  it('rejects sensitivity classes the schema pack does not declare', async () => {
    fixture = await createFixtureInstance();
    await expect(
      importDirectory(fixture.instance, predecessorTree(), {
        sensitivityRules: [{ pathPrefix: 'private/', sensitivity: 'top-secret' }],
      }),
    ).rejects.toThrow(/not declared by schema pack/);
    // Nothing was registered
    expect(
      fixture.instance.db.db.select().from(sources).all().filter((s) => s.kind === 'imported'),
    ).toEqual([]);
  });

  it('is re-runnable: already-registered files are skipped, not re-imported', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    const dir = predecessorTree();
    await importDirectory(instance, dir);

    writeFile(dir, 'notes/2026/new.md', '# New\n\nAdded later.\n');
    const second = await importDirectory(instance, dir);
    expect(second.imported.map((f) => f.sourceRef)).toEqual(['imported/notes/2026/new']);
    expect(second.skipped).toHaveLength(4);
  });

  it('supports a custom namespace and extension set', async () => {
    fixture = await createFixtureInstance();
    const result = await importDirectory(fixture.instance, predecessorTree(), {
      namespace: 'kiro',
      extensions: ['.txt'],
    });
    expect(result.imported.map((f) => f.sourceRef)).toEqual(['kiro/tracker']);
  });

  it('fails loudly on a missing directory', async () => {
    fixture = await createFixtureInstance();
    await expect(importDirectory(fixture.instance, 'Z:/does/not/exist')).rejects.toThrow(
      ImportError,
    );
  });
});
