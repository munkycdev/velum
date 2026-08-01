/**
 * Unsourced-claim detection: on pages of claim-bearing types, every claim
 * unit — paragraph or list item — must carry at least one valid citation.
 * An unsourced claim is a defect (Foundation.md).
 */

import { extractCitations, getPageType } from '@velum/core';
import type { Node, Parent } from 'unist';

import { offsetToLine, type WikiPage } from '../pages.js';
import type { LintContext, LintFinding } from '../types.js';

export const RULE_UNSOURCED_CLAIM = 'unsourced-claim';

interface ClaimUnit {
  start: number;
  end: number;
  kind: string;
}

/**
 * List items count as one unit (their inner paragraphs are not re-checked);
 * paragraphs outside list items are units of their own.
 */
function collectClaimUnits(page: WikiPage): ClaimUnit[] {
  const units: ClaimUnit[] = [];
  const walk = (node: Node, insideListItem: boolean): void => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (node.type === 'listItem' && start !== undefined && end !== undefined) {
      units.push({ start, end, kind: 'list item' });
      for (const child of (node as Parent).children ?? []) walk(child, true);
      return;
    }
    if (node.type === 'paragraph' && !insideListItem && start !== undefined && end !== undefined) {
      units.push({ start, end, kind: 'paragraph' });
      return;
    }
    for (const child of (node as Parent).children ?? []) walk(child, insideListItem);
  };
  walk(page.ast, false);
  return units;
}

export function unsourcedClaimRule(ctx: LintContext): LintFinding[] {
  const findings: LintFinding[] = [];
  for (const page of ctx.pages) {
    const type = page.frontmatter?.['type'];
    const pageType = typeof type === 'string' ? getPageType(ctx.pack, type) : undefined;
    if (pageType?.claimBearing !== true) continue;

    for (const unit of collectClaimUnits(page)) {
      const slice = page.raw.slice(unit.start, unit.end);
      if (extractCitations(slice).citations.length === 0) {
        findings.push({
          rule: RULE_UNSOURCED_CLAIM,
          path: page.path,
          line: offsetToLine(page.raw, unit.start),
          message: `unsourced claim: ${unit.kind} carries no [src: …] citation`,
        });
      }
    }
  }
  return findings;
}
