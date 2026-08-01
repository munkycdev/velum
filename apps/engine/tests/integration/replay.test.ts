/**
 * Exit-criterion suite (repairability): deleting the wiki and replaying
 * ingest over registered sources regenerates equivalent pages.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { captureJournal } from '../../src/journal/capture.js';
import { ingestJobHandler } from '../../src/ingest/ingest.js';
import { clearWiki, replayIngest } from '../../src/ingest/replay.js';
import { JobRunner } from '../../src/jobs/runner.js';
import { lintInstance } from '../../src/lint/lint.js';
import type { IngestPlanRequest } from '../../src/ingest/planner.js';
import { FakePlanner } from '../helpers/fake-planner.js';
import { homePage } from '../helpers/instance.js';
import { createFixtureInstance, type FixtureInstance } from '../helpers/instance.js';

let fixture: FixtureInstance | undefined;

afterEach(() => {
  fixture?.cleanup();
  fixture = undefined;
});

/**
 * A deterministic planner: each source becomes its own note; the home page
 * accumulates links by reading the current wiki (state + source → same plan).
 */
function accumulatingPlanner(): FakePlanner {
  return new FakePlanner((request: IngestPlanRequest) => {
    const name = request.source.sourceRef.replace('journal/', 'entry-');
    const homePath = join(request.wikiRoot, 'wiki/meta/home.md');
    const links: string[] = [];
    if (existsSync(homePath)) {
      for (const match of readFileSync(homePath, 'utf8').matchAll(/\[\[([^\]]+)\]\]/g)) {
        links.push(match[1]!);
      }
    }
    if (!links.includes(name)) links.push(name);
    return {
      edits: [
        { pagePath: 'wiki/meta/home.md', content: homePage(...links) },
        {
          pagePath: `wiki/notes/${name}.md`,
          content: `---
type: note
sensitivity: internal
---

Distilled from the entry [src: ${request.source.sourceRef}].
`,
        },
      ],
      confidence: 0.95,
      rationale: `Integrated ${request.source.sourceRef}`,
    };
  });
}

function snapshotWiki(wikiRoot: string): Record<string, string> {
  const wikiDir = join(wikiRoot, 'wiki');
  const snapshot: Record<string, string> = {};
  for (const entry of readdirSync(wikiDir, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    const full = join(entry.parentPath, entry.name);
    snapshot[full.slice(wikiDir.length)] = readFileSync(full, 'utf8');
  }
  return snapshot;
}

describe('repairability', () => {
  it('replaying ingest over registered sources regenerates equivalent pages', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    const planner = accumulatingPlanner();
    const runner = new JobRunner(instance.db.db, {
      ingest: ingestJobHandler(instance, planner),
    });

    // Ingest the fixture's pre-registered source so both runs cover all sources
    const { enqueueIngest } = await import('../../src/ingest/ingest.js');
    enqueueIngest(instance.db.db, fixture.sourceId);
    while (await runner.runOnce()) {
      // drain
    }

    // A few days of journal entries, ingested as captured
    for (const [date, text] of [
      ['2026-08-02', 'Started the ingest pipeline.'],
      ['2026-08-03', 'Write gate landed.'],
      ['2026-08-04', 'Review queue behaves.'],
    ] as const) {
      await captureJournal(instance, { content: `# ${date}\n\n${text}\n`, date });
      while (await runner.runOnce()) {
        // drain so each capture integrates before the next (deterministic links)
      }
    }

    const original = snapshotWiki(instance.wikiRoot);
    expect(Object.keys(original).length).toBe(5); // home + 4 notes
    expect(lintInstance(instance)).toEqual([]);

    // Delete the wiki, replay from sources
    const result = await replayIngest(instance, planner);
    expect(result.outcomes.every((o) => o.outcome === 'auto_applied')).toBe(true);
    expect(snapshotWiki(instance.wikiRoot)).toEqual(original);
    expect(lintInstance(instance)).toEqual([]);
  });

  it('clearWiki removes derived pages and their ledger rows, committing the act', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    const planner = accumulatingPlanner();
    await captureJournal(instance, { content: 'entry', date: '2026-08-02' });
    const runner = new JobRunner(instance.db.db, {
      ingest: ingestJobHandler(instance, planner),
    });
    while (await runner.runOnce()) {
      // drain
    }
    expect(Object.keys(snapshotWiki(instance.wikiRoot)).length).toBeGreaterThan(0);

    await clearWiki(instance);
    expect(Object.keys(snapshotWiki(instance.wikiRoot))).toEqual([]);
    expect((await instance.git.log()).latest?.message).toBe('reingest: clear derived wiki');
    const { citations } = await import('../../src/db/schema.js');
    expect(instance.db.db.select().from(citations).all()).toEqual([]);
  });
});
