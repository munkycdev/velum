/**
 * The engine runtime: the localhost API, the wiki watcher, the job runner,
 * and the periodic sweeps running together. This is what `velum serve`
 * starts and what the client supervises.
 */

import { AnthropicCompletionProvider } from './chat/anthropic-provider.js';
import { ClaudeCodeCompletionProvider } from './chat/claude-code-provider.js';
import type { CompletionProvider } from './chat/completion.js';
import { chooseChatBackend } from './ingest/provider.js';
import { promoteQuietConversations } from './chat/promote.js';
import { summarizeJobHandler } from './chat/summarize.js';
import { ingestJobHandler, reconcileJobHandler } from './ingest/ingest.js';
import type { IngestPlanner } from './ingest/planner.js';
import type { Instance } from './instance/instance.js';
import { JobRunner } from './jobs/runner.js';
import { startServer, type RunningServer } from './api/server.js';
import { startWatcher, type WatcherOptions, type WikiWatcher } from './watch/watcher.js';

/** How often to look for conversations that have gone quiet. */
const PROMOTION_SWEEP_MS = 5 * 60_000;

export interface EngineRuntimeOptions {
  port?: number;
  /** Omitted (e.g. no provider configured) → ingest jobs stay pending. */
  planner?: IngestPlanner;
  /** Omitted → chat answers 503 and summaries do not run. */
  chatProvider?: CompletionProvider;
  watcher?: WatcherOptions;
  /** Set false in tests that do not want a background timer. */
  promotionSweep?: boolean;
}

export interface EngineRuntime {
  server: RunningServer;
  watcher: WikiWatcher;
  runner: JobRunner | undefined;
  stop(): Promise<void>;
}

/** Build the configured chat backend, or nothing when none is available. */
export function createChatProvider(
  env: NodeJS.ProcessEnv = process.env,
): CompletionProvider | undefined {
  const model = env['VELUM_AI_MODEL'];
  switch (chooseChatBackend(env)) {
    case 'api':
      return new AnthropicCompletionProvider(model === undefined ? {} : { model });
    case 'claude-code':
      return new ClaudeCodeCompletionProvider(model === undefined ? {} : { model });
    default:
      return undefined;
  }
}

export async function startEngine(
  instance: Instance,
  options: EngineRuntimeOptions = {},
): Promise<EngineRuntime> {
  // Chat and summaries are direct completions; ingest is agentic. Both sit
  // behind the same provider configuration, and chat has two backends: an
  // API key, or the user's installed Claude Code.
  const chatProvider = options.chatProvider ?? createChatProvider();

  const server = await startServer(instance, {
    ...(options.port !== undefined ? { port: options.port } : {}),
    ...(chatProvider !== undefined ? { chatProvider } : {}),
  });
  const watcher = startWatcher(instance, options.watcher ?? {});

  let runner: JobRunner | undefined;
  if (options.planner !== undefined || chatProvider !== undefined) {
    runner = new JobRunner(instance.db.db, {
      ...(options.planner !== undefined
        ? {
            ingest: ingestJobHandler(instance, options.planner),
            reconcile: reconcileJobHandler(instance, options.planner),
          }
        : {}),
      ...(chatProvider !== undefined
        ? { summarize: summarizeJobHandler(instance, chatProvider) }
        : {}),
    });
    runner.start();
  }

  // Quiet conversations become sources on their own; capture-triggered
  // ingest means there is never a backlog waiting on the user to convene.
  const sweep =
    options.promotionSweep === false
      ? undefined
      : setInterval(() => {
          void promoteQuietConversations(instance).catch((error: unknown) => {
            console.error('[velum] promotion sweep', (error as Error).message);
          });
        }, PROMOTION_SWEEP_MS);
  sweep?.unref();

  return {
    server,
    watcher,
    runner,
    stop: async () => {
      if (sweep !== undefined) clearInterval(sweep);
      await runner?.stop();
      await watcher.close();
      await server.close();
    },
  };
}
