/**
 * Discovering the engine.
 *
 * Inside Tauri the shell owns engine lifecycle and hands over the connection
 * (it knows the instance directory and therefore the per-install token). In a
 * plain browser — `pnpm dev` against a running `velum serve` — the connection
 * comes from Vite env vars. Both paths are explicit; nothing is guessed.
 */

export interface EngineConnection {
  baseUrl: string;
  authToken: string;
}

interface TauriGlobal {
  core?: { invoke?: (cmd: string) => Promise<unknown> };
}

function tauri(): TauriGlobal | undefined {
  return (globalThis as { __TAURI__?: TauriGlobal }).__TAURI__;
}

export function isTauri(): boolean {
  return tauri() !== undefined;
}

export class ConnectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConnectionError';
  }
}

export async function resolveConnection(
  env: Record<string, string | undefined> = import.meta.env as unknown as Record<
    string,
    string | undefined
  >,
): Promise<EngineConnection> {
  const invoke = tauri()?.core?.invoke;
  if (invoke !== undefined) {
    const connection = (await invoke('engine_connection')) as Partial<EngineConnection>;
    if (typeof connection.baseUrl !== 'string' || typeof connection.authToken !== 'string') {
      throw new ConnectionError('the Tauri shell returned an invalid engine connection');
    }
    return { baseUrl: connection.baseUrl, authToken: connection.authToken };
  }

  const baseUrl = env['VITE_VELUM_ENGINE_URL'];
  const authToken = env['VITE_VELUM_ENGINE_TOKEN'];
  if (baseUrl === undefined || authToken === undefined) {
    throw new ConnectionError(
      'Set VITE_VELUM_ENGINE_URL and VITE_VELUM_ENGINE_TOKEN to run the client against a `velum serve` engine outside Tauri.',
    );
  }
  return { baseUrl, authToken };
}
