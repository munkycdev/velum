/**
 * The provider seam for ingest planning (TESTING.md: AI is faked here).
 *
 * A planner receives one immutable source plus the instance's schema pack and
 * proposes cited page edits with a confidence judgment. It never touches the
 * wiki itself — the write gate does, after the plan is routed.
 */

import type { PackManifest } from '@velum/core';

import type { PageEdit } from '../wiki/write-gate.js';

export interface IngestSourceView {
  sourceId: string;
  sourceRef: string;
  kind: string;
  content: string;
}

export interface IngestPlanRequest {
  wikiRoot: string;
  pack: PackManifest;
  /** Present in ingest mode; reconcile mode is triggered by a page, not a source. */
  source?: IngestSourceView;
  /**
   * "ingest": integrate a new source. "reconcile": a human edit is
   * authoritative; bring the rest of the wiki in line with it.
   */
  mode: 'ingest' | 'reconcile';
  /** For reconcile mode: the wiki page whose content is authoritative. */
  authoritativePagePath?: string;
  /** For reconcile mode: that page's current content. */
  authoritativeContent?: string;
}

export interface IngestPlan {
  edits: PageEdit[];
  /** 0..1; below the auto-apply threshold the plan queues for review. */
  confidence: number;
  rationale: string;
}

export interface IngestPlanner {
  planIntegration(request: IngestPlanRequest): Promise<IngestPlan>;
}

export class IngestPlanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IngestPlanError';
  }
}

export function validatePlan(plan: IngestPlan): void {
  if (!Number.isFinite(plan.confidence) || plan.confidence < 0 || plan.confidence > 1) {
    throw new IngestPlanError(`plan confidence must be in [0, 1], got ${plan.confidence}`);
  }
  if (!Array.isArray(plan.edits) || plan.edits.length === 0) {
    throw new IngestPlanError('plan must propose at least one page edit');
  }
  if (typeof plan.rationale !== 'string' || plan.rationale.trim().length === 0) {
    throw new IngestPlanError('plan must carry a rationale');
  }
}
