/**
 * Thought-partner contract tests. With a faked model, verify the harness that
 * the exit criteria depend on: the partner is handed the wiki (and only the
 * wiki), told to cite it, and told to decline when it holds nothing.
 */

import { afterEach, describe, expect, it } from 'vitest';

import { appendMessage, createConversation, recordSummary } from '../../src/chat/conversations.js';
import { assembleContext, queryTerms, scorePage } from '../../src/chat/context.js';
import { PARTNER_SYSTEM_PROMPT, partnerReply, renderContext } from '../../src/chat/partner.js';
import { loadWikiPages } from '../../src/lint/pages.js';
import { applyEdits } from '../../src/wiki/write-gate.js';
import { FakeProvider } from '../helpers/fake-provider.js';
import { homePage, createFixtureInstance, type FixtureInstance } from '../helpers/instance.js';

let fixture: FixtureInstance | undefined;

afterEach(() => {
  fixture?.cleanup();
  fixture = undefined;
});

/** A wiki with an identity page and two topical pages, one linking the other. */
async function seedWiki(f: FixtureInstance): Promise<void> {
  const page = (type: string, body: string, sensitivity = 'internal') =>
    `---\ntype: ${type}\nsensitivity: ${sensitivity}\n---\n\n${body}\n`;

  const result = await applyEdits(
    f.instance,
    [
      { pagePath: 'wiki/meta/home.md', content: homePage('latency-regression', 'rollout') },
      {
        pagePath: 'wiki/notes/latency-regression.md',
        content: page(
          'note',
          '# Latency regression\n\nThe cache change doubled p99 latency [src: journal/2026-08-01].\n\nRelated: [[rollout]].',
        ),
      },
      {
        pagePath: 'wiki/notes/rollout.md',
        content: page('note', '# Rollout\n\nStaged rollout plus a CI gate [src: journal/2026-08-01].'),
      },
    ],
    'seed wiki for partner tests',
  );
  expect(result).toMatchObject({ applied: true });
}

describe('context assembly', () => {
  it('ranks pages by relevance to the question', async () => {
    fixture = await createFixtureInstance();
    await seedWiki(fixture);
    const pages = loadWikiPages(fixture.instance.wikiRoot);
    const latency = pages.find((p) => p.basename === 'latency-regression')!;
    const rollout = pages.find((p) => p.basename === 'rollout')!;
    const terms = queryTerms('What happened with the latency regression?');
    expect(scorePage(latency, terms)).toBeGreaterThan(scorePage(rollout, terms));
  });

  it('drops stop words so common English does not match every page', () => {
    expect(queryTerms('What is the thing that we did?')).toEqual(['thing']);
  });

  it('follows wiki links out of the top matches', async () => {
    fixture = await createFixtureInstance();
    await seedWiki(fixture);
    const context = assembleContext(fixture.instance, 'latency regression');
    const paths = context.compiled.map((p) => p.path);
    expect(paths).toContain('wiki/notes/latency-regression.md');
    // rollout does not match the query itself; it arrives by link traversal.
    expect(paths).toContain('wiki/notes/rollout.md');
    expect(
      context.compiled.find((p) => p.path === 'wiki/notes/rollout.md')?.reason,
    ).toBe('linked');
  });

  it('keeps context small: caps pages and carries only recent messages', async () => {
    fixture = await createFixtureInstance();
    await seedWiki(fixture);
    const { conversationId } = createConversation(fixture.instance);
    for (let i = 1; i <= 20; i += 1) {
      appendMessage(fixture.instance, conversationId, {
        role: i % 2 === 1 ? 'user' : 'assistant',
        content: `message ${i}`,
      });
    }
    const history = (await import('../../src/chat/conversations.js')).listMessages(
      fixture.instance,
      conversationId,
    );
    const context = assembleContext(fixture.instance, 'latency', history, undefined, {
      maxPages: 1,
      maxMessages: 4,
    });
    expect(context.compiled.length).toBeLessThanOrEqual(1);
    expect(context.recentMessages).toHaveLength(4);
    expect(context.recentMessages.at(-1)?.content).toBe('message 20');
  });

  it('reports exactly what a response may cite', async () => {
    fixture = await createFixtureInstance();
    await seedWiki(fixture);
    const context = assembleContext(fixture.instance, 'latency regression');
    expect(context.groundedIn).toEqual(
      [...context.identity, ...context.compiled].map((p) => p.path),
    );
  });
});

