/**
 * Conversations: the primary unit of thinking, and the first and richest
 * source kind. Messages are immutable and sequence-ordered; the sequence
 * number is what a wiki claim cites when it points at something you said
 * (`[src: conv/<id>#msg-12]`).
 */

import { and, desc, eq, sql } from 'drizzle-orm';

import { appendEvent } from '../db/events.js';
import { conversations, messages, summaries, summaryMessages } from '../db/schema.js';
import type { Instance } from '../instance/instance.js';
import { newId, nowIso } from '../util.js';

export type ConversationRow = typeof conversations.$inferSelect;
export type MessageRow = typeof messages.$inferSelect;
export type SummaryRow = typeof summaries.$inferSelect;

export const MESSAGE_ROLES = ['user', 'assistant'] as const;
export type MessageRole = (typeof MESSAGE_ROLES)[number];

export class ConversationError extends Error {
  constructor(
    message: string,
    public readonly code: 'not_found' | 'invalid' = 'invalid',
  ) {
    super(message);
    this.name = 'ConversationError';
  }
}

export function createConversation(instance: Instance, title?: string): ConversationRow {
  const now = nowIso();
  const row = {
    conversationId: newId(),
    title: title ?? null,
    createdAt: now,
    lastMessageAt: now,
    promotedSourceId: null,
    promotedAt: null,
  };
  instance.db.db.insert(conversations).values(row).run();
  appendEvent(instance.db.db, {
    kind: 'conversation_started',
    subjectId: row.conversationId,
  });
  return row;
}

export function getConversation(instance: Instance, conversationId: string): ConversationRow {
  const row = instance.db.db
    .select()
    .from(conversations)
    .where(eq(conversations.conversationId, conversationId))
    .get();
  if (row === undefined) {
    throw new ConversationError(`unknown conversation: ${conversationId}`, 'not_found');
  }
  return row;
}

export function listConversations(instance: Instance, limit = 50): ConversationRow[] {
  return instance.db.db
    .select()
    .from(conversations)
    .orderBy(desc(conversations.lastMessageAt))
    .limit(limit)
    .all();
}

export function listMessages(instance: Instance, conversationId: string): MessageRow[] {
  return instance.db.db
    .select()
    .from(messages)
    .where(eq(messages.conversationId, conversationId))
    .orderBy(messages.sequence)
    .all();
}

export interface AppendMessageInput {
  role: MessageRole;
  content: string;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
  /** Wiki page paths this response was grounded in, for drill-down. */
  groundedIn?: string[];
}

/**
 * Append a message. The sequence is assigned here, inside the same write, so
 * two concurrent appends cannot claim the same number — the unique index on
 * (conversation, sequence) is the backstop.
 */
export function appendMessage(
  instance: Instance,
  conversationId: string,
  input: AppendMessageInput,
): MessageRow {
  if (!(MESSAGE_ROLES as readonly string[]).includes(input.role)) {
    throw new ConversationError(`unknown message role: ${String(input.role)}`);
  }
  if (input.content.trim().length === 0) {
    throw new ConversationError('a message must have content');
  }
  getConversation(instance, conversationId);

  const db = instance.db.db;
  const now = nowIso();
  const row = db.transaction((tx) => {
    const highest = tx
      .select({ sequence: sql<number>`COALESCE(MAX(sequence), 0)` })
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .get();
    const message = {
      messageId: newId(),
      conversationId,
      sequence: (highest?.sequence ?? 0) + 1,
      role: input.role,
      content: input.content,
      model: input.model ?? null,
      inputTokens: input.inputTokens ?? null,
      outputTokens: input.outputTokens ?? null,
      groundedIn: input.groundedIn === undefined ? null : JSON.stringify(input.groundedIn),
      createdAt: now,
    };
    tx.insert(messages).values(message).run();
    tx.update(conversations)
      .set({ lastMessageAt: now })
      .where(eq(conversations.conversationId, conversationId))
      .run();
    return message;
  });

  appendEvent(db, {
    kind: 'message_appended',
    subjectId: conversationId,
    payload: { sequence: row.sequence, role: row.role },
  });
  return row;
}

/** The Current summary, or undefined before the first one is generated. */
export function currentSummary(
  instance: Instance,
  conversationId: string,
): SummaryRow | undefined {
  return instance.db.db
    .select()
    .from(summaries)
    .where(
      and(eq(summaries.conversationId, conversationId), eq(summaries.isCurrent, true)),
    )
    .get();
}

export interface RecordSummaryInput {
  content: string;
  model: string;
  /** The exact messages this summary was derived from. */
  messageIds: string[];
  inputTokens?: number;
  outputTokens?: number;
}

/**
 * Record a new summary version. Append-only: the previous Current is
 * superseded, never edited, so how understanding of a conversation changed
 * stays inspectable.
 */
export function recordSummary(
  instance: Instance,
  conversationId: string,
  input: RecordSummaryInput,
): SummaryRow {
  if (input.messageIds.length === 0) {
    throw new ConversationError('a summary must reference the messages it describes');
  }
  const db = instance.db.db;
  return db.transaction((tx) => {
    const previous = tx
      .select({ version: sql<number>`COALESCE(MAX(version), 0)` })
      .from(summaries)
      .where(eq(summaries.conversationId, conversationId))
      .get();
    tx.update(summaries)
      .set({ isCurrent: false })
      .where(
        and(eq(summaries.conversationId, conversationId), eq(summaries.isCurrent, true)),
      )
      .run();

    const row = {
      summaryId: newId(),
      conversationId,
      version: (previous?.version ?? 0) + 1,
      content: input.content,
      isCurrent: true,
      model: input.model,
      inputTokens: input.inputTokens ?? null,
      outputTokens: input.outputTokens ?? null,
      createdAt: nowIso(),
    };
    tx.insert(summaries).values(row).run();
    for (const messageId of input.messageIds) {
      tx.insert(summaryMessages).values({ summaryId: row.summaryId, messageId }).run();
    }
    return row;
  });
}

/** The messages a summary was derived from — its receipts. */
export function summaryProvenance(instance: Instance, summaryId: string): MessageRow[] {
  return instance.db.db
    .select({ message: messages })
    .from(summaryMessages)
    .innerJoin(messages, eq(summaryMessages.messageId, messages.messageId))
    .where(eq(summaryMessages.summaryId, summaryId))
    .orderBy(messages.sequence)
    .all()
    .map((row) => row.message);
}
