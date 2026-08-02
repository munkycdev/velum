import { afterEach, describe, expect, it } from 'vitest';

import { listEvents } from '../../src/db/events.js';
import {
  ConversationError,
  appendMessage,
  createConversation,
  currentSummary,
  getConversation,
  listConversations,
  listMessages,
  recordSummary,
  summaryProvenance,
} from '../../src/chat/conversations.js';
import { createFixtureInstance, type FixtureInstance } from '../helpers/instance.js';

let fixture: FixtureInstance | undefined;

afterEach(() => {
  fixture?.cleanup();
  fixture = undefined;
});

describe('conversations', () => {
  it('starts a conversation without requiring a title', async () => {
    fixture = await createFixtureInstance();
    const conversation = createConversation(fixture.instance);
    expect(conversation.title).toBeNull();
    expect(getConversation(fixture.instance, conversation.conversationId).conversationId).toBe(
      conversation.conversationId,
    );
    expect(listEvents(fixture.instance.db.db, 'conversation_started')).toHaveLength(1);
  });

  it('fails loudly on an unknown conversation', async () => {
    fixture = await createFixtureInstance();
    expect(() => getConversation(fixture!.instance, 'nope')).toThrow(ConversationError);
  });

  it('lists conversations most-recently-active first', async () => {
    fixture = await createFixtureInstance();
    const first = createConversation(fixture.instance, 'first');
    const second = createConversation(fixture.instance, 'second');
    appendMessage(fixture.instance, first.conversationId, { role: 'user', content: 'later' });
    expect(listConversations(fixture.instance).map((c) => c.title)).toEqual([
      'first',
      'second',
    ]);
    expect(second.title).toBe('second');
  });
});

describe('messages', () => {
  it('assigns contiguous sequence numbers — the citation fragment', async () => {
    fixture = await createFixtureInstance();
    const { conversationId } = createConversation(fixture.instance);
    appendMessage(fixture.instance, conversationId, { role: 'user', content: 'first' });
    appendMessage(fixture.instance, conversationId, { role: 'assistant', content: 'second' });
    appendMessage(fixture.instance, conversationId, { role: 'user', content: 'third' });

    expect(listMessages(fixture.instance, conversationId).map((m) => m.sequence)).toEqual([
      1, 2, 3,
    ]);
  });

  it('sequences independently per conversation', async () => {
    fixture = await createFixtureInstance();
    const a = createConversation(fixture.instance);
    const b = createConversation(fixture.instance);
    appendMessage(fixture.instance, a.conversationId, { role: 'user', content: 'a1' });
    const b1 = appendMessage(fixture.instance, b.conversationId, { role: 'user', content: 'b1' });
    expect(b1.sequence).toBe(1);
  });

  it('captures model identity and token counts on AI responses', async () => {
    fixture = await createFixtureInstance();
    const { conversationId } = createConversation(fixture.instance);
    const reply = appendMessage(fixture.instance, conversationId, {
      role: 'assistant',
      content: 'grounded answer',
      model: 'claude-opus-5',
      inputTokens: 1200,
      outputTokens: 300,
      groundedIn: ['wiki/themes/latency.md'],
    });
    expect(reply.model).toBe('claude-opus-5');
    expect(reply.inputTokens).toBe(1200);
    expect(JSON.parse(reply.groundedIn ?? '[]')).toEqual(['wiki/themes/latency.md']);
  });

  it('advances the conversation activity clock, which the quiet threshold reads', async () => {
    fixture = await createFixtureInstance();
    const conversation = createConversation(fixture.instance);
    await new Promise((r) => setTimeout(r, 5));
    appendMessage(fixture.instance, conversation.conversationId, {
      role: 'user',
      content: 'hello',
    });
    const after = getConversation(fixture.instance, conversation.conversationId);
    expect(after.lastMessageAt >= conversation.lastMessageAt).toBe(true);
  });

  it('rejects empty content, unknown roles, and unknown conversations', async () => {
    fixture = await createFixtureInstance();
    const { conversationId } = createConversation(fixture.instance);
    expect(() =>
      appendMessage(fixture!.instance, conversationId, { role: 'user', content: '  ' }),
    ).toThrow(ConversationError);
    expect(() =>
      // @ts-expect-error — exercising the runtime guard
      appendMessage(fixture!.instance, conversationId, { role: 'system', content: 'x' }),
    ).toThrow(ConversationError);
    expect(() =>
      appendMessage(fixture!.instance, 'nope', { role: 'user', content: 'x' }),
    ).toThrow(ConversationError);
  });

  it('is immutable once persisted: the database rejects UPDATE and DELETE', async () => {
    fixture = await createFixtureInstance();
    const { conversationId } = createConversation(fixture.instance);
    appendMessage(fixture.instance, conversationId, { role: 'user', content: 'said once' });

    expect(() =>
      fixture!.instance.db.sqlite.prepare("UPDATE messages SET content = 'edited'").run(),
    ).toThrow(/immutable/);
    expect(() => fixture!.instance.db.sqlite.prepare('DELETE FROM messages').run()).toThrow(
      /immutable/,
    );
  });
});

