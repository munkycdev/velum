/**
 * Child-process worker for the kill/restart durability test. Claims the one
 * queued "test_sleep" job, writes a marker file so the parent knows the job is
 * mid-flight, then hangs until killed.
 */

import { writeFileSync } from 'node:fs';

import { openDatabase } from '../../src/db/connection.js';
import { JobRunner } from '../../src/jobs/runner.js';

const [dbPath, markerPath] = process.argv.slice(2);
if (dbPath === undefined || markerPath === undefined) {
  throw new Error('usage: job-worker <dbPath> <markerPath>');
}

const handle = openDatabase(dbPath);
const runner = new JobRunner(handle.db, {
  test_sleep: async () => {
    writeFileSync(markerPath, 'claimed', 'utf8');
    // Hang forever; the parent kills this process mid-job.
    await new Promise(() => undefined);
  },
});

void runner.runOnce();
