import { describe, expect, it } from 'vitest';

import {
  PackValidationError,
  compileFrontmatterSchema,
  getPageType,
  getTaxonomy,
  parsePackManifest,
  stableIdFields,
} from './schema-pack.js';

/** A small but complete manifest exercising every field type. */
function validManifest(): unknown {
  return {
    name: 'test-pack',
    version: '1.0.0',
    sensitivity: {
      classes: ['private', 'internal', 'publishable'],
      default: 'internal',
    },
    pageTypes: [
      {
        id: 'problem',
        directory: 'problems',
        claimBearing: true,
        frontmatter: [
          { name: 'domain', type: 'stable-id', required: true, taxonomy: 'domains' },
          { name: 'status', type: 'enum', values: ['open', 'closed'] },
          { name: 'reviewed', type: 'date' },
          { name: 'tags', type: 'string-list' },
          { name: 'weight', type: 'number' },
          { name: 'archived', type: 'boolean' },
          { name: 'related', type: 'stable-id-list', taxonomy: 'domains' },
        ],
      },
      {
        id: 'index',
        directory: 'meta',
        orphanExempt: true,
      },
    ],
    taxonomies: [{ id: 'domains', name: 'Domain taxonomy', ids: ['9.1', '9.2'] }],
  };
}

describe('parsePackManifest', () => {
  it('accepts a valid manifest and applies defaults', () => {
    const pack = parsePackManifest(validManifest());
    expect(pack.name).toBe('test-pack');
    const problem = getPageType(pack, 'problem');
    expect(problem?.claimBearing).toBe(true);
    expect(problem?.orphanExempt).toBe(false);
    const index = getPageType(pack, 'index');
    expect(index?.claimBearing).toBe(false);
    expect(index?.frontmatter).toEqual([]);
    expect(getTaxonomy(pack, 'domains')?.ids).toContain('9.1');
  });

  it('rejects non-objects', () => {
    expect(() => parsePackManifest('nope')).toThrow(PackValidationError);
    expect(() => parsePackManifest(null)).toThrow(PackValidationError);
  });

  function mutate(fn: (m: any) => void): unknown {
    const manifest = validManifest() as any;
    fn(manifest);
    return manifest;
  }

  it('rejects duplicate page type ids', () => {
    const bad = mutate((m) => m.pageTypes.push({ ...m.pageTypes[0] }));
    expect(() => parsePackManifest(bad)).toThrow(/duplicate page type id/);
  });

  it('rejects duplicate directories', () => {
    const bad = mutate((m) => (m.pageTypes[1].directory = 'problems'));
    expect(() => parsePackManifest(bad)).toThrow(/duplicate page type directory/);
  });

  it('rejects an unknown taxonomy reference', () => {
    const bad = mutate((m) => (m.pageTypes[0].frontmatter[0].taxonomy = 'missing'));
    expect(() => parsePackManifest(bad)).toThrow(/unknown taxonomy "missing"/);
  });

  it('rejects enum fields without values', () => {
    const bad = mutate((m) => delete m.pageTypes[0].frontmatter[1].values);
    expect(() => parsePackManifest(bad)).toThrow(/requires "values"/);
  });

  it('rejects stable-id fields without a taxonomy', () => {
    const bad = mutate((m) => delete m.pageTypes[0].frontmatter[0].taxonomy);
    expect(() => parsePackManifest(bad)).toThrow(/requires "taxonomy"/);
  });

  it('rejects reserved frontmatter names', () => {
    const bad = mutate((m) =>
      m.pageTypes[0].frontmatter.push({ name: 'sensitivity', type: 'string' }),
    );
    expect(() => parsePackManifest(bad)).toThrow(/reserved by the engine/);
  });

  it('rejects a default sensitivity outside the declared classes', () => {
    const bad = mutate((m) => (m.sensitivity.default = 'secret'));
    expect(() => parsePackManifest(bad)).toThrow(/not a declared class/);
  });

  it('rejects allowedSensitivities outside the declared classes', () => {
    const bad = mutate((m) => (m.pageTypes[0].allowedSensitivities = ['secret']));
    expect(() => parsePackManifest(bad)).toThrow(/unknown sensitivity "secret"/);
  });

  it('rejects duplicate field names within a page type', () => {
    const bad = mutate((m) =>
      m.pageTypes[0].frontmatter.push({ name: 'tags', type: 'string' }),
    );
    expect(() => parsePackManifest(bad)).toThrow(/declares field "tags" twice/);
  });

  it('rejects escaping directories', () => {
    const bad = mutate((m) => (m.pageTypes[0].directory = '../outside'));
    expect(() => parsePackManifest(bad)).toThrow(PackValidationError);
  });

  it('rejects unknown manifest keys', () => {
    const bad = mutate((m) => (m.surprise = true));
    expect(() => parsePackManifest(bad)).toThrow(PackValidationError);
  });

  it('accepts optional user-authored markers', () => {
    const withMarkers = mutate(
      (m) => (m.userAuthoredMarkers = { start: '<!-- ua -->', end: '<!-- /ua -->' }),
    );
    expect(parsePackManifest(withMarkers).userAuthoredMarkers?.start).toBe('<!-- ua -->');
    const bad = mutate((m) => (m.userAuthoredMarkers = { start: '' }));
    expect(() => parsePackManifest(bad)).toThrow(PackValidationError);
  });
});

describe('compileFrontmatterSchema', () => {
  const pack = parsePackManifest(validManifest());
  const problem = getPageType(pack, 'problem')!;
  const schema = compileFrontmatterSchema(problem, pack);

  const base = {
    type: 'problem',
    sensitivity: 'internal',
    domain: '9.1',
  };

  it('accepts minimal valid frontmatter', () => {
    expect(schema.safeParse(base).success).toBe(true);
  });

  it('accepts every declared field', () => {
    const full = {
      ...base,
      title: 'A problem',
      status: 'open',
      reviewed: '2026-08-01',
      tags: ['a', 'b'],
      weight: 3,
      archived: false,
      related: ['9.2'],
    };
    expect(schema.safeParse(full).success).toBe(true);
  });

  it('accepts Date instances for date fields (YAML parses bare dates)', () => {
    expect(schema.safeParse({ ...base, reviewed: new Date('2026-08-01') }).success).toBe(
      true,
    );
  });

  it('rejects a wrong page type value', () => {
    expect(schema.safeParse({ ...base, type: 'index' }).success).toBe(false);
  });

  it('rejects an undeclared sensitivity class', () => {
    expect(schema.safeParse({ ...base, sensitivity: 'secret' }).success).toBe(false);
  });

  it('rejects missing required fields', () => {
    const { domain: _domain, ...missing } = base;
    expect(schema.safeParse(missing).success).toBe(false);
  });

  it('rejects unknown keys', () => {
    expect(schema.safeParse({ ...base, extra: 1 }).success).toBe(false);
  });

  it('rejects bad enum values and malformed dates', () => {
    expect(schema.safeParse({ ...base, status: 'paused' }).success).toBe(false);
    expect(schema.safeParse({ ...base, reviewed: 'yesterday' }).success).toBe(false);
  });

  it('exposes stable-id fields for the lint rule', () => {
    expect(stableIdFields(problem).map((f) => f.name)).toEqual(['domain', 'related']);
  });
});
