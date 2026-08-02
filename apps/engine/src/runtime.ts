/**
 * The engine runtime: the localhost API, the wiki watcher, and the job runner
 * running together. This is what `velum serve` starts and what the client
 * supervises in Stage 3.
 */

import { ingestJobHandler, reconcileJobHandler } from './ingest/ingest.js';
import type { IngestPlanner } from './ingest/planner.js';
import type { Instance } from './instance/instance.js';
import { JobRunner } from './jobs/runner.js';
import { startServer, type RunningServer } from './api/server.js';
import { startWatcher, type WatcherOptions, type WikiWatcher } from './watch/watcher.js';

export interface EngineRuntimeOptions {
  port?: number;
  /** Omitted (e.g. no provider configured) → ingest jobs stay pending. */
  planner?: IngestPlanner;
  watcher?: WatcherOptions;
}

export interface EngineRuntime {
  server: RunningServer;
  watcher: WikiWatcher;
  runner: JobRunner | undefined;
  stop(): Promise<void>;
}

export async function startEngine(
  instance: Instance,
  options: EngineRuntimeOptions = {},
): Promise<EngineRuntime> {
  const server = await startServer(instance, options.port !== undefined ? { port: options.port } : {});
  const watcher = startWatcher(instance, options.watcher ?? {});

  let runner: JobRunner | undefined;
  if (options.planner !== undefined) {
    runner = new JobRunner(instance.db.db, {
      ingest: ingestJobHandler(instance, options.planner),
      reconcile: reconcileJobHandler(instance, options.planner),
    });
    runner.start();
  }

  return {
    server,
    watcher,
    runner,
    stop: async () => {
      await runner?.stop();
      await watcher.close();
      await server.close();
    },
  };
}
