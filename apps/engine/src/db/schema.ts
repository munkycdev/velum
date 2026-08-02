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
 * Conversations — the primary unit of thinking. Chat threads live in SQLite
 * because they are transactional, append-only, and message-addressable; a
 * quiet conversation is promoted to an immutable source and ingested.
 */
export const conversations = sqliteTable('conversations', {
  conversationId: text('conversation_id').primaryKey(),
  /** Nullable by design: a thought does not need a title to start. */
  title: text('title'),
  createdAt: text('created_at').notNull(),
  /** Last message time; the quiet-conversation threshold reads this. */
  lastMessageAt: text('last_message_at').notNull(),
  /** Set once the conversation has been registered as a source. */
  promotedSourceId: text('promoted_source_id').references(() => sources.sourceId),
  promotedAt: text('promoted_at'),
});

/** Messages are immutable once persisted and ordered by explicit sequence. */
export const messages = sqliteTable(
  'messages',
  {
    messageId: text('message_id').primaryKey(),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => conversations.conversationId),
    /** 1-based, contiguous within a conversation; the citation fragment. */
    sequence: integer('sequence').notNull(),
    role: text('role').notNull(),
    content: text('content').notNull(),
    /** Model identity and token counts, captured on every AI response. */
    model: text('model'),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    /** JSON: the wiki pages this response was grounded in. */
    groundedIn: text('grounded_in'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [uniqueIndex('messages_sequence_idx').on(t.conversationId, t.sequence)],
);

/**
 * Conversation summaries: append-only and versioned, one Current per
 * conversation. A summary describes what was discussed — it never interprets
 * or extrapolates (AIDesign.md evidence-safety doctrine) — and records
 * exactly which messages it was derived from.
 */
export const summaries = sqliteTable(
  'summaries',
  {
    summaryId: text('summary_id').primaryKey(),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => conversations.conversationId),
    version: integer('version').notNull(),
    content: text('content').notNull(),
    /** Exactly one Current per conversation; superseded rows stay. */
    isCurrent: integer('is_current', { mode: 'boolean' }).notNull().default(true),
    model: text('model').notNull(),
    inputTokens: integer('input_tokens'),
    outputTokens: integer('output_tokens'),
    createdAt: text('created_at').notNull(),
  },
  (t) => [
    uniqueIndex('summaries_version_idx').on(t.conversationId, t.version),
    uniqueIndex('summaries_current_idx')
      .on(t.conversationId)
      .where(sql`is_current = 1`),
  ],
);

/** Per-summary message references — the provenance pattern the ledger generalizes. */
export const summaryMessages = sqliteTable(
  'summary_messages',
  {
    summaryId: text('summary_id')
      .notNull()
      .references(() => summaries.summaryId),
    messageId: text('message_id')
      .notNull()
      .references(() => messages.messageId),
  },
  (t) => [uniqueIndex('summary_messages_idx').on(t.summaryId, t.messageId)],
);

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
