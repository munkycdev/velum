import { describe, expect, it, vi } from 'vitest';

import { EngineClient, EngineError } from './client.js';

function stubFetch(
  handler: (url: string, init: RequestInit) => { status?: number; body: unknown },
): typeof fetch {
  return vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const { status = 200, body } = handler(String(input), init);
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  }) as unknown as typeof fetch;
}

function client(fetchImpl: typeof fetch): EngineClient {
  return new EngineClient({
    baseUrl: 'http://127.0.0.1:4000/',
    authToken: 'test-token',
    fetchImpl,
  });
}

describe('EngineClient', () => {
  it('sends the per-install token on every request', async () => {
    const seen: RequestInit[] = [];
    const engine = client(
      stubFetch((_url, init) => {
        seen.push(init);
        return { body: { pages: [] } };
      }),
    );
    await engine.listPages();
    expect((seen[0]?.headers as Record<string, string>)['authorization']).toBe(
      'Bearer test-token',
    );
  });

  it('normalizes a trailing slash in the base URL', async () => {
    const urls: string[] = [];
    const engine = client(
      stubFetch((url) => {
        urls.push(url);
        return { body: { pages: [] } };
      }),
    );
    await engine.listPages();
    expect(urls[0]).toBe('http://127.0.0.1:4000/wiki/pages');
  });

  it('encodes page paths in query parameters', async () => {
    const urls: string[] = [];
    const engine = client(
      stubFetch((url) => {
        urls.push(url);
        return { body: {} };
      }),
    );
    await engine.readPage('wiki/notes/a b.md');
    expect(urls[0]).toContain('path=wiki%2Fnotes%2Fa%20b.md');
  });

  it('surfaces the engine error message and status', async () => {
    const engine = client(stubFetch(() => ({ status: 404, body: { error: 'page not found' } })));
    await expect(engine.readPage('wiki/nope.md')).rejects.toThrow(EngineError);
    await expect(engine.readPage('wiki/nope.md')).rejects.toMatchObject({
      message: 'page not found',
      status: 404,
    });
  });

  it('falls back to a status message when the body carries no error', async () => {
    const engine = client(stubFetch(() => ({ status: 500, body: {} })));
    await expect(engine.diagnostics()).rejects.toThrow('request failed: 500');
  });

  it('puts the token in the SSE URL, since EventSource cannot set headers', () => {
    const engine = client(stubFetch(() => ({ body: {} })));
    expect(engine.eventStreamUrl()).toBe(
      'http://127.0.0.1:4000/events/stream?token=test-token',
    );
    expect(engine.eventStreamUrl(12)).toContain('&after=12');
  });

  it('posts journal captures with an optional date', async () => {
    const bodies: string[] = [];
    const engine = client(
      stubFetch((_url, init) => {
        bodies.push(String(init.body));
        return { body: { sourceId: 's', sourceRef: 'journal/2026-08-01', jobId: 'j' } };
      }),
    );
    await engine.captureJournal('hello', '2026-08-01');
    await engine.captureJournal('no date');
    expect(JSON.parse(bodies[0]!)).toEqual({ content: 'hello', date: '2026-08-01' });
    expect(JSON.parse(bodies[1]!)).toEqual({ content: 'no date' });
  });
});
