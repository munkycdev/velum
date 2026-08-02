/**
 * Journal — "Get it out of my head; Velum will file the meaning."
 * Fastest possible capture: a box, no required structure, and history below.
 */

import { useCallback, useRef, useState, type JSX } from 'react';

import { useEngine, useEngineQuery, useLiveEvents } from '../engine/hooks.js';
import { hasPrimaryModifier, shortcutLabel } from '../platform.js';
import type { JournalEntry } from '../engine/types.js';

/**
 * The date a journal entry is *about*, which is what the writer thinks in.
 * It lives in the source ref (journal/YYYY-MM-DD, with -2, -3 … for further
 * entries the same day); capture time is only the fallback, and differs
 * whenever an entry was backdated or imported.
 */
export function entryDate(sourceRef: string, capturedAt: string): Date {
  const match = /^journal\/(\d{4})-(\d{2})-(\d{2})(?:-\d+)?$/.exec(sourceRef);
  if (match === null) return new Date(capturedAt);
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function relativeDay(date: Date, today: Date = new Date()): string {
  const days = Math.round(
    (Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) -
      Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())) /
      86_400_000,
  );
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days > 1 && days < 7) return `${days} days ago`;
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(date.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }),
  });
}

export interface JournalProps {
  captureRef?: React.RefObject<HTMLTextAreaElement | null>;
}

export function Journal({ captureRef }: JournalProps = {}): JSX.Element {
  const engine = useEngine();
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const localRef = useRef<HTMLTextAreaElement | null>(null);
  const textareaRef = captureRef ?? localRef;

  const entries = useEngineQuery<JournalEntry[]>((client) => client.listJournal(30), []);
  useLiveEvents(['source_registered'], () => entries.refresh());

  const capture = useCallback(async () => {
    const content = draft.trim();
    if (content.length === 0 || saving) return;
    setSaving(true);
    setError(undefined);
    try {
      await engine.captureJournal(`${content}\n`);
      setDraft('');
      entries.refresh();
      textareaRef.current?.focus();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSaving(false);
    }
  }, [draft, saving, engine, entries, textareaRef]);

  return (
    <div className="stack" style={{ height: '100%', minHeight: 0 }}>
      <div className="panel">
        <div className="panel__header">
          <h2 className="panel__title">Capture</h2>
          <span className="faint">{shortcutLabel('Enter')} to save</span>
        </div>
        <div className="stack" style={{ padding: 'var(--space-4)' }}>
          <textarea
            ref={textareaRef}
            className="textarea"
            placeholder="What's on your mind? Dump first, shape later."
            aria-label="Journal entry"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && hasPrimaryModifier(event.nativeEvent)) {
                event.preventDefault();
                void capture();
              }
            }}
          />
          {error !== undefined && <p className="badge badge--warn">{error}</p>}
          <div className="row row--end">
            <button
              type="button"
              className="button button--primary"
              disabled={draft.trim().length === 0 || saving}
              onClick={() => void capture()}
            >
              {saving ? 'Capturing…' : 'Capture'}
            </button>
          </div>
        </div>
      </div>

      <div className="panel" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <div className="panel__header">
          <h2 className="panel__title">Recent entries</h2>
          <span className="faint">
            {entries.data === undefined ? '' : `${entries.data.length} captured`}
          </span>
        </div>
        <div className="scroll" style={{ padding: 'var(--space-4)' }}>
          {entries.error !== undefined && <p className="badge badge--warn">{entries.error}</p>}
          {entries.data?.length === 0 && (
            <p className="empty">Nothing captured yet. The box above is the front door.</p>
          )}
          <div className="stack">
            {entries.data?.map((entry) => (
              <article key={entry.sourceId} className="stack" style={{ gap: 'var(--space-1)' }}>
                <div className="row">
                  <span className="faint">
                    {relativeDay(entryDate(entry.sourceRef, entry.capturedAt))}
                  </span>
                  <span className="badge">{entry.sourceRef}</span>
                </div>
                <p className="prose" style={{ margin: 0 }}>
                  {entry.content.trim()}
                </p>
              </article>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
