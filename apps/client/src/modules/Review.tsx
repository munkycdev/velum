/**
 * Review — the human half of the write gate. "The system did the bookkeeping;
 * these few items want my judgment."
 *
 * Review should be a short, occasional visit. The empty state is the goal
 * state, and says so.
 */

import { useCallback, useState, type JSX } from 'react';

import { useEngine, useEngineQuery, useLiveEvents } from '../engine/hooks.js';
import type { ProposalDetail, ProposalSummary } from '../engine/types.js';

export function Review(): JSX.Element {
  const engine = useEngine();
  const [selected, setSelected] = useState<string | undefined>(undefined);
  const [deciding, setDeciding] = useState(false);
  const [outcome, setOutcome] = useState<string | undefined>(undefined);

  const proposals = useEngineQuery<ProposalSummary[]>((client) => client.listReview(), []);
  useLiveEvents(['ingest_queued', 'proposal_approved', 'proposal_rejected'], () => {
    proposals.refresh();
  });

  const current = selected ?? proposals.data?.[0]?.proposalId;
  const detail = useEngineQuery<ProposalDetail | undefined>(
    (client) =>
      current === undefined ? Promise.resolve(undefined) : client.inspectProposal(current),
    [current],
  );

  const decide = useCallback(
    async (action: 'approve' | 'reject') => {
      if (current === undefined || deciding) return;
      setDeciding(true);
      setOutcome(undefined);
      try {
        const decision =
          action === 'approve'
            ? await engine.approveProposal(current)
            : await engine.rejectProposal(current);
        setOutcome(
          decision.decision === 'apply_failed'
            ? `Could not apply: ${decision.reason}`
            : `Marked ${decision.decision}.`,
        );
        setSelected(undefined);
        proposals.refresh();
      } catch (cause) {
        setOutcome((cause as Error).message);
      } finally {
        setDeciding(false);
      }
    },
    [current, deciding, engine, proposals],
  );

  // An unreachable engine must not read as a clean queue.
  if (proposals.error !== undefined) {
    return (
      <div className="panel">
        <p className="badge badge--warn" style={{ margin: 'var(--space-4)' }}>
          {proposals.error}
        </p>
      </div>
    );
  }
  if (proposals.data?.length === 0) {
    return (
      <div className="panel">
        <p className="empty">
          Nothing waiting. Integrations the maintainer was confident about have already
          landed, with receipts.
        </p>
      </div>
    );
  }

  return (
    <div className="split">
      <nav className="panel scroll" aria-label="Pending proposals">
        <ul className="list" style={{ padding: 'var(--space-3)' }}>
          {proposals.data?.map((proposal) => (
            <li key={proposal.proposalId}>
              <button
                type="button"
                className="list__button"
                aria-current={proposal.proposalId === current}
                onClick={() => setSelected(proposal.proposalId)}
              >
                {proposal.sourceRef}
                <span className="list__meta">
                  {Math.round(proposal.confidence * 100)}% confident ·{' '}
                  {proposal.pages.length} page{proposal.pages.length === 1 ? '' : 's'}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      <section className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
        {detail.data === undefined ? (
          <p className="empty">{detail.error ?? 'Select a proposal.'}</p>
        ) : (
          <>
            <div className="panel__header">
              <div>
                <h2 className="panel__title">{detail.data.sourceRef}</h2>
                <span className="faint">{detail.data.rationale}</span>
              </div>
              <div className="row">
                <button
                  type="button"
                  className="button button--danger"
                  disabled={deciding}
                  onClick={() => void decide('reject')}
                >
                  Reject
                </button>
                <button
                  type="button"
                  className="button button--primary"
                  disabled={deciding}
                  onClick={() => void decide('approve')}
                >
                  Approve
                </button>
              </div>
            </div>

            <div className="scroll" style={{ padding: 'var(--space-4)' }}>
              {outcome !== undefined && <p className="badge">{outcome}</p>}
              {detail.data.lintFindings !== null && detail.data.lintFindings.length > 0 && (
                <div className="stack" style={{ marginBottom: 'var(--space-4)' }}>
                  <span className="badge badge--warn">
                    The write gate refused this plan; it needs a human call.
                  </span>
                  <ul className="list">
                    {detail.data.lintFindings.map((finding, index) => (
                      <li key={index} className="faint">
                        {finding.path ?? '(db)'}
                        {finding.line === undefined ? '' : `:${finding.line}`} [{finding.rule}]{' '}
                        {finding.message}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="stack">
                {detail.data.diffs.map((diff) => (
                  <div key={diff.pagePath}>
                    <h3 className="faint">{diff.pagePath}</h3>
                    <div className="diff">
                      <div>
                        <div className="diff__label">
                          {diff.before === null ? 'New page' : 'Current'}
                        </div>
                        <pre className="diff__pane">{diff.before ?? '—'}</pre>
                      </div>
                      <div>
                        <div className="diff__label">Proposed</div>
                        <pre className="diff__pane">{diff.after}</pre>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
