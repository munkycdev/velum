/**
 * Engine-level source vocabulary. These are engine concepts (how a source was
 * captured), never schema-pack vocabulary — the namespaces inside citation
 * refs (`journal/…`, `mail/…`, `copilot-sweep/…`) are instance data.
 */

export const SOURCE_KINDS = [
  'conversation',
  'journal',
  'connector',
  'imported',
] as const;

export type SourceKind = (typeof SOURCE_KINDS)[number];

export const ACQUISITION_KINDS = ['raw_item', 'synthesized_digest'] as const;

export type AcquisitionKind = (typeof ACQUISITION_KINDS)[number];

export function isSourceKind(value: unknown): value is SourceKind {
  return typeof value === 'string' && (SOURCE_KINDS as readonly string[]).includes(value);
}

export function isAcquisitionKind(value: unknown): value is AcquisitionKind {
  return (
    typeof value === 'string' && (ACQUISITION_KINDS as readonly string[]).includes(value)
  );
}
