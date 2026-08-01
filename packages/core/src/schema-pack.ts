/**
 * Schema-pack manifest types and validation.
 *
 * The schema pack is per-instance configuration (data, not code): page types,
 * frontmatter schemas, sensitivity classes, stable-ID taxonomies. The engine
 * validates the manifest with this meta-schema and never hard-codes any of the
 * vocabulary it declares (the prime directive, AGENTS.md rule 1).
 */

import { z } from 'zod';

/**
 * Frontmatter keys owned by the engine on every wiki page. Packs declare
 * additional fields but may not redefine these.
 */
export const RESERVED_FRONTMATTER_KEYS = ['type', 'sensitivity', 'title'] as const;

export const FRONTMATTER_FIELD_TYPES = [
  'string',
  'number',
  'boolean',
  'date',
  'enum',
  'string-list',
  'stable-id',
  'stable-id-list',
] as const;

export type FrontmatterFieldType = (typeof FRONTMATTER_FIELD_TYPES)[number];

const fieldSpecSchema = z
  .strictObject({
    name: z.string().min(1),
    type: z.enum(FRONTMATTER_FIELD_TYPES),
    required: z.boolean().default(false),
    /** Allowed values; only for type "enum". */
    values: z.array(z.string().min(1)).min(1).optional(),
    /** Taxonomy id; only for the stable-id types. */
    taxonomy: z.string().min(1).optional(),
  })
  .superRefine((field, ctx) => {
    if (field.type === 'enum' && field.values === undefined) {
      ctx.addIssue({ code: 'custom', message: `enum field "${field.name}" requires "values"` });
    }
    if (field.type !== 'enum' && field.values !== undefined) {
      ctx.addIssue({ code: 'custom', message: `field "${field.name}" only takes "values" when type is "enum"` });
    }
    const isStableId = field.type === 'stable-id' || field.type === 'stable-id-list';
    if (isStableId && field.taxonomy === undefined) {
      ctx.addIssue({ code: 'custom', message: `stable-id field "${field.name}" requires "taxonomy"` });
    }
    if (!isStableId && field.taxonomy !== undefined) {
      ctx.addIssue({ code: 'custom', message: `field "${field.name}" only takes "taxonomy" when type is stable-id`});
    }
    if ((RESERVED_FRONTMATTER_KEYS as readonly string[]).includes(field.name)) {
      ctx.addIssue({ code: 'custom', message: `field name "${field.name}" is reserved by the engine` });
    }
  });

export type FieldSpec = z.output<typeof fieldSpecSchema>;

const pageTypeSchema = z.strictObject({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]*$/, 'page type ids are lower-case kebab'),
  /** Directory under wiki/ where pages of this type live. */
  directory: z
    .string()
    .min(1)
    .refine((d) => !d.startsWith('/') && !d.includes('\\') && !d.includes('..'), {
      message: 'directory must be a forward-slash relative path without ".."',
    }),
  /** Claim-bearing pages require a citation on every paragraph and list item. */
  claimBearing: z.boolean().default(false),
  /** Exempt from orphan detection (index/root pages). */
  orphanExempt: z.boolean().default(false),
  /** Subset of the pack's sensitivity classes allowed here; omitted = all. */
  allowedSensitivities: z.array(z.string().min(1)).min(1).optional(),
  frontmatter: z.array(fieldSpecSchema).default([]),
});

export type PageType = z.output<typeof pageTypeSchema>;

const taxonomySchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().optional(),
  /** The stable IDs themselves, e.g. a domain numbering like "9.1". */
  ids: z.array(z.string().min(1)).min(1),
});

export type Taxonomy = z.output<typeof taxonomySchema>;

