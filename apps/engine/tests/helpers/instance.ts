/** Stage-2 test helper: a ready instance with one registered journal source. */

import { join } from 'node:path';

import { initInstance, type Instance } from '../../src/instance/instance.js';
import { registerSource } from '../../src/sources/registry.js';
import { makeTempDir, writeFixturePack, type TempDir } from './fixtures.js';

export interface FixtureInstance {
  instance: Instance;
  /** The default registered source: journal/2026-08-01. */
  sourceId: string;
  cleanup(): void;
}

export async function createFixtureInstance(): Promise<FixtureInstance> {
  const temp: TempDir = makeTempDir();
  const packDir = writeFixturePack(join(temp.path, 'pack'));
  const instance = await initInstance({ dir: join(temp.path, 'instance'), packDir });
  const registered = await registerSource(instance, {
    kind: 'journal',
    sourceRef: 'journal/2026-08-01',
    content: '# Journal 2026-08-01\n\nCache change, latency doubled, rollback tested.\n',
  });
  return {
    instance,
    sourceId: registered.sourceId,
    cleanup: () => {
      instance.close();
      temp.cleanup();
    },
  };
}

/** A minimal valid note page citing the default source. */
export function notePage(text = 'A cited line'): string {
  return `---
type: note
sensitivity: internal
---

${text} [src: journal/2026-08-01].
`;
}

/** The orphan-exempt index page linking the given note basenames. */
export function homePage(...links: string[]): string {
  return `---
type: index
sensitivity: internal
---

${links.map((l) => `- [[${l}]]`).join('\n')}
`;
}

/** Edits for a note plus the index page that links it (keeps lint orphan-clean). */
export function linkedNoteEdits(
  name: string,
  content: string,
  allLinks: string[] = [name],
): Array<{ pagePath: string; content: string }> {
  return [
    { pagePath: 'wiki/meta/home.md', content: homePage(...allLinks) },
    { pagePath: `wiki/notes/${name}.md`, content },
  ];
}
