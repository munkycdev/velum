/**
 * Live updates for the client, read off the event log rather than pushed from
 * call sites. Two reasons, both structural: every deterministic mutation
 * already appends to the log (Stage 1 discipline), and changes made by *other*
 * processes — the CLI, an MCP client, a second window — reach the client the
 * same way. The client sees the substrate, not one process's notifications.
 */

import { gt, sql } from 'drizzle-orm';

import type { EngineDb } from '../db/connection.js';
import { events } from '../db/schema.js';

export interface StreamedEvent {
  /** Monotonic cursor (the event row's rowid); resume with ?after=. */
  seq: number;
  eventId: string;
  kind: string;
  subjectId: string | null;
  payload: unknown;
  occurredAt: string;
}

/** Events after a cursor, oldest first. */
export function eventsSince(db: EngineDb, after: number, limit = 200): StreamedEvent[] {
  const rows = db
    .select({
      seq: sql<number>`rowid`,
      eventId: events.eventId,
      kind: events.kind,
      subjectId: events.subjectId,
      payload: events.payload,
      occurredAt: events.occurredAt,
    })
    .from(events)
    .where(gt(sql`rowid`, after))
    .orderBy(sql`rowid`)
    .limit(limit)
    .all();
  return rows.map((row) => ({ ...row, payload: JSON.parse(row.payload) as unknown }));
}

/** The current head cursor, for a client that only wants what happens next. */
export function latestEventSeq(db: EngineDb): number {
  const row = db.select({ seq: sql<number>`COALESCE(MAX(rowid), 0)` }).from(events).get();
  return row?.seq ?? 0;
}
