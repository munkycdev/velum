/**
 * The mutation log. Every deterministic mutation from any surface appends here
 * from day one (ImplementationPlan.md Stage 1). Consumers arrive in later
 * stages; the discipline starts now.
 */

import { eq, sql } from 'drizzle-orm';

import { newId, nowIso } from '../util.js';
import type { EngineDb } from './connection.js';
import { events } from './schema.js';

export interface EventInput {
  kind: string;
  subjectId?: string;
  payload?: unknown;
}

export interface EngineEvent {
  eventId: string;
  kind: string;
  subjectId: string | null;
  payload: unknown;
  occurredAt: string;
}

export function appendEvent(db: EngineDb, event: EventInput): string {
  const eventId = newId();
  db.insert(events)
    .values({
      eventId,
      kind: event.kind,
      subjectId: event.subjectId ?? null,
      payload: JSON.stringify(event.payload ?? {}),
      occurredAt: nowIso(),
    })
    .run();
  return eventId;
}

export function listEvents(db: EngineDb, kind?: string): EngineEvent[] {
  const query =
    kind === undefined
      ? db.select().from(events)
      : db.select().from(events).where(eq(events.kind, kind));
  // occurredAt has millisecond resolution, so ties are common; rowid is the
  // true append order.
  return query
    .orderBy(sql`rowid`)
    .all()
    .map((row) => ({ ...row, payload: JSON.parse(row.payload) as unknown }));
}
