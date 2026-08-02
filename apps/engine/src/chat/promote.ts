/**
 * Quiet-conversation promotion: a conversation that has gone quiet becomes an
 * immutable source and takes the normal ingest path, so whatever the wiki
 * learns from it cites back to the specific messages that said it.
 *
 * The transcript is written with `[msg-N]` markers matching each message's
 * sequence, because that is the citation fragment: a wiki claim derived from
 * this conversation reads `[src: conv/<id>#msg-12]`, and drilling into it
 * lands on the exact turn.
 *
 * Promotion is one-way and idempotent. Sources are immutable, so a
 * conversation is registered once; messages appended afterwards belong to a
 * later promotion, not a rewrite of this one.
 */

import { and, eq, isNull, lte } from 'drizzle-orm';

import { appendEvent } from '../db/events.js';
import { conversations } from '../db/schema.js';
import { enqueueIngest } from '../ingest/ingest.js';
import type { Instance } from '../instance/instance.js';
import { registerSource } from '../sources/registry.js';
import { nowIso } from '../util.js';
import {
  currentSummary,
  getConversation,
  listMessages,
  type ConversationRow,
} from './conversations.js';

/** A conversation is quiet once nothing has been said for this long. */
export const QUIET_THRESHOLD_MS = 30 * 60_000;

/** Below this, there is not enough thinking to be worth compiling. */
export const MIN_MESSAGES_TO_PROMOTE = 4;

export interface PromotionResult {
  conversationId: string;
  sourceId: string;
  sourceRef: string;
  jobId: string;
}

/** Render a conversation as the source document ingest will read. */
export function renderTranscript(
  conversation: ConversationRow,
  messages: Array<{ sequence: number; role: string; content: string; createdAt: string }>,
  summary?: string,
): string {
  const header = [
    `# ${conversation.title ?? 'Conversation'}`,
    '',
    `Started ${conversation.createdAt}. ${messages.length} messages.`,
  ];
  if (summary !== undefined) {
    header.push('', '## Summary', '', summary);
  }
  header.push('', '## Transcript', '');

  const body = messages.map(
    (message) => `### [msg-${message.sequence}] ${message.role}\n\n${message.content}`,
  );
  return `${[...header, ...body].join('\n')}\n`;
}

export class PromotionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PromotionError';
  }
}

/**
 * Promote one conversation. Registering the source enqueues its ingest, the
 * same path a journal entry takes — there is no separate pipeline for chat.
 */
export async function promoteConversation(
  instance: Instance,
  conversationId: string,
): Promise<PromotionResult> {
  const conversation = getConversation(instance, conversationId);
  if (conversation.promotedSourceId !== null) {
    throw new PromotionError(
      `conversation ${conversationId} is already a source; sources are immutable`,
    );
  }
  const messages = listMessages(instance, conversationId);
  if (messages.length < MIN_MESSAGES_TO_PROMOTE) {
    throw new PromotionError(
      `conversation ${conversationId} has too little in it to promote (${messages.length} messages)`,
    );
  }

  const registered = await registerSource(instance, {
    kind: 'conversation',
    sourceRef: `conv/${conversationId}`,
    content: renderTranscript(
      conversation,
      messages,
      currentSummary(instance, conversationId)?.content,
    ),
  });

  instance.db.db
    .update(conversations)
    .set({ promotedSourceId: registered.sourceId, promotedAt: nowIso() })
    .where(eq(conversations.conversationId, conversationId))
    .run();

  const job = enqueueIngest(instance.db.db, registered.sourceId);
  appendEvent(instance.db.db, {
    kind: 'conversation_promoted',
    subjectId: conversationId,
    payload: { sourceRef: registered.sourceRef, messages: messages.length },
  });

  return {
    conversationId,
    sourceId: registered.sourceId,
    sourceRef: registered.sourceRef,
    jobId: job.jobId,
  };
}

/** Conversations that have gone quiet and are not yet sources. */
export function findQuietConversations(
  instance: Instance,
  nowMs: number = Date.now(),
): ConversationRow[] {
  const cutoff = new Date(nowMs - QUIET_THRESHOLD_MS).toISOString();
  return instance.db.db
    .select()
    .from(conversations)
    .where(
      and(isNull(conversations.promotedSourceId), lte(conversations.lastMessageAt, cutoff)),
    )
    .all();
}

/**
 * Promote every conversation that has gone quiet. Conversations too small to
 * be worth compiling are skipped, not failed — they may yet continue.
 */
export async function promoteQuietConversations(
  instance: Instance,
  nowMs: number = Date.now(),
): Promise<PromotionResult[]> {
  const promoted: PromotionResult[] = [];
  for (const conversation of findQuietConversations(instance, nowMs)) {
    try {
      promoted.push(await promoteConversation(instance, conversation.conversationId));
    } catch (error) {
      if (error instanceof PromotionError) continue;
      throw error;
    }
  }
  return promoted;
}
