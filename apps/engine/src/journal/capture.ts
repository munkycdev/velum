/**
 * Journal capture. Ingest is capture-triggered: registering the entry
 * enqueues its ingest job in the same act — the system has no
 * unintegrated-backlog state (TechnicalDesign.md design invariant).
 */

import { like } from 'drizzle-orm';

import { sources } from '../db/schema.js';
import type { Instance } from '../instance/instance.js';
import { enqueueIngest } from '../ingest/ingest.js';
import { registerSource } from '../sources/registry.js';

export interface CaptureJournalInput {
  content: string;
  /** ISO date (YYYY-MM-DD); defaults to today (UTC). */
  date?: string;
}

export interface CapturedJournal {
  sourceId: string;
  sourceRef: string;
  jobId: string;
}

export class JournalCaptureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'JournalCaptureError';
  }
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** journal/<date>, then journal/<date>-2, -3, … for further entries that day. */
function nextJournalRef(instance: Instance, date: string): string {
  const existing = new Set(
    instance.db.db
      .select({ sourceRef: sources.sourceRef })
      .from(sources)
      .where(like(sources.sourceRef, `journal/${date}%`))
      .all()
      .map((row) => row.sourceRef),
  );
  const base = `journal/${date}`;
  if (!existing.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const candidate = `${base}-${n}`;
    if (!existing.has(candidate)) return candidate;
  }
}

export async function captureJournal(
  instance: Instance,
  input: CaptureJournalInput,
): Promise<CapturedJournal> {
  if (input.content.trim().length === 0) {
    throw new JournalCaptureError('journal entry is empty');
  }
  const date = input.date ?? new Date().toISOString().slice(0, 10);
  if (!ISO_DATE.test(date)) {
    throw new JournalCaptureError(`invalid date ${JSON.stringify(input.date)}: expected YYYY-MM-DD`);
  }
  const sourceRef = nextJournalRef(instance, date);
  const registered = await registerSource(instance, {
    kind: 'journal',
    sourceRef,
    content: input.content,
  });
  const job = enqueueIngest(instance.db.db, registered.sourceId);
  return { sourceId: registered.sourceId, sourceRef, jobId: job.jobId };
}
