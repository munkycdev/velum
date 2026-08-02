/**
 * The wiki-root file watcher — two behaviors (TechnicalDesign.md):
 *
 * - inbox.md: each non-empty line is captured as a journal source (which
 *   enqueues its ingest) and the file is drained. Capture requires no
 *   session and no particular tool.
 * - Human wiki edits (out-of-band, e.g. Obsidian): mechanical lint runs
 *   immediately, the edit is committed with human attribution, the Citation
 *   Ledger is refreshed leniently, and a reconciliation ingest is enqueued —
 *   the human edit is authoritative; the rest of the wiki catches up.
 *
 * Engine writes are not human edits: operations wrapped in withEngineWrite
 * are ignored while in flight, and anything the engine finished is already
 * committed, so the tree-dirty check filters the stragglers.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { watch, type FSWatcher } from 'chokidar';

import { appendEvent } from '../db/events.js';
import { withEngineWrite, type Instance } from '../instance/instance.js';
import { enqueueReconciliation } from '../ingest/ingest.js';
import { captureJournal } from '../journal/capture.js';
import { lintInstance } from '../lint/lint.js';
import { refreshCitationLedger } from '../wiki/ledger.js';
import type { LintFinding } from '../lint/types.js';

export interface WatcherNotification {
  kind: 'inbox_drained' | 'human_edit';
  detail: Record<string, unknown>;
}

export interface WatcherOptions {
  /** Called after each processed batch — for logging and tests. */
  onNotification?: (notification: WatcherNotification) => void;
  /** chokidar write-settle threshold; lower in tests. */
  stabilityThresholdMs?: number;
}

export interface WikiWatcher {
  close(): Promise<void>;
  /** Resolves when all currently queued work has been processed. */
  idle(): Promise<void>;
}

const DEFAULT_HUMAN = { name: 'User', email: 'user@velum.local' };

export function startWatcher(instance: Instance, options: WatcherOptions = {}): WikiWatcher {
  const human = instance.config.user ?? DEFAULT_HUMAN;
  const notify = options.onNotification ?? (() => undefined);

  // Serialize all processing; chokidar events arrive concurrently.
  let chain: Promise<void> = Promise.resolve();
  const enqueueWork = (work: () => Promise<void>): void => {
    chain = chain.then(work).catch((error: unknown) => {
      console.error('[velum watcher]', (error as Error).message);
    });
  };

  const drainInbox = async (): Promise<void> => {
    const inboxPath = join(instance.wikiRoot, 'inbox.md');
    const raw = readFileSync(inboxPath, 'utf8');
    const lines = raw
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (lines.length === 0) return;

    const captured: string[] = [];
    for (const line of lines) {
      const entry = await captureJournal(instance, { content: `${line}\n` });
      captured.push(entry.sourceRef);
    }
    await withEngineWrite(instance, async () => {
      writeFileSync(inboxPath, '', 'utf8');
      await instance.git.add('inbox.md');
      await instance.git.commit(`drain inbox: ${captured.length} entr${captured.length === 1 ? 'y' : 'ies'}`);
    });
    appendEvent(instance.db.db, { kind: 'inbox_drained', payload: { captured } });
    notify({ kind: 'inbox_drained', detail: { captured } });
  };

  const handleHumanEdits = async (): Promise<void> => {
    const status = await instance.git.status();
    const changed = [...status.modified, ...status.not_added, ...status.deleted]
      .map((p) => p.replaceAll('\\', '/'))
      .filter((p) => p.startsWith('wiki/') && p.endsWith('.md'));
    if (changed.length === 0) return;

    // Feedback now, not at the next review
    const findings: LintFinding[] = lintInstance(instance);

    // Ledger: lenient — unresolvable citations are lint findings, not crashes
    refreshCitationLedger(instance, { pagePaths: changed, strict: false });

    await withEngineWrite(instance, async () => {
      await instance.git.add(changed);
      await instance.git.commit(`edit: ${changed.join(', ')}`, undefined, {
        '--author': `${human.name} <${human.email}>`,
      });
    });
    appendEvent(instance.db.db, {
      kind: 'human_edit',
      payload: { pages: changed, lintFindings: findings.length },
    });

    // The human edit is authoritative; the wiki catches up.
    for (const pagePath of changed) {
      enqueueReconciliation(instance.db.db, pagePath);
    }
    notify({ kind: 'human_edit', detail: { pages: changed, findings } });
  };

  const watcher: FSWatcher = watch(['inbox.md', 'wiki'], {
    cwd: instance.wikiRoot,
    ignoreInitial: false, // process anything that changed while the engine was down
    awaitWriteFinish: {
      stabilityThreshold: options.stabilityThresholdMs ?? 400,
      pollInterval: 50,
    },
  });

  watcher.on('all', (_event, path) => {
    if (instance.engineWrites.depth > 0) return;
    const normalized = path.replaceAll('\\', '/');
    if (normalized === 'inbox.md') {
      enqueueWork(drainInbox);
    } else if (normalized.startsWith('wiki/') && normalized.endsWith('.md')) {
      enqueueWork(handleHumanEdits);
    }
  });

  return {
    close: async () => {
      await watcher.close();
      await chain;
    },
    idle: async () => {
      await chain;
    },
  };
}
