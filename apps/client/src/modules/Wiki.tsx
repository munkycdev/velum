/**
 * Wiki — "What seems to be true, based on everything I've said and done —
 * with receipts." Browsable pages, with every citation a drill-down into the
 * source that justifies the claim.
 */

import { useCallback, useState, type JSX } from 'react';

import { PageContent } from '../components/PageContent.js';
import { useEngineQuery, useLiveEvents } from '../engine/hooks.js';
import type { PageDetail, PageRevision, PageSummary, SourceDetail } from '../engine/types.js';

function groupBySection(pages: PageSummary[]): Array<[string, PageSummary[]]> {
  const groups = new Map<string, PageSummary[]>();
  for (const page of pages) {
    const key = page.section ?? 'other';
    groups.set(key, [...(groups.get(key) ?? []), page]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b));
}

export interface WikiProps {
  /** A page name (not path) to open, e.g. from a citation in chat. */
  initialPageName?: string;
}

export function Wiki({ initialPageName }: WikiProps = {}): JSX.Element {
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const [sourceRef, setSourceRef] = useState<string | undefined>(undefined);
  const [showHistory, setShowHistory] = useState(false);

  const pages = useEngineQuery<PageSummary[]>((client) => client.listPages(), []);
  useLiveEvents(['wiki_write_applied', 'human_edit'], () => {
    pages.refresh();
  });

  // A citation names a page, not a path; resolve it against the page list.
  const requested =
    initialPageName === undefined
      ? undefined
      : pages.data?.find(
          (page) => page.name === initialPageName || page.name.endsWith(`/${initialPageName}`),
        )?.path;
  const current = selected ?? requested ?? pages.data?.[0]?.path;
  const page = useEngineQuery<PageDetail | undefined>(
    (client) => (current === undefined ? Promise.resolve(undefined) : client.readPage(current)),
    [current],
  );
  const history = useEngineQuery<PageRevision[]>(
    (client) =>
      current === undefined || !showHistory
        ? Promise.resolve([])
        : client.pageHistory(current),
    [current, showHistory],
  );
  const source = useEngineQuery<SourceDetail | undefined>(
    (client) =>
      sourceRef === undefined ? Promise.resolve(undefined) : client.readSource(sourceRef),
    [sourceRef],
  );

  const openPage = useCallback((path: string) => {
    setSelected(path);
    setSourceRef(undefined);
  }, []);

  return (
    <div className="split">
      <nav className="panel scroll" aria-label="Wiki pages">
        {/* An unreachable engine must not read as an empty wiki. */}
        {pages.error !== undefined && (
          <p className="badge badge--warn" style={{ margin: 'var(--space-4)' }}>
            {pages.error}
          </p>
        )}
        {pages.error === undefined && pages.data?.length === 0 && (
          <p className="empty">No pages yet. Capture something and ingest will start one.</p>
        )}
        <div style={{ padding: 'var(--space-3)' }}>
          {groupBySection(pages.data ?? []).map(([section, sectionPages]) => (
            <section key={section} style={{ marginBottom: 'var(--space-4)' }}>
              <h3 className="faint" style={{ margin: '0 0 var(--space-2)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                {section}
              </h3>
              <ul className="list">
                {sectionPages.map((summary) => (
                  <li key={summary.path}>
                    <button
                      type="button"
                      className="list__button"
                      aria-current={summary.path === current}
                      onClick={() => openPage(summary.path)}
                    >
                      {summary.title}
                      <span className="list__meta">{summary.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </nav>

      <section className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        {page.data === undefined ? (
          <p className="empty">{page.error ?? 'Select a page.'}</p>
        ) : (
          <>
            <div className="panel__header">
              <div>
                <h2 className="panel__title">{page.data.title}</h2>
                <span className="faint">
                  {page.data.type} · {page.data.sensitivity}
                </span>
              </div>
              <button
                type="button"
                className="button button--quiet"
                aria-pressed={showHistory}
                onClick={() => setShowHistory((value) => !value)}
              >
                History
              </button>
            </div>

            <div className="scroll" style={{ padding: 'var(--space-5)' }}>
              {showHistory ? (
                <ul className="list">
                  {history.data?.map((revision) => (
                    <li key={revision.hash} className="stack" style={{ gap: 0, marginBottom: 'var(--space-3)' }}>
                      <span>{revision.message}</span>
                      <span className="list__meta">
                        {revision.author} · {new Date(revision.date).toLocaleString()}
                      </span>
                    </li>
                  ))}
                  {history.data?.length === 0 && <p className="empty">No revisions yet.</p>}
                </ul>
              ) : (
                <PageContent
                  page={page.data}
                  onOpenSource={setSourceRef}
                  onOpenPage={openPage}
                />
              )}

              {!showHistory && page.data.inboundLinks.length > 0 && (
                <section style={{ marginTop: 'var(--space-6)' }}>
                  <h3 className="faint">Linked from</h3>
                  <ul className="list">
                    {page.data.inboundLinks.map((link) => (
                      <li key={link.path}>
                        <button
                          type="button"
                          className="list__button"
                          onClick={() => openPage(link.path)}
                        >
                          {link.title}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          </>
        )}
      </section>

      {sourceRef !== undefined && (
        <aside className="drawer" aria-label="Source">
          <div className="drawer__header">
            <div>
              <h2 className="panel__title">{sourceRef}</h2>
              <span className="faint">
                {source.data === undefined
                  ? 'Loading…'
                  : `${source.data.kind} · captured ${new Date(source.data.capturedAt).toLocaleString()}`}
              </span>
            </div>
            <button
              type="button"
              className="button button--quiet"
              onClick={() => setSourceRef(undefined)}
            >
              Close
            </button>
          </div>
          {source.error !== undefined && <p className="badge badge--warn">{source.error}</p>}
          <div className="scroll" style={{ flex: 1 }}>
            <pre className="diff__pane">{source.data?.content}</pre>
            {source.data !== undefined && source.data.citedBy.length > 0 && (
              <section style={{ marginTop: 'var(--space-4)' }}>
                <h3 className="faint">Cited by</h3>
                <ul className="list">
                  {source.data.citedBy.map((cited) => (
                    <li key={cited.path}>
                      <button
                        type="button"
                        className="list__button"
                        onClick={() => openPage(cited.path)}
                      >
                        {cited.title}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
