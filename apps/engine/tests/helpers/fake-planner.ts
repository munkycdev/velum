/** The provider seam faked (TESTING.md: no unit/integration test calls a model). */

import type {
  IngestPlan,
  IngestPlanRequest,
  IngestPlanner,
} from '../../src/ingest/planner.js';
import { linkedNoteEdits, notePage } from './instance.js';

export class FakePlanner implements IngestPlanner {
  readonly requests: IngestPlanRequest[] = [];

  constructor(private readonly planFor: (request: IngestPlanRequest) => IngestPlan) {}

  planIntegration(request: IngestPlanRequest): Promise<IngestPlan> {
    this.requests.push(request);
    return Promise.resolve(this.planFor(request));
  }
}

/** A well-formed plan integrating the source into one linked note page. */
export function validPlan(confidence: number, noteName = 'observation'): IngestPlan {
  return {
    edits: linkedNoteEdits(noteName, notePage(`Integration of the source`)),
    confidence,
    rationale: `Integrated into notes/${noteName}`,
  };
}
