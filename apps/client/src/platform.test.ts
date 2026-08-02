import { describe, expect, it } from 'vitest';

import { detectPlatform, hasPrimaryModifier, isMac, shortcutLabel } from './platform.js';

describe('platform behavior', () => {
  it('detects the platform from navigator hints', () => {
    expect(detectPlatform({ platform: 'MacIntel' })).toBe('macos');
    expect(detectPlatform({ userAgent: 'Mozilla/5.0 (Macintosh; ...)' })).toBe('macos');
    expect(detectPlatform({ platform: 'Win32' })).toBe('windows');
    expect(detectPlatform({ platform: 'Linux x86_64' })).toBe('other');
  });

  it('maps the primary modifier per platform: Cmd on macOS, Ctrl on Windows', () => {
    const cmd = { metaKey: true, ctrlKey: false };
    const ctrl = { metaKey: false, ctrlKey: true };
    expect(hasPrimaryModifier(cmd, 'macos')).toBe(true);
    expect(hasPrimaryModifier(ctrl, 'macos')).toBe(false);
    expect(hasPrimaryModifier(ctrl, 'windows')).toBe(true);
    expect(hasPrimaryModifier(cmd, 'windows')).toBe(false);
  });

  it('labels shortcuts the way each platform writes them', () => {
    expect(shortcutLabel('n', 'macos')).toBe('⌘N');
    expect(shortcutLabel('n', 'windows')).toBe('Ctrl+N');
    // Named keys keep their casing rather than being shouted.
    expect(shortcutLabel('Enter', 'windows')).toBe('Ctrl+Enter');
    expect(shortcutLabel('Enter', 'macos')).toBe('⌘Enter');
    expect(isMac('macos')).toBe(true);
  });
});
