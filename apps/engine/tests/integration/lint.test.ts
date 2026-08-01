/**
 * Exit-criterion suite: a hand-written wiki with hand-registered sources
 * passes/fails mechanical lint correctly — every rule has passing and
 * failing cases (TESTING.md calls these the most safety-critical tests in
 * the repo).
 */

import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { tasks } from '../../src/db/schema.js';
import { initInstance, type Instance } from '../../src/instance/instance.js';
import { lintInstance, formatFindings } from '../../src/lint/lint.js';
import type { LintFinding } from '../../src/lint/types.js';
import { registerSource } from '../../src/sources/registry.js';
import { newId, nowIso } from '../../src/util.js';
import { makeTempDir, writeFixturePack, writeFile, type TempDir } from '../helpers/fixtures.js';

const temps: TempDir[] = [];
const instances: Instance[] = [];

afterEach(() => {
  while (instances.length > 0) instances.pop()?.close();
  while (temps.length > 0) temps.pop()?.cleanup();
});

/** The clean hand-written wiki: one page per fixture page type, fully linked and cited. */
const CLEAN_PAGES: Record<string, string> = {
  'meta/home.md': `---
type: index
sensitivity: internal
---

- [[perf-drift]]
- [[jordan]]
- [[scratch]]
`,
  'problems/perf-drift.md': `---
type: problem
sensitivity: internal
domain: "9.1"
status: open
---

# Perf drift

Query latency doubled after the cache change [src: journal/2026-08-01].

- Rollback tested and confirmed effective [src: journal/2026-08-01].
`,
  'people/jordan.md': `---
type: person
sensitivity: private
---

Jordan leads the data platform team.
`,
  'notes/scratch.md': `---
type: note
sensitivity: internal
---

Loose thoughts; the note type is not claim-bearing.
`,
};

interface ScenarioOptions {
  pages?: Record<string, string>;
  /** Extra pages merged over the clean set. */
  extraPages?: Record<string, string>;
  skipDefaultSource?: boolean;
  tasks?: Array<{
    title: string;
    actionState: string;
    owner?: string;
    audience?: string;
    cadence?: string;
    nextActionAt?: string;
  }>;
}

async function scenario(options: ScenarioOptions = {}): Promise<LintFinding[]> {
  const temp = makeTempDir();
  temps.push(temp);
  const packDir = writeFixturePack(join(temp.path, 'pack'));
  const instance = await initInstance({ dir: join(temp.path, 'instance'), packDir });
  instances.push(instance);

  let sourceId: string | undefined;
  if (options.skipDefaultSource !== true) {
    const registered = await registerSource(instance, {
      kind: 'journal',
      sourceRef: 'journal/2026-08-01',
      content: '# Journal 2026-08-01\n\nCache change, latency, rollback.\n',
    });
    sourceId = registered.sourceId;
  }

  const pages = options.pages ?? { ...CLEAN_PAGES, ...options.extraPages };
  for (const [wikiRelative, content] of Object.entries(pages)) {
    writeFile(instance.wikiRoot, `wiki/${wikiRelative}`, content);
  }

  for (const task of options.tasks ?? []) {
    if (sourceId === undefined) throw new Error('tasks need the default source');
    instance.db.db
      .insert(tasks)
      .values({
        taskId: newId(),
        title: task.title,
        actionState: task.actionState,
        sourceId,
        owner: task.owner ?? null,
        audience: task.audience ?? null,
        cadence: task.cadence ?? null,
        nextActionAt: task.nextActionAt ?? null,
        createdAt: nowIso(),
      })
      .run();
  }

  return lintInstance(instance);
}

function ofRule(findings: LintFinding[], rule: string): LintFinding[] {
  return findings.filter((f) => f.rule === rule);
}

describe('mechanical lint — clean wiki', () => {
  it('passes a hand-written wiki with hand-registered sources', async () => {
    const findings = await scenario();
    expect(formatFindings(findings)).toBe('');
    expect(findings).toEqual([]);
  });

  it('passes an empty wiki', async () => {
    const findings = await scenario({ pages: {} });
    expect(findings).toEqual([]);
  });
});

