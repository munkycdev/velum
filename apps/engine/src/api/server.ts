/**
 * The localhost engine API (Hono, 127.0.0.1 only, bearer-token guarded).
 * Stage 2 surface: journal capture, the review queue, and job status.
 */

import { serve, type ServerType } from '@hono/node-server';
import { eq } from 'drizzle-orm';
import { Hono, type Context } from 'hono';

import { jobs } from '../db/schema.js';
import type { Instance } from '../instance/instance.js';
import { captureJournal, JournalCaptureError } from '../journal/capture.js';
import {
  approveProposal,
  inspectProposal,
  listPendingProposals,
  rejectProposal,
  ReviewError,
} from '../review/queue.js';
import { loadOrCreateAuthToken } from './auth.js';

export function createApi(instance: Instance, authToken: string): Hono {
  const app = new Hono();

  // Health stays unauthenticated so a client can find the engine pre-auth.
  app.get('/health', (c) =>
    c.json({ ok: true, pack: { name: instance.pack.name, version: instance.pack.version } }),
  );

  app.use('*', async (c, next) => {
    if (c.req.path === '/health') return next();
    const header = c.req.header('authorization');
    if (header !== `Bearer ${authToken}`) {
      return c.json({ error: 'unauthorized' }, 401);
    }
    return next();
  });

  app.post('/journal', async (c) => {
    let body: { content?: string; date?: string };
    try {
      body = (await c.req.json()) as typeof body;
    } catch {
      return c.json({ error: 'body must be JSON' }, 400);
    }
    if (typeof body.content !== 'string') {
      return c.json({ error: '"content" (string) is required' }, 400);
    }
    try {
      const captured = await captureJournal(instance, {
        content: body.content,
        ...(body.date !== undefined ? { date: body.date } : {}),
      });
      return c.json(captured, 201);
    } catch (error) {
      if (error instanceof JournalCaptureError) {
        return c.json({ error: error.message }, 400);
      }
      throw error;
    }
  });

  app.get('/review', (c) => c.json({ proposals: listPendingProposals(instance) }));

  app.get('/review/:id', (c) => {
    try {
      return c.json(inspectProposal(instance, c.req.param('id')));
    } catch (error) {
      if (error instanceof ReviewError && error.code === 'not_found') {
        return c.json({ error: error.message }, 404);
      }
      throw error;
    }
  });

  const decide = (action: 'approve' | 'reject') => async (c: Context) => {
    const id = c.req.param('id') ?? '';
    try {
      const decision =
        action === 'approve'
          ? await approveProposal(instance, id)
          : rejectProposal(instance, id);
      return c.json(decision);
    } catch (error) {
      if (error instanceof ReviewError) {
        return c.json({ error: error.message }, error.code === 'not_found' ? 404 : 409);
      }
      throw error;
    }
  };
  app.post('/review/:id/approve', decide('approve'));
  app.post('/review/:id/reject', decide('reject'));

  app.get('/jobs/:id', (c) => {
    const row = instance.db.db
      .select()
      .from(jobs)
      .where(eq(jobs.jobId, c.req.param('id')))
      .get();
    if (row === undefined) return c.json({ error: 'unknown job' }, 404);
    return c.json({ ...row, payload: JSON.parse(row.payload) as unknown });
  });

  return app;
}

export interface RunningServer {
  port: number;
  authToken: string;
  close(): Promise<void>;
}

export function startServer(
  instance: Instance,
  options: { port?: number } = {},
): Promise<RunningServer> {
  const authToken = loadOrCreateAuthToken(instance.dir);
  const app = createApi(instance, authToken);
  return new Promise((resolve) => {
    const server: ServerType = serve(
      { fetch: app.fetch, port: options.port ?? 0, hostname: '127.0.0.1' },
      (info) => {
        resolve({
          port: info.port,
          authToken,
          close: () =>
            new Promise<void>((done, fail) =>
              server.close((err) => (err ? fail(err) : done())),
            ),
        });
      },
    );
  });
}
