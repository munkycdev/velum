/**
 * Wiki page loading for mechanical lint.
 *
 * Pattern matching (citations, wikilinks) happens on raw text slices, not on
 * mdast node values — remark parses `[src: …]` and `[[…]]` as link-reference
 * constructs, which would strip the brackets from text nodes. The AST is used
 * for what it is reliable at: structure and positions (code regions to
 * exclude, paragraph/list-item units for the unsourced-claim rule).
 */

import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';

import matter from 'gray-matter';
import type { Root } from 'mdast';
import remarkFrontmatter from 'remark-frontmatter';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';

const parser = unified().use(remarkParse).use(remarkFrontmatter);

export interface WikiPage {
  /** Wiki-root-relative path with forward slashes, e.g. "wiki/problems/x.md". */
  path: string;
  /** Path relative to wiki/ without extension-stripping, e.g. "problems/x.md". */
  wikiRelative: string;
  /** File basename without extension — the wikilink target name. */
  basename: string;
  raw: string;
  frontmatter: Record<string, unknown> | null;
  frontmatterError: string | null;
  ast: Root;
  /** [start, end) raw offsets of code/frontmatter regions excluded from scans. */
  excludedRanges: Array<[number, number]>;
}

export function loadWikiPages(wikiRoot: string): WikiPage[] {
  const wikiDir = join(wikiRoot, 'wiki');
  const pages: WikiPage[] = [];
  const entries = readdirSync(wikiDir, { recursive: true, withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    const full = join(entry.parentPath, entry.name);
    const wikiRelative = relative(wikiDir, full).replaceAll('\\', '/');
    pages.push(loadPage(readFileSync(full, 'utf8'), wikiRelative));
  }
  return pages.sort((a, b) => a.path.localeCompare(b.path));
}

export function loadPage(raw: string, wikiRelative: string): WikiPage {
  let frontmatter: Record<string, unknown> | null = null;
  let frontmatterError: string | null = null;
  try {
    const data: unknown = matter(raw).data;
    if (typeof data === 'object' && data !== null && !Array.isArray(data)) {
      frontmatter = data as Record<string, unknown>;
    } else {
      frontmatterError = 'frontmatter must be a YAML mapping';
    }
  } catch (error) {
    frontmatterError = `frontmatter is not valid YAML: ${(error as Error).message}`;
  }

  const ast = parser.parse(raw);
  const excludedRanges: Array<[number, number]> = [];
  visit(ast, ['code', 'inlineCode', 'yaml'], (node) => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start !== undefined && end !== undefined) {
      excludedRanges.push([start, end]);
    }
  });

  return {
    path: `wiki/${wikiRelative}`,
    wikiRelative,
    basename: (wikiRelative.split('/').at(-1) ?? '').replace(/\.md$/, ''),
    raw,
    frontmatter,
    frontmatterError,
    ast,
    excludedRanges,
  };
}

export function isExcluded(page: WikiPage, offset: number): boolean {
  return page.excludedRanges.some(([start, end]) => offset >= start && offset < end);
}

/** 1-based line of a raw-text offset. */
export function offsetToLine(raw: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset && i < raw.length; i += 1) {
    if (raw[i] === '\n') line += 1;
  }
  return line;
}

export interface WikiLinkMatch {
  /** Resolution target: text before "|" alias and "#" anchor, trimmed. */
  target: string;
  raw: string;
  start: number;
  line: number;
}

const WIKILINK = /\[\[([^\[\]]+)\]\]/g;

export function extractWikiLinks(page: WikiPage): WikiLinkMatch[] {
  const links: WikiLinkMatch[] = [];
  for (const match of page.raw.matchAll(WIKILINK)) {
    if (isExcluded(page, match.index)) continue;
    const inner = match[1] ?? '';
    const beforeAlias = inner.split('|')[0] ?? '';
    const target = (beforeAlias.split('#')[0] ?? '').trim();
    links.push({
      target,
      raw: match[0],
      start: match.index,
      line: offsetToLine(page.raw, match.index),
    });
  }
  return links;
}
