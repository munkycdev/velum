/**
 * Ingest contract tests (TESTING.md "Agentic Job Tests"): with a faked model,
 * verify the harness — schema pack loaded, proposals routed by confidence,
 * citations registered, git committed, mechanical lint invoked on output.
 */

import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';

import { listEvents } from '../../src/db/events.js';
import { citations, proposals } from '../../src/db/schema.js';
import { IngestPlanError } from '../../src/ingest/planner.js';
import {
  enqueueIngest,
  ingestJobHandler,
  runIngest,
} from '../../src/ingest/ingest.js';
import { JobRunner } from '../../src/jobs/runner.js';
import { lintInstance } from '../../src/lint/lint.js';
import {
  approveProposal,
  inspectProposal,
  listPendingProposals,
  rejectProposal,
  ReviewError,
} from '../../src/review/queue.js';
import { FakePlanner, validPlan } from '../helpers/fake-planner.js';
import { createFixtureInstance, type FixtureInstance } from '../helpers/instance.js';

let fixture: FixtureInstance | undefined;

afterEach(() => {
  fixture?.cleanup();
  fixture = undefined;
});

describe('ingest — contract with the planner seam', () => {
  it('passes the schema pack and source content to the planner', async () => {
    fixture = await createFixtureInstance();
    const planner = new FakePlanner(() => validPlan(0.95));
    await runIngest(fixture.instance, planner, fixture.sourceId);

    expect(planner.requests).toHaveLength(1);
    const request = planner.requests[0]!;
    expect(request.pack.name).toBe('fixture-pack');
    expect(request.source.sourceRef).toBe('journal/2026-08-01');
    expect(request.source.content).toContain('Cache change');
    expect(request.mode).toBe('ingest');
  });

  it('auto-applies high-confidence plans: commit, citations, lint-clean wiki', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    const outcome = await runIngest(
      instance,
      new FakePlanner(() => validPlan(0.9)),
      fixture.sourceId,
    );
    expect(outcome.outcome).toBe('auto_applied');

    const log = await instance.git.log();
    expect(log.latest?.message).toContain('ingest journal/2026-08-01');
    expect(lintInstance(instance)).toEqual([]);
    expect(
      instance.db.db
        .select()
        .from(citations)
        .where(eq(citations.sourceId, fixture.sourceId))
        .all().length,
    ).toBeGreaterThan(0);
    expect(listEvents(instance.db.db, 'ingest_auto_applied')).toHaveLength(1);

    const row = instance.db.db.select().from(proposals).all()[0];
    expect(row?.status).toBe('auto_applied');
    expect(row?.appliedCommit).toBeTruthy();
  });

  it('queues low-confidence plans for review without touching the wiki', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    const outcome = await runIngest(
      instance,
      new FakePlanner(() => validPlan(0.4)),
      fixture.sourceId,
    );
    expect(outcome.outcome).toBe('queued');
    expect(existsSync(join(instance.wikiRoot, 'wiki/notes/observation.md'))).toBe(false);
    expect((await instance.git.log()).latest?.message).toBe(
      'register source journal/2026-08-01',
    );

    const pending = listPendingProposals(instance);
    expect(pending).toHaveLength(1);
    expect(pending[0]?.sourceRef).toBe('journal/2026-08-01');
    expect(pending[0]?.confidence).toBe(0.4);
  });

  it('queues confident plans the write gate rejects, recording the findings', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    const outcome = await runIngest(
      instance,
      new FakePlanner(() => ({
        edits: [
          {
            pagePath: 'wiki/notes/bad.md',
            content: '---\ntype: note\nsensitivity: internal\n---\n\nUncited-source cite [src: journal/2099-01-01].\n',
          },
        ],
        confidence: 0.99,
        rationale: 'Confidently wrong',
      })),
      fixture.sourceId,
    );
    expect(outcome.outcome).toBe('queued_gate_rejected');
    expect(existsSync(join(instance.wikiRoot, 'wiki/notes/bad.md'))).toBe(false);
    const detail = inspectProposal(instance, listPendingProposals(instance)[0]!.proposalId);
    expect(detail.lintFindings?.some((f) => f.rule === 'citation')).toBe(true);
  });

  it('rejects malformed plans loudly', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    await expect(
      runIngest(
        instance,
        new FakePlanner(() => ({ edits: [], confidence: 0.9, rationale: 'empty' })),
        fixture.sourceId,
      ),
    ).rejects.toThrow(IngestPlanError);
    await expect(
      runIngest(
        instance,
        new FakePlanner(() => ({ ...validPlan(1.5) })),
        fixture.sourceId,
      ),
    ).rejects.toThrow(IngestPlanError);
  });
});

