/**
 * Orphan detection: every page is reachable via at least one inbound wiki
 * link, unless its page type is declared orphanExempt (index/root pages).
 */

import { getPageType } from '@velum/core';

import { extractWikiLinks } from '../pages.js';
import type { LintContext, LintFinding } from '../types.js';
import { buildLinkIndex, resolveWikiLink } from './wiki-links.js';

export const RULE_ORPHAN = 'orphan';

export function orphanRule(ctx: LintContext): LintFinding[] {
  const index = buildLinkIndex(ctx.pages);
  const linked = new Set<string>();
  for (const page of ctx.pages) {
    for (const link of extractWikiLinks(page)) {
      for (const targetPage of resolveWikiLink(index, link.target)) {
        if (targetPage.path !== page.path) {
          linked.add(targetPage.path);
        }
      }
    }
  }

  const findings: LintFinding[] = [];
  for (const page of ctx.pages) {
    const type = page.frontmatter?.['type'];
    const pageType = typeof type === 'string' ? getPageType(ctx.pack, type) : undefined;
    if (pageType?.orphanExempt === true) continue;
    if (!linked.has(page.path)) {
      findings.push({
        rule: RULE_ORPHAN,
        path: page.path,
        message: 'orphan page: no other page links to it',
      });
    }
  }
  return findings;
}
