/**
 * Schema pack loader. The pack lives in the wiki root's schema/ directory as
 * data; the machine-readable manifest is schema/pack.yaml. Other documents in
 * schema/ (steering prose, CHANGELOG.md) are read by agents, not by code.
 *
 * Fails loudly: a missing or invalid pack is a configuration error, and
 * nothing downstream (init, lint, ingest) can run without one.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { parsePackManifest, type PackManifest } from '@velum/core';
import { parse as parseYaml } from 'yaml';

export const PACK_MANIFEST_FILENAME = 'pack.yaml';

export class SchemaPackLoadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SchemaPackLoadError';
  }
}

/** Load and validate the manifest from a schema-pack directory. */
export function loadPackFromDir(packDir: string): PackManifest {
  if (!existsSync(packDir)) {
    throw new SchemaPackLoadError(`schema pack directory not found: ${packDir}`);
  }
  const manifestPath = join(packDir, PACK_MANIFEST_FILENAME);
  if (!existsSync(manifestPath)) {
    throw new SchemaPackLoadError(
      `schema pack manifest not found: ${manifestPath} (a pack must contain ${PACK_MANIFEST_FILENAME})`,
    );
  }
  let data: unknown;
  try {
    data = parseYaml(readFileSync(manifestPath, 'utf8'));
  } catch (error) {
    throw new SchemaPackLoadError(
      `schema pack manifest is not valid YAML (${manifestPath}): ${(error as Error).message}`,
    );
  }
  // PackValidationError from core carries the full issue list; let it surface.
  return parsePackManifest(data);
}

/** Load the schema pack of an initialized wiki root. */
export function loadSchemaPack(wikiRoot: string): PackManifest {
  return loadPackFromDir(join(wikiRoot, 'schema'));
}
