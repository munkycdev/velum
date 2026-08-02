/**
 * The review queue: pending write-gate proposals awaiting user judgment.
 * Approving applies through the same gate as auto-apply; rejecting records
 * the decision and leaves the wiki untouched.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { desc, eq } from 'drizzle-orm';

import { appendEvent } from '../db/events.js';
import { proposals, sources } from '../db/schema.js';
import type { Instance } from '../instance/instance.js';
import { applyEdits, type PageEdit } from '../wiki/write-gate.js';
import type { LintFinding } from '../lint/types.js';
import { nowIso } from '../util.js';

export type ProposalRow = typeof proposals.$inferSelect;

export class ReviewError extends Error {
  constructor(
    message: string,
    public readonly code: 'not_found' | 'conflict' = 'conflict',
  ) {
    super(message);
    this.name = 'ReviewError';
  }
}

export interface ProposalSummary {
  proposalId: string;
  sourceRef: string;
  status: string;
  confidence: number;
  rationale: string;
  pages: string[];
  createdAt: string;
}

/** The subject label: the source ref for ingest, "(reconciliation)" otherwise. */
function subjectLabel(instance: Instance, row: ProposalRow): string {
  if (row.sourceId === null) return '(reconciliation)';
  const source = instance.db.db
    .select()
    .from(sources)
    .where(eq(sources.sourceId, row.sourceId))
    .get();
  return source?.sourceRef ?? row.sourceId;
}

function toSummary(instance: Instance, row: ProposalRow): ProposalSummary {
  return {
    proposalId: row.proposalId,
    sourceRef: subjectLabel(instance, row),
    status: row.status,
    confidence: row.confidence,
    rationale: row.rationale,
    pages: (JSON.parse(row.edits) as PageEdit[]).map((e) => e.pagePath),
    createdAt: row.createdAt,
  };
}

export function listPendingProposals(instance: Instance): ProposalSummary[] {
  return instance.db.db
    .select()
    .from(proposals)
    .where(eq(proposals.status, 'pending'))
    .orderBy(desc(proposals.createdAt))
    .all()
    .map((row) => toSummary(instance, row));
}

export function getProposal(instance: Instance, proposalId: string): ProposalRow {
  const row = instance.db.db
    .select()
    .from(proposals)
    .where(eq(proposals.proposalId, proposalId))
    .get();
  if (row === undefined) {
    throw new ReviewError(`unknown proposal: ${proposalId}`, 'not_found');
  }
  return row;
}

export interface PageDiff {
  pagePath: string;
  /** Current on-disk content; null when the proposal creates the page. */
  before: string | null;
  after: string;
}

export interface ProposalDetail extends ProposalSummary {
  diffs: PageDiff[];
  lintFindings: LintFinding[] | null;
}

export function inspectProposal(instance: Instance, proposalId: string): ProposalDetail {
  const row = getProposal(instance, proposalId);
  const edits = JSON.parse(row.edits) as PageEdit[];
  const diffs = edits.map((edit) => {
    const full = join(instance.wikiRoot, edit.pagePath);
    return {
      pagePath: edit.pagePath,
      before: existsSync(full) ? readFileSync(full, 'utf8') : null,
      after: edit.content,
    };
  });
  return {
    ...toSummary(instance, row),
    diffs,
    lintFindings:
      row.lintFindings === null ? null : (JSON.parse(row.lintFindings) as LintFinding[]),
  };
}

export type ReviewDecision =
  | { decision: 'approved'; commit: string }
  | { decision: 'apply_failed'; findings: LintFinding[]; reason: string }
  | { decision: 'rejected' };

export async function approveProposal(
  instance: Instance,
  proposalId: string,
): Promise<ReviewDecision> {
  const row = getProposal(instance, proposalId);
  if (row.status !== 'pending') {
    throw new ReviewError(`proposal ${proposalId} is ${row.status}, not pending`);
  }
  const edits = JSON.parse(row.edits) as PageEdit[];
  const summary = row.rationale.split('\n')[0] ?? '';
  const result = await applyEdits(
    instance,
    edits,
    `ingest ${subjectLabel(instance, row)} (approved): ${summary}`,
  );
  const db = instance.db.db;
  const now = nowIso();
  if (result.applied) {
    db.update(proposals)
      .set({ status: 'approved', decidedAt: now, appliedCommit: result.commit })
      .where(eq(proposals.proposalId, proposalId))
      .run();
    appendEvent(db, {
      kind: 'proposal_approved',
      subjectId: proposalId,
      payload: { commit: result.commit },
    });
    return { decision: 'approved', commit: result.commit };
  }
  db.update(proposals)
    .set({
      status: 'apply_failed',
      decidedAt: now,
      lintFindings: JSON.stringify(result.findings),
    })
    .where(eq(proposals.proposalId, proposalId))
    .run();
  appendEvent(db, {
    kind: 'proposal_apply_failed',
    subjectId: proposalId,
    payload: { reason: result.reason },
  });
  return { decision: 'apply_failed', findings: result.findings, reason: result.reason };
}

export function rejectProposal(instance: Instance, proposalId: string): ReviewDecision {
  const row = getProposal(instance, proposalId);
  if (row.status !== 'pending') {
    throw new ReviewError(`proposal ${proposalId} is ${row.status}, not pending`);
  }
  instance.db.db
    .update(proposals)
    .set({ status: 'rejected', decidedAt: nowIso() })
    .where(eq(proposals.proposalId, proposalId))
    .run();
  appendEvent(instance.db.db, { kind: 'proposal_rejected', subjectId: proposalId });
  return { decision: 'rejected' };
}
