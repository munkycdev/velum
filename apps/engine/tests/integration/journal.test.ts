import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';

import { jobs } from '../../src/db/schema.js';
import { captureJournal, JournalCaptureError } from '../../src/journal/capture.js';
import { createFixtureInstance, type FixtureInstance } from '../helpers/instance.js';

let fixture: FixtureInstance | undefined;

afterEach(() => {
  fixture?.cleanup();
  fixture = undefined;
});

describe('journal capture', () => {
  it('registers the entry and enqueues its ingest in the same act', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    const captured = await captureJournal(instance, {
      content: '# Today\n\nShipped the substrate.\n',
      date: '2026-08-02',
    });
    expect(captured.sourceRef).toBe('journal/2026-08-02');
    expect(
      readFileSync(join(instance.wikiRoot, 'sources/journal/2026-08-02.md'), 'utf8'),
    ).toContain('Shipped the substrate');

    // Capture-triggered ingest: the job exists without any further step
    const job = instance.db.db.select().from(jobs).where(eq(jobs.jobId, captured.jobId)).get();
    expect(job?.type).toBe('ingest');
    expect(job?.status).toBe('pending');
    expect(JSON.parse(job?.payload ?? '{}')).toMatchObject({ sourceId: captured.sourceId });
  });

  it('suffixes further entries on the same day', async () => {
    fixture = await createFixtureInstance();
    const { instance } = fixture;
    await captureJournal(instance, { content: 'first', date: '2026-08-02' });
    const second = await captureJournal(instance, { content: 'second', date: '2026-08-02' });
    const third = await captureJournal(instance, { content: 'third', date: '2026-08-02' });
    expect(second.sourceRef).toBe('journal/2026-08-02-2');
    expect(third.sourceRef).toBe('journal/2026-08-02-3');
  });

  it('rejects empty entries and malformed dates', async () => {
    fixture = await createFixtureInstance();
    await expect(
      captureJournal(fixture.instance, { content: '   ' }),
    ).rejects.toThrow(JournalCaptureError);
    await expect(
      captureJournal(fixture.instance, { content: 'x', date: 'Aug 2' }),
    ).rejects.toThrow(JournalCaptureError);
  });
});
