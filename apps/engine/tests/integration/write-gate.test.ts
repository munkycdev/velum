import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';

import { listEvents } from '../../src/db/events.js';
import { citations } from '../../src/db/schema.js';
import { WriteGateError, applyEdits } from '../../src/wiki/write-gate.js';
import { writeFile } from '../helpers/fixtures.js';
import {
  createFixtureInstance,
  linkedNoteEdits,
  notePage,
  type FixtureInstance,
} from '../helpers/instance.js';

let fixture: FixtureInstance | undefined;

afterEach(() => {
  fixture?.cleanup();
  fixture = undefined;
});

describe('write gate — apply path', () => {
  it('writes pages, commits, and registers citations', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;

    const result = await applyEdits(
      instance,
      linkedNoteEdits('observation', notePage('Latency doubled')),
      'ingest journal/2026-08-01: note the latency regression',
    );
    expect(result).toMatchObject({ applied: true });

    const log = await instance.git.log();
    expect(log.latest?.message).toBe('ingest journal/2026-08-01: note the latency regression');
    expect((await instance.git.status()).isClean()).toBe(true);

    const ledger = instance.db.db
      .select()
      .from(citations)
      .where(eq(citations.pagePath, 'wiki/notes/observation.md'))
      .all();
    expect(ledger).toHaveLength(1);
    expect(ledger[0]?.sourceId).toBe(fixture.sourceId);

    expect(listEvents(instance.db.db, 'wiki_write_applied')).toHaveLength(1);
  });

  it('replaces ledger rows when a page is re-edited', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    await applyEdits(instance, linkedNoteEdits('a', notePage()), 'v1');
    const result = await applyEdits(
      instance,
      [
        {
          pagePath: 'wiki/notes/a.md',
          content: `---
type: note
sensitivity: internal
---

Two cites [src: journal/2026-08-01] and again [src: journal/2026-08-01#p2].
`,
        },
      ],
      'v2',
    );
    expect(result).toMatchObject({ applied: true });
    const ledger = instance.db.db
      .select()
      .from(citations)
      .where(eq(citations.pagePath, 'wiki/notes/a.md'))
      .all();
    expect(ledger).toHaveLength(2);
    expect(ledger.map((c) => c.fragment).sort()).toEqual([null, 'p2'].sort());
  });
});

describe('write gate — concurrency', () => {
  it('serializes concurrent engine writes (git allows one index operation)', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    const { registerSource } = await import('../../src/sources/registry.js');

    // A live engine runs the API, the job runner, and the watcher at once:
    // source registration and wiki applies can overlap. Before the repo lock
    // this raced on .git/index.lock and failed with a GitError.
    const results = await Promise.all([
      applyEdits(instance, linkedNoteEdits('a', notePage('A')), 'apply a'),
      registerSource(instance, {
        kind: 'journal',
        sourceRef: 'journal/2026-08-02',
        content: 'concurrent capture\n',
      }),
      applyEdits(
        instance,
        [{ pagePath: 'wiki/notes/b.md', content: notePage('B') }],
        'apply b',
      ),
      registerSource(instance, {
        kind: 'journal',
        sourceRef: 'journal/2026-08-03',
        content: 'another concurrent capture\n',
      }),
    ]);

    expect(results[0]).toMatchObject({ applied: true });
    expect(results[1].sourceRef).toBe('journal/2026-08-02');
    expect(results[3].sourceRef).toBe('journal/2026-08-03');
    expect((await instance.git.status()).isClean()).toBe(true);
    // Every operation produced its own commit, none lost
    const messages = (await instance.git.log()).all.map((c) => c.message);
    expect(messages).toContain('apply a');
    expect(messages).toContain('register source journal/2026-08-02');
    expect(messages).toContain('register source journal/2026-08-03');
  });
});

