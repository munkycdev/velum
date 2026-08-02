# Velum Testing Strategy

> **Revised 2026-08-01 (greenfield).** The prior document described the retired
> .NET test suites. This document defines the testing strategy for the
> TypeScript engine + Tauri client stack. The definition of done lives in
> `AGENTS.md` and is non-negotiable.

## Overview

One framework — **Vitest** — for both unit and integration tests, across the
pnpm workspace. Integration tests need no containers: they run against real
temp SQLite files and real temp wiki directories (with git), created and
destroyed per test suite. This is a deliberate benefit of the local-first
stack: the integration environment *is* the production environment.

## Test Layers

### 1. Unit Tests

Fast, isolated tests for pure logic.

Primary targets:
- `packages/core`: citation syntax parsing/rendering, schema-pack type
  validation, source-kind rules
- Engine domain logic: job state machine (claiming, retry, backoff, stale
  reclamation, dedupe), triage decisions, context assembly, summary
  versioning/invalidation rules
- Client logic: view-model level formatting and state transitions (React
  components tested where behavior warrants, not for coverage theater)

AI calls are faked at the provider seam with recorded/deterministic responses.
No unit test makes a network call.

### 2. Integration Tests

End-to-end over the engine's real surfaces.

Primary targets:
- Engine HTTP API: each endpoint's happy path and at least one failure case
  (per `AGENTS.md` DoD)
- Persistence: Drizzle migrations apply cleanly to a fresh SQLite file;
  repositories behave against the real driver
- **Mechanical lint**: every rule (frontmatter schema, link resolution,
  citation resolution, orphans, unsourced claims) has fixture wikis that pass
  and fixture wikis that fail — lint rules are the drift floor, so their
  tests are the most safety-critical in the repo
- Job runner durability: kill/restart mid-job without loss or
  double-processing
- Wiki write path: ingest proposals apply through the write gate, commit to
  git, and register citations; the review queue approve/reject flows
- Source immutability: attempts to mutate registered sources fail loudly
- MCP tools (once built): exercised through the stdio proxy against a live
  engine

### 3. Agentic Job Tests

Ingest and AI lint involve model judgment, so they are tested at two levels:

- **Contract tests** (deterministic, CI): with a faked model, verify the
  harness — schema pack loaded, scope restricted to the wiki root, proposals
  routed by confidence, citations registered, git committed, mechanical lint
  invoked on output. The seam that gets faked is `IngestPlanner`
  (`apps/engine/src/ingest/planner.ts`); see
  `tests/integration/ingest.test.ts` and `tests/helpers/fake-planner.ts`
- **Evaluation runs** (manual/periodic, not CI-gating): real-model runs over
  fixture sources with a scored checklist (citations resolve, no unsourced
  claims, user-authored passages untouched). Regressions here inform prompt
  and schema-pack changes; they do not block builds

### 4. Client Platform QA (manual checklist, per release)

Per `TechnicalDesign.md` native-feel requirements, verified on **both**
Windows (WebView2) and macOS (WKWebView). The checklist lives in
`docs/PlatformQA.md` (36 checks across launch and lifecycle, window and
chrome, menus and shortcuts, input and interaction, accessibility, and
end-to-end); it is deliberately manual, because these are judgments about
feel that a green assertion would misrepresent.

Frontend logic is covered by Vitest + Testing Library under `apps/client`
(view-model behavior and component contracts — not coverage theater). The
things that genuinely need a running app on a real OS stay in the checklist.

## Commands

Run from the repo root (each fans out across the workspace via `pnpm -r`):

```powershell
pnpm build             # tsc across the workspace (build before test: engine tests import @velum/core from dist)
pnpm test              # everything
pnpm test:unit         # unit only
pnpm test:integration  # integration only
```

Conventions fixed by the Stage 1 scaffold:

- Unit tests are colocated: `src/**/*.test.ts`
- Integration tests live in `tests/integration/**/*.test.ts` (engine)
- The job-runner kill test spawns a real worker process via
  `node --import tsx tests/helpers/job-worker.ts`

## Principles

- A bugfix ships with the test that would have caught it
- Lint rules and the job state machine are tested exhaustively — they are the
  system's structural guarantees
- No network in CI tests; the provider seam is where determinism is enforced
- Coverage is a byproduct of testing behavior, never a target of its own
