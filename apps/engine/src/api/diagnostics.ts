/**
 * Settings & diagnostics data: "the engine room — visible, quiet, and honest"
 * (NavigationAndModules.md §7). Everything here is observed state, never a
 * summary the engine asks you to trust.
 */

import { desc } from 'drizzle-orm';

import { jobs, proposals, sources } from '../db/schema.js';
import type { Instance } from '../instance/instance.js';
import { lintInstance } from '../lint/lint.js';
import type { LintFinding } from '../lint/types.js';
import { listWikiPages } from '../wiki/browse.js';
import { aiRuntimeStatus } from '../ingest/provider.js';
import { CLAUDE_CODE_MISSING_HELP } from '../ingest/claude-code.js';

export interface JobSummary {
  jobId: string;
  type: string;
  status: string;
  retryCount: number;
  lastError: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface Diagnostics {
  instance: {
    dir: string;
    wikiRoot: string;
    pack: { name: string; version: string };
    /** Configured attribution for human edits, if set. */
    user: { name: string; email: string } | null;
  };
  provider: {
    provider: string;
    model: string | null;
    /** Whether AI ingest can run now, and where its runtime came from. */
    ready: boolean;
    claudeCodePath: string | null;
    claudeCodeSource: string | null;
    help: string | null;
  } | null;
  counts: {
    sources: number;
    pages: number;
    pendingProposals: number;
    jobsPending: number;
    jobsFailed: number;
  };
  /** Wiki health: the mechanical lint report, grouped by rule. */
  lint: {
    clean: boolean;
    findings: LintFinding[];
    byRule: Array<{ rule: string; count: number }>;
  };
  recentJobs: JobSummary[];
}

export function collectDiagnostics(instance: Instance): Diagnostics {
  const db = instance.db.db;
  const findings = lintInstance(instance);
  const byRule = [...findings.reduce((acc, f) => acc.set(f.rule, (acc.get(f.rule) ?? 0) + 1), new Map<string, number>())]
    .map(([rule, count]) => ({ rule, count }))
    .sort((a, b) => b.count - a.count);

  const allJobs = db.select().from(jobs).orderBy(desc(jobs.createdAt)).all();
  const status = aiRuntimeStatus();
  const provider =
    status.provider === null
      ? null
      : {
          provider: status.provider,
          model: status.model,
          ready: status.ready,
          claudeCodePath: status.claudeCode?.path ?? null,
          claudeCodeSource: status.claudeCode?.source ?? null,
          help: status.ready ? null : CLAUDE_CODE_MISSING_HELP,
        };

  return {
    instance: {
      dir: instance.dir,
      wikiRoot: instance.wikiRoot,
      pack: { name: instance.pack.name, version: instance.pack.version },
      user: instance.config.user ?? null,
    },
    provider,
    counts: {
      sources: db.select().from(sources).all().length,
      pages: listWikiPages(instance).length,
      pendingProposals: db.select().from(proposals).all().filter((p) => p.status === 'pending')
        .length,
      jobsPending: allJobs.filter((j) => j.status === 'pending' || j.status === 'processing')
        .length,
      jobsFailed: allJobs.filter((j) => j.status === 'failed').length,
    },
    lint: { clean: findings.length === 0, findings, byRule },
    recentJobs: allJobs.slice(0, 25).map((job) => ({
      jobId: job.jobId,
      type: job.type,
      status: job.status,
      retryCount: job.retryCount,
      lastError: job.lastError,
      createdAt: job.createdAt,
      completedAt: job.completedAt,
    })),
  };
}
