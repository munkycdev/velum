/**
 * Mechanical lint — the drift floor. Plain code, no model attention: runs on
 * every wiki write (once the watcher exists) and on demand via `velum lint`.
 */

import { sources } from '../db/schema.js';
import type { Instance } from '../instance/instance.js';
import { loadWikiPages } from './pages.js';
import { citationRule } from './rules/citations.js';
import { frontmatterRule } from './rules/frontmatter.js';
import { orphanRule } from './rules/orphans.js';
import { sensitivityRule } from './rules/sensitivity.js';
import { stableIdRule } from './rules/stable-ids.js';
import { taskDatesRule } from './rules/task-dates.js';
import { unsourcedClaimRule } from './rules/unsourced-claims.js';
import { wikiLinkRule } from './rules/wiki-links.js';
import type { LintContext, LintFinding, LintRule } from './types.js';

const RULES: LintRule[] = [
  frontmatterRule,
  wikiLinkRule,
  citationRule,
  stableIdRule,
  orphanRule,
  unsourcedClaimRule,
  sensitivityRule,
  taskDatesRule,
];

export function lintInstance(instance: Instance): LintFinding[] {
  const context: LintContext = {
    pack: instance.pack,
    pages: loadWikiPages(instance.wikiRoot),
    sourceRefs: new Set(
      instance.db.db
        .select({ sourceRef: sources.sourceRef })
        .from(sources)
        .all()
        .map((row) => row.sourceRef),
    ),
    db: instance.db.db,
  };
  return RULES.flatMap((rule) => rule(context)).sort(
    (a, b) =>
      (a.path ?? '').localeCompare(b.path ?? '') ||
      (a.line ?? 0) - (b.line ?? 0) ||
      a.rule.localeCompare(b.rule),
  );
}

export function formatFindings(findings: LintFinding[]): string {
  return findings
    .map((f) => {
      const location = f.path === undefined ? '(db)' : `${f.path}:${f.line ?? 1}`;
      return `${location} [${f.rule}] ${f.message}`;
    })
    .join('\n');
}
