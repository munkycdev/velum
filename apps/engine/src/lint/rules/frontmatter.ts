/**
 * Frontmatter validation: parseable YAML mapping, a known page type, the page
 * living in its type's declared directory, and the fields validating against
 * the pack's compiled schema (which covers presence and validity of the
 * engine-reserved `sensitivity` key).
 */

import { compileFrontmatterSchema, getPageType } from '@velum/core';
import type { z } from 'zod';

import type { LintContext, LintFinding } from '../types.js';

export const RULE_FRONTMATTER = 'frontmatter-schema';

export function frontmatterRule(ctx: LintContext): LintFinding[] {
  const findings: LintFinding[] = [];
  const compiled = new Map<string, z.ZodType>();

  for (const page of ctx.pages) {
    if (page.frontmatterError !== null) {
      findings.push({
        rule: RULE_FRONTMATTER,
        path: page.path,
        line: 1,
        message: page.frontmatterError,
      });
      continue;
    }
    const frontmatter = page.frontmatter ?? {};
    const type = frontmatter['type'];
    if (typeof type !== 'string' || type.length === 0) {
      findings.push({
        rule: RULE_FRONTMATTER,
        path: page.path,
        line: 1,
        message: 'page is missing the required "type" frontmatter key',
      });
      continue;
    }
    const pageType = getPageType(ctx.pack, type);
    if (pageType === undefined) {
      findings.push({
        rule: RULE_FRONTMATTER,
        path: page.path,
        line: 1,
        message: `unknown page type "${type}" (not declared by schema pack "${ctx.pack.name}")`,
      });
      continue;
    }

    const expectedPrefix = pageType.directory === '.' ? '' : `${pageType.directory}/`;
    if (!page.wikiRelative.startsWith(expectedPrefix)) {
      findings.push({
        rule: RULE_FRONTMATTER,
        path: page.path,
        line: 1,
        message: `pages of type "${type}" belong under wiki/${pageType.directory}/`,
      });
    }

    let schema = compiled.get(type);
    if (schema === undefined) {
      schema = compileFrontmatterSchema(pageType, ctx.pack);
      compiled.set(type, schema);
    }
    const result = schema.safeParse(frontmatter);
    if (!result.success) {
      for (const issue of result.error.issues) {
        const at = issue.path.length > 0 ? `"${issue.path.join('.')}"` : 'frontmatter';
        findings.push({
          rule: RULE_FRONTMATTER,
          path: page.path,
          line: 1,
          message: `${at}: ${issue.message}`,
        });
      }
    }
  }
  return findings;
}
