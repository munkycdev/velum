/**
 * Platform behavior. One calm design language on both platforms, with each
 * platform's *behavioral* conventions honored — the chief one being the
 * modifier key: Cmd on macOS, Ctrl on Windows, throughout.
 */

export type Platform = 'macos' | 'windows' | 'other';

export function detectPlatform(nav: { platform?: string; userAgent?: string } = navigator): Platform {
  const hint = `${nav.platform ?? ''} ${nav.userAgent ?? ''}`.toLowerCase();
  if (hint.includes('mac')) return 'macos';
  if (hint.includes('win')) return 'windows';
  return 'other';
}

export function isMac(platform: Platform = detectPlatform()): boolean {
  return platform === 'macos';
}

/**
 * The accelerator label for this platform, e.g. "⌘N" / "Ctrl+N" for a single
 * key, "⌘Enter" / "Ctrl+Enter" for a named one.
 */
export function shortcutLabel(key: string, platform: Platform = detectPlatform()): string {
  const label = key.length === 1 ? key.toUpperCase() : key;
  return isMac(platform) ? `⌘${label}` : `Ctrl+${label}`;
}

/** True when the platform's primary modifier is held. */
export function hasPrimaryModifier(
  event: Pick<KeyboardEvent, 'metaKey' | 'ctrlKey'>,
  platform: Platform = detectPlatform(),
): boolean {
  return isMac(platform) ? event.metaKey : event.ctrlKey;
}
