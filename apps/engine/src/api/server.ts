/**
 * The localhost engine API (Hono, 127.0.0.1 only, bearer-token guarded).
 *
 * Stage 2 surface: journal capture, the review queue, job status.
 * Stage 3 surface: wiki browsing with citation drill-down, diagnostics, and
 * an SSE event stream for live updates.
 */

import { serve, type ServerType } from '@hono/node-server';
import { eq } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { streamSSE } from 'hono/streaming';

import { jobs } from '../db/schema.js';
import { sendMessage } from '../chat/chat.js';
import type { CompletionProvider } from '../chat/completion.js';
import {
  ConversationError,
  createConversation,
  currentSummary,
  getConversation,
  listConversations,
  listMessages,
} from '../chat/conversations.js';
import { PromotionError, promoteConversation } from '../chat/promote.js';
import type { Instance } from '../instance/instance.js';
import {
  captureJournal,
  JournalCaptureError,
  listJournalEntries,
} from '../journal/capture.js';
import {
  approveProposal,
  inspectProposal,
  listPendingProposals,
  rejectProposal,
  ReviewError,
} from '../review/queue.js';
import {
  listWikiPages,
  readPageHistory,
  readSource,
  readWikiPage,
  WikiBrowseError,
} from '../wiki/browse.js';
import { collectDiagnostics } from './diagnostics.js';
import { eventsSince, latestEventSeq } from './event-stream.js';
import { loadOrCreateAuthToken } from './auth.js';

/** How often the SSE stream polls the event log for new rows. */
const SSE_POLL_MS = 400;

/**
 * Origins allowed to call the API from a browser context.
 *
 * The Tauri webview is cross-origin to 127.0.0.1 just as a dev server is, so
 * this is required in production, not merely for `pnpm dev`. It is not the
 * security boundary — the per-install token is — but the allowlist stays
 * explicit rather than reflecting whatever asks.
 */
const ALLOWED_ORIGIN_PATTERNS = [
  /^tauri:\/\/localhost$/,
  /^https?:\/\/tauri\.localhost$/,
  /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
];

export function isAllowedOrigin(origin: string): boolean {
  return ALLOWED_ORIGIN_PATTERNS.some((pattern) => pattern.test(origin));
}

