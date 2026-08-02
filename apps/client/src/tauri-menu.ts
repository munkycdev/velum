/**
 * Native menu activations arrive as a "menu" event carrying the item id.
 * The frontend owns navigation, so the shell forwards rather than acts —
 * one place decides what a command means, whatever surface invoked it.
 */

export type MenuCommand = 'new-entry' | 'settings' | 'journal' | 'wiki' | 'review';

const COMMANDS: readonly MenuCommand[] = [
  'new-entry',
  'settings',
  'journal',
  'wiki',
  'review',
];

export function isMenuCommand(value: unknown): value is MenuCommand {
  return typeof value === 'string' && (COMMANDS as readonly string[]).includes(value);
}

interface TauriEventApi {
  event?: { listen?: (name: string, handler: (event: { payload: unknown }) => void) => Promise<() => void> };
}

/**
 * Subscribe to native menu commands. Returns a disposer; a no-op outside
 * Tauri, where the in-app key handling is the only path.
 */
export function onMenuCommand(handler: (command: MenuCommand) => void): () => void {
  const listen = (globalThis as { __TAURI__?: TauriEventApi }).__TAURI__?.event?.listen;
  if (listen === undefined) return () => undefined;

  let dispose: (() => void) | undefined;
  let cancelled = false;
  void listen('menu', (event) => {
    if (isMenuCommand(event.payload)) handler(event.payload);
  }).then((unlisten) => {
    if (cancelled) unlisten();
    else dispose = unlisten;
  });

  return () => {
    cancelled = true;
    dispose?.();
  };
}
