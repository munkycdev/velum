/**
 * Evidence-safe conversation summaries.
 *
 * The doctrine (AIDesign.md) is narrower here than anywhere else in the
 * system: a summary DESCRIBES what was discussed, what was decided, and what
 * is still open. It never interprets, advises, or extrapolates — that is the
 * wiki's job and the partner's, not the summary's. It records exactly which
 * messages it was derived from, which is the provenance pattern the Citation
 * Ledger generalizes.
 *
 * Regeneration is debounced through the job queue: a summary that rewrites
 * itself on every keystroke would burn tokens describing a moving target.
 */

import type { EngineDb } from '../db/connection.js';
import { appendEvent } from '../db/events.js';
import type { Instance } from '../instance/instance.js';
import { enqueueJob, type EnqueueResult } from '../jobs/queue.js';
import type { CompletionProvider } from './completion.js';
import {
  currentSummary,
  listMessages,
  recordSummary,
  summaryProvenance,
  type SummaryRow,
} from './conversations.js';

export const SUMMARY_SYSTEM_PROMPT = `You write summaries of conversations inside Velum, a personal memory system.

A summary DESCRIBES. It does not interpret, advise, extrapolate, or draw
conclusions the conversation did not draw. Noticing patterns is the wiki's
job; exploring ideas is the chat partner's job; yours is an accurate,
compact record of what was actually said.

Write three short sections, omitting any that would be empty:

- What was discussed — the topics, plainly.
- What was decided — only decisions actually reached. If none were, say so.
- Open questions — what was raised and left unresolved.

Rules:
- Never add information that is not in the transcript.
- Never soften or sharpen the participants' positions.
- Never speculate about motive, mood, or intent.
- Prefer the speaker's own words for anything load-bearing.
- Be brief. A summary longer than the conversation has failed.`;

/** Wait this long after the last message before regenerating a summary. */
export const SUMMARY_DEBOUNCE_MS = 60_000;

/** Never regenerate more often than this, however chatty the conversation. */
export const SUMMARY_MIN_INTERVAL_MS = 5 * 60_000;

/** Below this many messages a summary earns nothing a transcript doesn't. */
export const SUMMARY_MIN_MESSAGES = 4;

/**
 * Enqueue a debounced summarize job. Deduped per conversation, so a burst of
 * messages collapses into one regeneration rather than one per message.
 */
export function enqueueSummarize(
  db: EngineDb,
  conversationId: string,
  nowMs: number = Date.now(),
): EnqueueResult {
  return enqueueJob(
    db,
    'summarize',
    { conversationId },
    {
      dedupeKey: conversationId,
      // The runner will not claim it before this time.
      notBefore: new Date(nowMs + SUMMARY_DEBOUNCE_MS).toISOString(),
    },
  );
}

export interface SummarizeResult {
  summary: SummaryRow | undefined;
  skipped?: 'too-few-messages' | 'rate-limited' | 'no-new-messages';
}

/**
 * Regenerate a conversation's summary, subject to the guardrails. Returns
 * what it did — callers and tests should be able to see a skip, not infer it.
 */
export async function summarizeConversation(
  instance: Instance,
  provider: CompletionProvider,
  conversationId: string,
  nowMs: number = Date.now(),
): Promise<SummarizeResult> {
  const messages = listMessages(instance, conversationId);
  if (messages.length < SUMMARY_MIN_MESSAGES) {
    return { summary: undefined, skipped: 'too-few-messages' };
  }

  const existing = currentSummary(instance, conversationId);
  if (existing !== undefined) {
    const age = nowMs - new Date(existing.createdAt).getTime();
    if (age < SUMMARY_MIN_INTERVAL_MS) {
      return { summary: existing, skipped: 'rate-limited' };
    }
    if (coveredThrough(instance, existing.summaryId) >= (messages.at(-1)?.sequence ?? 0)) {
      return { summary: existing, skipped: 'no-new-messages' };
    }
  }

  const transcript = messages
    .map((message) => `[msg-${message.sequence}] ${message.role}: ${message.content}`)
    .join('\n\n');

  const response = await provider.complete({
    system: SUMMARY_SYSTEM_PROMPT,
    messages: [{ role: 'user', content: transcript }],
    maxTokens: 1024,
    // Describing is mechanical-adjacent work; it does not need deep reasoning.
    effort: 'low',
  });

  if (response.refusal !== undefined) {
    // Do not record a summary the model declined to write.
    return { summary: existing, skipped: 'no-new-messages' };
  }

  const summary = recordSummary(instance, conversationId, {
    content: response.text.trim(),
    model: response.model,
    messageIds: messages.map((message) => message.messageId),
    inputTokens: response.inputTokens,
    outputTokens: response.outputTokens,
  });
  appendEvent(instance.db.db, {
    kind: 'summary_recorded',
    subjectId: conversationId,
    payload: { version: summary.version, model: summary.model },
  });
  return { summary };
}

/** The highest message sequence a summary describes. */
function coveredThrough(instance: Instance, summaryId: string): number {
  const sequences = summaryProvenance(instance, summaryId).map((message) => message.sequence);
  return sequences.length === 0 ? 0 : Math.max(...sequences);
}

/** Job-runner handler for the "summarize" job type. */
export function summarizeJobHandler(
  instance: Instance,
  provider: CompletionProvider,
): (payload: unknown) => Promise<void> {
  return async (payload) => {
    const { conversationId } = payload as { conversationId: string };
    await summarizeConversation(instance, provider, conversationId);
  };
}