export function createApi(
  instance: Instance,
  authToken: string,
  /** Omitted when no AI provider is configured; chat then answers 503. */
  chatProvider?: CompletionProvider,
): Hono {
  const app = new Hono();

  app.use('*', async (c, next) => {
    const origin = c.req.header('origin');
    if (origin !== undefined && isAllowedOrigin(origin)) {
      c.header('access-control-allow-origin', origin);
      c.header('vary', 'origin');
      c.header('access-control-allow-headers', 'authorization, content-type');
      c.header('access-control-allow-methods', 'GET, POST, OPTIONS');
      c.header('access-control-max-age', '600');
    }
    if (c.req.method === 'OPTIONS') {
      return c.body(null, origin !== undefined && isAllowedOrigin(origin) ? 204 : 403);
    }
    return next();
  });

  // Health stays unauthenticated so a client can find the engine pre-auth.
  app.get('/health', (c) =>
    c.json({ ok: true, pack: { name: instance.pack.name, version: instance.pack.version } }),
  );

  app.use('*', async (c, next) => {
    if (c.req.path === '/health') return next();
    // EventSource cannot set headers, so the stream also accepts ?token=.
    const supplied =
      c.req.header('authorization')?.replace(/^Bearer /, '') ?? c.req.query('token');
    if (supplied !== authToken) {
      return c.json({ error: 'unauthorized' }, 401);
    }
    return next();
  });

  // ---------------------------------------------------------------- journal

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

  app.get('/journal', (c) => {
    const limit = Number(c.req.query('limit') ?? '30');
    if (!Number.isFinite(limit) || limit < 1 || limit > 500) {
      return c.json({ error: 'limit must be between 1 and 500' }, 400);
    }
    return c.json({ entries: listJournalEntries(instance, limit) });
  });

  // --------------------------------------------------------- conversations

  app.get('/conversations', (c) =>
    c.json({ conversations: listConversations(instance) }),
  );

  app.post('/conversations', async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { title?: string };
    return c.json(
      createConversation(instance, typeof body.title === 'string' ? body.title : undefined),
      201,
    );
  });

  const conversationError = (c: Context, error: unknown) => {
    if (error instanceof ConversationError) {
      return c.json({ error: error.message }, error.code === 'not_found' ? 404 : 400);
    }
    throw error;
  };

  app.get('/conversations/:id', (c) => {
    const id = c.req.param('id') ?? '';
    try {
      return c.json({
        conversation: getConversation(instance, id),
        messages: listMessages(instance, id),
        summary: currentSummary(instance, id) ?? null,
      });
    } catch (error) {
      return conversationError(c, error);
    }
  });

  app.post('/conversations/:id/messages', async (c) => {
    if (chatProvider === undefined) {
      return c.json(
        { error: 'no AI provider is configured, so the partner cannot answer' },
        503,
      );
    }
    let body: { content?: string };
    try {
      body = (await c.req.json()) as typeof body;
    } catch {
      return c.json({ error: 'body must be JSON' }, 400);
    }
    if (typeof body.content !== 'string' || body.content.trim().length === 0) {
      return c.json({ error: '"content" (non-empty string) is required' }, 400);
    }
    try {
      const result = await sendMessage(
        instance,
        chatProvider,
        c.req.param('id') ?? '',
        body.content,
      );
      return c.json(
        {
          userMessage: result.userMessage,
          reply: result.reply.message,
          groundedIn: result.reply.context.groundedIn,
          refusal: result.reply.refusal ?? null,
        },
        201,
      );
    } catch (error) {
      return conversationError(c, error);
    }
  });

  app.post('/conversations/:id/promote', async (c) => {
    try {
      return c.json(await promoteConversation(instance, c.req.param('id') ?? ''));
    } catch (error) {
      if (error instanceof PromotionError) return c.json({ error: error.message }, 409);
      return conversationError(c, error);
    }
  });

  // ------------------------------------------------------------------ wiki

  app.get('/wiki/pages', (c) => c.json({ pages: listWikiPages(instance) }));

  const wikiError = (c: Context, error: unknown) => {
    if (error instanceof WikiBrowseError) {
      return c.json({ error: error.message }, error.code === 'invalid' ? 400 : 404);
    }
    throw error;
  };

  app.get('/wiki/page', (c) => {
    const path = c.req.query('path');
    if (path === undefined) return c.json({ error: '"path" query is required' }, 400);
    try {
      return c.json(readWikiPage(instance, path));
    } catch (error) {
      return wikiError(c, error);
    }
  });

  app.get('/wiki/history', async (c) => {
    const path = c.req.query('path');
    if (path === undefined) return c.json({ error: '"path" query is required' }, 400);
    try {
      return c.json({ revisions: await readPageHistory(instance, path) });
    } catch (error) {
      return wikiError(c, error);
    }
  });

  app.get('/sources/:ref{.+}', (c) => {
    try {
      return c.json(readSource(instance, c.req.param('ref') ?? ''));
    } catch (error) {
      return wikiError(c, error);
    }
  });

  // ---------------------------------------------------------------- review

  app.get('/review', (c) => c.json({ proposals: listPendingProposals(instance) }));

  app.get('/review/:id', (c) => {
    try {
      return c.json(inspectProposal(instance, c.req.param('id') ?? ''));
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

  // ------------------------------------------------------- jobs and status

  app.get('/jobs/:id', (c) => {
    const row = instance.db.db
      .select()
      .from(jobs)
      .where(eq(jobs.jobId, c.req.param('id') ?? ''))
      .get();
    if (row === undefined) return c.json({ error: 'unknown job' }, 404);
    return c.json({ ...row, payload: JSON.parse(row.payload) as unknown });
  });

  app.get('/diagnostics', (c) => c.json(collectDiagnostics(instance)));

  // --------------------------------------------------------- live updates

  app.get('/events', (c) => {
    const after = Number(c.req.query('after') ?? '0');
    if (!Number.isFinite(after) || after < 0) {
      return c.json({ error: '"after" must be a non-negative number' }, 400);
    }
    return c.json({ events: eventsSince(instance.db.db, after) });
  });

  app.get('/events/stream', (c) => {
    const requested = c.req.query('after');
    // No cursor means "from now": replaying an entire history on connect is
    // never what a freshly-opened window wants.
    let cursor =
      requested === undefined ? latestEventSeq(instance.db.db) : Number(requested);
    if (!Number.isFinite(cursor) || cursor < 0) {
      return c.json({ error: '"after" must be a non-negative number' }, 400);
    }
    return streamSSE(c, async (stream) => {
      await stream.writeSSE({ event: 'ready', data: JSON.stringify({ cursor }) });
      while (!stream.closed && !stream.aborted) {
        for (const event of eventsSince(instance.db.db, cursor)) {
          cursor = event.seq;
          await stream.writeSSE({
            id: String(event.seq),
            event: event.kind,
            data: JSON.stringify(event),
          });
        }
        await stream.sleep(SSE_POLL_MS);
      }
    });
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
  options: { port?: number; chatProvider?: CompletionProvider } = {},
): Promise<RunningServer> {
  const authToken = loadOrCreateAuthToken(instance.dir);
  const app = createApi(instance, authToken, options.chatProvider);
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
