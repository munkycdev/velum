/**
 * Repairability by construction: sources are immutable, the wiki is derived.
 * Replay clears the wiki and re-runs ingest over every registered source in
 * capture order — regeneration, not archaeology. Re-derivation replays
 * captured sources; it never re-acquires.
 */

import { readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { sql } from 'drizzle-orm';

import { appendEvent } from '../db/events.js';
import { citations, sources } from '../db/schema.js';
import { withEngineWrite, type Instance } from '../instance/instance.js';
import { runIngest, type IngestOutcome } from './ingest.js';
import type { IngestPlanner } from './planner.js';

export interface ReplayResult {
  cleared: boolean;
  outcomes: Array<{ sourceRef: string } & IngestOutcome>;
}

/** Remove every derived page (and its ledger rows), committing the clearing. */
export async function clearWiki(instance: Instance): Promise<void> {
  await withEngineWrite(instance, async () => {
    const wikiDir = join(instance.wikiRoot, 'wiki');
    for (const entry of readdirSync(wikiDir, { withFileTypes: true })) {
      if (entry.name === '.gitkeep') continue;
      rmSync(join(wikiDir, entry.name), { recursive: true, force: true });
    }
    instance.db.db.delete(citations).run();
    await instance.git.add('.');
    const status = await instance.git.status();
    if (!status.isClean()) {
      await instance.git.commit('reingest: clear derived wiki');
    }
    appendEvent(instance.db.db, { kind: 'wiki_cleared' });
  });
}

/**
 * Clear the wiki and re-ingest every source in capture order. Plans routed
 * exactly as live ingest: high-confidence integrations re-apply, anything
 * else queues for review.
 */
export async function replayIngest(
  instance: Instance,
  planner: IngestPlanner,
): Promise<ReplayResult> {
  await clearWiki(instance);
  const rows = instance.db.db.select().from(sources).orderBy(sql`rowid`).all();
  const outcomes: ReplayResult['outcomes'] = [];
  for (const source of rows) {
    const outcome = await runIngest(instance, planner, source.sourceId);
    outcomes.push({ sourceRef: source.sourceRef, ...outcome });
  }
  appendEvent(instance.db.db, {
    kind: 'reingest_completed',
    payload: { sources: rows.length },
  });
  return { cleared: true, outcomes };
}