describe('frontmatter-schema rule', () => {
  it('flags a page with no frontmatter type', async () => {
    const findings = await scenario({
      extraPages: { 'notes/untyped.md': 'no frontmatter at all\n' },
    });
    expect(ofRule(findings, 'frontmatter-schema')).toEqual([
      expect.objectContaining({
        path: 'wiki/notes/untyped.md',
        message: expect.stringContaining('missing the required "type"'),
      }),
    ]);
  });

  it('flags an unknown page type', async () => {
    const findings = await scenario({
      extraPages: {
        'notes/alien.md': '---\ntype: standup\nsensitivity: internal\n---\nx\n',
      },
    });
    expect(ofRule(findings, 'frontmatter-schema')[0]?.message).toContain(
      'unknown page type "standup"',
    );
  });

  it('flags a page outside its type directory', async () => {
    const findings = await scenario({
      extraPages: {
        'notes/misplaced.md': `---
type: problem
sensitivity: internal
domain: "9.1"
---

Claim [src: journal/2026-08-01].
`,
      },
    });
    expect(ofRule(findings, 'frontmatter-schema')[0]?.message).toContain(
      'belong under wiki/problems/',
    );
  });

  it('flags missing sensitivity, bad enum values, and unknown keys', async () => {
    const findings = await scenario({
      extraPages: {
        'notes/bad-fields.md': `---
type: note
made_up: 1
---
x
`,
      },
    });
    const messages = ofRule(findings, 'frontmatter-schema').map((f) => f.message);
    expect(messages.some((m) => m.includes('"sensitivity"'))).toBe(true);
    expect(messages.some((m) => m.includes('made_up'))).toBe(true);
  });

  it('flags unparseable YAML frontmatter', async () => {
    const findings = await scenario({
      extraPages: { 'notes/broken.md': '---\ntype: [unclosed\n---\nx\n' },
    });
    expect(ofRule(findings, 'frontmatter-schema')[0]?.message).toContain('YAML');
  });
});

describe('wiki-link rule', () => {
  it('flags unresolved wiki links with their line', async () => {
    const findings = await scenario({
      extraPages: {
        'notes/scratch.md': `---
type: note
sensitivity: internal
---

See [[Nowhere Page]].
`,
      },
    });
    expect(ofRule(findings, 'wiki-link')).toEqual([
      expect.objectContaining({
        path: 'wiki/notes/scratch.md',
        line: 6,
        message: 'wiki link does not resolve: [[Nowhere Page]]',
      }),
    ]);
  });

  it('resolves links by basename, by path, with alias and anchor', async () => {
    const findings = await scenario({
      extraPages: {
        'notes/scratch.md': `---
type: note
sensitivity: internal
---

[[perf-drift]] and [[problems/perf-drift]] and [[jordan|Jordan]] and [[perf-drift#Perf drift]].
`,
      },
    });
    expect(ofRule(findings, 'wiki-link')).toEqual([]);
  });
});

describe('citation rule', () => {
  it('flags citations that do not resolve in the registry', async () => {
    const findings = await scenario({
      extraPages: {
        'notes/scratch.md': `---
type: note
sensitivity: internal
---

An orphaned reference [src: journal/2099-01-01].
`,
      },
    });
    expect(ofRule(findings, 'citation')).toEqual([
      expect.objectContaining({
        line: 6,
        message: expect.stringContaining('journal/2099-01-01'),
      }),
    ]);
  });

  it('flags malformed citations', async () => {
    const findings = await scenario({
      extraPages: {
        'notes/scratch.md': `---
type: note
sensitivity: internal
---

Bad [src: nope] reference.
`,
      },
    });
    expect(ofRule(findings, 'citation')[0]?.message).toContain('malformed citation');
  });

  it('ignores citations inside code blocks and inline code', async () => {
    const findings = await scenario({
      extraPages: {
        'notes/scratch.md': `---
type: note
sensitivity: internal
---

Docs about the syntax use \`[src: fake/ref]\` inline.

\`\`\`
[src: journal/2099-01-01]
\`\`\`
`,
      },
    });
    expect(ofRule(findings, 'citation')).toEqual([]);
  });
});

describe('stable-id rule', () => {
  it('flags IDs missing from the taxonomy', async () => {
    const findings = await scenario({
      extraPages: {
        'problems/off-map.md': `---
type: problem
sensitivity: internal
domain: "7.7"
---

Claim [src: journal/2026-08-01].
`,
      },
    });
    expect(ofRule(findings, 'stable-id')).toEqual([
      expect.objectContaining({
        path: 'wiki/problems/off-map.md',
        message: expect.stringContaining('"7.7"'),
      }),
    ]);
  });

  it('accepts declared IDs (the clean wiki uses 9.1)', async () => {
    expect(ofRule(await scenario(), 'stable-id')).toEqual([]);
  });
});

