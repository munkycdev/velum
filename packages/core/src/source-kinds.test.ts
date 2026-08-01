import { describe, expect, it } from 'vitest';

import {
  ACQUISITION_KINDS,
  SOURCE_KINDS,
  isAcquisitionKind,
  isSourceKind,
} from './source-kinds.js';

describe('source kinds', () => {
  it('declares the four engine source kinds', () => {
    expect(SOURCE_KINDS).toEqual(['conversation', 'journal', 'connector', 'imported']);
  });

  it('declares the two acquisition kinds', () => {
    expect(ACQUISITION_KINDS).toEqual(['raw_item', 'synthesized_digest']);
  });

  it('guards source kinds', () => {
    expect(isSourceKind('journal')).toBe(true);
    expect(isSourceKind('mail')).toBe(false);
    expect(isSourceKind(42)).toBe(false);
  });

  it('guards acquisition kinds', () => {
    expect(isAcquisitionKind('raw_item')).toBe(true);
    expect(isAcquisitionKind('digest')).toBe(false);
    expect(isAcquisitionKind(null)).toBe(false);
  });
});
