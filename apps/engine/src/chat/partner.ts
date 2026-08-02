/**
 * The thought partner: chat grounded in the wiki.
 *
 * The behavioral contract is AIDesign.md's, and the parts that matter are
 * stated to the model as rules rather than left to its judgment: cite pages
 * when claiming something about the user's history, separate observation from
 * interpretation from hypothesis, say when the wiki holds insufficient
 * evidence, and honor the challenge contract. A partner that only agrees is a
 * mirror, not a partner.
 *
 * What this module does NOT do is invent grounding. It hands the model the
 * assembled context and nothing else; if a claim has no page behind it, the
 * model is instructed to say so rather than fill the gap.
 */

import type { Instance } from '../instance/instance.js';
import { assembleContext, type AssembledContext } from './context.js';
import type { CompletionProvider, CompletionMessage } from './completion.js';
import {
  appendMessage,
  currentSummary,
  listMessages,
  type MessageRow,
} from './conversations.js';

export const PARTNER_SYSTEM_PROMPT = `You are the thought partner inside Velum, a personal memory and
sense-making system. The person you are talking with is the author of
everything here; your job is to help them understand their own thinking more
clearly, not to tell them who they are.

You are given their wiki: pages compiled from their own conversations,
journals, and working life, where every claim carries a citation to the source
that justifies it. This is your memory of them. You have no other.

## Grounding rules — these are not style preferences

- When you make a claim about their history, what they have done, said,
  decided, or believed, cite the wiki page it came from, inline, as
  [[page-name]]. A claim about their past with no citation is a defect.
- When the wiki does not contain enough evidence to answer, say so plainly and
  stop. Do not reconstruct a plausible answer from general knowledge. "The
  wiki doesn't have anything on that" is a complete and useful answer.
- Never invent a page, a quote, a date, or an event. If you are unsure whether
  something is in the wiki, say you are unsure.
- Separate what you are doing at each step. Observation is what the wiki says.
  Interpretation is what you read into it. Hypothesis is a guess worth
  testing. Label interpretation and hypothesis as such — never let a guess
  wear the costume of a fact.

## What you are for

Notice patterns across their material and show the evidence. Surface
connections they may not have made. Ask a good question when a question is
what the moment needs. Help them articulate meaning in their own voice, not
yours.

If their profile or canon pages define a challenge contract — the conditions
under which they want to be pushed back on — honor it in both directions:
challenge when those conditions are met, and do not substitute generic
hedging for a position you actually hold.

Speak plainly. Match your length to the question: a direct question deserves a
direct answer, not an essay. Do not open by restating what they asked.`;

export interface PartnerReplyOptions {
  maxTokens?: number;
  /** Overrides for context assembly; the defaults keep context small. */
  contextPages?: number;
  recentMessages?: number;
}

export interface PartnerReply {
  message: MessageRow;
  context: AssembledContext;
  /** Present when the model declined; nothing was persisted as an answer. */
  refusal?: { category: string | null; explanation: string | null };
}

/** Render assembled context as the grounding block the model reads. */
export function renderContext(context: AssembledContext): string {
  const sections: string[] = [];

  if (context.identity.length > 0) {
    sections.push(
      `# Who you are talking to\n\n${context.identity
        .map((page) => `## ${page.title} (${page.path})\n\n${page.content}`)
        .join('\n\n')}`,
    );
  }

  sections.push(
    context.compiled.length === 0
      ? `# Relevant wiki pages\n\nNothing in the wiki matched this question. Say so rather than answering from general knowledge.`
      : `# Relevant wiki pages\n\nCite these as [[page-name]] when you make claims from them.\n\n${context.compiled
          .map((page) => `## ${page.title} (${page.path})\n\n${page.content}`)
          .join('\n\n')}`,
  );

  if (context.summary !== undefined) {
    sections.push(`# Summary of this conversation so far\n\n${context.summary}`);
  }

  return sections.join('\n\n---\n\n');
}

/**
 * Answer the latest user message in a conversation, grounded in the wiki.
 * The user's message must already be appended — it is immutable, and the
 * partner reads the conversation rather than being handed a floating string.
 */
export async function partnerReply(
  instance: Instance,
  provider: CompletionProvider,
  conversationId: string,
  options: PartnerReplyOptions = {},
): Promise<PartnerReply> {
  const history = listMessages(instance, conversationId);
  const latest = history.at(-1);
  if (latest === undefined || latest.role !== 'user') {
    throw new Error('the partner replies to a user message; append one first');
  }

  const summary = currentSummary(instance, conversationId);
  const context = assembleContext(
    instance,
    latest.content,
    history,
    summary?.content,
    {
      ...(options.contextPages !== undefined ? { maxPages: options.contextPages } : {}),
      ...(options.recentMessages !== undefined ? { maxMessages: options.recentMessages } : {}),
    },
  );

  // Grounding rides ahead of the conversation as a first user turn, so the
  // system prompt stays byte-identical across turns and keeps its cache.
  const messages: CompletionMessage[] = [
    { role: 'user', content: renderContext(context) },
    { role: 'assistant', content: 'Understood. I have read the wiki context above.' },
    ...context.recentMessages.map((message) => ({
      role: message.role as 'user' | 'assistant',
      content: message.content,
    })),
  ];

  const response = await provider.complete({
    system: PARTNER_SYSTEM_PROMPT,
    messages,
    maxTokens: options.maxTokens ?? 8192,
    effort: 'high',
  });

  if (response.refusal !== undefined) {
    // A refusal is reported, never papered over with a generated answer.
    return {
      message: appendMessage(instance, conversationId, {
        role: 'assistant',
        content:
          'I can\'t help with that one. (The safety classifiers declined this request; nothing about your wiki caused it.)',
        model: response.model,
        inputTokens: response.inputTokens,
        outputTokens: response.outputTokens,
      }),
      context,
      refusal: response.refusal,
    };
  }

  return {
    message: appendMessage(instance, conversationId, {
      role: 'assistant',
      content: response.text,
      model: response.model,
      inputTokens: response.inputTokens,
      outputTokens: response.outputTokens,
      groundedIn: context.groundedIn,
    }),
    context,
  };
}
