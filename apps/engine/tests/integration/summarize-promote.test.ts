/**
 * Summaries and promotion, including the Stage 4 exit criterion that
 * conversations flow into the wiki via the normal ingest path with citations
 * back to specific messages.
 */

import { afterEach, describe, expect, it } from 'vitest';

import { jobs } from '../../src/db/schema.js';
import { listEvents } from '../../src/db/events.js';
import {
  appendMessage,
  createConversation,
  currentSummary,
  getConversation,
  listMessages,
  recordSummary,
  summaryProvenance,
} from '../../src/chat/conversations.js';
import {
  SUMMARY_MIN_INTERVAL_MS,
  SUMMARY_SYSTEM_PROMPT,
  enqueueSummarize,
  summarizeConversation,
  summarizeJobHandler,
} from '../../src/chat/summarize.js';
import {
  MIN_MESSAGES_TO_PROMOTE,
  PromotionError,
  QUIET_THRESHOLD_MS,
  findQuietConversations,
  promoteConversation,
  promoteQuietConversations,
  renderTranscript,
} from '../../src/chat/promote.js';
import { ingestJobHandler } from '../../src/ingest/ingest.js';
import { JobRunner } from '../../src/jobs/runner.js';
import { lintInstance } from '../../src/lint/lint.js';
import { getSourceByRef } from '../../src/sources/registry.js';
import { FakeProvider } from '../helpers/fake-provider.js';
import { FakePlanner } from '../helpers/fake-planner.js';
import { homePage, createFixtureInstance, type FixtureInstance } from '../helpers/instance.js';

let fixture: FixtureInstance | undefined;

afterEach(() => {
  fixture?.cleanup();
  fixture = undefined;
});

/** A conversation with enough substance to summarize and promote. */
function seedConversation(f: FixtureInstance, title = 'Latency'): string {
  const { conversationId } = createConversation(f.instance, title);
  const turns: Array<['user' | 'assistant', string]> = [
    ['user', 'The cache change looks like the cause of the latency jump.'],
    ['assistant', 'The wiki shows p99 doubled that day [[latency-regression]].'],
    ['user', 'Let us roll back in staging and measure.'],
    ['assistant', 'Rollback restored latency within the hour.'],
  ];
  for (const [role, content] of turns) {
    appendMessage(f.instance, conversationId, { role, content });
  }
  return conversationId;
}

