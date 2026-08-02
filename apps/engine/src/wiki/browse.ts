/**
 * Read-side of the wiki for the client: page listing, page reading with
 * citations resolved to their sources, link graph, and page history.
 *
 * The engine resolves citations here rather than in the client, because
 * resolution needs the Citation Ledger and the source registry — the client
 * renders, the engine knows (AGENTS.md rule 5).
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { extractCitations, formatSourceRef, getPageType } from '@velum/core';
import { eq } from 'drizzle-orm';

import { sources } from '../db/schema.js';
import type { Instance } from '../instance/instance.js';
import { extractWikiLinks, isExcluded, loadPage, loadWikiPages, offsetToLine } from '../lint/pages.js';
import { buildLinkIndex, resolveWikiLink } from '../lint/rules/wiki-links.js';

export class WikiBrowseError extends Error {
  constructor(
    message: string,
    public readonly code: 'not_found' | 'invalid' = 'not_found',
  ) {
    super(message);
    this.name = 'WikiBrowseError';
  }
}

export interface PageSummary {
  path: string;
  /** Path without the "wiki/" prefix and ".md" suffix — the link target. */
  name: string;
  title: string;
  type: string | null;
  sensitivity: string | null;
  /** Directory declared by the page's type, for grouping in the client. */
  section: string | null;
}

function titleOf(frontmatter: Record<string, unknown> | null, basename: string): string {
  const title = frontmatter?.['title'];
  return typeof title === 'string' && title.length > 0 ? title : basename;
}

function stringField(
  frontmatter: Record<string, unknown> | null,
  key: string,
): string | null {
  const value = frontmatter?.[key];
  return typeof value === 'string' ? value : null;
}

export function listWikiPages(instance: Instance): PageSummary[] {
  return loadWikiPages(instance.wikiRoot).map((page) => {
    const type = stringField(page.frontmatter, 'type');
    const pageType = type === null ? undefined : getPageType(instance.pack, type);
    return {
      path: page.path,
      name: page.wikiRelative.replace(/\.md$/, ''),
      title: titleOf(page.frontmatter, page.basename),
      type,
      sensitivity: stringField(page.frontmatter, 'sensitivity'),
      section: pageType?.directory ?? null,
    };
  });
}

export interface ResolvedCitation {
  raw: string;
  line: number;
  sourceRef: string;
  fragment: string | null;
  receipt: string | null;
  /** Null when the citation does not resolve — lint reports that separately. */
  sourceId: string | null;
  sourceKind: string | null;
  capturedAt: string | null;
}

export interface PageLink {
  target: string;
  line: number;
  /** Resolved page path, or null when the link is broken. */
  path: string | null;
}

export interface PageDetail extends PageSummary {
  raw: string;
  citations: ResolvedCitation[];
  outboundLinks: PageLink[];
  inboundLinks: Array<{ path: string; title: string }>;
}

/** Reject anything that is not a wiki-root-relative markdown page path. */
function assertPagePath(pagePath: string): void {
  if (
    !pagePath.startsWith('wiki/') ||
    !pagePath.endsWith('.md') ||
    pagePath.split('/').some((seg) => seg === '' || seg === '.' || seg === '..')
  ) {
    throw new WikiBrowseError(`not a wiki page path: ${pagePath}`, 'invalid');
  }
}

export function readWikiPage(instance: Instance, pagePath: string): PageDetail {
  assertPagePath(pagePath);
  const full = join(instance.wikiRoot, pagePath);
  if (!existsSync(full)) {
    throw new WikiBrowseError(`page not found: ${pagePath}`);
  }
  const raw = readFileSync(full, 'utf8');
  const page = loadPage(raw, pagePath.replace(/^wiki\//, ''));
  const allPages = loadWikiPages(instance.wikiRoot);
  const index = buildLinkIndex(allPages);

  const citations: ResolvedCitation[] = [];
  for (const citation of extractCitations(raw).citations) {
    if (isExcluded(page, citation.start)) continue;
    const ref = formatSourceRef(citation.ref);
    const source = instance.db.db
      .select()
      .from(sources)
      .where(eq(sources.sourceRef, ref))
      .get();
    citations.push({
      raw: citation.raw,
      line: offsetToLine(raw, citation.start),
      sourceRef: ref,
      fragment: citation.fragment ?? null,
      receipt: citation.receipt ?? null,
      sourceId: source?.sourceId ?? null,
      sourceKind: source?.kind ?? null,
      capturedAt: source?.capturedAt ?? null,
    });
  }

  const outboundLinks: PageLink[] = extractWikiLinks(page).map((link) => ({
    target: link.target,
    line: link.line,
    path: resolveWikiLink(index, link.target)[0]?.path ?? null,
  }));

  const inboundLinks = allPages
    .filter(
      (other) =>
        other.path !== pagePath &&
        extractWikiLinks(other).some((link) =>
          resolveWikiLink(index, link.target).some((p) => p.path === pagePath),
        ),
    )
    .map((other) => ({
      path: other.path,
      title: titleOf(other.frontmatter, other.basename),
    }));

  const type = stringField(page.frontmatter, 'type');
  const pageType = type === null ? undefined : getPageType(instance.pack, type);
  return {
    path: pagePath,
    name: page.wikiRelative.replace(/\.md$/, ''),
    title: titleOf(page.frontmatter, page.basename),
    type,
    sensitivity: stringField(page.frontmatter, 'sensitivity'),
    section: pageType?.directory ?? null,
    raw,
    citations,
    outboundLinks,
    inboundLinks,
  };
}

export interface PageRevision {
  hash: string;
  date: string;
  message: string;
  author: string;
}

/** How understanding evolved: the page's git history. */
export async function readPageHistory(
  instance: Instance,
  pagePath: string,
  limit = 25,
): Promise<PageRevision[]> {
  assertPagePath(pagePath);
  const log = await instance.git.log({ file: pagePath, maxCount: limit });
  return log.all.map((entry) => ({
    hash: entry.hash,
    date: entry.date,
    message: entry.message,
    author: entry.author_name,
  }));
}

export interface SourceDetail {
  sourceId: string;
  sourceRef: string;
  kind: string;
  acquisitionKind: string;
  capturedAt: string;
  sensitivity: string | null;
  externalReference: string | null;
  content: string;
  /** Wiki pages whose claims cite this source. */
  citedBy: Array<{ path: string; title: string }>;
}

/** Citation drill-down: the receipt behind a claim. */
export function readSource(instance: Instance, sourceRef: string): SourceDetail {
  const row = instance.db.db
    .select()
    .from(sources)
    .where(eq(sources.sourceRef, sourceRef))
    .get();
  if (row === undefined) {
    throw new WikiBrowseError(`source not found: ${sourceRef}`);
  }
  const contentPath = join(instance.wikiRoot, row.contentLocation);
  const content = existsSync(contentPath) ? readFileSync(contentPath, 'utf8') : '';

  const citedBy = loadWikiPages(instance.wikiRoot)
    .filter((page) =>
      extractCitations(page.raw).citations.some(
        (c) => !isExcluded(page, c.start) && formatSourceRef(c.ref) === sourceRef,
      ),
    )
    .map((page) => ({ path: page.path, title: titleOf(page.frontmatter, page.basename) }));

  return {
    sourceId: row.sourceId,
    sourceRef: row.sourceRef,
    kind: row.kind,
    acquisitionKind: row.acquisitionKind,
    capturedAt: row.capturedAt,
    sensitivity: row.sensitivity,
    externalReference: row.externalReference,
    content,
    citedBy,
  };
}
