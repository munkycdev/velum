import { describe, expect, it } from 'vitest';

import { MODULES, moduleForShortcut } from './App.js';

describe('module shortcuts', () => {
  it('maps Cmd/Ctrl+1..4 to the four Stage 3 modules', () => {
    expect(MODULES.map((m) => m.id)).toEqual(['journal', 'wiki', 'review', 'settings']);
    for (const module of MODULES) {
      expect(moduleForShortcut({ key: module.key, metaKey: false, ctrlKey: true })).toBe(
        module.id,
      );
    }
  });

  it('maps the standard settings binding', () => {
    expect(moduleForShortcut({ key: ',', metaKey: false, ctrlKey: true })).toBe('settings');
  });

  it('ignores unmodified keys, so typing never navigates', () => {
    expect(moduleForShortcut({ key: '1', metaKey: false, ctrlKey: false })).toBeUndefined();
    expect(moduleForShortcut({ key: 'q', metaKey: false, ctrlKey: true })).toBeUndefined();
  });
});
