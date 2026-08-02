/**
 * React bindings for the engine. Two primitives cover every module:
 * `useEngineQuery` (load, with an explicit refresh) and `useLiveEvents`
 * (subscribe to the engine's event stream and refresh on the kinds you care
 * about). Live updates are declared per view rather than globally, so a
 * module states exactly what it reacts to.
 */

import { useCallback, useContext, useEffect, useRef, useState } from 'react';

import { EngineContext } from './context.js';
import type { EngineClient } from './client.js';
import type { EngineEvent } from './types.js';

export function useEngine(): EngineClient {
  const client = useContext(EngineContext);
  if (client === null) {
    throw new Error('useEngine must be used inside <EngineProvider>');
  }
  return client;
}

export interface QueryState<T> {
  data: T | undefined;
  error: string | undefined;
  loading: boolean;
  refresh: () => void;
}

export function useEngineQuery<T>(
  run: (client: EngineClient) => Promise<T>,
  deps: readonly unknown[],
): QueryState<T> {
  const client = useEngine();
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);
  const runRef = useRef(run);
  runRef.current = run;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    runRef
      .current(client)
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setError(undefined);
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError((cause as Error).message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, nonce, ...deps]);

  const refresh = useCallback(() => setNonce((n) => n + 1), []);
  return { data, error, loading, refresh };
}

/**
 * Subscribe to engine events. `kinds` narrows the callback to the event kinds
 * a view cares about; an empty list means every kind.
 */
export function useLiveEvents(
  kinds: readonly string[],
  onEvent: (event: EngineEvent) => void,
): void {
  const client = useEngine();
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;
  const kindKey = kinds.join(',');

  useEffect(() => {
    // jsdom has no EventSource; tests drive views directly instead.
    if (typeof EventSource === 'undefined') return;
    const source = new EventSource(client.eventStreamUrl());
    const wanted = kindKey.length === 0 ? null : new Set(kindKey.split(','));

    const dispatch = (raw: MessageEvent<string>): void => {
      let parsed: EngineEvent;
      try {
        parsed = JSON.parse(raw.data) as EngineEvent;
      } catch {
        return;
      }
      if (wanted !== null && !wanted.has(parsed.kind)) return;
      handlerRef.current(parsed);
    };

    if (wanted === null) {
      // Named events do not reach onmessage; listen per kind when specified.
      source.onmessage = dispatch;
      source.addEventListener('ready', () => undefined);
    }
    for (const kind of wanted ?? []) {
      source.addEventListener(kind, dispatch as EventListener);
    }

    return () => source.close();
  }, [client, kindKey]);
}

/** Engine reachability for the status indicator. */
export function useEngineHealth(intervalMs = 5000): 'unknown' | 'ok' | 'down' {
  const client = useEngine();
  const [state, setState] = useState<'unknown' | 'ok' | 'down'>('unknown');

  useEffect(() => {
    let cancelled = false;
    const check = (): void => {
      client
        .health()
        .then(() => !cancelled && setState('ok'))
        .catch(() => !cancelled && setState('down'));
    };
    check();
    const timer = setInterval(check, intervalMs);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [client, intervalMs]);

  return state;
}
