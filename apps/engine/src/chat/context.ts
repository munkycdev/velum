/**
 * Context assembly for the thought partner, following the memory model in
 * AIDesign.md in retrieval order:
 *
 *   1. Identity  — profile pages: values, goals, voice, challenge contract.
 *                  Loaded for every partner conversation.
 *   2. Compiled  — wiki pages relevant to the topic. The primary source, and
 *                  cheap because it is already synthesized.
 *   3. Episodic  — the conversation's summary and its recent messages.
 *   4. Raw       — original sources. Deliberately NOT assembled here; they are
 *                  consulted only when the user drills into receipts.
 *
 * The old RAG posture is retired: compilation happened at ingest, so questions
 * read the compiled result rather than re-synthesizing chunks per question.
 * That is also why the caller controls exactly what the model sees — this
 * module returns a structure, never a prompt.
 */

import { getPageType } from '@velum/core';

import type { Instance } from '../instance/instance.js';
import { extractWikiLinks, loadWikiPages, type WikiPage } from '../lint/pages.js';
import { buildLinkIndex, resolveWikiLink } from '../lint/rules/wiki-links.js';
import type { MessageRow } from './conversations.js';

/** Page types that carry identity, by schema-pack convention. */
const IDENTITY_DIRECTORIES = ['profile', 'canon'];

export interface ContextPage {
  path: string;
  title: string;
  type: string | null;
  content: string;
  /** Why this page is in context, for diagnostics and for the UI. */
  reason: 'identity' | 'relevant' | 'linked';
}

export interface AssembledContext {
  identity: ContextPage[];
  compiled: ContextPage[];
  summary: string | undefined;
  recentMessages: MessageRow[];
  /** Every page path in context — what a response may cite. */
  groundedIn: string[];
}

export interface AssembleOptions {
  /** Cap on compiled pages; context stays small by design. */
  maxPages?: number;
  /** How many recent messages to include verbatim. */
  maxMessages?: number;
  /** Follow wiki links out of the top matches by this many hops. */
  linkDepth?: number;
}

const DEFAULTS = { maxPages: 8, maxMessages: 12, linkDepth: 1 } as const;

/** Words worth matching on: skip the ones every page would hit. */
const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'but', 'by', 'did', 'do', 'does', 'for',
  'from', 'had', 'has', 'have', 'how', 'i', 'if', 'in', 'is', 'it', 'me', 'my', 'not',
  'of', 'on', 'or', 'that', 'the', 'their', 'them', 'then', 'there', 'they', 'this',
  'to', 'was', 'we', 'were', 'what', 'when', 'where', 'which', 'who', 'why', 'with',
  'you', 'your',
]);

export function queryTerms(query: string): string[] {
  return [
    ...new Set(
      query
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((term) => term.length > 2 && !STOP_WORDS.has(term)),
    ),
  ];
}

function titleOf(page: WikiPage): string {
  const title = page.frontmatter?.['title'];
  return typeof title === 'string' && title.length > 0 ? title : page.basename;
}

function isIdentityPage(instance: Instance, page: WikiPage): boolean {
  const type = page.frontmatter?.['type'];
  if (typeof type !== 'string') return false;
  const pageType = getPageType(instance.pack, type);
  return pageType !== undefined && IDENTITY_DIRECTORIES.includes(pageType.directory);
}

/**
 * Score a page against the query. Title matches count for more than body
 * matches — a page named for the topic is usually the topic — and repeated
 * body hits saturate so one long page cannot crowd out several relevant ones.
 */
export function scorePage(page: WikiPage, terms: string[]): number {
  if (terms.length === 0) return 0;
  const title = `${titleOf(page)} ${page.basename}`.toLowerCase();
  const body = page.raw.toLowerCase();
  let score = 0;
  for (const term of terms) {
    if (title.includes(term)) score += 3;
    const occurrences = body.split(term).length - 1;
    if (occurrences > 0) score += Math.min(occurrences, 3);
  }
  return score;
}

export function assembleContext(
  instance: Instance,
  query: string,
  recentMessages: MessageRow[] = [],
  summary?: string,
  options: AssembleOptions = {},
): AssembledContext {
  const maxPages = options.maxPages ?? DEFAULTS.maxPages;
  const maxMessages = options.maxMessages ?? DEFAULTS.maxMessages;
  const linkDepth = options.linkDepth ?? DEFAULTS.linkDepth;

  const pages = loadWikiPages(instance.wikiRoot);
  const identityPages = pages.filter((page) => isIdentityPage(instance, page));
  const identityPaths = new Set(identityPages.map((page) => page.path));

  // Identity is loaded whole; the rest is ranked against the question.
  const terms = queryTerms(query);
  const ranked = pages
    .filter((page) => !identityPaths.has(page.path))
    .map((page) => ({ page, score: scorePage(page, terms) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.page.path.localeCompare(b.page.path));

  const selected = new Map<string, ContextPage>();
  for (const { page } of ranked.slice(0, maxPages)) {
    selected.set(page.path, {
      path: page.path,
      title: titleOf(page),
      type: (page.frontmatter?.['type'] as string | undefined) ?? null,
      content: page.raw,
      reason: 'relevant',
    });
  }

  // Link traversal: a page's neighbours are usually the rest of the answer.
  const index = buildLinkIndex(pages);
  let frontier = [...selected.keys()];
  for (let hop = 0; hop < linkDepth && selected.size < maxPages; hop += 1) {
    const next: string[] = [];
    for (const path of frontier) {
      const page = pages.find((candidate) => candidate.path === path);
      if (page === undefined) continue;
      for (const link of extractWikiLinks(page)) {
        for (const target of resolveWikiLink(index, link.target)) {
          if (selected.size >= maxPages) break;
          if (selected.has(target.path) || identityPaths.has(target.path)) continue;
          selected.set(target.path, {
            path: target.path,
            title: titleOf(target),
            type: (target.frontmatter?.['type'] as string | undefined) ?? null,
            content: target.raw,
            reason: 'linked',
          });
          next.push(target.path);
        }
      }
    }
    frontier = next;
  }

  const identity: ContextPage[] = identityPages.map((page) => ({
    path: page.path,
    title: titleOf(page),
    type: (page.frontmatter?.['type'] as string | undefined) ?? null,
    content: page.raw,
    reason: 'identity',
  }));
  const compiled = [...selected.values()];

  return {
    identity,
    compiled,
    summary,
    // Summaries stand in for transcripts wherever possible, so only the tail
    // of the conversation is carried verbatim.
    recentMessages: recentMessages.slice(-maxMessages),
    groundedIn: [...identity, ...compiled].map((page) => page.path),
  };
}
