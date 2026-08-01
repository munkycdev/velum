import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { runIngest } from '../../src/ingest/ingest.js';
import { listPendingProposals } from '../../src/review/queue.js';
import { startServer, type RunningServer } from '../../src/api/server.js';
import { FakePlanner, validPlan } from '../helpers/fake-planner.js';
import { createFixtureInstance, type FixtureInstance } from '../helpers/instance.js';

let fixture: FixtureInstance;
let server: RunningServer;

beforeEach(async () => {
  fixture = await createFixtureInstance();
  server = await startServer(fixture.instance);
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

describe('engine API', () => {
  it('serves unauthenticated health', async () => {
    const res = await api('/health', {}, null);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, pack: { name: 'fixture-pack' } });
  });

  it('rejects requests without the per-install token', async () => {
    expect((await api('/review', {}, null)).status).toBe(401);
    expect((await api('/review', {}, 'wrong-token')).status).toBe(401);
  });

  it('captures journal entries and enqueues ingest', async () => {
    const res = await api('/journal', {
      method: 'POST',
      body: JSON.stringify({ content: '# Entry\n\nvia API\n', date: '2026-08-02' }),
    });
    expect(res.status).toBe(201);
    const captured = (await res.json()) as { sourceRef: string; jobId: string };
    expect(captured.sourceRef).toBe('journal/2026-08-02');

    const jobRes = await api(`/jobs/${captured.jobId}`);
    expect(jobRes.status).toBe(200);
    expect(await jobRes.json()).toMatchObject({ type: 'ingest', status: 'pending' });
  });

  it('rejects bad journal bodies', async () => {
    expect((await api('/journal', { method: 'POST', body: 'not json' })).status).toBe(400);
    expect(
      (await api('/journal', { method: 'POST', body: JSON.stringify({}) })).status,
    ).toBe(400);
    expect(
      (
        await api('/journal', {
          method: 'POST',
          body: JSON.stringify({ content: '   ' }),
        })
      ).status,
    ).toBe(400);
  });

  it('unknown jobs 404', async () => {
    expect((await api('/jobs/nope')).status).toBe(404);
  });

  describe('review queue endpoints', () => {
    let proposalId: string;

    beforeEach(async () => {
      await runIngest(fixture.instance, new FakePlanner(() => validPlan(0.3)), fixture.sourceId);
      proposalId = listPendingProposals(fixture.instance)[0]!.proposalId;
    });

    it('lists and inspects proposals with diffs', async () => {
      const list = (await (await api('/review')).json()) as { proposals: unknown[] };
      expect(list.proposals).toHaveLength(1);

      const detailRes = await api(`/review/${proposalId}`);
      expect(detailRes.status).toBe(200);
      const detail = (await detailRes.json()) as { diffs: Array<{ before: null | string }> };
      expect(detail.diffs).toHaveLength(2);

      expect((await api('/review/nope')).status).toBe(404);
    });

    it('approves through the gate', async () => {
      const res = await api(`/review/${proposalId}/approve`, { method: 'POST' });
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ decision: 'approved' });
      // Deciding again conflicts
      expect((await api(`/review/${proposalId}/approve`, { method: 'POST' })).status).toBe(409);
      expect((await api(`/review/${proposalId}/reject`, { method: 'POST' })).status).toBe(409);
    });

    it('rejects and 404s unknown proposals', async () => {
      const res = await api(`/review/${proposalId}/reject`, { method: 'POST' });
      expect(await res.json()).toMatchObject({ decision: 'rejected' });
      expect((await api('/review/nope/approve', { method: 'POST' })).status).toBe(404);
    });
  });
});
