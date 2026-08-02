/**
 * Reconciliation ingest: a human edit (or superseding source) is
 * authoritative and the rest of the wiki catches up. The write gate governs
 * agent writes; humans write out-of-band by design.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { jobs, proposals } from '../../src/db/schema.js';
import {
  enqueueReconciliation,
  reconcileJobHandler,
  runIngest,
  runReconciliation,
} from '../../src/ingest/ingest.js';
import { JobRunner } from '../../src/jobs/runner.js';
import { listPendingProposals } from '../../src/review/queue.js';
import { FakePlanner, validPlan } from '../helpers/fake-planner.js';
import { createFixtureInstance, homePage, type FixtureInstance } from '../helpers/instance.js';

let fixture: FixtureInstance | undefined;

afterEach(() => {
  fixture?.cleanup();
  fixture = undefined;
});

/** Seed a wiki with one engine-written note, then edit it out-of-band. */
async function seededWithHumanEdit(): Promise<FixtureInstance> {
  const f = await createFixtureInstance();
  await runIngest(f.instance, new FakePlanner(() => validPlan(0.9)), f.sourceId);
  writeFileSync(
    join(f.instance.wikiRoot, 'wiki/notes/observation.md'),
    `---
type: note
sensitivity: internal
---

Corrected by hand [src: journal/2026-08-01].
`,
    'utf8',
  );
  return f;
}

describe('reconciliation', () => {
  it('hands the authoritative page and its content to the planner', async () => {
    fixture = await seededWithHumanEdit();
    const planner = new FakePlanner(() => ({ edits: [], confidence: 1, rationale: 'nothing' }));
    const result = await runReconciliation(
      fixture.instance,
      planner,
      'wiki/notes/observation.md',
    );

    expect(result.outcome).toBe('nothing_to_reconcile');
    const request = planner.requests[0]!;
    expect(request.mode).toBe('reconcile');
    expect(request.authoritativePagePath).toBe('wiki/notes/observation.md');
    expect(request.authoritativeContent).toContain('Corrected by hand');
    expect(request.source).toBeUndefined();
  });

  it('applies contradicting-page updates through the same gate', async () => {
    fixture = await seededWithHumanEdit();
    const { instance } = fixture;
    const planner = new FakePlanner(() => ({
      edits: [
        { pagePath: 'wiki/meta/home.md', content: homePage('observation', 'summary') },
        {
          pagePath: 'wiki/notes/summary.md',
          content: `---
type: note
sensitivity: internal
---

Brought in line with the correction [src: journal/2026-08-01].
`,
        },
      ],
      confidence: 0.9,
      rationale: 'Catch up with the human correction',
    }));

    const result = await runReconciliation(instance, planner, 'wiki/notes/observation.md');
    expect(result.outcome).toBe('auto_applied');
    expect((await instance.git.log()).latest?.message).toContain(
      'reconcile wiki/notes/observation.md',
    );
    // The human's page is untouched
    expect(
      readFileSync(join(instance.wikiRoot, 'wiki/notes/observation.md'), 'utf8'),
    ).toContain('Corrected by hand');
    // Reconciliation proposals carry no source
    const row = instance.db.db.select().from(proposals).all().at(-1);
    expect(row?.sourceId).toBeNull();
    expect(row?.status).toBe('auto_applied');
  });

  it('refuses to rewrite the authoritative page', async () => {
    fixture = await seededWithHumanEdit();
    const planner = new FakePlanner(() => ({
      edits: [
        {
          pagePath: 'wiki/notes/observation.md',
          content: '---\ntype: note\nsensitivity: internal\n---\n\nAgent knows better.\n',
        },
      ],
      confidence: 0.99,
      rationale: 'Overwrite the human',
    }));
    await expect(
      runReconciliation(fixture.instance, planner, 'wiki/notes/observation.md'),
    ).rejects.toThrow(/may not rewrite the authoritative page/);
  });

  it('queues low-confidence reconciliations for review', async () => {
    fixture = await seededWithHumanEdit();
    const { instance } = fixture;
    const planner = new FakePlanner(() => ({
      edits: [{ pagePath: 'wiki/meta/home.md', content: homePage('observation') }],
      confidence: 0.2,
      rationale: 'Unsure how to reconcile',
    }));
    const result = await runReconciliation(instance, planner, 'wiki/notes/observation.md');
    expect(result.outcome).toBe('queued');
    const pending = listPendingProposals(instance);
    expect(pending).toHaveLength(1);
    expect(pending[0]?.sourceRef).toBe('(reconciliation)');
  });

  it('runs through the job queue, deduped per page', async () => {
    fixture = await seededWithHumanEdit();
    const { instance } = fixture;
    const first = enqueueReconciliation(instance.db.db, 'wiki/notes/observation.md');
    const second = enqueueReconciliation(instance.db.db, 'wiki/notes/observation.md');
    expect(second).toEqual({ jobId: first.jobId, deduped: true });

    const planner = new FakePlanner(() => ({ edits: [], confidence: 1, rationale: 'none' }));
    const runner = new JobRunner(instance.db.db, {
      reconcile: reconcileJobHandler(instance, planner),
    });
    while (await runner.runOnce()) {
      // drain
    }
    expect(planner.requests).toHaveLength(1);
    expect(
      instance.db.db.select().from(jobs).all().find((j) => j.jobId === first.jobId)?.status,
    ).toBe('completed');
  });
});
