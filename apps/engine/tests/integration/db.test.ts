import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { openDatabase, type DatabaseHandle } from '../../src/db/connection.js';
import { appendEvent, listEvents } from '../../src/db/events.js';
import { citations, events, sources } from '../../src/db/schema.js';
import { newId, nowIso } from '../../src/util.js';

const cleanups: Array<() => void> = [];

function freshDb(): DatabaseHandle {
  const dir = mkdtempSync(join(tmpdir(), 'velum-db-'));
  const handle = openDatabase(join(dir, 'velum.db'));
  cleanups.push(() => {
    handle.close();
    rmSync(dir, { recursive: true, force: true });
  });
  return handle;
}

afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

function insertSource(handle: DatabaseHandle, sourceRef = 'journal/2026-08-01'): string {
  const sourceId = newId();
  handle.db
    .insert(sources)
    .values({
      sourceId,
      sourceRef,
      kind: 'journal',
      acquisitionKind: 'raw_item',
      contentLocation: 'sources/journal/2026-08-01.md',
      capturedAt: nowIso(),
    })
    .run();
  return sourceId;
}

describe('migrations', () => {
  it('apply cleanly to a fresh database file', () => {
    const handle = freshDb();
    const tables = handle.sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all()
      .map((row) => (row as { name: string }).name);
    for (const expected of [
      'sources',
      'citations',
      'jobs',
      'connector_cursors',
      'tasks',
      'events',
    ]) {
      expect(tables).toContain(expected);
    }
  });

  it('are idempotent on reopen', () => {
    const dir = mkdtempSync(join(tmpdir(), 'velum-db-'));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
    const dbPath = join(dir, 'velum.db');
    const first = openDatabase(dbPath);
    insertSource(first);
    first.close();
    const second = openDatabase(dbPath);
    cleanups.push(() => second.close());
    expect(second.db.select().from(sources).all()).toHaveLength(1);
  });
});

describe('source immutability (database-enforced)', () => {
  it('rejects UPDATE on sources', () => {
    const handle = freshDb();
    insertSource(handle);
    expect(() =>
      handle.sqlite.prepare("UPDATE sources SET kind = 'imported'").run(),
    ).toThrow(/sources are immutable/);
  });

  it('rejects DELETE on sources', () => {
    const handle = freshDb();
    insertSource(handle);
    expect(() => handle.sqlite.prepare('DELETE FROM sources').run()).toThrow(
      /sources are immutable/,
    );
  });

  it('rejects a duplicate source ref', () => {
    const handle = freshDb();
    insertSource(handle, 'journal/2026-08-01');
    expect(() => insertSource(handle, 'journal/2026-08-01')).toThrow(/UNIQUE/);
  });
});

describe('event log', () => {
  it('appends and lists events in order', () => {
    const handle = freshDb();
    appendEvent(handle.db, { kind: 'source_registered', subjectId: 'a', payload: { n: 1 } });
    appendEvent(handle.db, { kind: 'job_enqueued', subjectId: 'b' });
    const all = listEvents(handle.db);
    expect(all).toHaveLength(2);
    expect(all[0]?.kind).toBe('source_registered');
    expect(all[0]?.payload).toEqual({ n: 1 });
    expect(listEvents(handle.db, 'job_enqueued')).toHaveLength(1);
  });

  it('is append-only: UPDATE and DELETE are rejected', () => {
    const handle = freshDb();
    appendEvent(handle.db, { kind: 'source_registered' });
    expect(() =>
      handle.sqlite.prepare("UPDATE events SET kind = 'other'").run(),
    ).toThrow(/append-only/);
    expect(() => handle.sqlite.prepare('DELETE FROM events').run()).toThrow(
      /append-only/,
    );
    expect(handle.db.select().from(events).all()).toHaveLength(1);
  });
});

describe('referential integrity', () => {
  it('rejects citations pointing at unregistered sources', () => {
    const handle = freshDb();
    expect(() =>
      handle.db
        .insert(citations)
        .values({
          citationId: newId(),
          pagePath: 'wiki/themes/example.md',
          sourceId: 'missing',
          createdAt: nowIso(),
        })
        .run(),
    ).toThrow(/FOREIGN KEY/);
  });
});

describe('job dedupe index', () => {
  it('allows one pending job per (type, dedupe key) and frees the slot on completion', () => {
    const handle = freshDb();
    const insertJob = (status: string) =>
      handle.sqlite
        .prepare(
          `INSERT INTO jobs (job_id, type, payload, status, dedupe_key, created_at, updated_at)
           VALUES (?, 'ingest', '{}', ?, 'source-1', ?, ?)`,
        )
        .run(newId(), status, nowIso(), nowIso());

    insertJob('pending');
    expect(() => insertJob('pending')).toThrow(/UNIQUE/);

    handle.sqlite.prepare("UPDATE jobs SET status = 'completed'").run();
    expect(() => insertJob('pending')).not.toThrow();
  });
});
