/**
 * Task follow-up integrity (TechnicalDesign.md action-state table): every
 * unresolved task in an actionable state carries a next-action date, so "due
 * today" is always a well-defined query. Delegations carry owners,
 * expectations carry audiences, recurring tasks carry cadences.
 */

import { isNull } from 'drizzle-orm';

import { tasks } from '../../db/schema.js';
import type { LintContext, LintFinding } from '../types.js';

export const RULE_TASK_DATES = 'task-next-action';

export const ACTION_STATES = [
  'active',
  'delegated',
  'expectation',
  'watch',
  'intent',
  'recurring',
] as const;

/** States that require a next-action date. */
export const ACTIONABLE_STATES = ['active', 'delegated', 'expectation', 'recurring'] as const;

export function taskDatesRule(ctx: LintContext): LintFinding[] {
  const findings: LintFinding[] = [];
  const open = ctx.db.select().from(tasks).where(isNull(tasks.resolvedAt)).all();
  for (const task of open) {
    const label = `task "${task.title}" (${task.taskId})`;
    if (!(ACTION_STATES as readonly string[]).includes(task.actionState)) {
      findings.push({
        rule: RULE_TASK_DATES,
        message: `${label}: unknown action state "${task.actionState}"`,
      });
      continue;
    }
    if (
      (ACTIONABLE_STATES as readonly string[]).includes(task.actionState) &&
      (task.nextActionAt === null || task.nextActionAt === '')
    ) {
      findings.push({
        rule: RULE_TASK_DATES,
        message: `${label}: ${task.actionState} tasks must carry a next-action date`,
      });
    }
    if (task.actionState === 'delegated' && (task.owner === null || task.owner === '')) {
      findings.push({ rule: RULE_TASK_DATES, message: `${label}: delegated tasks must carry an owner` });
    }
    if (task.actionState === 'expectation' && (task.audience === null || task.audience === '')) {
      findings.push({ rule: RULE_TASK_DATES, message: `${label}: expectations must carry an audience` });
    }
    if (task.actionState === 'recurring' && (task.cadence === null || task.cadence === '')) {
      findings.push({ rule: RULE_TASK_DATES, message: `${label}: recurring tasks must carry a cadence` });
    }
  }
  return findings;
}