describe('write gate — rejection paths', () => {
  it('reverts a change that introduces lint findings', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;

    const result = await applyEdits(
      instance,
      linkedNoteEdits(
        'bad',
        `---
type: note
sensitivity: internal
---

Cites something unregistered [src: journal/2099-01-01].
`,
      ),
      'should not land',
    );
    expect(result.applied).toBe(false);
    if (!result.applied) {
      expect(result.findings.some((f) => f.rule === 'citation')).toBe(true);
    }
    // Reverted: files gone, no commit, tree clean
    expect(existsSync(join(instance.wikiRoot, 'wiki/notes/bad.md'))).toBe(false);
    expect(existsSync(join(instance.wikiRoot, 'wiki/meta/home.md'))).toBe(false);
    expect((await instance.git.status()).isClean()).toBe(true);
    const log = await instance.git.log();
    expect(log.latest?.message).toBe('register source journal/2026-08-01');
  });

  it('a rejected apply reverts only its own pages, sparing uncommitted human edits', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    await applyEdits(instance, linkedNoteEdits('kept', notePage('Original')), 'seed');

    // The user is mid-edit in Obsidian; the watcher hasn't committed it yet.
    const humanEdit = notePage('My in-flight edit');
    writeFile(instance.wikiRoot, 'wiki/notes/kept.md', humanEdit);

    const result = await applyEdits(
      instance,
      [
        {
          pagePath: 'wiki/notes/bad.md',
          content: `---
type: note
sensitivity: internal
---

Unregistered [src: journal/2099-01-01].
`,
        },
      ],
      'should not land',
    );
    expect(result.applied).toBe(false);
    // The gate's own page is gone…
    expect(existsSync(join(instance.wikiRoot, 'wiki/notes/bad.md'))).toBe(false);
    // …and the human's uncommitted edit survives.
    expect(readFileSync(join(instance.wikiRoot, 'wiki/notes/kept.md'), 'utf8')).toBe(humanEdit);
  });

  it('pre-existing findings do not block an unrelated valid change', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    // A hand-made orphan (out-of-band edit) — pre-existing finding
    writeFile(instance.wikiRoot, 'wiki/notes/preexisting-orphan.md', notePage('Orphan'));
    await instance.git.add('.');
    await instance.git.commit('out-of-band');

    const result = await applyEdits(
      instance,
      linkedNoteEdits('fresh', notePage('Fresh')),
      'apply despite unrelated findings',
    );
    expect(result).toMatchObject({ applied: true });
  });

  it('blocks edits that rewrite user-authored passages', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    const original = `---
type: note
sensitivity: internal
---

<!-- user-authored -->
My own words, verbatim [src: journal/2026-08-01].
<!-- /user-authored -->

Agent text [src: journal/2026-08-01].
`;
    await applyEdits(instance, linkedNoteEdits('mine', original), 'seed');

    const rewritten = original.replace('My own words', 'Better words');
    const result = await applyEdits(
      instance,
      [{ pagePath: 'wiki/notes/mine.md', content: rewritten }],
      'should be blocked',
    );
    expect(result.applied).toBe(false);
    if (!result.applied) {
      expect(result.reason).toContain('user-authored');
    }
    expect(readFileSync(join(instance.wikiRoot, 'wiki/notes/mine.md'), 'utf8')).toBe(original);
  });

  it('allows edits that preserve user-authored passages verbatim', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    const original = `---
type: note
sensitivity: internal
---

<!-- user-authored -->
My own words [src: journal/2026-08-01].
<!-- /user-authored -->
`;
    await applyEdits(instance, linkedNoteEdits('mine', original), 'seed');
    const extended = `${original}
New agent paragraph [src: journal/2026-08-01].
`;
    const result = await applyEdits(
      instance,
      [{ pagePath: 'wiki/notes/mine.md', content: extended }],
      'extend around the passage',
    );
    expect(result).toMatchObject({ applied: true });
  });

  it('rejects invalid page paths outright', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    for (const pagePath of [
      'sources/journal/2026-08-01.md',
      'wiki/../velum.json',
      'wiki/notes/page.txt',
    ]) {
      await expect(
        applyEdits(instance, [{ pagePath, content: 'x' }], 'nope'),
      ).rejects.toThrow(WriteGateError);
    }
    await expect(applyEdits(instance, [], 'nope')).rejects.toThrow(WriteGateError);
  });
});