describe('orphan rule', () => {
  it('flags pages no other page links to', async () => {
    const findings = await scenario({
      extraPages: {
        'notes/lonely.md': '---\ntype: note\nsensitivity: internal\n---\nx\n',
      },
    });
    expect(ofRule(findings, 'orphan')).toEqual([
      expect.objectContaining({ path: 'wiki/notes/lonely.md' }),
    ]);
  });

  it('exempts orphan-exempt page types (the index has no inbound links)', async () => {
    const findings = await scenario();
    expect(ofRule(findings, 'orphan')).toEqual([]);
  });

  it('does not count self-links', async () => {
    const findings = await scenario({
      extraPages: {
        'notes/selfie.md': `---
type: note
sensitivity: internal
---

I link to [[selfie]].
`,
      },
    });
    expect(ofRule(findings, 'orphan')).toEqual([
      expect.objectContaining({ path: 'wiki/notes/selfie.md' }),
    ]);
  });
});

describe('unsourced-claim rule', () => {
  it('flags uncited paragraphs and list items on claim-bearing pages', async () => {
    const findings = await scenario({
      extraPages: {
        'problems/perf-drift.md': `---
type: problem
sensitivity: internal
domain: "9.1"
---

# Perf drift

This paragraph asserts something with no receipt.

- This list item does too.
- This one is fine [src: journal/2026-08-01].
`,
      },
    });
    const found = ofRule(findings, 'unsourced-claim');
    expect(found).toHaveLength(2);
    expect(found[0]?.message).toContain('paragraph');
    expect(found[1]?.message).toContain('list item');
  });

  it('does not flag non-claim-bearing pages', async () => {
    // The clean wiki's person and note pages have uncited paragraphs.
    expect(ofRule(await scenario(), 'unsourced-claim')).toEqual([]);
  });
});

describe('sensitivity-placement rule', () => {
  it('flags a person page outside the private class', async () => {
    const findings = await scenario({
      extraPages: {
        'people/jordan.md': `---
type: person
sensitivity: internal
---

Jordan leads the data platform team.
`,
      },
    });
    expect(ofRule(findings, 'sensitivity-placement')).toEqual([
      expect.objectContaining({
        path: 'wiki/people/jordan.md',
        message: expect.stringContaining('must be classed private'),
      }),
    ]);
  });

  it('accepts allowed classes (the clean person page is private)', async () => {
    expect(ofRule(await scenario(), 'sensitivity-placement')).toEqual([]);
  });
});

describe('task-next-action rule', () => {
  it('flags actionable tasks without next-action dates', async () => {
    const findings = await scenario({
      tasks: [
        { title: 'ship it', actionState: 'active' },
        { title: 'watching brief', actionState: 'watch' },
        { title: 'parked deliberately', actionState: 'intent' },
      ],
    });
    const found = ofRule(findings, 'task-next-action');
    expect(found).toHaveLength(1);
    expect(found[0]?.message).toContain('"ship it"');
    expect(found[0]?.message).toContain('next-action date');
  });

  it('flags delegations without owners, expectations without audiences, recurring without cadence', async () => {
    const findings = await scenario({
      tasks: [
        { title: 'handed off', actionState: 'delegated', nextActionAt: '2026-08-08' },
        { title: 'the bar', actionState: 'expectation', nextActionAt: '2026-08-08' },
        { title: 'weekly sync', actionState: 'recurring', nextActionAt: '2026-08-08' },
        { title: 'unknown state', actionState: 'someday' },
      ],
    });
    const messages = ofRule(findings, 'task-next-action').map((f) => f.message);
    expect(messages.some((m) => m.includes('owner'))).toBe(true);
    expect(messages.some((m) => m.includes('audience'))).toBe(true);
    expect(messages.some((m) => m.includes('cadence'))).toBe(true);
    expect(messages.some((m) => m.includes('unknown action state'))).toBe(true);
  });

  it('passes fully-specified tasks', async () => {
    const findings = await scenario({
      tasks: [
        { title: 'ok active', actionState: 'active', nextActionAt: '2026-08-08' },
        {
          title: 'ok delegated',
          actionState: 'delegated',
          owner: 'jordan',
          nextActionAt: '2026-08-08',
        },
      ],
    });
    expect(ofRule(findings, 'task-next-action')).toEqual([]);
  });
});
