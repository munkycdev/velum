/**
 * Shared fixtures for integration tests. The fixture pack is a small
 * work-instance-flavored pack exercising every manifest feature the engine
 * must honor (claim-bearing types, taxonomies, sensitivity placement).
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export const FIXTURE_PACK_YAML = `name: fixture-pack
version: 1.0.0
sensitivity:
  classes: [private, internal, publishable]
  default: internal
pageTypes:
  - id: problem
    directory: problems
    claimBearing: true
    frontmatter:
      - name: domain
        type: stable-id
        required: true
        taxonomy: domains
      - name: status
        type: enum
        values: [open, closed]
  - id: person
    directory: people
    allowedSensitivities: [private]
  - id: note
    directory: notes
  - id: index
    directory: meta
    orphanExempt: true
taxonomies:
  - id: domains
    ids: ["9.1", "9.2", "12.3"]
userAuthoredMarkers:
  start: "<!-- user-authored -->"
  end: "<!-- /user-authored -->"
`;

/** Write the fixture pack into a directory (creating it) and return its path. */
export function writeFixturePack(dir: string, yaml: string = FIXTURE_PACK_YAML): string {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'pack.yaml'), yaml, 'utf8');
  return dir;
}

export interface TempDir {
  path: string;
  cleanup(): void;
}

export function makeTempDir(prefix = 'velum-test-'): TempDir {
  const path = mkdtempSync(join(tmpdir(), prefix));
  return {
    path,
    cleanup: () => rmSync(path, { recursive: true, force: true }),
  };
}

/** Write a file, creating parent directories. */
export function writeFile(base: string, relative: string, content: string): string {
  const full = join(base, relative);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content, 'utf8');
  return full;
}
