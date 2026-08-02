/**
 * Exit-criterion suite: the job runner survives kill/restart mid-job without
 * loss or double-processing, plus the full durable-queue semantics (claiming,
 * retry with backoff, stale reclamation, dedupe, retention).
 */

import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import { openDatabase, type DatabaseHandle } from '../../src/db/connection.js';
import { listEvents } from '../../src/db/events.js';
import {
  claimNextJob,
  completeJob,
  enqueueJob,
  failJob,
  getJob,
  purgeCompletedJobs,
  reclaimStaleJobs,
} from '../../src/jobs/queue.js';
import { JobRunner } from '../../src/jobs/runner.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

function freshDb(): { handle: DatabaseHandle; dir: string } {
  const dir = mkdtempSync(join(tmpdir(), 'velum-jobs-'));
  const handle = openDatabase(join(dir, 'velum.db'));
  cleanups.push(() => {
    handle.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return { handle, dir };
}

describe('queue semantics', () => {
  it('claims by status check — a job cannot be claimed twice', () => {
    const { handle } = freshDb();
    enqueueJob(handle.db, 'ingest', { n: 1 });
    const first = claimNextJob(handle.db);
    expect(first?.status).toBe('processing');
    expect(claimNextJob(handle.db)).toBeUndefined();
  });

  it('completed jobs are never re-claimed', () => {
    const { handle } = freshDb();
    enqueueJob(handle.db, 'ingest', {});
    const job = claimNextJob(handle.db)!;
    completeJob(handle.db, job.jobId);
    expect(claimNextJob(handle.db)).toBeUndefined();
    expect(getJob(handle.db, job.jobId)?.status).toBe('completed');
  });

  it('retries with exponential backoff and respects nextRunAt', () => {
    const { handle } = freshDb();
    const t0 = Date.now();
    const { jobId } = enqueueJob(handle.db, 'ingest', {});
    const job = claimNextJob(handle.db, t0)!;
    expect(failJob(handle.db, job, 'boom', { backoffBaseMs: 10_000 }, t0)).toBe('retrying');

    // Not due yet
    expect(claimNextJob(handle.db, t0 + 5_000)).toBeUndefined();
    // Due after the backoff
    const retried = claimNextJob(handle.db, t0 + 10_000);
    expect(retried?.jobId).toBe(jobId);
    expect(retried?.retryCount).toBe(1);

    // Second failure doubles the backoff
    expect(failJob(handle.db, retried!, 'boom again', { backoffBaseMs: 10_000 }, t0)).toBe(
      'retrying',
    );
    expect(claimNextJob(handle.db, t0 + 15_000)).toBeUndefined();
    expect(claimNextJob(handle.db, t0 + 20_000)?.retryCount).toBe(2);
  });

  it('parks the job as failed after maxRetries', () => {
    const { handle } = freshDb();
    const { jobId } = enqueueJob(handle.db, 'ingest', {}, { maxRetries: 1 });
    const t0 = Date.now();
    failJob(handle.db, claimNextJob(handle.db, t0)!, 'first', { backoffBaseMs: 0 }, t0);
    failJob(handle.db, claimNextJob(handle.db, t0)!, 'second', { backoffBaseMs: 0 }, t0);
    const job = getJob(handle.db, jobId);
    expect(job?.status).toBe('failed');
    expect(job?.lastError).toBe('second');
    expect(claimNextJob(handle.db, t0)).toBeUndefined();
    expect(listEvents(handle.db, 'job_failed')).toHaveLength(1);
  });

  it('dedupes pending jobs per (type, dedupeKey) and frees the slot afterwards', () => {
    const { handle } = freshDb();
    const first = enqueueJob(handle.db, 'ingest', {}, { dedupeKey: 'source-1' });
    const second = enqueueJob(handle.db, 'ingest', {}, { dedupeKey: 'source-1' });
    expect(second).toEqual({ jobId: first.jobId, deduped: true });
    // Different key or type is not deduped
    expect(enqueueJob(handle.db, 'ingest', {}, { dedupeKey: 'source-2' }).deduped).toBe(false);
    expect(enqueueJob(handle.db, 'lint', {}, { dedupeKey: 'source-1' }).deduped).toBe(false);

    completeJob(handle.db, claimNextJob(handle.db)!.jobId);
    expect(enqueueJob(handle.db, 'ingest', {}, { dedupeKey: 'source-1' }).deduped).toBe(false);
  });

  it('reclaims stale processing jobs, counting a failed attempt', () => {
    const { handle } = freshDb();
    const { jobId } = enqueueJob(handle.db, 'ingest', {});
    const t0 = Date.now();
    claimNextJob(handle.db, t0);

    // Before the threshold nothing is reclaimed
    expect(reclaimStaleJobs(handle.db, 60_000, t0 + 30_000)).toBe(0);
    expect(reclaimStaleJobs(handle.db, 60_000, t0 + 61_000)).toBe(1);

    const job = getJob(handle.db, jobId);
    expect(job?.status).toBe('pending');
    expect(job?.retryCount).toBe(1);
    expect(listEvents(handle.db, 'job_reclaimed')).toHaveLength(1);
  });

  it('purges completed jobs past the retention window only', () => {
    const { handle } = freshDb();
    const { jobId } = enqueueJob(handle.db, 'ingest', {});
    completeJob(handle.db, claimNextJob(handle.db)!.jobId);
    const now = Date.now();
    expect(purgeCompletedJobs(handle.db, 60_000, now)).toBe(0);
    expect(purgeCompletedJobs(handle.db, 0, now + 1_000)).toBe(1);
    expect(getJob(handle.db, jobId)).toBeUndefined();
  });
});

describe('job runner', () => {
  it('processes jobs through handlers and records events', async () => {
    const { handle } = freshDb();
    const seen: unknown[] = [];
    enqueueJob(handle.db, 'echo', { value: 42 });
    const runner = new JobRunner(handle.db, {
      echo: (payload) => {
        seen.push(payload);
      },
    });
    expect(await runner.runOnce()).toBe(true);
    expect(await runner.runOnce()).toBe(false);
    expect(seen).toEqual([{ value: 42 }]);
    expect(listEvents(handle.db, 'job_completed')).toHaveLength(1);
  });

  it('leaves job types it cannot handle for a runner that can', async () => {
    const { handle } = freshDb();
    // An engine process without an AI provider has no ingest handler; those
    // jobs must wait, not fail.
    const { jobId } = enqueueJob(handle.db, 'ingest', {});
    const withoutHandler = new JobRunner(handle.db, {});
    expect(await withoutHandler.runOnce()).toBe(false);
    expect(getJob(handle.db, jobId)?.status).toBe('pending');

    let ran = 0;
    const withHandler = new JobRunner(handle.db, {
      ingest: () => {
        ran += 1;
      },
    });
    expect(await withHandler.runOnce()).toBe(true);
    expect(ran).toBe(1);
    expect(getJob(handle.db, jobId)?.status).toBe('completed');
  });

  it('claims only the job types it has handlers for', async () => {
    const { handle } = freshDb();
    enqueueJob(handle.db, 'ingest', {});
    const wanted = enqueueJob(handle.db, 'reconcile', {});
    const seen: string[] = [];
    const runner = new JobRunner(handle.db, {
      reconcile: (_payload, job) => {
        seen.push(job.jobId);
      },
    });
    expect(await runner.runOnce()).toBe(true);
    expect(await runner.runOnce()).toBe(false);
    expect(seen).toEqual([wanted.jobId]);
  });

  it('retries a throwing handler until it succeeds', async () => {
    const { handle } = freshDb();
    enqueueJob(handle.db, 'flaky', {});
    let attempts = 0;
    const runner = new JobRunner(
      handle.db,
      {
        flaky: () => {
          attempts += 1;
          if (attempts < 3) throw new Error(`attempt ${attempts} failed`);
        },
      },
      { backoffBaseMs: 0 },
    );
    while (await runner.runOnce()) {
      // drain
    }
    expect(attempts).toBe(3);
    expect(listEvents(handle.db, 'job_retried')).toHaveLength(2);
    expect(listEvents(handle.db, 'job_completed')).toHaveLength(1);
  });

  it('survives an in-process abandon/restart without loss or double-processing', async () => {
    const { handle } = freshDb();
    enqueueJob(handle.db, 'work', {});

    // "Crash": a claim happens and the claimant disappears mid-job.
    expect(claimNextJob(handle.db)?.status).toBe('processing');

    // "Restart": a new runner reclaims past the stale threshold and finishes.
    let executions = 0;
    const restarted = new JobRunner(
      handle.db,
      {
        work: () => {
          executions += 1;
        },
      },
      { staleAfterMs: 0, backoffBaseMs: 0 },
    );
    expect(await restarted.runOnce()).toBe(true);
    expect(executions).toBe(1);
    expect(listEvents(handle.db, 'job_completed')).toHaveLength(1);
    expect(await restarted.runOnce()).toBe(false);
    expect(executions).toBe(1);
  });

  it('survives a killed worker process mid-job without loss or double-processing', async () => {
    const { handle, dir } = freshDb();
    const dbPath = join(dir, 'velum.db');
    const markerPath = join(dir, 'claimed.marker');
    const donePath = join(dir, 'done.log');
    enqueueJob(handle.db, 'test_sleep', {});

    // Spawn a real worker process; it claims the job, writes the marker, hangs.
    const engineRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
    const worker = spawn(
      process.execPath,
      ['--import', 'tsx', join('tests', 'helpers', 'job-worker.ts'), dbPath, markerPath],
      { cwd: engineRoot, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NODE_OPTIONS: '' } },
    );
    let workerOutput = '';
    worker.stdout.on('data', (chunk: Buffer) => (workerOutput += chunk.toString()));
    worker.stderr.on('data', (chunk: Buffer) => (workerOutput += chunk.toString()));
    let exited = false;
    worker.on('exit', () => {
      exited = true;
    });
    const deadline = Date.now() + 20_000;
    while (!existsSync(markerPath)) {
      if (exited || Date.now() > deadline) {
        worker.kill();
        throw new Error(
          `worker ${exited ? 'exited early' : 'never claimed the job'}: ${workerOutput}`,
        );
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    // Kill mid-job.
    const exitPromise = new Promise<void>((resolve) => {
      if (exited) resolve();
      else worker.on('exit', () => resolve());
    });
    worker.kill('SIGKILL');
    await exitPromise;

    const midFlight = handle.db.select().from((await import('../../src/db/schema.js')).jobs).all();
    expect(midFlight[0]?.status).toBe('processing');

    // Restart: a fresh runner reclaims and completes exactly once.
    const runner = new JobRunner(
      handle.db,
      {
        test_sleep: () => {
          appendFileSync(donePath, 'done\n', 'utf8');
        },
      },
      { staleAfterMs: 0, backoffBaseMs: 0 },
    );
    expect(await runner.runOnce()).toBe(true);
    expect(readFileSync(donePath, 'utf8')).toBe('done\n');
    expect(getJob(handle.db, midFlight[0]!.jobId)?.status).toBe('completed');
    expect(listEvents(handle.db, 'job_completed')).toHaveLength(1);
    expect(await runner.runOnce()).toBe(false);
    expect(readFileSync(donePath, 'utf8')).toBe('done\n');
  });

  it('start/stop polling loop drains the queue', async () => {
    const { handle } = freshDb();
    enqueueJob(handle.db, 'tick', {});
    enqueueJob(handle.db, 'tick', {});
    let ticks = 0;
    const runner = new JobRunner(
      handle.db,
      {
        tick: () => {
          ticks += 1;
        },
      },
      { pollIntervalMs: 10 },
    );
    runner.start();
    const deadline = Date.now() + 5_000;
    while (ticks < 2 && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await runner.stop();
    expect(ticks).toBe(2);
  });
});
