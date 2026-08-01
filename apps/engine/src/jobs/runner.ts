/**
 * The job runner: polls the durable queue, executes registered handlers, and
 * applies the queue's failure semantics. Restartable by construction — all
 * state is in SQLite, so a killed runner's in-flight job is reclaimed by the
 * next one after the stale threshold.
 */

import type { EngineDb } from '../db/connection.js';
import {
  claimNextJob,
  completeJob,
  failJob,
  purgeCompletedJobs,
  reclaimStaleJobs,
  type JobRow,
} from './queue.js';

export type JobHandler = (payload: unknown, job: JobRow) => void | Promise<void>;

export interface JobRunnerOptions {
  pollIntervalMs?: number;
  staleAfterMs?: number;
  backoffBaseMs?: number;
  completedRetentionMs?: number;
}

const DEFAULTS: Required<JobRunnerOptions> = {
  pollIntervalMs: 500,
  staleAfterMs: 5 * 60_000,
  backoffBaseMs: 1_000,
  completedRetentionMs: 7 * 24 * 60 * 60_000,
};

export class JobRunner {
  private readonly options: Required<JobRunnerOptions>;
  private stopped = true;
  private loop: Promise<void> | undefined;

  constructor(
    private readonly db: EngineDb,
    private readonly handlers: Record<string, JobHandler>,
    options: JobRunnerOptions = {},
  ) {
    this.options = { ...DEFAULTS, ...options };
  }

  /**
   * Reclaim stale work, then claim and process at most one job.
   * Returns true when a job was processed (successfully or not).
   */
  async runOnce(nowMs: number = Date.now()): Promise<boolean> {
    reclaimStaleJobs(this.db, this.options.staleAfterMs, nowMs);
    purgeCompletedJobs(this.db, this.options.completedRetentionMs, nowMs);

    // Only claim job types this runner can actually handle.
    const job = claimNextJob(this.db, nowMs, Object.keys(this.handlers));
    if (job === undefined) return false;

    const handler = this.handlers[job.type];
    if (handler === undefined) {
      failJob(this.db, job, `no handler registered for job type "${job.type}"`, this.options);
      return true;
    }
    try {
      await handler(JSON.parse(job.payload) as unknown, job);
      completeJob(this.db, job.jobId);
    } catch (error) {
      failJob(this.db, job, (error as Error).message, this.options);
    }
    return true;
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.loop = (async () => {
      while (!this.stopped) {
        const processed = await this.runOnce();
        if (!processed) {
          await new Promise((resolve) => setTimeout(resolve, this.options.pollIntervalMs));
        }
      }
    })();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    await this.loop;
    this.loop = undefined;
  }
}