describe('the partner is told the rules the exit criteria depend on', () => {
  it('instructs citation of pages for claims about the user history', () => {
    expect(PARTNER_SYSTEM_PROMPT).toMatch(/cite the wiki page/i);
    expect(PARTNER_SYSTEM_PROMPT).toMatch(/\[\[page-name\]\]/);
    expect(PARTNER_SYSTEM_PROMPT).toMatch(/no citation is a\s+defect/i);
  });

  it('instructs declining when evidence is insufficient', () => {
    expect(PARTNER_SYSTEM_PROMPT).toMatch(/does not contain enough\s+evidence/i);
    expect(PARTNER_SYSTEM_PROMPT).toMatch(/Do not reconstruct a plausible\s+answer/i);
  });

  it('instructs separating observation, interpretation, and hypothesis', () => {
    expect(PARTNER_SYSTEM_PROMPT).toMatch(/Observation is what the wiki\s+says/i);
    expect(PARTNER_SYSTEM_PROMPT).toMatch(/Hypothesis/i);
    expect(PARTNER_SYSTEM_PROMPT).toMatch(/never let a guess\s+wear the costume of a fact/i);
  });

  it('honors the challenge contract in both directions', () => {
    // The prompt is hard-wrapped, so phrases may straddle a line break.
    expect(PARTNER_SYSTEM_PROMPT).toMatch(/challenge contract/i);
    expect(PARTNER_SYSTEM_PROMPT).toMatch(/not substitute generic\s+hedging/i);
  });

  it('tells the model to decline when the wiki matched nothing', async () => {
    fixture = await createFixtureInstance();
    await seedWiki(fixture);
    const context = assembleContext(fixture.instance, 'quantum tuba repertoire');
    expect(context.compiled).toHaveLength(0);
    expect(renderContext(context)).toMatch(/Nothing in the wiki matched/i);
  });
});

describe('partner replies', () => {
  it('grounds the model in the assembled wiki and records what it saw', async () => {
    fixture = await createFixtureInstance();
    await seedWiki(fixture);
    const { conversationId } = createConversation(fixture.instance);
    appendMessage(fixture.instance, conversationId, {
      role: 'user',
      content: 'What happened with the latency regression?',
    });

    const provider = new FakeProvider(() => ({
      text: 'p99 doubled after the cache change [[latency-regression]].',
      model: 'claude-opus-5',
      inputTokens: 2400,
      outputTokens: 90,
    }));
    const reply = await partnerReply(fixture.instance, provider, conversationId);

    expect(provider.lastGrounding).toContain('Latency regression');
    expect(provider.requests[0]?.system).toBe(PARTNER_SYSTEM_PROMPT);
    expect(reply.message.role).toBe('assistant');
    expect(reply.message.model).toBe('claude-opus-5');
    expect(reply.message.inputTokens).toBe(2400);
    expect(JSON.parse(reply.message.groundedIn ?? '[]')).toContain(
      'wiki/notes/latency-regression.md',
    );
  });

  it('carries the conversation summary rather than the whole transcript', async () => {
    fixture = await createFixtureInstance();
    await seedWiki(fixture);
    const { conversationId } = createConversation(fixture.instance);
    const first = appendMessage(fixture.instance, conversationId, {
      role: 'user',
      content: 'earlier turn about rollout',
    });
    recordSummary(fixture.instance, conversationId, {
      content: 'Discussed the rollout plan.',
      model: 'fake-model',
      messageIds: [first.messageId],
    });
    appendMessage(fixture.instance, conversationId, {
      role: 'user',
      content: 'and the latency?',
    });

    const provider = new FakeProvider(() => 'answer');
    await partnerReply(fixture.instance, provider, conversationId);
    expect(provider.lastGrounding).toContain('Discussed the rollout plan.');
  });

  it('surfaces a refusal instead of fabricating an answer', async () => {
    fixture = await createFixtureInstance();
    await seedWiki(fixture);
    const { conversationId } = createConversation(fixture.instance);
    appendMessage(fixture.instance, conversationId, { role: 'user', content: 'something' });

    const provider = new FakeProvider(() => ({
      text: '',
      refusal: { category: 'cyber', explanation: null },
    }));
    const reply = await partnerReply(fixture.instance, provider, conversationId);
    expect(reply.refusal?.category).toBe('cyber');
    expect(reply.message.content).toMatch(/can't help with that/i);
    // Nothing was invented in place of the declined answer.
    expect(reply.message.groundedIn).toBeNull();
  });

  it('refuses to reply when the last message is not the user\'s', async () => {
    fixture = await createFixtureInstance();
    const { conversationId } = createConversation(fixture.instance);
    appendMessage(fixture.instance, conversationId, { role: 'user', content: 'hi' });
    appendMessage(fixture.instance, conversationId, { role: 'assistant', content: 'hello' });
    await expect(
      partnerReply(fixture.instance, new FakeProvider(() => 'x'), conversationId),
    ).rejects.toThrow(/append one first/);
  });
});