describe('evidence-safe summaries', () => {
  it('instructs describing, never interpreting', () => {
    expect(SUMMARY_SYSTEM_PROMPT).toMatch(/DESCRIBES/);
    expect(SUMMARY_SYSTEM_PROMPT).toMatch(/does not interpret, advise, extrapolate/i);
    expect(SUMMARY_SYSTEM_PROMPT).toMatch(/Never add information that is not in the transcript/i);
    expect(SUMMARY_SYSTEM_PROMPT).toMatch(/Never speculate about motive/i);
  });

  it('records a summary with the exact messages it describes', async () => {
    fixture = await createFixtureInstance();
    const conversationId = seedConversation(fixture);
    const provider = new FakeProvider(() => 'Discussed the cache change and the rollback.');

    const result = await summarizeConversation(fixture.instance, provider, conversationId);
    expect(result.skipped).toBeUndefined();
    expect(result.summary?.version).toBe(1);

    const provenance = summaryProvenance(fixture.instance, result.summary!.summaryId);
    expect(provenance.map((m) => m.sequence)).toEqual([1, 2, 3, 4]);
    expect(listEvents(fixture.instance.db.db, 'summary_recorded')).toHaveLength(1);
  });

  it('hands the model message markers, so a summary can point at turns', async () => {
    fixture = await createFixtureInstance();
    const conversationId = seedConversation(fixture);
    const provider = new FakeProvider(() => 'summary');
    await summarizeConversation(fixture.instance, provider, conversationId);
    expect(provider.requests[0]?.messages[0]?.content).toContain('[msg-1]');
    expect(provider.requests[0]?.messages[0]?.content).toContain('[msg-4]');
  });

  it('skips conversations too short to be worth summarizing', async () => {
    fixture = await createFixtureInstance();
    const { conversationId } = createConversation(fixture.instance);
    appendMessage(fixture.instance, conversationId, { role: 'user', content: 'hi' });
    const provider = new FakeProvider(() => 'should not be called');
    const result = await summarizeConversation(fixture.instance, provider, conversationId);
    expect(result.skipped).toBe('too-few-messages');
    expect(provider.requests).toHaveLength(0);
  });

  it('rate-limits regeneration however chatty the conversation gets', async () => {
    fixture = await createFixtureInstance();
    const conversationId = seedConversation(fixture);
    const provider = new FakeProvider(() => 'first summary');
    const first = await summarizeConversation(fixture.instance, provider, conversationId);

    appendMessage(fixture.instance, conversationId, { role: 'user', content: 'more' });
    const immediate = await summarizeConversation(fixture.instance, provider, conversationId);
    expect(immediate.skipped).toBe('rate-limited');
    expect(provider.requests).toHaveLength(1);

    // Past the interval, with new messages, it regenerates.
    const later = Date.now() + SUMMARY_MIN_INTERVAL_MS + 1000;
    const regenerated = await summarizeConversation(
      fixture.instance,
      provider,
      conversationId,
      later,
    );
    expect(regenerated.skipped).toBeUndefined();
    expect(regenerated.summary?.version).toBe(2);
    expect(first.summary?.summaryId).not.toBe(regenerated.summary?.summaryId);
  });

  it('does not regenerate when no new messages have been said', async () => {
    fixture = await createFixtureInstance();
    const conversationId = seedConversation(fixture);
    const provider = new FakeProvider(() => 'summary');
    await summarizeConversation(fixture.instance, provider, conversationId);
    const later = Date.now() + SUMMARY_MIN_INTERVAL_MS + 1000;
    const again = await summarizeConversation(fixture.instance, provider, conversationId, later);
    expect(again.skipped).toBe('no-new-messages');
    expect(provider.requests).toHaveLength(1);
  });

  it('never records a summary the model declined to write', async () => {
    fixture = await createFixtureInstance();
    const conversationId = seedConversation(fixture);
    const provider = new FakeProvider(() => ({
      text: '',
      refusal: { category: null, explanation: null },
    }));
    const result = await summarizeConversation(fixture.instance, provider, conversationId);
    expect(result.summary).toBeUndefined();
    expect(currentSummary(fixture.instance, conversationId)).toBeUndefined();
  });

  it('debounces through the job queue, collapsing a burst into one job', async () => {
    fixture = await createFixtureInstance();
    const conversationId = seedConversation(fixture);
    const now = Date.now();
    const first = enqueueSummarize(fixture.instance.db.db, conversationId, now);
    const second = enqueueSummarize(fixture.instance.db.db, conversationId, now);
    expect(second).toEqual({ jobId: first.jobId, deduped: true });

    const row = fixture.instance.db.db.select().from(jobs).all()[0];
    expect(row?.type).toBe('summarize');
    // Not runnable yet: the debounce window has to pass first.
    expect(new Date(row!.nextRunAt!).getTime()).toBeGreaterThan(now);

    const provider = new FakeProvider(() => 'debounced summary');
    const runner = new JobRunner(fixture.instance.db.db, {
      summarize: summarizeJobHandler(fixture.instance, provider),
    });
    expect(await runner.runOnce(now)).toBe(false); // still debouncing
    expect(await runner.runOnce(now + 120_000)).toBe(true);
    expect(currentSummary(fixture.instance, conversationId)?.content).toBe('debounced summary');
  });
});

