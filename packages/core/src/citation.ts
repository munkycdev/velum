/**
 * Citation syntax — the inline provenance convention every wiki claim carries.
 *
 * Grammar (see TechnicalDesign.md, "Provenance: Citation Convention"):
 *
 *   citation  := "[src:" ws? ref fragment? receipt? ws? "]"
 *   ref       := namespace "/" id
 *   fragment  := "#" text            (e.g. "#msg-12")
 *   receipt   := ws "→" ws text      (digest receipts; "->" also accepted)
 *
 * Examples:
 *   [src: conv/8f3a…#msg-12]
 *   [src: journal/2026-08-01]
 *   [src: copilot-sweep/2026-08-01 → teams-ref-3]
 *
 * Namespaces are instance data (a connector id, "journal", "conv") — the
 * engine never interprets them beyond resolving the full ref in the ledger.
 */

export interface SourceRef {
  namespace: string;
  id: string;
}

export interface Citation {
  ref: SourceRef;
  fragment?: string;
  receipt?: string;
}

export interface CitationMatch extends Citation {
  /** The full matched text, `[src: …]` inclusive. */
  raw: string;
  /** Character offset of the match start in the scanned text. */
  start: number;
  /** Character offset one past the match end. */
  end: number;
}

export interface CitationSyntaxIssue {
  raw: string;
  start: number;
  end: number;
  message: string;
}

export class CitationSyntaxError extends Error {
  constructor(
    message: string,
    public readonly raw: string,
  ) {
    super(`${message} (in ${JSON.stringify(raw)})`);
    this.name = 'CitationSyntaxError';
  }
}

const NAMESPACE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

/** Anything shaped like a citation, valid or not — malformed bodies become issues. */
const CITATION_SHELL = /\[src:([^\]]*)\]/g;

/**
 * Parse a bare source reference such as `journal/2026-08-01`.
 * The id is everything after the first slash and may itself contain slashes.
 */
export function parseSourceRef(text: string): SourceRef {
  const trimmed = text.trim();
  const slash = trimmed.indexOf('/');
  if (slash <= 0 || slash === trimmed.length - 1) {
    throw new CitationSyntaxError('source ref must have the form namespace/id', text);
  }
  const namespace = trimmed.slice(0, slash);
  const id = trimmed.slice(slash + 1);
  if (!NAMESPACE_PATTERN.test(namespace)) {
    throw new CitationSyntaxError(
      `invalid namespace ${JSON.stringify(namespace)}: expected letters, digits, "_" or "-"`,
      text,
    );
  }
  if (/\s|#/.test(id)) {
    throw new CitationSyntaxError('source id must not contain whitespace or "#"', text);
  }
  return { namespace, id };
}

export function formatSourceRef(ref: SourceRef): string {
  return `${ref.namespace}/${ref.id}`;
}

/** Parse a full citation string, `[src: …]` inclusive. Throws on any syntax error. */
export function parseCitation(raw: string): Citation {
  const match = /^\[src:([^\]]*)\]$/.exec(raw.trim());
  if (!match || match[1] === undefined) {
    throw new CitationSyntaxError('citation must have the form [src: namespace/id]', raw);
  }
  return parseCitationBody(match[1], raw);
}

function parseCitationBody(body: string, raw: string): Citation {
  let rest = body.trim();
  if (rest.length === 0) {
    throw new CitationSyntaxError('citation is empty', raw);
  }

  let receipt: string | undefined;
  const receiptMatch = /\s*(?:→|->)\s*(.*)$/.exec(rest);
  if (receiptMatch) {
    receipt = (receiptMatch[1] ?? '').trim();
    if (receipt.length === 0) {
      throw new CitationSyntaxError('receipt after "→" is empty', raw);
    }
    rest = rest.slice(0, receiptMatch.index).trim();
  }

  let fragment: string | undefined;
  const hash = rest.indexOf('#');
  if (hash >= 0) {
    fragment = rest.slice(hash + 1).trim();
    if (fragment.length === 0) {
      throw new CitationSyntaxError('fragment after "#" is empty', raw);
    }
    rest = rest.slice(0, hash);
  }

  const ref = parseSourceRef(rest);
  const citation: Citation = { ref };
  if (fragment !== undefined) citation.fragment = fragment;
  if (receipt !== undefined) citation.receipt = receipt;
  return citation;
}

export function formatCitation(citation: Citation): string {
  let body = formatSourceRef(citation.ref);
  if (citation.fragment !== undefined) body += `#${citation.fragment}`;
  if (citation.receipt !== undefined) body += ` → ${citation.receipt}`;
  return `[src: ${body}]`;
}

export interface ExtractedCitations {
  citations: CitationMatch[];
  issues: CitationSyntaxIssue[];
}

/**
 * Scan free text for citations. Never throws: malformed citation bodies are
 * returned as issues so lint can report them with positions.
 */
export function extractCitations(text: string): ExtractedCitations {
  const citations: CitationMatch[] = [];
  const issues: CitationSyntaxIssue[] = [];
  for (const match of text.matchAll(CITATION_SHELL)) {
    const raw = match[0];
    const start = match.index;
    const end = start + raw.length;
    try {
      const citation = parseCitationBody(match[1] ?? '', raw);
      citations.push({ ...citation, raw, start, end });
    } catch (error) {
      if (error instanceof CitationSyntaxError) {
        issues.push({ raw, start, end, message: error.message });
      } else {
        throw error;
      }
    }
  }
  return { citations, issues };
}
