import { describe, expect, it } from 'vitest';

import { entryDate, relativeDay } from './Journal.js';

describe('journal entry dates', () => {
  it('uses the date the entry is about, not when it was captured', () => {
    // Backdated or imported entries capture "now" but are about their own day.
    const captured = '2026-08-01T19:06:15.000Z';
    expect(entryDate('journal/2026-07-28', captured).getFullYear()).toBe(2026);
    expect(entryDate('journal/2026-07-28', captured).getMonth()).toBe(6);
    expect(entryDate('journal/2026-07-28', captured).getDate()).toBe(28);
  });

  it('handles same-day suffixes', () => {
    expect(entryDate('journal/2026-07-28-3', '2026-08-01T00:00:00.000Z').getDate()).toBe(28);
  });

  it('falls back to capture time for refs that carry no date', () => {
    const iso = '2026-08-01T19:06:15.000Z';
    expect(entryDate('imported/notes/retro', iso).getTime()).toBe(new Date(iso).getTime());
  });

  it('reads relative days the way a person would say them', () => {
    const today = new Date(2026, 7, 1);
    expect(relativeDay(new Date(2026, 7, 1), today)).toBe('Today');
    expect(relativeDay(new Date(2026, 6, 31), today)).toBe('Yesterday');
    expect(relativeDay(new Date(2026, 6, 29), today)).toBe('3 days ago');
    expect(relativeDay(new Date(2026, 6, 20), today)).toBe('Jul 20');
    // A different year says so, rather than being quietly ambiguous.
    expect(relativeDay(new Date(2025, 6, 20), today)).toContain('2025');
  });
});
