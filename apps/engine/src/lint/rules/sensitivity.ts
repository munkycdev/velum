/**
 * Sensitivity placement: a page's sensitivity class must be one its page type
 * allows (e.g. person-performance observations only in private-classed pages).
 * Presence and class validity are the frontmatter rule's job.
 */

import { getPageType } from '@velum/core';

import type { LintContext, LintFinding } from '../types.js';

export const RULE_SENSITIVITY = 'sensitivity-placement';

export function sensitivityRule(ctx: LintContext): LintFinding[] {
  const findings: LintFinding[] = [];
  for (const page of ctx.pages) {
    const frontmatter = page.frontmatter;
    if (frontmatter === null) continue;
    const type = frontmatter['type'];
    const pageType = typeof type === 'string' ? getPageType(ctx.pack, type) : undefined;
    if (pageType?.allowedSensitivities === undefined) continue;

    const sensitivity = frontmatter['sensitivity'];
    if (typeof sensitivity !== 'string') continue;
    if (!ctx.pack.sensitivity.classes.includes(sensitivity)) continue;
    if (!pageType.allowedSensitivities.includes(sensitivity)) {
      findings.push({
        rule: RULE_SENSITIVITY,
        path: page.path,
        line: 1,
        message: `pages of type "${pageType.id}" must be classed ${pageType.allowedSensitivities.join(' or ')}, not "${sensitivity}"`,
      });
    }
  }
  return findings;
}
