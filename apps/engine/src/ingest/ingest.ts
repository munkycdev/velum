/**
 * Ingest — the contract: given one source, integrate its content into the
 * relevant wiki pages, through the write gate. High-confidence plans
 * auto-apply; low-confidence or gate-rejected plans queue for user review.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { eq } from 'drizzle-orm';

import { appendEvent } from '../db/events.js';
import { proposals, sources } from '../db/schema.js';
import type { Instance } from '../instance/instance.js';
import { enqueueJob, type EnqueueResult } from '../jobs/queue.js';
import { applyEdits } from '../wiki/write-gate.js';
import { validatePlan, type IngestPlanner, type IngestPlanRequest } from './planner.js';
import type { EngineDb } from '../db/connection.js';
import { newId, nowIso } from '../util.js';

/** Plans at or above this confidence auto-apply; below, they queue for review. */
export const AUTO_APPLY_CONFIDENCE = 0.8;

export type IngestOutcome =
  | { outcome: 'auto_applied'; proposalId: string; commit: string }
  | { outcome: 'queued'; proposalId: string }
  | { outcome: 'queued_gate_rejected'; proposalId: string; reason: string };

export interface IngestOptions {
  jobId?: string;
  mode?: 'ingest' | 'reconcile';
  authoritativePagePath?: string;
}

export class IngestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IngestError';
  }
}

/** Enqueue an ingest job for a source; deduped per source while pending. */
export function enqueueIngest(
  db: EngineDb,
  sourceId: string,
  options: { mode?: 'ingest' | 'reconcile'; authoritativePagePath?: string } = {},
): EnqueueResult {
  return enqueueJob(
    db,
    'ingest',
    { sourceId, mode: options.mode ?? 'ingest', authoritativePagePath: options.authoritativePagePath },
    { dedupeKey: `${options.mode ?? 'ingest'}:${sourceId}` },
  );
}

/** Job-runner handler for the "ingest" job type. */
export function ingestJobHandler(
  instance: Instance,
  planner: IngestPlanner,
): (payload: unknown, job: { jobId: string }) => Promise<void> {
  return async (payload, job) => {
    const parsed = payload as {
      sourceId: string;
      mode?: 'ingest' | 'reconcile';
      authoritativePagePath?: string;
    };
    await runIngest(instance, planner, parsed.sourceId, {
      jobId: job.jobId,
      ...(parsed.mode !== undefined ? { mode: parsed.mode } : {}),
      ...(parsed.authoritativePagePath !== undefined
        ? { authoritativePagePath: parsed.authoritativePagePath }
        : {}),
    });
  };
}

export async function runIngest(
  instance: Instance,
  planner: IngestPlanner,
  sourceId: string,
  options: IngestOptions = {},
): Promise<IngestOutcome> {
  const source = instance.db.db
    .select()
    .from(sources)
    .where(eq(sources.sourceId, sourceId))
    .get();
  if (source === undefined) {
    throw new IngestError(`unknown source: ${sourceId}`);
  }
  const content = readFileSync(join(instance.wikiRoot, source.contentLocation), 'utf8');

  const request: IngestPlanRequest = {
    wikiRoot: instance.wikiRoot,
    pack: instance.pack,
    source: {
      sourceId: source.sourceId,
      sourceRef: source.sourceRef,
      kind: source.kind,
      content,
    },
    mode: options.mode ?? 'ingest',
    ...(options.authoritativePagePath !== undefined
      ? { authoritativePagePath: options.authoritativePagePath }
      : {}),
  };
  const plan = await planner.planIntegration(request);
  validatePlan(plan);

  const proposalId = newId();
  const db = instance.db.db;
  db.insert(proposals)
    .values({
      proposalId,
      sourceId,
      jobId: options.jobId ?? null,
      confidence: plan.confidence,
      rationale: plan.rationale,
      edits: JSON.stringify(plan.edits),
      createdAt: nowIso(),
    })
    .run();

  if (plan.confidence < AUTO_APPLY_CONFIDENCE) {
    appendEvent(db, {
      kind: 'ingest_queued',
      subjectId: proposalId,
      payload: { sourceRef: source.sourceRef, confidence: plan.confidence },
    });
    return { outcome: 'queued', proposalId };
  }

  const summary = plan.rationale.split('\n')[0] ?? '';
  const result = await applyEdits(
    instance,
    plan.edits,
    `ingest ${source.sourceRef}: ${summary}`,
  );
  const now = nowIso();
  if (result.applied) {
    db.update(proposals)
      .set({ status: 'auto_applied', decidedAt: now, appliedCommit: result.commit })
      .where(eq(proposals.proposalId, proposalId))
      .run();
    appendEvent(db, {
      kind: 'ingest_auto_applied',
      subjectId: proposalId,
      payload: { sourceRef: source.sourceRef, commit: result.commit },
    });
    return { outcome: 'auto_applied', proposalId, commit: result.commit };
  }

  // Gate rejected a confident plan — conflicting integration; a human decides.
  db.update(proposals)
    .set({ lintFindings: JSON.stringify(result.findings) })
    .where(eq(proposals.proposalId, proposalId))
    .run();
  appendEvent(db, {
    kind: 'ingest_queued',
    subjectId: proposalId,
    payload: { sourceRef: source.sourceRef, gateRejected: true, reason: result.reason },
  });
  return { outcome: 'queued_gate_rejected', proposalId, reason: result.reason };
}
