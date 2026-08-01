/**
 * Citation resolution: every [src: …] on a wiki page parses and resolves to a
 * registered source. An unresolvable reference is a defect the same severity
 * as a broken link; a malformed one is worse.
 */

import { extractCitations, formatSourceRef } from '@velum/core';

import { isExcluded, offsetToLine } from '../pages.js';
import type { LintContext, LintFinding } from '../types.js';

export const RULE_CITATION = 'citation';

export function citationRule(ctx: LintContext): LintFinding[] {
  const findings: LintFinding[] = [];
  for (const page of ctx.pages) {
    const { citations, issues } = extractCitations(page.raw);
    for (const issue of issues) {
      if (isExcluded(page, issue.start)) continue;
      findings.push({
        rule: RULE_CITATION,
        path: page.path,
        line: offsetToLine(page.raw, issue.start),
        message: `malformed citation ${issue.raw}: ${issue.message}`,
      });
    }
    for (const citation of citations) {
      if (isExcluded(page, citation.start)) continue;
      const ref = formatSourceRef(citation.ref);
      if (!ctx.sourceRefs.has(ref)) {
        findings.push({
          rule: RULE_CITATION,
          path: page.path,
          line: offsetToLine(page.raw, citation.start),
          message: `citation does not resolve to a registered source: ${ref}`,
        });
      }
    }
  }
  return findings;
}
