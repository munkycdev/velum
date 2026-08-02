import { afterEach, describe, expect, it, vi } from 'vitest';

import { isMenuCommand, onMenuCommand } from './tauri-menu.js';

const globalWithTauri = globalThis as { __TAURI__?: unknown };

afterEach(() => {
  delete globalWithTauri.__TAURI__;
});

describe('native menu commands', () => {
  it('recognizes the commands the shell can emit', () => {
    for (const command of ['new-entry', 'settings', 'journal', 'wiki', 'review']) {
      expect(isMenuCommand(command)).toBe(true);
    }
    expect(isMenuCommand('quit')).toBe(false);
    expect(isMenuCommand(3)).toBe(false);
  });

  it('is a no-op outside Tauri, where key handling is the only path', () => {
    const handler = vi.fn();
    const dispose = onMenuCommand(handler);
    expect(handler).not.toHaveBeenCalled();
    expect(() => dispose()).not.toThrow();
  });

  it('forwards menu activations and ignores unknown ids', async () => {
    let emit!: (event: { payload: unknown }) => void;
    const unlisten = vi.fn();
    globalWithTauri.__TAURI__ = {
      event: {
        listen: (_name: string, cb: (event: { payload: unknown }) => void) => {
          emit = cb;
          return Promise.resolve(unlisten);
        },
      },
    };

    const handler = vi.fn();
    const dispose = onMenuCommand(handler);
    await Promise.resolve();

    emit({ payload: 'wiki' });
    emit({ payload: 'not-a-command' });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith('wiki');

    dispose();
    expect(unlisten).toHaveBeenCalled();
  });
});
