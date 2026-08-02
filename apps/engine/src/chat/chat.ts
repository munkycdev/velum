/**
 * The chat service: one turn of the conversation, composed.
 *
 * Appending the user's message, answering it, and scheduling the summary are
 * one act from the caller's point of view, but three separate facts in the
 * substrate — and the message is persisted before the model is called, so a
 * failed or declined response never loses what the user said.
 */

import type { Instance } from '../instance/instance.js';
import type { CompletionProvider } from './completion.js';
import { appendMessage, type MessageRow } from './conversations.js';
import { partnerReply, type PartnerReply } from './partner.js';
import { enqueueSummarize } from './summarize.js';

export interface SendMessageResult {
  userMessage: MessageRow;
  reply: PartnerReply;
}

export async function sendMessage(
  instance: Instance,
  provider: CompletionProvider,
  conversationId: string,
  content: string,
): Promise<SendMessageResult> {
  // Persist first: what the user said survives whatever the model does next.
  const userMessage = appendMessage(instance, conversationId, { role: 'user', content });
  const reply = await partnerReply(instance, provider, conversationId);
  // Debounced, so a fast exchange schedules one regeneration, not one per turn.
  enqueueSummarize(instance.db.db, conversationId);
  return { userMessage, reply };
}
