/**
 * The write gate — the only code path that writes to wiki/ (AGENTS.md rule 4).
 *
 * Applying a set of page edits is mechanical: write the files, run mechanical
 * lint, and either commit (registering citations in the ledger) or revert.
 * A change that introduces new lint findings never lands, no matter how
 * confident the model that proposed it was. The floor is code.
 */

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { appendEvent } from '../db/events.js';
import { withEngineWrite, type Instance } from '../instance/instance.js';
import { lintInstance } from '../lint/lint.js';
import type { LintFinding } from '../lint/types.js';
import { refreshCitationLedger } from './ledger.js';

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

/**
 * Undo exactly the pages this attempt wrote — never a blanket working-tree
 * reset, which would also discard a human's concurrent out-of-band edit that
 * the watcher has not committed yet.
 */
async function revertPages(instance: Instance, edits: PageEdit[]): Promise<void> {
  for (const edit of edits) {
    const tracked = await instance.git
      .raw(['ls-files', '--error-unmatch', edit.pagePath])
      .then(() => true)
      .catch(() => false);
    if (tracked) {
      await instance.git.raw(['checkout', 'HEAD', '--', edit.pagePath]);
    } else {
      rmSync(join(instance.wikiRoot, edit.pagePath), { force: true });
    }
  }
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

  return withEngineWrite(instance, async () => {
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
      await revertPages(instance, edits);
      return {
        applied: false,
        findings: introduced,
        reason: 'the change introduces mechanical lint findings',
      };
    }

    refreshCitationLedger(instance, {
      pagePaths: edits.map((e) => e.pagePath),
      contents: new Map(edits.map((e) => [e.pagePath, e.content])),
      strict: true,
    });
    await instance.git.add(edits.map((e) => e.pagePath));
    const commit = await instance.git.commit(commitMessage);
    appendEvent(instance.db.db, {
      kind: 'wiki_write_applied',
      payload: { pages: edits.map((e) => e.pagePath), commit: commit.commit, commitMessage },
    });
    return { applied: true, commit: commit.commit };
  });
}
