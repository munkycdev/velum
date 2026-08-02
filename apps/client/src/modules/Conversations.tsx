/**
 * Conversations — "This is where I think in writing, with a partner who has
 * actually read my wiki."
 *
 * The partner's grounding is visible rather than implied: every reply shows
 * which pages it was given, and page references in its text are navigable.
 * A response that cites nothing is supposed to look like it cites nothing.
 */

import { useCallback, useRef, useState, type JSX } from 'react';

import { useEngine, useEngineQuery, useLiveEvents } from '../engine/hooks.js';
import { hasPrimaryModifier, shortcutLabel } from '../platform.js';
import type { ConversationDetail, ConversationSummary } from '../engine/types.js';

/** Render [[page]] references in partner text as navigation. */
function MessageText({
  content,
  onOpenPage,
}: {
  content: string;
  onOpenPage: (name: string) => void;
}): JSX.Element {
  const parts: JSX.Element[] = [];
  let cursor = 0;
  let key = 0;
  for (const match of content.matchAll(/\[\[([^\[\]]+)\]\]/g)) {
    if (match.index > cursor) {
      parts.push(<span key={key++}>{content.slice(cursor, match.index)}</span>);
    }
    const target = (match[1] ?? '').split('|')[0]?.trim() ?? '';
    parts.push(
      <button
        key={key++}
        type="button"
        className="wikilink"
        title={`Open ${target}`}
        onClick={() => onOpenPage(target)}
      >
        {target}
      </button>,
    );
    cursor = match.index + match[0].length;
  }
  if (cursor < content.length) parts.push(<span key={key++}>{content.slice(cursor)}</span>);
  return <>{parts}</>;
}

export interface ConversationsProps {
  /** Navigating to a cited page hands off to the Wiki module. */
  onOpenPage?: (name: string) => void;
}

export function Conversations({ onOpenPage }: ConversationsProps = {}): JSX.Element {
  const engine = useEngine();
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const conversations = useEngineQuery<ConversationSummary[]>(
    (client) => client.listConversations(),
    [],
  );
  useLiveEvents(['conversation_started', 'conversation_promoted'], () =>
    conversations.refresh(),
  );

  const current = selected ?? conversations.data?.[0]?.conversationId;
  const detail = useEngineQuery<ConversationDetail | undefined>(
    (client) =>
      current === undefined ? Promise.resolve(undefined) : client.readConversation(current),
    [current],
  );

  const start = useCallback(async () => {
    const conversation = await engine.createConversation();
    setSelected(conversation.conversationId);
    conversations.refresh();
    window.setTimeout(() => inputRef.current?.focus(), 0);
  }, [engine, conversations]);

  const send = useCallback(async () => {
    const content = draft.trim();
    if (content.length === 0 || sending) return;
    let conversationId = current;
    setSending(true);
    setError(undefined);
    try {
      if (conversationId === undefined) {
        conversationId = (await engine.createConversation()).conversationId;
        setSelected(conversationId);
      }
      await engine.sendMessage(conversationId, content);
      setDraft('');
      detail.refresh();
      conversations.refresh();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setSending(false);
    }
  }, [draft, sending, current, engine, detail, conversations]);

  return (
    <div className="split">
      <nav className="panel scroll" aria-label="Conversations">
        <div style={{ padding: 'var(--space-3)' }}>
          <button type="button" className="button" style={{ width: '100%' }} onClick={() => void start()}>
            New conversation
          </button>
          {conversations.error !== undefined && (
            <p className="badge badge--warn" style={{ marginTop: 'var(--space-3)' }}>
              {conversations.error}
            </p>
          )}
          <ul className="list" style={{ marginTop: 'var(--space-3)' }}>
            {conversations.data?.map((conversation) => (
              <li key={conversation.conversationId}>
                <button
                  type="button"
                  className="list__button"
                  aria-current={conversation.conversationId === current}
                  onClick={() => setSelected(conversation.conversationId)}
                >
                  {conversation.title ?? 'Untitled'}
                  <span className="list__meta">
                    {new Date(conversation.lastMessageAt).toLocaleString()}
                    {conversation.promotedSourceId !== null ? ' · in the wiki' : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {conversations.data?.length === 0 && (
            <p className="empty">Nothing yet. Start one — messy thinking is welcome.</p>
          )}
        </div>
      </nav>

      <section className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        <div className="scroll" style={{ flex: 1, padding: 'var(--space-5)' }}>
          {detail.data === undefined ? (
            <p className="empty">Start a conversation, or pick one.</p>
          ) : (
            <div className="stack">
              {detail.data.summary !== null && (
                <div className="prose__frontmatter">
                  <strong>Summary</strong>
                  {'\n'}
                  {detail.data.summary.content}
                </div>
              )}
              {detail.data.messages.map((message) => (
                <article
                  key={message.messageId}
                  className="stack"
                  style={{ gap: 'var(--space-1)' }}
                >
                  <span className="faint">
                    {message.role === 'user' ? 'You' : 'Velum'}
                    {message.model !== null ? ` · ${message.model}` : ''}
                  </span>
                  <div className="prose" style={{ margin: 0 }}>
                    <MessageText
                      content={message.content}
                      onOpenPage={(name) => onOpenPage?.(name)}
                    />
                  </div>
                  {message.groundedIn !== null && (
                    <span className="faint">
                      grounded in {JSON.parse(message.groundedIn).length} page(s)
                    </span>
                  )}
                </article>
              ))}
              {detail.data.messages.length === 0 && (
                <p className="empty">Say something. The partner reads your wiki before answering.</p>
              )}
            </div>
          )}
        </div>

        <div className="stack" style={{ padding: 'var(--space-4)', borderTop: '1px solid var(--line)' }}>
          {error !== undefined && <p className="badge badge--warn">{error}</p>}
          <textarea
            ref={inputRef}
            className="textarea"
            style={{ minHeight: '4.5rem' }}
            placeholder="Think out loud…"
            aria-label="Message"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && hasPrimaryModifier(event.nativeEvent)) {
                event.preventDefault();
                void send();
              }
            }}
          />
          <div className="row row--end">
            <span className="faint">{shortcutLabel('Enter')} to send</span>
            <button
              type="button"
              className="button button--primary"
              disabled={draft.trim().length === 0 || sending}
              onClick={() => void send()}
            >
              {sending ? 'Thinking…' : 'Send'}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
