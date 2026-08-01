export {
  SOURCE_KINDS,
  ACQUISITION_KINDS,
  isSourceKind,
  isAcquisitionKind,
  type SourceKind,
  type AcquisitionKind,
} from './source-kinds.js';

export {
  parseSourceRef,
  formatSourceRef,
  parseCitation,
  formatCitation,
  extractCitations,
  CitationSyntaxError,
  type SourceRef,
  type Citation,
  type CitationMatch,
  type CitationSyntaxIssue,
  type ExtractedCitations,
} from './citation.js';

export {
  RESERVED_FRONTMATTER_KEYS,
  FRONTMATTER_FIELD_TYPES,
  packManifestSchema,
  parsePackManifest,
  getPageType,
  getTaxonomy,
  stableIdFields,
  compileFrontmatterSchema,
  PackValidationError,
  type FrontmatterFieldType,
  type FieldSpec,
  type PageType,
  type Taxonomy,
  type PackManifest,
} from './schema-pack.js';
