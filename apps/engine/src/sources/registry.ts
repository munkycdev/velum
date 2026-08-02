/**
 * The Source Registry. Sources are captured once and never modified
 * (AGENTS.md rule 3): registration writes the content file into the wiki
 * root's sources/ tree, commits it, and inserts the registry row. There is no
 * update or delete path, and the database triggers reject one being added.
 */

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import {
  formatSourceRef,
  isAcquisitionKind,
  isSourceKind,
  parseSourceRef,
  type AcquisitionKind,
  type SourceKind,
} from '@velum/core';
import { eq } from 'drizzle-orm';

import { appendEvent } from '../db/events.js';
import { sources } from '../db/schema.js';
import { withEngineWrite, type Instance } from '../instance/instance.js';
import { newId, nowIso } from '../util.js';

export class SourceRegistrationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SourceRegistrationError';
  }
}

export interface RegisterSourceInput {
  kind: SourceKind;
  /** Citation-facing ref, e.g. "journal/2026-08-01". Namespace is instance data. */
  sourceRef: string;
  /** Markdown content, written to sources/<namespace>/<id>.md. */
  content: string;
  acquisitionKind?: AcquisitionKind;
  connectorId?: string;
  windowStart?: string;
  windowEnd?: string;
  externalReference?: string;
  /** Must be one of the schema pack's declared sensitivity classes. */
  sensitivity?: string;
}

export interface RegisteredSource {
  sourceId: string;
  sourceRef: string;
  kind: SourceKind;
  acquisitionKind: AcquisitionKind;
  contentLocation: string;
  capturedAt: string;
}

export function getSourceByRef(instance: Instance, sourceRef: string) {
  return instance.db.db
    .select()
    .from(sources)
    .where(eq(sources.sourceRef, sourceRef))
    .get();
}

export async function registerSource(
  instance: Instance,
  input: RegisterSourceInput,
): Promise<RegisteredSource> {
  if (!isSourceKind(input.kind)) {
    throw new SourceRegistrationError(`unknown source kind: ${String(input.kind)}`);
  }
  const acquisitionKind = input.acquisitionKind ?? 'raw_item';
  if (!isAcquisitionKind(acquisitionKind)) {
    throw new SourceRegistrationError(
      `unknown acquisition kind: ${String(acquisitionKind)}`,
    );
  }
  if (
    input.sensitivity !== undefined &&
    !instance.pack.sensitivity.classes.includes(input.sensitivity)
  ) {
    throw new SourceRegistrationError(
      `sensitivity ${JSON.stringify(input.sensitivity)} is not declared by schema pack "${instance.pack.name}"`,
    );
  }
  // Throws CitationSyntaxError on malformed refs — fail loudly, before disk.
  const ref = parseSourceRef(input.sourceRef);
  const sourceRef = formatSourceRef(ref);

  if (getSourceByRef(instance, sourceRef) !== undefined) {
    throw new SourceRegistrationError(
      `source ${sourceRef} is already registered; sources are immutable — register a new source instead`,
    );
  }

  // Ids may contain "/" (nested imports) but must stay inside sources/ and be
  // valid filenames on both OSes.
  if (ref.id.split('/').some((seg) => seg === '' || seg === '.' || seg === '..')) {
    throw new SourceRegistrationError(`source id must not contain empty or dot path segments: ${sourceRef}`);
  }
  if (/[<>:"|?*\\]/.test(ref.id)) {
    throw new SourceRegistrationError(`source id contains characters invalid in filenames: ${sourceRef}`);
  }

  const contentLocation = `sources/${ref.namespace}/${ref.id}.md`;
  const contentPath = join(instance.wikiRoot, contentLocation);
  if (existsSync(contentPath)) {
    throw new SourceRegistrationError(
      `content file already exists: ${contentLocation}; sources are immutable`,
    );
  }

  await withEngineWrite(instance, async () => {
    mkdirSync(dirname(contentPath), { recursive: true });
    writeFileSync(contentPath, input.content, 'utf8');
    await instance.git.add(contentLocation);
    await instance.git.commit(`register source ${sourceRef}`);
  });

  const sourceId = newId();
  const capturedAt = nowIso();
  instance.db.db
    .insert(sources)
    .values({
      sourceId,
      sourceRef,
      kind: input.kind,
      acquisitionKind,
      connectorId: input.connectorId ?? null,
      windowStart: input.windowStart ?? null,
      windowEnd: input.windowEnd ?? null,
      contentLocation,
      externalReference: input.externalReference ?? null,
      sensitivity: input.sensitivity ?? null,
      capturedAt,
    })
    .run();
  appendEvent(instance.db.db, {
    kind: 'source_registered',
    subjectId: sourceId,
    payload: { sourceRef, kind: input.kind, acquisitionKind, contentLocation },
  });

  return { sourceId, sourceRef, kind: input.kind, acquisitionKind, contentLocation, capturedAt };
}
