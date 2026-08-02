/**
 * The app shell: a focus rail and one module at a time.
 *
 * Navigation is keyboard-first with the platform's own modifier (Cmd on
 * macOS, Ctrl on Windows). Shortcut handling lives here rather than in each
 * module so the bindings are visible in one place and cannot drift apart.
 */

import { useCallback, useEffect, useRef, useState, type JSX } from 'react';

import { Conversations } from './modules/Conversations.js';
import { Journal } from './modules/Journal.js';
import { Review } from './modules/Review.js';
import { Settings } from './modules/Settings.js';
import { Wiki } from './modules/Wiki.js';
import { Mark } from './components/Mark.js';
import { useEngineHealth, useEngineQuery, useLiveEvents } from './engine/hooks.js';
import { hasPrimaryModifier, shortcutLabel } from './platform.js';
import { onMenuCommand } from './tauri-menu.js';
import type { ProposalSummary } from './engine/types.js';

export const MODULES = [
  { id: 'journal', label: 'Journal', key: '1' },
  { id: 'conversations', label: 'Conversations', key: '2' },
  { id: 'wiki', label: 'Wiki', key: '3' },
  { id: 'review', label: 'Review', key: '4' },
  { id: 'settings', label: 'Settings', key: '5' },
] as const;

export type ModuleId = (typeof MODULES)[number]['id'];

/** The shortcut → module map, also used to label the rail. */
export function moduleForShortcut(
  event: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey'>,
): ModuleId | undefined {
  if (!hasPrimaryModifier(event)) return undefined;
  if (event.key === ',') return 'settings';
  return MODULES.find((module) => module.key === event.key)?.id;
}

export function App(): JSX.Element {
  const [active, setActive] = useState<ModuleId>('journal');
  /** Set when a citation in chat sends the user to a page. */
  const [wikiTarget, setWikiTarget] = useState<string | undefined>(undefined);
  const captureRef = useRef<HTMLTextAreaElement | null>(null);
  const health = useEngineHealth();

  const review = useEngineQuery<ProposalSummary[]>((client) => client.listReview(), []);
  useLiveEvents(['ingest_queued', 'proposal_approved', 'proposal_rejected'], () =>
    review.refresh(),
  );

  const startCapture = useCallback(() => {
    setActive('journal');
    window.setTimeout(() => captureRef.current?.focus(), 0);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const target = moduleForShortcut(event);
      if (target !== undefined) {
        event.preventDefault();
        setActive(target);
        return;
      }
      // Cmd/Ctrl+N: capture, wherever you are.
      if (hasPrimaryModifier(event) && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        startCapture();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [startCapture]);

  // The native menu bar (macOS) routes through the same handlers.
  useEffect(
    () =>
      onMenuCommand((command) => {
        if (command === 'new-entry') startCapture();
        else setActive(command);
      }),
    [startCapture],
  );

  const pending = review.data?.length ?? 0;

  return (
    <div className="app">
      <nav className="rail" aria-label="Modules">
        <div className="rail__brand">
          <Mark size={22} />
          <span className="rail__wordmark">Velum</span>
        </div>
        <div className="rail__nav">
          {MODULES.map((module) => (
            <button
              key={module.id}
              type="button"
              className="rail__item"
              aria-current={active === module.id ? 'page' : undefined}
              // Without this the badge count runs into the label ("Review1")
              // for anything reading the accessibility tree.
              aria-label={
                module.id === 'review' && pending > 0
                  ? `${module.label}, ${pending} awaiting`
                  : module.label
              }
              title={shortcutLabel(module.key)}
              onClick={() => setActive(module.id)}
            >
              <span>{module.label}</span>
              {module.id === 'review' && pending > 0 && (
                <span className="rail__count" aria-hidden="true">
                  {pending}
                </span>
              )}
            </button>
          ))}
        </div>
        <div className="rail__footer">
          <div className="rail__status">
            <span className="rail__dot" data-state={health} aria-hidden="true" />
            <span>
              {health === 'ok' ? 'engine running' : health === 'down' ? 'engine unreachable' : '…'}
            </span>
          </div>
        </div>
      </nav>

      <main className="main">
        <header className="main__header">
          <h1 className="main__title">
            {MODULES.find((module) => module.id === active)?.label}
          </h1>
          {active === 'journal' && (
            <span className="main__subtitle">Dump first. Shape later.</span>
          )}
        </header>
        <div className="main__body">
          {active === 'journal' && <Journal captureRef={captureRef} />}
          {active === 'conversations' && (
            <Conversations
              onOpenPage={(name) => {
                setWikiTarget(name);
                setActive('wiki');
              }}
            />
          )}
          {active === 'wiki' && <Wiki initialPageName={wikiTarget} />}
          {active === 'review' && <Review />}
          {active === 'settings' && <Settings />}
        </div>
      </main>
    </div>
  );
}
