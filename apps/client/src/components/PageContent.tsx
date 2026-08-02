/**
 * Renders a wiki page's markdown with two things the client can do that a
 * markdown editor cannot: citations become drill-down controls, and wiki
 * links become navigation. Everything else is left as written — this is the
 * user's prose, not ours to restructure.
 */

import type { JSX } from 'react';

import type { PageDetail } from '../engine/types.js';

const TOKEN = /\[src:[^\]]*\]|\[\[[^\[\]]+\]\]/g;

export interface PageContentProps {
  page: PageDetail;
  onOpenSource: (sourceRef: string) => void;
  onOpenPage: (path: string) => void;
}

/** Split frontmatter off so it can render as metadata rather than prose. */
export function splitFrontmatter(raw: string): { frontmatter: string | null; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(raw);
  if (match === null) return { frontmatter: null, body: raw };
  return { frontmatter: match[1] ?? '', body: raw.slice(match[0].length) };
}

export function PageContent({
  page,
  onOpenSource,
  onOpenPage,
}: PageContentProps): JSX.Element {
  const { frontmatter, body } = splitFrontmatter(page.raw);
  const citationsByRaw = new Map(page.citations.map((c) => [c.raw, c]));
  const linksByTarget = new Map(page.outboundLinks.map((l) => [l.target, l]));

  const nodes: JSX.Element[] = [];
  let cursor = 0;
  let key = 0;

  for (const match of body.matchAll(TOKEN)) {
    const start = match.index;
    if (start > cursor) {
      nodes.push(<span key={key++}>{body.slice(cursor, start)}</span>);
    }
    const token = match[0];
    if (token.startsWith('[src:')) {
      const citation = citationsByRaw.get(token);
      const resolved = citation?.sourceId != null;
      nodes.push(
        <button
          key={key++}
          type="button"
          className={`citation${resolved ? '' : ' citation--broken'}`}
          title={
            resolved
              ? `Open source ${citation?.sourceRef ?? ''}`
              : 'This citation does not resolve to a registered source'
          }
          disabled={!resolved}
          onClick={() => citation && onOpenSource(citation.sourceRef)}
        >
          {citation?.sourceRef ?? token}
        </button>,
      );
    } else {
      const target = (token.slice(2, -2).split('|')[0] ?? '').split('#')[0]?.trim() ?? '';
      const alias = token.slice(2, -2).split('|')[1]?.trim();
      const link = linksByTarget.get(target);
      const resolved = link?.path != null;
      nodes.push(
        <button
          key={key++}
          type="button"
          className={`wikilink${resolved ? '' : ' wikilink--broken'}`}
          title={resolved ? `Open ${target}` : `${target} does not resolve`}
          disabled={!resolved}
          onClick={() => link?.path != null && onOpenPage(link.path)}
        >
          {alias ?? target}
        </button>,
      );
    }
    cursor = start + token.length;
  }
  if (cursor < body.length) {
    nodes.push(<span key={key++}>{body.slice(cursor)}</span>);
  }

  return (
    <div>
      {frontmatter !== null && <div className="prose__frontmatter">{frontmatter}</div>}
      <div className="prose">{nodes}</div>
    </div>
  );
}
