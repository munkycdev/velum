/**
 * Stage 2 exit criteria (docs/ImplementationPlan.md), exercised end to end
 * through the real surfaces — the API, the job runner, the write gate, and
 * the review queue — with the provider seam faked.
 */

import { afterEach, describe, expect, it } from 'vitest';

import { citations, jobs, proposals, sources } from '../../src/db/schema.js';
import { startEngine, type EngineRuntime } from '../../src/runtime.js';
import { ingestJobHandler } from '../../src/ingest/ingest.js';
import { JobRunner } from '../../src/jobs/runner.js';
import { lintInstance } from '../../src/lint/lint.js';
import {
  approveProposal,
  listPendingProposals,
  rejectProposal,
} from '../../src/review/queue.js';
import type { IngestPlanRequest } from '../../src/ingest/planner.js';
import { FakePlanner } from '../helpers/fake-planner.js';
import { homePage } from '../helpers/instance.js';
import { createFixtureInstance, type FixtureInstance } from '../helpers/instance.js';

let fixture: FixtureInstance | undefined;
let engine: EngineRuntime | undefined;

afterEach(async () => {
  await engine?.stop();
  engine = undefined;
  fixture?.cleanup();
  fixture = undefined;
});

/** A week of entries, as a person would actually write them. */
const WEEK: Array<[string, string]> = [
  ['2026-08-03', 'Kicked off the latency investigation. Cache change is the prime suspect.'],
  ['2026-08-04', 'Confirmed it: p99 doubled the day the cache change landed.'],
  ['2026-08-05', 'Rolled back in staging. Latency recovered within the hour.'],
  ['2026-08-06', 'Wrote up the incident. Jordan asked for a prevention plan by Friday.'],
  ['2026-08-07', 'Drafted the prevention plan: staged rollout plus a latency gate in CI.'],
  ['2026-08-08', 'Reviewed the plan with the team. Two objections, both about the gate.'],
  ['2026-08-09', 'Quiet day. Read about cache invalidation strategies.'],
];

/**
 * A planner that behaves like a real one for harness purposes: it accumulates
 * a themes page and an index, citing the source it was handed.
 */
function accumulatingPlanner(confidence = 0.95): FakePlanner {
  const distilled: string[] = [];
  return new FakePlanner((request: IngestPlanRequest) => {
    const ref = request.source!.sourceRef;
    const firstLine = request.source!.content.trim().split('\n').at(-1) ?? '';
    distilled.push(`- ${firstLine} [src: ${ref}]`);
    return {
      edits: [
        { pagePath: 'wiki/meta/home.md', content: homePage('latency-regression') },
        {
          pagePath: 'wiki/notes/latency-regression.md',
          content: `---
type: note
sensitivity: internal
---

# Latency regression

${distilled.join('\n')}
`,
        },
      ],
      confidence,
      rationale: `Integrated ${ref} into the latency-regression note`,
    };
  });
}

describe('Stage 2 exit criteria', () => {
  it('a week of journal entries produces a lint-clean, fully-cited wiki', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    const planner = accumulatingPlanner();
    engine = await startEngine(instance, { planner, watcher: { stabilityThresholdMs: 50 } });

    // Capture each entry over the real API, exactly as a client would
    for (const [date, text] of WEEK) {
      const res = await fetch(`http://127.0.0.1:${engine.server.port}/journal`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${engine.server.authToken}`,
        },
        body: JSON.stringify({ content: `# ${date}\n\n${text}\n`, date }),
      });
      expect(res.status).toBe(201);
    }

    // The runtime's job runner drains the capture-triggered ingests
    const deadline = Date.now() + 30_000;
    const unfinished = () =>
      instance.db.db
        .select()
        .from(jobs)
        .all()
        .filter((j) => j.status === 'pending' || j.status === 'processing').length;
    while ((unfinished() > 0 || planner.requests.length < WEEK.length) && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 50));
    }
    expect(planner.requests).toHaveLength(WEEK.length);
    expect(unfinished()).toBe(0);

    // Criterion: the wiki passes mechanical lint
    expect(lintInstance(instance)).toEqual([]);

    // Criterion: every claim's citation resolves to a real registered source
    const ledger = instance.db.db.select().from(citations).all();
    expect(ledger.length).toBe(WEEK.length);
    const knownSourceIds = new Set(
      instance.db.db.select().from(sources).all().map((s) => s.sourceId),
    );
    for (const row of ledger) {
      expect(knownSourceIds.has(row.sourceId)).toBe(true);
    }

    // Every entry is on the wiki, and every integration is its own commit
    const log = await instance.git.log();
    expect(log.all.filter((c) => c.message.startsWith('ingest journal/'))).toHaveLength(
      WEEK.length,
    );
    expect((await instance.git.status()).isClean()).toBe(true);
  });

  it('low-confidence integrations land in the review queue; approve and reject behave', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    const planner = accumulatingPlanner(0.35);
    const runner = new JobRunner(instance.db.db, {
      ingest: ingestJobHandler(instance, planner),
    });

    const { captureJournal } = await import('../../src/journal/capture.js');
    for (const [date, text] of WEEK.slice(0, 3)) {
      await captureJournal(instance, { content: `# ${date}\n\n${text}\n`, date });
    }
    while (await runner.runOnce()) {
      // drain
    }

    // Criterion: they queue rather than landing
    const pending = listPendingProposals(instance);
    expect(pending).toHaveLength(3);
    expect(lintInstance(instance)).toEqual([]); // nothing was written

    // Approving applies through the gate and leaves the wiki lint-clean
    const approved = await approveProposal(instance, pending[2]!.proposalId);
    expect(approved.decision).toBe('approved');
    expect(lintInstance(instance)).toEqual([]);
    expect((await instance.git.log()).latest?.message).toContain('(approved)');

    // Rejecting leaves the wiki exactly as it was
    const beforeReject = await instance.git.log();
    const rejected = rejectProposal(instance, pending[1]!.proposalId);
    expect(rejected.decision).toBe('rejected');
    expect((await instance.git.log()).latest?.hash).toBe(beforeReject.latest?.hash);

    // Decisions are recorded and the queue drains accordingly
    expect(listPendingProposals(instance)).toHaveLength(1);
    const statuses = instance.db.db
      .select()
      .from(proposals)
      .all()
      .map((p) => p.status)
      .sort();
    expect(statuses).toEqual(['approved', 'pending', 'rejected']);
  });
});
