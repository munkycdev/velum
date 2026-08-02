/**
 * Ingest — the contract: given one source, integrate its content into the
 * relevant wiki pages, through the write gate. High-confidence plans
 * auto-apply; low-confidence or gate-rejected plans queue for user review.
 *
 * Reconciliation is the same routing with a different trigger: a human edit
 * is authoritative and the rest of the wiki catches up.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { eq } from 'drizzle-orm';

import { appendEvent } from '../db/events.js';
import { proposals, sources } from '../db/schema.js';
import type { Instance } from '../instance/instance.js';
import { enqueueJob, type EnqueueResult } from '../jobs/queue.js';
import { applyEdits } from '../wiki/write-gate.js';
import {
  validatePlan,
  type IngestPlan,
  type IngestPlanner,
  type IngestPlanRequest,
} from './planner.js';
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
}

export class IngestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IngestError';
  }
}

/** Enqueue an ingest job for a source; deduped per source while pending. */
export function enqueueIngest(db: EngineDb, sourceId: string): EnqueueResult {
  return enqueueJob(db, 'ingest', { sourceId }, { dedupeKey: sourceId });
}

/** Enqueue a reconciliation for a human-edited page; deduped per page. */
export function enqueueReconciliation(db: EngineDb, pagePath: string): EnqueueResult {
  return enqueueJob(db, 'reconcile', { pagePath }, { dedupeKey: pagePath });
}

/** Job-runner handlers for the ingest and reconcile job types. */
export function ingestJobHandler(
  instance: Instance,
  planner: IngestPlanner,
): (payload: unknown, job: { jobId: string }) => Promise<void> {
  return async (payload, job) => {
    const { sourceId } = payload as { sourceId: string };
    await runIngest(instance, planner, sourceId, { jobId: job.jobId });
  };
}

export function reconcileJobHandler(
  instance: Instance,
  planner: IngestPlanner,
): (payload: unknown, job: { jobId: string }) => Promise<void> {
  return async (payload, job) => {
    const { pagePath } = payload as { pagePath: string };
    await runReconciliation(instance, planner, pagePath, { jobId: job.jobId });
  };
}

/** Shared confidence routing for a validated plan. */
async function routePlan(
  instance: Instance,
  plan: IngestPlan,
  context: { sourceId: string | null; label: string; jobId?: string },
): Promise<IngestOutcome> {
  const proposalId = newId();
  const db = instance.db.db;
  db.insert(proposals)
    .values({
      proposalId,
      sourceId: context.sourceId,
      jobId: context.jobId ?? null,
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
      payload: { label: context.label, confidence: plan.confidence },
    });
    return { outcome: 'queued', proposalId };
  }

  const summary = plan.rationale.split('\n')[0] ?? '';
  const result = await applyEdits(instance, plan.edits, `${context.label}: ${summary}`);
  const now = nowIso();
  if (result.applied) {
    db.update(proposals)
      .set({ status: 'auto_applied', decidedAt: now, appliedCommit: result.commit })
      .where(eq(proposals.proposalId, proposalId))
      .run();
    appendEvent(db, {
      kind: 'ingest_auto_applied',
      subjectId: proposalId,
      payload: { label: context.label, commit: result.commit },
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
    payload: { label: context.label, gateRejected: true, reason: result.reason },
  });
  return { outcome: 'queued_gate_rejected', proposalId, reason: result.reason };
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
    mode: 'ingest',
  };
  const plan = await planner.planIntegration(request);
  validatePlan(plan);
  return routePlan(instance, plan, {
    sourceId,
    label: `ingest ${source.sourceRef}`,
    ...(options.jobId !== undefined ? { jobId: options.jobId } : {}),
  });
}

/**
 * Reconciliation ingest: the human-edited page is authoritative; the planner
 * proposes updates bringing other pages in line. A plan that would touch the
 * authoritative page itself is rejected — humans are never overridden.
 */
export async function runReconciliation(
  instance: Instance,
  planner: IngestPlanner,
  pagePath: string,
  options: IngestOptions = {},
): Promise<IngestOutcome | { outcome: 'nothing_to_reconcile' }> {
  const full = join(instance.wikiRoot, pagePath);
  const request: IngestPlanRequest = {
    wikiRoot: instance.wikiRoot,
    pack: instance.pack,
    mode: 'reconcile',
    authoritativePagePath: pagePath,
    ...(existsSync(full) ? { authoritativeContent: readFileSync(full, 'utf8') } : {}),
  };
  const plan = await planner.planIntegration(request);
  if (plan.edits.length === 0) {
    // Nothing contradicts the edit — the common case.
    return { outcome: 'nothing_to_reconcile' };
  }
  validatePlan(plan);
  if (plan.edits.some((edit) => edit.pagePath === pagePath)) {
    throw new IngestError(
      `reconciliation may not rewrite the authoritative page ${pagePath}`,
    );
  }
  return routePlan(instance, plan, {
    sourceId: null,
    label: `reconcile ${pagePath}`,
    ...(options.jobId !== undefined ? { jobId: options.jobId } : {}),
  });
}
