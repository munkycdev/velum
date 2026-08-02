/**
 * The Stage 3 client-facing API: wiki browsing with citation drill-down,
 * diagnostics, and the SSE event stream.
 */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { runIngest } from '../../src/ingest/ingest.js';
import { captureJournal } from '../../src/journal/capture.js';
import { startServer, type RunningServer } from '../../src/api/server.js';
import { FakePlanner, validPlan } from '../helpers/fake-planner.js';
import { createFixtureInstance, type FixtureInstance } from '../helpers/instance.js';

let fixture: FixtureInstance;
let server: RunningServer;

beforeEach(async () => {
  fixture = await createFixtureInstance();
  server = await startServer(fixture.instance);
  // A wiki with one integrated page, so there is something to browse.
  await runIngest(fixture.instance, new FakePlanner(() => validPlan(0.9)), fixture.sourceId);
});

afterEach(async () => {
  await server.close();
  fixture.cleanup();
});

function api(path: string, init: RequestInit = {}, token: string | null = server.authToken) {
  return fetch(`http://127.0.0.1:${server.port}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(token === null ? {} : { authorization: `Bearer ${token}` }),
      ...init.headers,
    },
  });
}

describe('wiki browsing', () => {
  it('lists pages with their type and section', async () => {
    const res = await api('/wiki/pages');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      pages: Array<{ path: string; name: string; type: string; section: string }>;
    };
    const note = body.pages.find((p) => p.path === 'wiki/notes/observation.md');
    expect(note).toMatchObject({ name: 'notes/observation', type: 'note', section: 'notes' });
  });

  it('reads a page with citations resolved and the link graph', async () => {
    const res = await api('/wiki/page?path=wiki/notes/observation.md');
    expect(res.status).toBe(200);
    const page = (await res.json()) as {
      raw: string;
      citations: Array<{ sourceRef: string; sourceId: string | null; line: number }>;
      inboundLinks: Array<{ path: string }>;
      outboundLinks: unknown[];
    };
    expect(page.raw).toContain('[src: journal/2026-08-01]');
    expect(page.citations).toHaveLength(1);
    expect(page.citations[0]).toMatchObject({
      sourceRef: 'journal/2026-08-01',
      sourceId: fixture.sourceId,
    });
    // The index page links to it
    expect(page.inboundLinks.map((l) => l.path)).toContain('wiki/meta/home.md');
  });

  it('reports unresolved citations without failing the read', async () => {
    const { writeFile } = await import('../helpers/fixtures.js');
    writeFile(
      fixture.instance.wikiRoot,
      'wiki/notes/dangling.md',
      '---\ntype: note\nsensitivity: internal\n---\n\nClaim [src: journal/2099-01-01].\n',
    );
    const page = (await (
      await api('/wiki/page?path=wiki/notes/dangling.md')
    ).json()) as { citations: Array<{ sourceId: string | null }> };
    expect(page.citations[0]?.sourceId).toBeNull();
  });

  it('serves page history from git', async () => {
    const res = await api('/wiki/history?path=wiki/notes/observation.md');
    const body = (await res.json()) as { revisions: Array<{ message: string; author: string }> };
    expect(body.revisions.length).toBeGreaterThan(0);
    expect(body.revisions[0]?.message).toContain('ingest journal/2026-08-01');
  });

  it('drills a citation down to its source and back to the pages citing it', async () => {
    const res = await api('/sources/journal/2026-08-01');
    expect(res.status).toBe(200);
    const source = (await res.json()) as {
      kind: string;
      content: string;
      citedBy: Array<{ path: string }>;
    };
    expect(source.kind).toBe('journal');
    expect(source.content).toContain('Cache change');
    expect(source.citedBy.map((p) => p.path)).toContain('wiki/notes/observation.md');
  });

  it('404s unknown pages and sources, 400s paths outside the wiki', async () => {
    expect((await api('/wiki/page?path=wiki/notes/nope.md')).status).toBe(404);
    expect((await api('/wiki/page?path=sources/journal/2026-08-01.md')).status).toBe(400);
    expect((await api('/wiki/page')).status).toBe(400);
    expect((await api('/sources/journal/2099-01-01')).status).toBe(404);
  });
});

describe('journal history', () => {
  it('lists recent entries newest first', async () => {
    await captureJournal(fixture.instance, { content: 'later entry', date: '2026-08-05' });
    const body = (await (await api('/journal?limit=5')).json()) as {
      entries: Array<{ sourceRef: string; content: string }>;
    };
    expect(body.entries[0]?.sourceRef).toBe('journal/2026-08-05');
    expect(body.entries[0]?.content).toBe('later entry');
    expect((await api('/journal?limit=0')).status).toBe(400);
  });
});

describe('diagnostics', () => {
  it('reports instance, counts, lint health, and job history', async () => {
    const body = (await (await api('/diagnostics')).json()) as {
      instance: { pack: { name: string } };
      counts: { sources: number; pages: number };
      lint: { clean: boolean; byRule: unknown[] };
      recentJobs: unknown[];
    };
    expect(body.instance.pack.name).toBe('fixture-pack');
    expect(body.counts.sources).toBe(1);
    expect(body.counts.pages).toBe(2);
    expect(body.lint.clean).toBe(true);
    expect(Array.isArray(body.recentJobs)).toBe(true);
  });

  it('surfaces lint findings rather than hiding them', async () => {
    const { writeFile } = await import('../helpers/fixtures.js');
    writeFile(
      fixture.instance.wikiRoot,
      'wiki/notes/orphan.md',
      '---\ntype: note\nsensitivity: internal\n---\n\nClaim [src: journal/2026-08-01].\n',
    );
    const body = (await (await api('/diagnostics')).json()) as {
      lint: { clean: boolean; byRule: Array<{ rule: string; count: number }> };
    };
    expect(body.lint.clean).toBe(false);
    expect(body.lint.byRule.some((r) => r.rule === 'orphan')).toBe(true);
  });
});

describe('browser access (CORS)', () => {
  // The Tauri webview is cross-origin to 127.0.0.1, so these headers are
  // required in production, not only for the dev server.
  it('allows the Tauri and localhost dev origins', async () => {
    for (const origin of [
      'tauri://localhost',
      'http://tauri.localhost',
      'http://localhost:5173',
      'http://127.0.0.1:5173',
    ]) {
      const res = await api('/wiki/pages', { headers: { origin } });
      expect(res.status, origin).toBe(200);
      expect(res.headers.get('access-control-allow-origin'), origin).toBe(origin);
    }
  });

  it('answers preflight for the authorization header', async () => {
    const res = await api('/journal', {
      method: 'OPTIONS',
      headers: {
        origin: 'http://localhost:5173',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'authorization',
      },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('access-control-allow-headers')).toContain('authorization');
  });

  it('does not reflect arbitrary origins', async () => {
    const res = await api('/wiki/pages', { headers: { origin: 'https://evil.example' } });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });
});

describe('live updates', () => {
  it('serves events after a cursor', async () => {
    const first = (await (await api('/events?after=0')).json()) as {
      events: Array<{ seq: number; kind: string }>;
    };
    expect(first.events.length).toBeGreaterThan(0);
    const head = first.events.at(-1)!.seq;
    expect(
      ((await (await api(`/events?after=${head}`)).json()) as { events: unknown[] }).events,
    ).toEqual([]);

    await captureJournal(fixture.instance, { content: 'new thought', date: '2026-08-06' });
    const next = (await (await api(`/events?after=${head}`)).json()) as {
      events: Array<{ kind: string }>;
    };
    expect(next.events.some((e) => e.kind === 'source_registered')).toBe(true);
    expect((await api('/events?after=-1')).status).toBe(400);
  });

  it('streams events over SSE as they happen', async () => {
    const controller = new AbortController();
    const res = await fetch(
      `http://127.0.0.1:${server.port}/events/stream?token=${server.authToken}`,
      { signal: controller.signal },
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/event-stream');

    const reader = res.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    const readUntil = async (needle: string, timeoutMs = 15_000): Promise<string> => {
      const deadline = Date.now() + timeoutMs;
      while (!buffer.includes(needle) && Date.now() < deadline) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
      }
      return buffer;
    };

    await readUntil('event: ready');
    // A change made through a different path still reaches the stream.
    await captureJournal(fixture.instance, { content: 'streamed', date: '2026-08-07' });
    const seen = await readUntil('source_registered');
    expect(seen).toContain('event: source_registered');

    controller.abort();
    await reader.cancel().catch(() => undefined);
  });

  it('requires the token on the stream too', async () => {
    expect((await api('/events/stream', {}, null)).status).toBe(401);
  });
});
