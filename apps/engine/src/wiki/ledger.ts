/**
 * Citation Ledger maintenance: rebuild the rows for a set of wiki pages from
 * their on-disk content. Strict mode (the write gate) treats an unresolvable
 * reference as a bug — lint ran first; lenient mode (human edits) skips them,
 * because lint reports those findings to the human instead.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { extractCitations, formatSourceRef } from '@velum/core';
import { eq, inArray } from 'drizzle-orm';

import { citations, sources } from '../db/schema.js';
import type { Instance } from '../instance/instance.js';
import { isExcluded, loadPage } from '../lint/pages.js';
import { newId, nowIso } from '../util.js';

export class LedgerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LedgerError';
  }
}

export interface LedgerRefreshInput {
  /** Wiki-root-relative page paths ("wiki/…"). */
  pagePaths: string[];
  /** Optional in-memory contents keyed by page path; falls back to disk. */
  contents?: Map<string, string>;
  strict: boolean;
}

export function refreshCitationLedger(instance: Instance, input: LedgerRefreshInput): void {
  if (input.pagePaths.length === 0) return;
  const db = instance.db.db;
  db.delete(citations).where(inArray(citations.pagePath, input.pagePaths)).run();

  for (const pagePath of input.pagePaths) {
    let raw = input.contents?.get(pagePath);
    if (raw === undefined) {
      const full = join(instance.wikiRoot, pagePath);
      if (!existsSync(full)) continue; // deleted page: rows are gone, done
      raw = readFileSync(full, 'utf8');
    }
    const page = loadPage(raw, pagePath.replace(/^wiki\//, ''));
    for (const citation of extractCitations(page.raw).citations) {
      if (isExcluded(page, citation.start)) continue;
      const ref = formatSourceRef(citation.ref);
      const source = db.select().from(sources).where(eq(sources.sourceRef, ref)).get();
      if (source === undefined) {
        if (input.strict) {
          throw new LedgerError(`citation ${ref} does not resolve after lint passed`);
        }
        continue;
      }
      db.insert(citations)
        .values({
          citationId: newId(),
          pagePath,
          sourceId: source.sourceId,
          fragment: citation.fragment ?? null,
          receipt: citation.receipt ?? null,
          createdAt: nowIso(),
        })
        .run();
    }
  }
}
