/**
 * `velum import <dir>` — adopt an existing note/document tree as history.
 *
 * Every file registers as an immutable imported source; a sensitivity class
 * is assigned by path mapping (the classes are pack vocabulary, supplied by
 * the caller, never known to the engine); each registration enqueues its
 * bootstrap ingest. Task extraction over imported trackers arrives at Stage 8.
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';

import { appendEvent } from '../db/events.js';
import { enqueueIngest } from '../ingest/ingest.js';
import type { Instance } from '../instance/instance.js';
import { registerSource, getSourceByRef } from './registry.js';

/** Text-ish files an agent can read. Binary assets are skipped, not registered. */
const DEFAULT_EXTENSIONS = ['.md', '.markdown', '.txt', '.org', '.rst'];

/** Directories never worth importing. */
const DEFAULT_EXCLUDES = ['.git', 'node_modules', '.obsidian', '.vscode', '.idea'];

export interface SensitivityRule {
  /** Path prefix, relative to the import root and forward-slashed. */
  pathPrefix: string;
  /** A class declared by the schema pack. */
  sensitivity: string;
}

export interface ImportOptions {
  /** Namespace for the generated source refs. Default: "imported". */
  namespace?: string;
  extensions?: string[];
  excludeDirs?: string[];
  /** First matching rule wins; longest prefix is tried first. */
  sensitivityRules?: SensitivityRule[];
}

export interface ImportedFile {
  relativePath: string;
  sourceRef: string;
  sourceId: string;
  sensitivity: string | undefined;
  jobId: string;
}

export interface ImportResult {
  imported: ImportedFile[];
  /** Paths skipped because an equal source ref was already registered. */
  skipped: string[];
}

export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportError';
  }
}

function walk(root: string, dir: string, options: Required<Pick<ImportOptions, 'extensions' | 'excludeDirs'>>): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  )) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (options.excludeDirs.includes(entry.name)) continue;
      found.push(...walk(root, full, options));
    } else if (entry.isFile() && options.extensions.includes(extname(entry.name).toLowerCase())) {
      found.push(relative(root, full).replaceAll('\\', '/'));
    }
  }
  return found;
}

/** Source ref id: the relative path minus its extension, path-safe. */
function refIdFor(relativePath: string): string {
  const withoutExt = relativePath.replace(/\.[^./]+$/, '');
  return withoutExt
    .split('/')
    .map((segment) => segment.replace(/[<>:"|?*\\\s]+/g, '-'))
    .join('/');
}

function sensitivityFor(
  relativePath: string,
  rules: SensitivityRule[],
): string | undefined {
  const ordered = [...rules].sort((a, b) => b.pathPrefix.length - a.pathPrefix.length);
  for (const rule of ordered) {
    const prefix = rule.pathPrefix.replace(/\/$/, '');
    if (relativePath === prefix || relativePath.startsWith(`${prefix}/`)) {
      return rule.sensitivity;
    }
  }
  return undefined;
}

export async function importDirectory(
  instance: Instance,
  dir: string,
  options: ImportOptions = {},
): Promise<ImportResult> {
  const root = resolve(dir);
  let stats;
  try {
    stats = statSync(root);
  } catch {
    throw new ImportError(`import directory not found: ${root}`);
  }
  if (!stats.isDirectory()) {
    throw new ImportError(`not a directory: ${root}`);
  }

  const namespace = options.namespace ?? 'imported';
  const rules = options.sensitivityRules ?? [];
  for (const rule of rules) {
    if (!instance.pack.sensitivity.classes.includes(rule.sensitivity)) {
      throw new ImportError(
        `sensitivity ${JSON.stringify(rule.sensitivity)} is not declared by schema pack "${instance.pack.name}"`,
      );
    }
  }

  const files = walk(root, root, {
    extensions: options.extensions ?? DEFAULT_EXTENSIONS,
    excludeDirs: options.excludeDirs ?? DEFAULT_EXCLUDES,
  });

  const imported: ImportedFile[] = [];
  const skipped: string[] = [];
  for (const relativePath of files) {
    const sourceRef = `${namespace}/${refIdFor(relativePath)}`;
    if (getSourceByRef(instance, sourceRef) !== undefined) {
      // Sources are immutable: a re-run adopts only what is new.
      skipped.push(relativePath);
      continue;
    }
    const sensitivity = sensitivityFor(relativePath, rules);
    const registered = await registerSource(instance, {
      kind: 'imported',
      sourceRef,
      content: readFileSync(join(root, relativePath), 'utf8'),
      externalReference: relativePath,
      ...(sensitivity !== undefined ? { sensitivity } : {}),
    });
    const job = enqueueIngest(instance.db.db, registered.sourceId);
    imported.push({
      relativePath,
      sourceRef,
      sourceId: registered.sourceId,
      sensitivity,
      jobId: job.jobId,
    });
  }

  appendEvent(instance.db.db, {
    kind: 'import_completed',
    payload: { root, imported: imported.length, skipped: skipped.length },
  });
  return { imported, skipped };
}
