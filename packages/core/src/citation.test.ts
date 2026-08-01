import { describe, expect, it } from 'vitest';

import {
  CitationSyntaxError,
  extractCitations,
  formatCitation,
  formatSourceRef,
  parseCitation,
  parseSourceRef,
} from './citation.js';

describe('parseSourceRef', () => {
  it('parses namespace/id', () => {
    expect(parseSourceRef('journal/2026-08-01')).toEqual({
      namespace: 'journal',
      id: '2026-08-01',
    });
  });

  it('allows slashes inside the id', () => {
    expect(parseSourceRef('imported/notes/2025/retro')).toEqual({
      namespace: 'imported',
      id: 'notes/2025/retro',
    });
  });

  it('allows hyphenated connector namespaces', () => {
    expect(parseSourceRef('copilot-sweep/2026-08-01')).toEqual({
      namespace: 'copilot-sweep',
      id: '2026-08-01',
    });
  });

  it.each(['', 'no-slash', '/leading', 'trailing/', 'bad ns/id', 'ns/id with space'])(
    'rejects %j',
    (input) => {
      expect(() => parseSourceRef(input)).toThrow(CitationSyntaxError);
    },
  );
});

describe('parseCitation / formatCitation', () => {
  it('parses a bare ref', () => {
    expect(parseCitation('[src: journal/2026-08-01]')).toEqual({
      ref: { namespace: 'journal', id: '2026-08-01' },
    });
  });

  it('parses a fragment', () => {
    expect(parseCitation('[src: conv/8f3a#msg-12]')).toEqual({
      ref: { namespace: 'conv', id: '8f3a' },
      fragment: 'msg-12',
    });
  });

  it('parses a receipt with the arrow', () => {
    expect(parseCitation('[src: copilot-sweep/2026-08-01 → teams-ref-3]')).toEqual({
      ref: { namespace: 'copilot-sweep', id: '2026-08-01' },
      receipt: 'teams-ref-3',
    });
  });

  it('accepts the ASCII arrow', () => {
    expect(parseCitation('[src: copilot-sweep/2026-08-01 -> teams-ref-3]')).toEqual({
      ref: { namespace: 'copilot-sweep', id: '2026-08-01' },
      receipt: 'teams-ref-3',
    });
  });

  it('parses fragment and receipt together', () => {
    expect(parseCitation('[src: conv/abc#msg-3 → item-1]')).toEqual({
      ref: { namespace: 'conv', id: 'abc' },
      fragment: 'msg-3',
      receipt: 'item-1',
    });
  });

  it.each([
    '[src:]',
    '[src: ]',
    '[src: journal]',
    '[src: conv/abc#]',
    '[src: conv/abc →]',
    'not a citation',
  ])('rejects %j', (input) => {
    expect(() => parseCitation(input)).toThrow(CitationSyntaxError);
  });

  it('round-trips through format', () => {
    for (const raw of [
      '[src: journal/2026-08-01]',
      '[src: conv/8f3a#msg-12]',
      '[src: copilot-sweep/2026-08-01 → teams-ref-3]',
    ]) {
      expect(formatCitation(parseCitation(raw))).toBe(raw);
    }
  });

  it('formats a source ref', () => {
    expect(formatSourceRef({ namespace: 'journal', id: '2026-08-01' })).toBe(
      'journal/2026-08-01',
    );
  });
});

describe('extractCitations', () => {
  it('finds citations with offsets', () => {
    const text = 'A claim [src: journal/2026-08-01] and another [src: conv/abc#msg-2].';
    const { citations, issues } = extractCitations(text);
    expect(issues).toEqual([]);
    expect(citations).toHaveLength(2);
    expect(citations[0]?.ref).toEqual({ namespace: 'journal', id: '2026-08-01' });
    expect(text.slice(citations[0]!.start, citations[0]!.end)).toBe(
      '[src: journal/2026-08-01]',
    );
    expect(citations[1]?.fragment).toBe('msg-2');
  });

  it('reports malformed citations as issues instead of throwing', () => {
    const { citations, issues } = extractCitations('bad [src: nope] good [src: a/b]');
    expect(citations).toHaveLength(1);
    expect(issues).toHaveLength(1);
    expect(issues[0]?.raw).toBe('[src: nope]');
    expect(issues[0]?.message).toContain('namespace/id');
  });

  it('returns nothing for citation-free text', () => {
    expect(extractCitations('plain text, [[wiki links]], [markdown](links)')).toEqual({
      citations: [],
      issues: [],
    });
  });
});
