export { openDatabase, type DatabaseHandle, type EngineDb } from './db/connection.js';
export { appendEvent, listEvents, type EventInput, type EngineEvent } from './db/events.js';
export * as dbSchema from './db/schema.js';
export {
  loadPackFromDir,
  loadSchemaPack,
  SchemaPackLoadError,
  PACK_MANIFEST_FILENAME,
} from './schema-pack/loader.js';
export {
  initInstance,
  openInstance,
  withEngineWrite,
  InstanceError,
  INSTANCE_CONFIG_FILENAME,
  type Instance,
  type InstanceConfig,
  type InitInstanceOptions,
} from './instance/instance.js';
export {
  enqueueJob,
  claimNextJob,
  completeJob,
  failJob,
  reclaimStaleJobs,
  purgeCompletedJobs,
  getJob,
  type JobRow,
  type EnqueueOptions,
  type EnqueueResult,
} from './jobs/queue.js';
export { JobRunner, type JobHandler, type JobRunnerOptions } from './jobs/runner.js';
export { lintInstance, formatFindings } from './lint/lint.js';
export type { LintFinding } from './lint/types.js';
export {
  registerSource,
  getSourceByRef,
  SourceRegistrationError,
  type RegisterSourceInput,
  type RegisteredSource,
} from './sources/registry.js';
export {
  importDirectory,
  ImportError,
  type ImportOptions,
  type ImportResult,
  type ImportedFile,
  type SensitivityRule,
} from './sources/import.js';

// Stage 2: the write gate, ingest, review, capture, and the runtime.
export {
  applyEdits,
  WriteGateError,
  type PageEdit,
  type ApplyResult,
} from './wiki/write-gate.js';
export { refreshCitationLedger, LedgerError } from './wiki/ledger.js';
export {
  runIngest,
  runReconciliation,
  enqueueIngest,
  enqueueReconciliation,
  ingestJobHandler,
  reconcileJobHandler,
  IngestError,
  AUTO_APPLY_CONFIDENCE,
  type IngestOutcome,
} from './ingest/ingest.js';
export {
  IngestPlanError,
  validatePlan,
  type IngestPlan,
  type IngestPlanner,
  type IngestPlanRequest,
  type IngestSourceView,
} from './ingest/planner.js';
export { AgentIngestPlanner, type AgentPlannerOptions } from './ingest/agent-planner.js';
export {
  readProviderConfig,
  createPlanner,
  createPlannerFromEnv,
  ProviderConfigError,
  PROVIDERS,
  type ProviderConfig,
  type ProviderId,
} from './ingest/provider.js';
export { clearWiki, replayIngest, type ReplayResult } from './ingest/replay.js';
export {
  listPendingProposals,
  getProposal,
  inspectProposal,
  approveProposal,
  rejectProposal,
  ReviewError,
  type ProposalSummary,
  type ProposalDetail,
  type ReviewDecision,
} from './review/queue.js';
export {
  captureJournal,
  JournalCaptureError,
  type CaptureJournalInput,
  type CapturedJournal,
} from './journal/capture.js';
export { createApi, startServer, type RunningServer } from './api/server.js';
export { loadOrCreateAuthToken, AUTH_TOKEN_FILENAME } from './api/auth.js';
export {
  startWatcher,
  type WikiWatcher,
  type WatcherOptions,
  type WatcherNotification,
} from './watch/watcher.js';
export {
  startEngine,
  type EngineRuntime,
  type EngineRuntimeOptions,
} from './runtime.js';
