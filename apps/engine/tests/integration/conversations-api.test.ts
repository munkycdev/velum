import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { startServer, type RunningServer } from '../../src/api/server.js';
import { appendMessage, createConversation } from '../../src/chat/conversations.js';
import { FakeProvider } from '../helpers/fake-provider.js';
import { createFixtureInstance, type FixtureInstance } from '../helpers/instance.js';

let fixture: FixtureInstance;
let server: RunningServer;
let provider: FakeProvider;

beforeEach(async () => {
  fixture = await createFixtureInstance();
  provider = new FakeProvider(() => 'A grounded answer.');
  server = await startServer(fixture.instance, { chatProvider: provider });
});

afterEach(async () => {
  await server.close();
  fixture.cleanup();
});

function api(path: string, init: RequestInit = {}) {
  return fetch(`http://127.0.0.1:${server.port}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${server.authToken}`,
      ...init.headers,
    },
  });
}

describe('conversations API', () => {
  it('creates and lists conversations', async () => {
    const created = await api('/conversations', {
      method: 'POST',
      body: JSON.stringify({ title: 'Latency' }),
    });
    expect(created.status).toBe(201);
    const conversation = (await created.json()) as { conversationId: string; title: string };
    expect(conversation.title).toBe('Latency');

    const list = (await (await api('/conversations')).json()) as { conversations: unknown[] };
    expect(list.conversations).toHaveLength(1);
  });

  it('starts a conversation without a title', async () => {
    const res = await api('/conversations', { method: 'POST', body: '{}' });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { title: string | null }).title).toBeNull();
  });

  it('returns a conversation with its messages and summary', async () => {
    const { conversationId } = createConversation(fixture.instance, 'Latency');
    appendMessage(fixture.instance, conversationId, { role: 'user', content: 'hello' });

    const body = (await (await api(`/conversations/${conversationId}`)).json()) as {
      messages: Array<{ sequence: number }>;
      summary: unknown;
    };
    expect(body.messages).toHaveLength(1);
    expect(body.messages[0]?.sequence).toBe(1);
    expect(body.summary).toBeNull();
  });

  it('sends a message and returns the grounded reply', async () => {
    const { conversationId } = createConversation(fixture.instance);
    const res = await api(`/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content: 'What happened with latency?' }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      userMessage: { sequence: number };
      reply: { sequence: number; content: string; model: string };
      groundedIn: string[];
      refusal: unknown;
    };
    expect(body.userMessage.sequence).toBe(1);
    expect(body.reply.sequence).toBe(2);
    expect(body.reply.content).toBe('A grounded answer.');
    expect(body.refusal).toBeNull();
    expect(Array.isArray(body.groundedIn)).toBe(true);
  });

  it('keeps the user message even when the model declines', async () => {
    const declining = new FakeProvider(() => ({
      text: '',
      refusal: { category: 'cyber', explanation: null },
    }));
    const declineServer = await startServer(fixture.instance, { chatProvider: declining });
    try {
      const { conversationId } = createConversation(fixture.instance);
      const res = await fetch(
        `http://127.0.0.1:${declineServer.port}/conversations/${conversationId}/messages`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${declineServer.authToken}`,
          },
          body: JSON.stringify({ content: 'something' }),
        },
      );
      const body = (await res.json()) as { refusal: { category: string } | null };
      expect(body.refusal?.category).toBe('cyber');
      // What the user said is still on the record.
      const conversation = (await (
        await fetch(`http://127.0.0.1:${declineServer.port}/conversations/${conversationId}`, {
          headers: { authorization: `Bearer ${declineServer.authToken}` },
        })
      ).json()) as { messages: Array<{ role: string; content: string }> };
      expect(conversation.messages[0]).toMatchObject({ role: 'user', content: 'something' });
    } finally {
      await declineServer.close();
    }
  });

  it('promotes a conversation on request', async () => {
    const { conversationId } = createConversation(fixture.instance);
    for (const content of ['one', 'two', 'three', 'four']) {
      appendMessage(fixture.instance, conversationId, { role: 'user', content });
    }
    const res = await api(`/conversations/${conversationId}/promote`, { method: 'POST' });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { sourceRef: string }).sourceRef).toBe(`conv/${conversationId}`);

    // Sources are immutable: promoting again conflicts.
    expect((await api(`/conversations/${conversationId}/promote`, { method: 'POST' })).status).toBe(
      409,
    );
  });

  it('rejects bad input and unknown conversations', async () => {
    const { conversationId } = createConversation(fixture.instance);
    expect((await api('/conversations/nope')).status).toBe(404);
    expect(
      (await api(`/conversations/${conversationId}/messages`, { method: 'POST', body: 'x' }))
        .status,
    ).toBe(400);
    expect(
      (
        await api(`/conversations/${conversationId}/messages`, {
          method: 'POST',
          body: JSON.stringify({ content: '   ' }),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await api('/conversations/nope/messages', {
          method: 'POST',
          body: JSON.stringify({ content: 'hi' }),
        })
      ).status,
    ).toBe(404);
  });

  it('says so plainly when no AI provider is configured', async () => {
    const bare = await startServer(fixture.instance);
    try {
      const { conversationId } = createConversation(fixture.instance);
      const res = await fetch(
        `http://127.0.0.1:${bare.port}/conversations/${conversationId}/messages`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${bare.authToken}`,
          },
          body: JSON.stringify({ content: 'hi' }),
        },
      );
      expect(res.status).toBe(503);
      expect(((await res.json()) as { error: string }).error).toMatch(/no AI provider/i);
    } finally {
      await bare.close();
    }
  });
});