describe('summaries', () => {
  it('are append-only and versioned, with exactly one Current', async () => {
    fixture = await createFixtureInstance();
    const { conversationId } = createConversation(fixture.instance);
    const m1 = appendMessage(fixture.instance, conversationId, {
      role: 'user',
      content: 'cache latency',
    });
    const first = recordSummary(fixture.instance, conversationId, {
      content: 'Discussed cache latency.',
      model: 'claude-opus-5',
      messageIds: [m1.messageId],
    });
    expect(first.version).toBe(1);

    const m2 = appendMessage(fixture.instance, conversationId, {
      role: 'assistant',
      content: 'rollback worked',
    });
    const second = recordSummary(fixture.instance, conversationId, {
      content: 'Discussed cache latency and the rollback.',
      model: 'claude-opus-5',
      messageIds: [m1.messageId, m2.messageId],
    });

    expect(second.version).toBe(2);
    const current = currentSummary(fixture.instance, conversationId);
    expect(current?.summaryId).toBe(second.summaryId);
    // The superseded version is still there — how understanding changed.
    expect(
      fixture.instance.db.db
        .select()
        .from((await import('../../src/db/schema.js')).summaries)
        .all(),
    ).toHaveLength(2);
  });

  it('records the exact messages each version describes', async () => {
    fixture = await createFixtureInstance();
    const { conversationId } = createConversation(fixture.instance);
    const m1 = appendMessage(fixture.instance, conversationId, { role: 'user', content: 'one' });
    const m2 = appendMessage(fixture.instance, conversationId, {
      role: 'assistant',
      content: 'two',
    });
    const summary = recordSummary(fixture.instance, conversationId, {
      content: 'Two messages.',
      model: 'claude-opus-5',
      messageIds: [m1.messageId, m2.messageId],
    });
    expect(summaryProvenance(fixture.instance, summary.summaryId).map((m) => m.sequence)).toEqual(
      [1, 2],
    );
  });

  it('refuses a summary with no provenance', async () => {
    fixture = await createFixtureInstance();
    const { conversationId } = createConversation(fixture.instance);
    expect(() =>
      recordSummary(fixture!.instance, conversationId, {
        content: 'from nowhere',
        model: 'claude-opus-5',
        messageIds: [],
      }),
    ).toThrow(ConversationError);
  });

  it('cannot be rewritten or deleted, only superseded', async () => {
    fixture = await createFixtureInstance();
    const { conversationId } = createConversation(fixture.instance);
    const m1 = appendMessage(fixture.instance, conversationId, { role: 'user', content: 'x' });
    recordSummary(fixture.instance, conversationId, {
      content: 'original',
      model: 'claude-opus-5',
      messageIds: [m1.messageId],
    });
    expect(() =>
      fixture!.instance.db.sqlite.prepare("UPDATE summaries SET content = 'rewritten'").run(),
    ).toThrow(/append-only/);
    expect(() => fixture!.instance.db.sqlite.prepare('DELETE FROM summaries').run()).toThrow(
      /append-only/,
    );
  });
});
