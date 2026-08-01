/**
 * Wiki-link resolution: every [[Target]] resolves to an existing page, by
 * basename (Obsidian convention) or wiki-relative path.
 */

import { extractWikiLinks, type WikiPage } from '../pages.js';
import type { LintContext, LintFinding } from '../types.js';

export const RULE_WIKI_LINK = 'wiki-link';

export interface LinkIndex {
  byBasename: Map<string, WikiPage[]>;
  byPath: Map<string, WikiPage>;
}

export function buildLinkIndex(pages: WikiPage[]): LinkIndex {
  const byBasename = new Map<string, WikiPage[]>();
  const byPath = new Map<string, WikiPage>();
  for (const page of pages) {
    const list = byBasename.get(page.basename) ?? [];
    list.push(page);
    byBasename.set(page.basename, list);
    byPath.set(page.wikiRelative.replace(/\.md$/, ''), page);
  }
  return { byBasename, byPath };
}

export function resolveWikiLink(index: LinkIndex, target: string): WikiPage[] {
  const byPath = index.byPath.get(target);
  if (byPath !== undefined) return [byPath];
  return index.byBasename.get(target) ?? [];
}

export function wikiLinkRule(ctx: LintContext): LintFinding[] {
  const findings: LintFinding[] = [];
  const index = buildLinkIndex(ctx.pages);
  for (const page of ctx.pages) {
    for (const link of extractWikiLinks(page)) {
      if (link.target.length === 0) {
        findings.push({
          rule: RULE_WIKI_LINK,
          path: page.path,
          line: link.line,
          message: `empty wiki link ${link.raw}`,
        });
        continue;
      }
      if (resolveWikiLink(index, link.target).length === 0) {
        findings.push({
          rule: RULE_WIKI_LINK,
          path: page.path,
          line: link.line,
          message: `wiki link does not resolve: [[${link.target}]]`,
        });
      }
    }
  }
  return findings;
}
