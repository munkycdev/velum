/**
 * Durable job queue primitives (TechnicalDesign.md "jobs"): claim by status
 * check (no double processing), retry with exponential backoff to a max,
 * stale-job reclamation, dedupe via the pending-only unique index, and a
 * completed-job retention window. All state lives in SQLite, which is what
 * makes kill/restart survivable — better-sqlite3 statements are atomic.
 */

import { and, eq, lte, sql } from 'drizzle-orm';

import type { EngineDb } from '../db/connection.js';
import { appendEvent } from '../db/events.js';
import { jobs } from '../db/schema.js';
import { newId, nowIso } from '../util.js';

export type JobRow = typeof jobs.$inferSelect;

export interface EnqueueOptions {
  /** At most one pending job per (type, dedupeKey). */
  dedupeKey?: string;
  maxRetries?: number;
  /** ISO time before which the job must not run — the debounce mechanism. */
  notBefore?: string;
}

export interface EnqueueResult {
  jobId: string;
  /** True when an equivalent pending job already existed. */
  deduped: boolean;
}

export function enqueueJob(
  db: EngineDb,
  type: string,
  payload: unknown,
  options: EnqueueOptions = {},
): EnqueueResult {
  const jobId = newId();
  const now = nowIso();
  try {
    db.insert(jobs)
      .values({
        jobId,
        type,
        payload: JSON.stringify(payload ?? {}),
        dedupeKey: options.dedupeKey ?? null,
        maxRetries: options.maxRetries ?? 3,
        nextRunAt: options.notBefore ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  } catch (error) {
    if (options.dedupeKey !== undefined && /UNIQUE/.test((error as Error).message)) {
      const existing = db
        .select()
        .from(jobs)
        .where(
          and(
            eq(jobs.type, type),
            eq(jobs.dedupeKey, options.dedupeKey),
            eq(jobs.status, 'pending'),
          ),
        )
        .get();
      if (existing !== undefined) {
        return { jobId: existing.jobId, deduped: true };
      }
    }
    throw error;
  }
  appendEvent(db, { kind: 'job_enqueued', subjectId: jobId, payload: { type } });
  return { jobId, deduped: false };
}

/**
 * Atomically claim the next due pending job. A single UPDATE with a
 * status-guarded subselect: two concurrent claimants cannot get the same job.
 * With `types`, only jobs of those types are claimed (a runner never claims
 * work it has no handler for).
 */
export function claimNextJob(
  db: EngineDb,
  nowMs: number = Date.now(),
  types?: string[],
): JobRow | undefined {
  if (types !== undefined && types.length === 0) return undefined;
  const now = new Date(nowMs).toISOString();
  const typeFilter =
    types === undefined
      ? sql``
      : sql` AND type IN (${sql.join(
          types.map((t) => sql`${t}`),
          sql`, `,
        )})`;
  return db
    .update(jobs)
    .set({ status: 'processing', claimedAt: now, updatedAt: now })
    .where(
      and(
        eq(jobs.status, 'pending'),
        eq(
          jobs.jobId,
          sql`(SELECT job_id FROM jobs WHERE status = 'pending' AND (next_run_at IS NULL OR next_run_at <= ${now})${typeFilter} ORDER BY created_at, rowid LIMIT 1)`,
        ),
      ),
    )
    .returning()
    .get();
}

export function completeJob(db: EngineDb, jobId: string): void {
  const now = nowIso();
  const updated = db
    .update(jobs)
    .set({ status: 'completed', completedAt: now, updatedAt: now })
    .where(and(eq(jobs.jobId, jobId), eq(jobs.status, 'processing')))
    .returning()
    .get();
  if (updated === undefined) {
    throw new Error(`cannot complete job ${jobId}: not in processing state`);
  }
  appendEvent(db, { kind: 'job_completed', subjectId: jobId, payload: { type: updated.type } });
}

export interface FailureOptions {
  backoffBaseMs?: number;
}

/**
 * Record a failed attempt: retry with exponential backoff until maxRetries,
 * then park the job as failed.
 */
export function failJob(
  db: EngineDb,
  job: JobRow,
  errorMessage: string,
  options: FailureOptions = {},
  nowMs: number = Date.now(),
): 'retrying' | 'failed' {
  const backoffBaseMs = options.backoffBaseMs ?? 1_000;
  const retryCount = job.retryCount + 1;
  const now = new Date(nowMs).toISOString();

  if (retryCount > job.maxRetries) {
    db.update(jobs)
      .set({ status: 'failed', retryCount, lastError: errorMessage, updatedAt: now, claimedAt: null })
      .where(and(eq(jobs.jobId, job.jobId), eq(jobs.status, 'processing')))
      .run();
    appendEvent(db, {
      kind: 'job_failed',
      subjectId: job.jobId,
      payload: { type: job.type, error: errorMessage, retryCount },
    });
    return 'failed';
  }

  const nextRunAt = new Date(nowMs + backoffBaseMs * 2 ** (retryCount - 1)).toISOString();
  db.update(jobs)
    .set({
      status: 'pending',
      retryCount,
      lastError: errorMessage,
      nextRunAt,
      claimedAt: null,
      updatedAt: now,
    })
    .where(and(eq(jobs.jobId, job.jobId), eq(jobs.status, 'processing')))
    .run();
  appendEvent(db, {
    kind: 'job_retried',
    subjectId: job.jobId,
    payload: { type: job.type, error: errorMessage, retryCount, nextRunAt },
  });
  return 'retrying';
}

/**
 * Reclaim jobs stuck in processing past the threshold (a crashed or killed
 * worker). Counts as a failed attempt so a poison job cannot loop forever.
 */
export function reclaimStaleJobs(
  db: EngineDb,
  staleAfterMs: number,
  nowMs: number = Date.now(),
): number {
  const cutoff = new Date(nowMs - staleAfterMs).toISOString();
  const stale = db
    .select()
    .from(jobs)
    .where(and(eq(jobs.status, 'processing'), lte(jobs.claimedAt, cutoff)))
    .all();
  for (const job of stale) {
    appendEvent(db, { kind: 'job_reclaimed', subjectId: job.jobId, payload: { type: job.type } });
    failJob(db, job, 'reclaimed: processing past the stale threshold', { backoffBaseMs: 0 }, nowMs);
  }
  return stale.length;
}

/** Drop completed jobs older than the retention window. */
export function purgeCompletedJobs(
  db: EngineDb,
  retentionMs: number,
  nowMs: number = Date.now(),
): number {
  const cutoff = new Date(nowMs - retentionMs).toISOString();
  const result = db
    .delete(jobs)
    .where(and(eq(jobs.status, 'completed'), lte(jobs.completedAt, cutoff)))
    .run();
  return result.changes;
}

export function getJob(db: EngineDb, jobId: string): JobRow | undefined {
  return db.select().from(jobs).where(eq(jobs.jobId, jobId)).get();
}
