/**
 * Settings & Diagnostics — "The engine room — visible, quiet, and honest."
 * Observed state only: nothing here is a reassurance the engine asks you to
 * take on faith.
 */

import type { JSX } from 'react';

import { useEngineQuery, useLiveEvents } from '../engine/hooks.js';
import type { Diagnostics } from '../engine/types.js';

function Row({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div className="row" style={{ justifyContent: 'space-between' }}>
      <span className="muted">{label}</span>
      <span style={{ userSelect: 'text', cursor: 'text' }}>{value}</span>
    </div>
  );
}

export function Settings(): JSX.Element {
  const diagnostics = useEngineQuery<Diagnostics>((client) => client.diagnostics(), []);
  useLiveEvents([], () => diagnostics.refresh());

  if (diagnostics.error !== undefined) {
    return <p className="badge badge--warn">{diagnostics.error}</p>;
  }
  if (diagnostics.data === undefined) {
    return <p className="empty">Reading engine state…</p>;
  }
  const data = diagnostics.data;

  return (
    <div className="scroll" style={{ height: '100%' }}>
      <div className="stack" style={{ maxWidth: '46rem' }}>
        <section className="panel">
          <div className="panel__header">
            <h2 className="panel__title">Instance</h2>
          </div>
          <div className="stack" style={{ padding: 'var(--space-4)', gap: 'var(--space-2)' }}>
            <Row label="Wiki root" value={data.instance.wikiRoot} />
            <Row
              label="Schema pack"
              value={`${data.instance.pack.name} @ ${data.instance.pack.version}`}
            />
            <Row
              label="Edit attribution"
              value={
                data.instance.user === null
                  ? 'not set — human edits commit as User'
                  : `${data.instance.user.name} <${data.instance.user.email}>`
              }
            />
            <Row
              label="AI provider"
              value={
                data.provider === null
                  ? 'none configured — ingest jobs will queue'
                  : `${data.provider.provider}${data.provider.model === null ? '' : ` · ${data.provider.model}`}${
                      data.provider.ready ? '' : ' — not ready'
                    }`
              }
            />
            {data.provider !== null && data.provider.ready && (
              <Row
                label="Claude Code"
                value={`${data.provider.claudeCodePath ?? ''} (${data.provider.claudeCodeSource ?? ''})`}
              />
            )}
            {data.provider?.help != null && (
              <p className="badge badge--warn" style={{ lineHeight: 'var(--leading-normal)' }}>
                {data.provider.help}
              </p>
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel__header">
            <h2 className="panel__title">Wiki health</h2>
            <span className={`badge ${data.lint.clean ? 'badge--ok' : 'badge--warn'}`}>
              {data.lint.clean
                ? 'mechanical lint clean'
                : `${data.lint.findings.length} finding${data.lint.findings.length === 1 ? '' : 's'}`}
            </span>
          </div>
          <div className="stack" style={{ padding: 'var(--space-4)', gap: 'var(--space-2)' }}>
            <Row label="Sources" value={String(data.counts.sources)} />
            <Row label="Pages" value={String(data.counts.pages)} />
            <Row label="Awaiting review" value={String(data.counts.pendingProposals)} />
            {!data.lint.clean && (
              <ul className="list" style={{ marginTop: 'var(--space-2)' }}>
                {data.lint.findings.slice(0, 25).map((finding, index) => (
                  <li key={index} className="faint">
                    {finding.path ?? '(db)'}
                    {finding.line === undefined ? '' : `:${finding.line}`} [{finding.rule}]{' '}
                    {finding.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel__header">
            <h2 className="panel__title">Jobs</h2>
            <span className="faint">
              {data.counts.jobsPending} pending · {data.counts.jobsFailed} failed
            </span>
          </div>
          <div style={{ padding: 'var(--space-4)' }}>
            {data.recentJobs.length === 0 ? (
              <p className="empty">No jobs yet.</p>
            ) : (
              <ul className="list">
                {data.recentJobs.map((job) => (
                  <li key={job.jobId} className="row" style={{ justifyContent: 'space-between' }}>
                    <span>
                      {job.type}{' '}
                      <span className="faint">
                        {new Date(job.createdAt).toLocaleString()}
                      </span>
                    </span>
                    <span
                      className={`badge ${
                        job.status === 'completed'
                          ? 'badge--ok'
                          : job.status === 'failed'
                            ? 'badge--warn'
                            : ''
                      }`}
                      title={job.lastError ?? undefined}
                    >
                      {job.status}
                      {job.retryCount > 0 ? ` · retry ${job.retryCount}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
