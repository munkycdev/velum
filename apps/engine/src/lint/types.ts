import type { PackManifest } from '@velum/core';

import type { EngineDb } from '../db/connection.js';
import type { WikiPage } from './pages.js';

export interface LintFinding {
  /** Rule id, e.g. "citation" or "orphan". */
  rule: string;
  /** Wiki-root-relative path ("wiki/problems/x.md"); absent for db-side findings. */
  path?: string;
  /** 1-based line number where the finding anchors. */
  line?: number;
  message: string;
}

export interface LintContext {
  pack: PackManifest;
  pages: WikiPage[];
  /** Every registered source ref, for citation resolution. */
  sourceRefs: Set<string>;
  db: EngineDb;
}

export type LintRule = (ctx: LintContext) => LintFinding[];
