/**
 * Stable-ID resolution: frontmatter fields typed stable-id(-list) must hold
 * IDs declared by their taxonomy (e.g. the work pack's domain numbering).
 */

import { getPageType, getTaxonomy, stableIdFields } from '@velum/core';

import type { LintContext, LintFinding } from '../types.js';

export const RULE_STABLE_ID = 'stable-id';

export function stableIdRule(ctx: LintContext): LintFinding[] {
  const findings: LintFinding[] = [];
  for (const page of ctx.pages) {
    const frontmatter = page.frontmatter;
    if (frontmatter === null) continue;
    const type = frontmatter['type'];
    if (typeof type !== 'string') continue;
    const pageType = getPageType(ctx.pack, type);
    if (pageType === undefined) continue;

    for (const field of stableIdFields(pageType)) {
      const value = frontmatter[field.name];
      if (value === undefined) continue; // presence is the frontmatter rule's job
      const values = Array.isArray(value) ? value : [value];
      // Pack validation guarantees the taxonomy reference exists.
      const taxonomy = getTaxonomy(ctx.pack, field.taxonomy ?? '');
      for (const candidate of values) {
        if (typeof candidate !== 'string' || !taxonomy?.ids.includes(candidate)) {
          findings.push({
            rule: RULE_STABLE_ID,
            path: page.path,
            line: 1,
            message: `field "${field.name}": ${JSON.stringify(candidate)} is not a stable ID in taxonomy "${field.taxonomy}"`,
          });
        }
      }
    }
  }
  return findings;
}
