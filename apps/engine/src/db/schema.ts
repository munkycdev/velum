/**
 * Drizzle schema — the SQLite side of the substrate (TechnicalDesign.md,
 * "Data Model"). Migrations generated from this file are the schema source
 * of truth. Conversations/messages/summaries arrive in Stage 4.
 *
 * Timestamps are ISO-8601 UTC strings; ids are UUIDs. Boring and readable.
 */

import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

/** The Source Registry. Rows are immutable after capture (triggers enforce it). */
export const sources = sqliteTable('sources', {
  sourceId: text('source_id').primaryKey(),
  /** Citation-facing reference, e.g. "journal/2026-08-01". Unique per instance. */
  sourceRef: text('source_ref').notNull().unique(),
  kind: text('kind').notNull(),
  acquisitionKind: text('acquisition_kind').notNull(),
  connectorId: text('connector_id'),
  windowStart: text('window_start'),
  windowEnd: text('window_end'),
  /** Path relative to the wiki root for file-backed sources; sqlite refs later. */
  contentLocation: text('content_location').notNull(),
  externalReference: text('external_reference'),
  /**
   * Optional sensitivity class carried by the source (validated against the
   * schema pack at registration). The column is generic; the values are pack
   * vocabulary — e.g. imports assign classes by path mapping.
   */
  sensitivity: text('sensitivity'),
  capturedAt: text('captured_at').notNull(),
});

/** The Citation Ledger: one row per [src: …] reference on a wiki page. */
export const citations = sqliteTable(
  'citations',
  {
    citationId: text('citation_id').primaryKey(),
    pagePath: text('page_path').notNull(),
    sourceId: text('source_id')
      .notNull()
      .references(() => sources.sourceId),
    fragment: text('fragment'),
    receipt: text('receipt'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [index('citations_page_path_idx').on(t.pagePath)],
);

/** The durable job queue. Semantics live in src/jobs/. */
export const jobs = sqliteTable(
  'jobs',
  {
    jobId: text('job_id').primaryKey(),
    type: text('type').notNull(),
    payload: text('payload').notNull(),
    status: text('status').notNull().default('pending'),
    dedupeKey: text('dedupe_key'),
    retryCount: integer('retry_count').notNull().default(0),
    maxRetries: integer('max_retries').notNull().default(3),
    lastError: text('last_error'),
    /** Earliest time the job may run; used for retry backoff. */
    nextRunAt: text('next_run_at'),
    claimedAt: text('claimed_at'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
    completedAt: text('completed_at'),
  },
  (t) => [
    // Dedupe: at most one *pending* job per (type, dedupe key).
    uniqueIndex('jobs_pending_dedupe_idx')
      .on(t.type, t.dedupeKey)
      .where(sql`status = 'pending' AND dedupe_key IS NOT NULL`),
    index('jobs_status_idx').on(t.status),
  ],
);

export const connectorCursors = sqliteTable('connector_cursors', {
  connectorId: text('connector_id').primaryKey(),
  cursor: text('cursor').notNull(),
  updatedAt: text('updated_at').notNull(),
});

/** Derived commitments. A task exists because a source says it does. */
export const tasks = sqliteTable('tasks', {
  taskId: text('task_id').primaryKey(),
  title: text('title').notNull(),
  actionState: text('action_state').notNull(),
  status: text('status').notNull().default('open'),
  sourceId: text('source_id')
    .notNull()
    .references(() => sources.sourceId),
  owner: text('owner'),
  audience: text('audience'),
  nextActionAt: text('next_action_at'),
  lastCheckedAt: text('last_checked_at'),
  cadence: text('cadence'),
  createdAt: text('created_at').notNull(),
  resolvedAt: text('resolved_at'),
});

/**
 * Write-gate proposals: an ingest job's proposed page edits, either
 * auto-applied (high confidence) or queued for user review.
 */
export const proposals = sqliteTable(
  'proposals',
  {
    proposalId: text('proposal_id').primaryKey(),
    /** Null for reconciliation proposals (triggered by a human edit, not a source). */
    sourceId: text('source_id').references(() => sources.sourceId),
    jobId: text('job_id'),
    /** pending | approved | rejected | auto_applied | apply_failed */
    status: text('status').notNull().default('pending'),
    confidence: real('confidence').notNull(),
    rationale: text('rationale').notNull(),
    /** JSON: Array<{ pagePath, content }> — full new page contents. */
    edits: text('edits').notNull(),
    /** JSON lint findings when an apply attempt failed mechanical lint. */
    lintFindings: text('lint_findings'),
    createdAt: text('created_at').notNull(),
    decidedAt: text('decided_at'),
    appliedCommit: text('applied_commit'),
  },
  (t) => [index('proposals_status_idx').on(t.status)],
);

/** The mutation log. Append-only (triggers enforce it). */
export const events = sqliteTable(
  'events',
  {
    eventId: text('event_id').primaryKey(),
    kind: text('kind').notNull(),
    subjectId: text('subject_id'),
    payload: text('payload').notNull(),
    occurredAt: text('occurred_at').notNull(),
  },
  (t) => [index('events_kind_idx').on(t.kind)],
);