describe('quiet-conversation promotion', () => {
  it('renders a transcript whose markers match the citation fragments', async () => {
    fixture = await createFixtureInstance();
    const conversationId = seedConversation(fixture);
    const transcript = renderTranscript(
      getConversation(fixture.instance, conversationId),
      listMessages(fixture.instance, conversationId),
      'A summary.',
    );
    expect(transcript).toContain('[msg-1]');
    expect(transcript).toContain('[msg-4]');
    expect(transcript).toContain('A summary.');
  });

  it('finds conversations only once they have gone quiet', async () => {
    fixture = await createFixtureInstance();
    const conversationId = seedConversation(fixture);
    expect(findQuietConversations(fixture.instance)).toHaveLength(0);
    const later = Date.now() + QUIET_THRESHOLD_MS + 1000;
    expect(findQuietConversations(fixture.instance, later).map((c) => c.conversationId)).toEqual([
      conversationId,
    ]);
  });

  it('promotes to an immutable source and enqueues the normal ingest', async () => {
    fixture = await createFixtureInstance();
    const conversationId = seedConversation(fixture);
    const result = await promoteConversation(fixture.instance, conversationId);

    expect(result.sourceRef).toBe(`conv/${conversationId}`);
    const source = getSourceByRef(fixture.instance, result.sourceRef);
    expect(source?.kind).toBe('conversation');

    // The same ingest path a journal entry takes — no separate pipeline.
    const ingestJobs = fixture.instance.db.db
      .select()
      .from(jobs)
      .all()
      .filter((j) => j.type === 'ingest');
    expect(ingestJobs).toHaveLength(1);
    expect(getConversation(fixture.instance, conversationId).promotedSourceId).toBe(
      source?.sourceId,
    );
    expect(listEvents(fixture.instance.db.db, 'conversation_promoted')).toHaveLength(1);
  });

  it('refuses to promote twice, because sources are immutable', async () => {
    fixture = await createFixtureInstance();
    const conversationId = seedConversation(fixture);
    await promoteConversation(fixture.instance, conversationId);
    await expect(promoteConversation(fixture.instance, conversationId)).rejects.toThrow(
      PromotionError,
    );
  });

  it('skips conversations with too little in them, rather than failing the sweep', async () => {
    fixture = await createFixtureInstance();
    const { conversationId } = createConversation(fixture.instance);
    appendMessage(fixture.instance, conversationId, { role: 'user', content: 'just a thought' });
    expect(MIN_MESSAGES_TO_PROMOTE).toBeGreaterThan(1);

    const later = Date.now() + QUIET_THRESHOLD_MS + 1000;
    const promoted = await promoteQuietConversations(fixture.instance, later);
    expect(promoted).toHaveLength(0);
    // Still unpromoted, and still available to continue.
    expect(getConversation(fixture.instance, conversationId).promotedSourceId).toBeNull();
  });

  it('EXIT CRITERION: a conversation reaches the wiki with claims citing its messages', async () => {
    fixture = await createFixtureInstance();
    const conversationId = seedConversation(fixture);
    const summaryProvider = new FakeProvider(() => 'Discussed the cache change and rollback.');
    await summarizeConversation(fixture.instance, summaryProvider, conversationId);

    const promotion = await promoteConversation(fixture.instance, conversationId);

    // Ingest runs exactly as it does for any other source, and the page it
    // writes cites the specific turns that justify each claim.
    const planner = new FakePlanner(() => ({
      edits: [
        { pagePath: 'wiki/meta/home.md', content: homePage('latency-from-chat') },
        {
          pagePath: 'wiki/notes/latency-from-chat.md',
          content: `---
type: note
sensitivity: internal
---

# Latency, from conversation

The cache change was identified as the likely cause [src: ${promotion.sourceRef}#msg-1].

Rolling back in staging restored latency within the hour [src: ${promotion.sourceRef}#msg-4].
`,
        },
      ],
      confidence: 0.95,
      rationale: 'Integrated the conversation',
    }));

    const runner = new JobRunner(fixture.instance.db.db, {
      ingest: ingestJobHandler(fixture.instance, planner),
    });
    while (await runner.runOnce()) {
      // drain
    }

    // The wiki is lint-clean, which means every one of those citations
    // resolved against the registered conversation source.
    expect(lintInstance(fixture.instance)).toEqual([]);

    const { citations } = await import('../../src/db/schema.js');
    const ledger = fixture.instance.db.db
      .select()
      .from(citations)
      .all()
      .filter((row) => row.pagePath === 'wiki/notes/latency-from-chat.md');
    expect(ledger).toHaveLength(2);
    // Each citation points at a specific message, not just the conversation.
    expect(ledger.map((row) => row.fragment).sort()).toEqual(['msg-1', 'msg-4']);
    expect(new Set(ledger.map((row) => row.sourceId))).toEqual(new Set([promotion.sourceId]));
  });
});
