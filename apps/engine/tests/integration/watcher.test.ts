/**
 * File watcher: the inbox convention and the human-edit protocol.
 * Human edits are first-class — the engine is never assumed to be the only
 * writer (AGENTS.md rule 4).
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { listEvents } from '../../src/db/events.js';
import { citations, jobs, sources } from '../../src/db/schema.js';
import { runIngest } from '../../src/ingest/ingest.js';
import { startWatcher, type WatcherNotification, type WikiWatcher } from '../../src/watch/watcher.js';
import { FakePlanner, validPlan } from '../helpers/fake-planner.js';
import { createFixtureInstance, type FixtureInstance } from '../helpers/instance.js';

let fixture: FixtureInstance | undefined;
let watcher: WikiWatcher | undefined;

afterEach(async () => {
  await watcher?.close();
  watcher = undefined;
  fixture?.cleanup();
  fixture = undefined;
});

/** Start a watcher and a promise that resolves on the next matching notification. */
function startWatching(
  instance: FixtureInstance['instance'],
  kind: WatcherNotification['kind'],
): { seen: Promise<WatcherNotification> } {
  let resolve!: (n: WatcherNotification) => void;
  const seen = new Promise<WatcherNotification>((r) => (resolve = r));
  watcher = startWatcher(instance, {
    stabilityThresholdMs: 50,
    onNotification: (n) => {
      if (n.kind === kind) resolve(n);
    },
  });
  return { seen };
}

describe('inbox.md convention', () => {
  it('captures each line as a journal source and drains the file', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    const { seen } = startWatching(instance, 'inbox_drained');

    const inbox = join(instance.wikiRoot, 'inbox.md');
    writeFileSync(inbox, 'first thought\n\nsecond thought\n', 'utf8');

    const notification = await seen;
    expect((notification.detail['captured'] as string[]).length).toBe(2);

    // Drained
    expect(readFileSync(inbox, 'utf8')).toBe('');
    // Registered as journal sources
    const journalSources = instance.db.db.select().from(sources).all().filter((s) => s.kind === 'journal');
    expect(journalSources.length).toBe(3); // fixture entry + 2 captured
    // Capture-triggered ingest: one pending ingest job per captured line
    const pending = instance.db.db.select().from(jobs).all().filter((j) => j.type === 'ingest');
    expect(pending.length).toBe(2);
    expect(listEvents(instance.db.db, 'inbox_drained')).toHaveLength(1);
    // Committed
    expect((await instance.git.status()).isClean()).toBe(true);
  });

  it('ignores an empty inbox', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    watcher = startWatcher(instance, { stabilityThresholdMs: 50 });
    writeFileSync(join(instance.wikiRoot, 'inbox.md'), '\n  \n', 'utf8');
    await new Promise((r) => setTimeout(r, 400));
    await watcher.idle();
    expect(listEvents(instance.db.db, 'inbox_drained')).toEqual([]);
  });
});

describe('human-edit protocol', () => {
  it('lints, commits with human attribution, and enqueues reconciliation', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    // Seed a wiki through the engine first
    await runIngest(instance, new FakePlanner(() => validPlan(0.9)), fixture.sourceId);

    const { seen } = startWatching(instance, 'human_edit');
    // The user edits a page out-of-band (Obsidian, any editor)
    const page = join(instance.wikiRoot, 'wiki/notes/observation.md');
    writeFileSync(
      page,
      `---
type: note
sensitivity: internal
---

I corrected this myself [src: journal/2026-08-01].
`,
      'utf8',
    );

    const notification = await seen;
    expect(notification.detail['pages']).toEqual(['wiki/notes/observation.md']);

    // Committed with human attribution, tree clean
    const log = await instance.git.log();
    expect(log.latest?.message).toContain('edit: wiki/notes/observation.md');
    expect(log.latest?.author_name).toBe('User');
    expect((await instance.git.status()).isClean()).toBe(true);

    // Ledger refreshed for the edited page
    const rows = instance.db.db
      .select()
      .from(citations)
      .all()
      .filter((c) => c.pagePath === 'wiki/notes/observation.md');
    expect(rows).toHaveLength(1);

    // Reconciliation enqueued — the human edit is authoritative
    const reconcileJobs = instance.db.db.select().from(jobs).all().filter((j) => j.type === 'reconcile');
    expect(reconcileJobs).toHaveLength(1);
    expect(JSON.parse(reconcileJobs[0]!.payload)).toMatchObject({
      pagePath: 'wiki/notes/observation.md',
    });
    expect(listEvents(instance.db.db, 'human_edit')).toHaveLength(1);
  });

  it('reports lint findings on a human edit without reverting it', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    await runIngest(instance, new FakePlanner(() => validPlan(0.9)), fixture.sourceId);

    const { seen } = startWatching(instance, 'human_edit');
    const page = join(instance.wikiRoot, 'wiki/notes/observation.md');
    const broken = `---
type: note
sensitivity: internal
---

Citing a source that does not exist [src: journal/2099-12-31].
`;
    writeFileSync(page, broken, 'utf8');

    const notification = await seen;
    const findings = notification.detail['findings'] as Array<{ rule: string }>;
    expect(findings.some((f) => f.rule === 'citation')).toBe(true);
    // Humans write out-of-band by design: the edit stands, lint just reports
    expect(readFileSync(page, 'utf8')).toBe(broken);
    expect((await instance.git.status()).isClean()).toBe(true);
  });

  it('does not treat engine writes as human edits', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    watcher = startWatcher(instance, { stabilityThresholdMs: 50 });

    await runIngest(instance, new FakePlanner(() => validPlan(0.9)), fixture.sourceId);
    await new Promise((r) => setTimeout(r, 400));
    await watcher.idle();

    expect(listEvents(instance.db.db, 'human_edit')).toEqual([]);
    expect(instance.db.db.select().from(jobs).all().filter((j) => j.type === 'reconcile')).toEqual([]);
  });
});
