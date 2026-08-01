/**
 * The write gate — the only code path that writes to wiki/ (AGENTS.md rule 4).
 *
 * Applying a set of page edits is mechanical: write the files, run mechanical
 * lint, and either commit (registering citations in the ledger) or revert.
 * A change that introduces new lint findings never lands, no matter how
 * confident the model that proposed it was. The floor is code.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { extractCitations, formatSourceRef } from '@velum/core';
import { eq, inArray } from 'drizzle-orm';

import { appendEvent } from '../db/events.js';
import { citations, sources } from '../db/schema.js';
import type { Instance } from '../instance/instance.js';
import { lintInstance } from '../lint/lint.js';
import { isExcluded, loadPage } from '../lint/pages.js';
import type { LintFinding } from '../lint/types.js';
import { newId, nowIso } from '../util.js';

export interface PageEdit {
  /** Wiki-root-relative path, e.g. "wiki/problems/perf-drift.md". */
  pagePath: string;
  /** Full new page content. */
  content: string;
}

export type ApplyResult =
  | { applied: true; commit: string }
  | { applied: false; findings: LintFinding[]; reason: string };

export class WriteGateError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WriteGateError';
  }
}

function validateEdits(edits: PageEdit[]): void {
  if (edits.length === 0) {
    throw new WriteGateError('an integration must edit at least one page');
  }
  for (const edit of edits) {
    const path = edit.pagePath;
    if (!path.startsWith('wiki/') || !path.endsWith('.md')) {
      throw new WriteGateError(`page edits must target wiki/**/*.md, got: ${path}`);
    }
    if (path.split('/').some((seg) => seg === '' || seg === '.' || seg === '..')) {
      throw new WriteGateError(`page path contains invalid segments: ${path}`);
    }
    if (/[<>:"|?*\\]/.test(path)) {
      throw new WriteGateError(`page path contains characters invalid in filenames: ${path}`);
    }
  }
}

/**
 * User-authored passages (marked per the schema pack's declared marker pair)
 * must survive automated edits verbatim.
 */
function findViolatedUserPassages(
  instance: Instance,
  edits: PageEdit[],
): string | undefined {
  const markers = instance.pack.userAuthoredMarkers;
  if (markers === undefined) return undefined;
  for (const edit of edits) {
    const full = join(instance.wikiRoot, edit.pagePath);
    if (!existsSync(full)) continue;
    const previous = readFileSync(full, 'utf8');
    for (const passage of extractMarkedPassages(previous, markers.start, markers.end)) {
      if (!edit.content.includes(passage)) {
        return `${edit.pagePath}: a user-authored passage was rewritten or removed`;
      }
    }
  }
  return undefined;
}

function extractMarkedPassages(text: string, start: string, end: string): string[] {
  const passages: string[] = [];
  let from = 0;
  while (true) {
    const startIdx = text.indexOf(start, from);
    if (startIdx < 0) break;
    const endIdx = text.indexOf(end, startIdx + start.length);
    if (endIdx < 0) break;
    passages.push(text.slice(startIdx, endIdx + end.length));
    from = endIdx + end.length;
  }
  return passages;
}

/** Findings introduced by this change (pre-existing findings don't block it). */
function newFindings(before: LintFinding[], after: LintFinding[]): LintFinding[] {
  const seen = new Set(before.map((f) => `${f.rule}|${f.path ?? ''}|${f.message}`));
  return after.filter((f) => !seen.has(`${f.rule}|${f.path ?? ''}|${f.message}`));
}

/** Rebuild the Citation Ledger rows for the given pages from their content. */
function refreshCitationLedger(instance: Instance, edits: PageEdit[]): void {
  const db = instance.db.db;
  db.delete(citations)
    .where(inArray(citations.pagePath, edits.map((e) => e.pagePath)))
    .run();
  for (const edit of edits) {
    const page = loadPage(edit.content, edit.pagePath.replace(/^wiki\//, ''));
    for (const citation of extractCitations(page.raw).citations) {
      if (isExcluded(page, citation.start)) continue;
      const ref = formatSourceRef(citation.ref);
      const source = db.select().from(sources).where(eq(sources.sourceRef, ref)).get();
      // Lint has already verified resolvability; a miss here is a bug.
      if (source === undefined) {
        throw new WriteGateError(`citation ${ref} does not resolve after lint passed`);
      }
      db.insert(citations)
        .values({
          citationId: newId(),
          pagePath: edit.pagePath,
          sourceId: source.sourceId,
          fragment: citation.fragment ?? null,
          receipt: citation.receipt ?? null,
          createdAt: nowIso(),
        })
        .run();
    }
  }
}

async function revertWorkingTree(instance: Instance): Promise<void> {
  await instance.git.raw(['checkout', '--', '.']);
  await instance.git.clean('f', ['-d']);
}

/**
 * Apply page edits through the gate: write → lint → commit or revert.
 * Every applied change is one git commit with a meaningful message.
 */
export async function applyEdits(
  instance: Instance,
  edits: PageEdit[],
  commitMessage: string,
): Promise<ApplyResult> {
  validateEdits(edits);

  const violation = findViolatedUserPassages(instance, edits);
  if (violation !== undefined) {
    return { applied: false, findings: [], reason: violation };
  }

  const before = lintInstance(instance);
  for (const edit of edits) {
    const full = join(instance.wikiRoot, edit.pagePath);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, edit.content, 'utf8');
  }

  const introduced = newFindings(before, lintInstance(instance));
  if (introduced.length > 0) {
    await revertWorkingTree(instance);
    return {
      applied: false,
      findings: introduced,
      reason: 'the change introduces mechanical lint findings',
    };
  }

  refreshCitationLedger(instance, edits);
  await instance.git.add(edits.map((e) => e.pagePath));
  const commit = await instance.git.commit(commitMessage);
  appendEvent(instance.db.db, {
    kind: 'wiki_write_applied',
    payload: { pages: edits.map((e) => e.pagePath), commit: commit.commit, commitMessage },
  });
  return { applied: true, commit: commit.commit };
}