describe('review queue', () => {
  async function queuedProposal(): Promise<string> {
    fixture = await createFixtureInstance();
    await runIngest(
      fixture.instance,
      new FakePlanner(() => validPlan(0.3)),
      fixture.sourceId,
    );
    return listPendingProposals(fixture.instance)[0]!.proposalId;
  }

  it('inspect shows per-page before/after', async () => {
    const proposalId = await queuedProposal();
    const detail = inspectProposal(fixture!.instance, proposalId);
    expect(detail.diffs).toHaveLength(2);
    const note = detail.diffs.find((d) => d.pagePath === 'wiki/notes/observation.md');
    expect(note?.before).toBeNull();
    expect(note?.after).toContain('[src: journal/2026-08-01]');
  });

  it('approve applies through the gate and commits', async () => {
    const proposalId = await queuedProposal();
    const { instance } = fixture!;
    const decision = await approveProposal(instance, proposalId);
    expect(decision.decision).toBe('approved');
    expect(existsSync(join(instance.wikiRoot, 'wiki/notes/observation.md'))).toBe(true);
    expect((await instance.git.log()).latest?.message).toContain('(approved)');
    expect(lintInstance(instance)).toEqual([]);
    expect(listEvents(instance.db.db, 'proposal_approved')).toHaveLength(1);

    // Deciding twice fails loudly
    await expect(approveProposal(instance, proposalId)).rejects.toThrow(ReviewError);
    expect(() => rejectProposal(instance, proposalId)).toThrow(ReviewError);
  });

  it('reject records the decision and leaves the wiki untouched', async () => {
    const proposalId = await queuedProposal();
    const { instance } = fixture!;
    const decision = rejectProposal(instance, proposalId);
    expect(decision.decision).toBe('rejected');
    expect(existsSync(join(instance.wikiRoot, 'wiki/notes/observation.md'))).toBe(false);
    expect(listPendingProposals(instance)).toHaveLength(0);
    expect(listEvents(instance.db.db, 'proposal_rejected')).toHaveLength(1);
  });

  it('approve reports apply failure when the wiki changed under the proposal', async () => {
    const proposalId = await queuedProposal();
    const { instance } = fixture!;
    // The proposal's home page links only [[observation]]; sneak in a page
    // that the proposal would orphan… simplest conflict: a proposal whose
    // apply now introduces a finding. Overwrite home out-of-band with a link
    // target the proposal removes.
    const { writeFile } = await import('../helpers/fixtures.js');
    writeFile(
      instance.wikiRoot,
      'wiki/notes/other.md',
      '---\ntype: note\nsensitivity: internal\n---\n\nCited [src: journal/2026-08-01].\n',
    );
    writeFile(instance.wikiRoot, 'wiki/meta/home.md', '---\ntype: index\nsensitivity: internal\n---\n\n- [[other]]\n');
    await instance.git.add('.');
    await instance.git.commit('out-of-band edits');

    const decision = await approveProposal(instance, proposalId);
    // The proposal overwrites home.md, dropping the link to "other" → orphan
    expect(decision.decision).toBe('apply_failed');
    if (decision.decision === 'apply_failed') {
      expect(decision.findings.some((f) => f.rule === 'orphan')).toBe(true);
    }
    expect((await instance.git.status()).isClean()).toBe(true);
  });
});

describe('ingest via the job queue', () => {
  it('capture-triggered ingest runs through the runner with dedupe', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    const planner = new FakePlanner(() => validPlan(0.9));

    const first = enqueueIngest(instance.db.db, fixture.sourceId);
    const second = enqueueIngest(instance.db.db, fixture.sourceId);
    expect(second).toEqual({ jobId: first.jobId, deduped: true });

    const runner = new JobRunner(instance.db.db, {
      ingest: ingestJobHandler(instance, planner),
    });
    while (await runner.runOnce()) {
      // drain
    }
    expect(planner.requests).toHaveLength(1);
    expect(existsSync(join(instance.wikiRoot, 'wiki/notes/observation.md'))).toBe(true);
    expect(lintInstance(instance)).toEqual([]);
  });
});