export const packManifestSchema = z
  .strictObject({
    name: z.string().min(1),
    version: z.string().min(1),
    sensitivity: z.strictObject({
      classes: z.array(z.string().min(1)).min(1),
      /** Used when creating pages, not during validation — pages must state a class. */
      default: z.string().optional(),
    }),
    pageTypes: z.array(pageTypeSchema).min(1),
    taxonomies: z.array(taxonomySchema).default([]),
    /**
     * Marker pair wrapping user-authored passages on wiki pages. When
     * declared, automated jobs must preserve marked passages verbatim
     * (enforced mechanically by the write gate).
     */
    userAuthoredMarkers: z
      .strictObject({
        start: z.string().min(1),
        end: z.string().min(1),
      })
      .optional(),
  })
  .superRefine((pack, ctx) => {
    const duplicates = (values: string[]): string[] =>
      values.filter((v, i) => values.indexOf(v) !== i);

    for (const dup of duplicates(pack.pageTypes.map((p) => p.id))) {
      ctx.addIssue({ code: 'custom', message: `duplicate page type id "${dup}"` });
    }
    for (const dup of duplicates(pack.pageTypes.map((p) => p.directory))) {
      ctx.addIssue({ code: 'custom', message: `duplicate page type directory "${dup}"` });
    }
    for (const dup of duplicates(pack.taxonomies.map((t) => t.id))) {
      ctx.addIssue({ code: 'custom', message: `duplicate taxonomy id "${dup}"` });
    }

    const classes = new Set(pack.sensitivity.classes);
    if (pack.sensitivity.default !== undefined && !classes.has(pack.sensitivity.default)) {
      ctx.addIssue({
        code: 'custom',
        message: `default sensitivity "${pack.sensitivity.default}" is not a declared class`,
      });
    }

    const taxonomyIds = new Set(pack.taxonomies.map((t) => t.id));
    for (const pageType of pack.pageTypes) {
      for (const dup of duplicates(pageType.frontmatter.map((f) => f.name))) {
        ctx.addIssue({
          code: 'custom',
          message: `page type "${pageType.id}" declares field "${dup}" twice`,
        });
      }
      for (const cls of pageType.allowedSensitivities ?? []) {
        if (!classes.has(cls)) {
          ctx.addIssue({
            code: 'custom',
            message: `page type "${pageType.id}" allows unknown sensitivity "${cls}"`,
          });
        }
      }
      for (const field of pageType.frontmatter) {
        if (field.taxonomy !== undefined && !taxonomyIds.has(field.taxonomy)) {
          ctx.addIssue({
            code: 'custom',
            message: `page type "${pageType.id}" field "${field.name}" references unknown taxonomy "${field.taxonomy}"`,
          });
        }
      }
    }
  });

export type PackManifest = z.output<typeof packManifestSchema>;

export class PackValidationError extends Error {
  constructor(public readonly issues: string[]) {
    super(`invalid schema pack:\n${issues.map((i) => `  - ${i}`).join('\n')}`);
    this.name = 'PackValidationError';
  }
}

/** Validate an untrusted manifest object. Throws PackValidationError with every issue. */
export function parsePackManifest(data: unknown): PackManifest {
  const result = packManifestSchema.safeParse(data);
  if (!result.success) {
    throw new PackValidationError(
      result.error.issues.map((issue) =>
        issue.path.length > 0 ? `${issue.path.join('.')}: ${issue.message}` : issue.message,
      ),
    );
  }
  return result.data;
}

export function getPageType(pack: PackManifest, id: string): PageType | undefined {
  return pack.pageTypes.find((p) => p.id === id);
}

export function getTaxonomy(pack: PackManifest, id: string): Taxonomy | undefined {
  return pack.taxonomies.find((t) => t.id === id);
}

/** Fields whose values must resolve against a stable-ID taxonomy. */
export function stableIdFields(pageType: PageType): FieldSpec[] {
  return pageType.frontmatter.filter(
    (f) => f.type === 'stable-id' || f.type === 'stable-id-list',
  );
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** YAML parsers may surface dates as Date objects or as ISO strings; accept both. */
const dateValue = z.union([
  z.date(),
  z.string().regex(ISO_DATE, 'expected an ISO date (YYYY-MM-DD)'),
]);

function fieldValueSchema(field: FieldSpec): z.ZodType {
  switch (field.type) {
    case 'string':
      return z.string();
    case 'number':
      return z.number();
    case 'boolean':
      return z.boolean();
    case 'date':
      return dateValue;
    case 'enum':
      // superRefine guarantees values is present for enum fields
      return z.enum(field.values as [string, ...string[]]);
    case 'string-list':
      return z.array(z.string());
    // Stable-id values are strings here; taxonomy resolution is a separate
    // lint rule so unresolved IDs report under their own rule name.
    case 'stable-id':
      return z.string();
    case 'stable-id-list':
      return z.array(z.string());
  }
}

/**
 * Compile a page type's frontmatter spec into a zod schema for lint.
 * Strict: unknown keys are defects. Engine-reserved keys are always present.
 */
export function compileFrontmatterSchema(
  pageType: PageType,
  pack: PackManifest,
): z.ZodType {
  const shape: Record<string, z.ZodType> = {
    type: z.literal(pageType.id),
    sensitivity: z.enum(pack.sensitivity.classes as [string, ...string[]]),
    title: z.string().min(1).optional(),
  };
  for (const field of pageType.frontmatter) {
    const value = fieldValueSchema(field);
    shape[field.name] = field.required ? value : value.optional();
  }
  return z.strictObject(shape);
}
