# Velum Implementation Plan

> **Revised 2026-08-01 (greenfield).** This plan supersedes the original
> staged plan in full. The prior .NET implementation (Stage 1 "Conversation
> Foundation") is retired along with the rest of the old codebase; its designs
> (immutable messages, append-only summaries with provenance, durable job
> queue semantics) are carried forward in `TechnicalDesign.md` and rebuilt in
> the new stack. Profile and Experience — separate modules in the original
> plan — are now schema-pack page types, not stages.

**MVP = Stages 1–4**: a fast, native-feeling desktop client (Windows + macOS)
over a local engine, with journal capture, a maintained wiki, and grounded
chat.

---

## Stage 1 — Substrate Foundations ✅ (completed 2026-08-01)

### Goal
Stand up the greenfield workspace and the non-AI core of the knowledge
substrate: an instance that can be initialized, populated by hand, and
mechanically linted.

### Scope
- Retire the legacy .NET tree; scaffold the pnpm workspace (`apps/engine`,
  `apps/client`, `packages/core`)
- `packages/core`: citation syntax parser, schema-pack types, source kinds
- SQLite + Drizzle: sources, citations, jobs, connector_cursors, tasks tables;
  migration pipeline
- Schema pack loader with zod validation
- Instance init: wiki root (`schema/`, `sources/`, `wiki/`) as a git repo
- Source registry (register journal/imported sources; immutability enforced)
- **Mechanical lint**, runnable via CLI: frontmatter validation, wiki-link
  resolution, citation resolution against the ledger, schema-pack stable-ID
  resolution, orphan detection, unsourced-claim detection, sensitivity
  placement rules
- Job runner with the durable-queue semantics defined in `TechnicalDesign.md`
  (claiming, retry with backoff, stale reclamation, dedupe)
- Event log table and append discipline (mutations recorded from day one)

### Exit Criteria
- `velum init` produces a valid instance from a schema pack ✅
- A hand-written wiki with hand-registered sources passes/fails mechanical
  lint correctly (each rule has failing-case tests) ✅
- Job runner survives kill/restart mid-job without loss or double-processing ✅
  (verified by a real spawned-worker SIGKILL test)

### Notes from execution
- The schema pack's machine-readable manifest is `schema/pack.yaml`,
  validated by the meta-schema in `packages/core/src/schema-pack.ts`
  (page types with declarative frontmatter field specs, sensitivity
  classes, stable-ID taxonomies). The rest of `schema/` remains free-form
  agent steering.
- Engine-reserved frontmatter keys on every wiki page: `type`,
  `sensitivity`, optional `title`. Packs declare everything else.
- Instance layout: `<dir>/velum.json` + `<dir>/velum.db` beside
  `<dir>/wiki-root/` (the git repo with `schema/`, `sources/`, `wiki/`).

---

## Stage 2 — Journal and Ingest ✅ (completed 2026-08-01)

### Goal
The substrate compounds: sources in, cited wiki pages out, with the write gate
protecting the wiki.

### Scope
- Journal capture (engine API + CLI) and the watched `inbox.md` convention
  (capture-triggered ingest; no unintegrated-backlog state)
- File watcher + human-edit protocol: lint on human edits, git commits with
  human attribution, reconciliation ingest when edits contradict other pages
- Ingest job on the Claude Agent SDK: schema-pack-guided integration of one
  source into relevant pages, citations emitted, confidence judged
- Write gate: auto-apply path (git commit per applied integration) and review
  queue (engine API: list, inspect diff, approve, reject)
- Re-ingest flow (a correction or superseding source triggers reconciliation)
- `velum import <dir>`: register a directory tree as imported sources +
  bootstrap ingest, per the predecessor import plan in
  `SchemaPackBlueprints.md` (task extraction over imported trackers re-runs
  at Stage 8)
- Provider seam configured (Anthropic direct; Bedrock-capable by config)

### Exit Criteria
- A week of real journal entries produces a wiki that passes mechanical lint,
  with every claim's citation resolving to a real source ✅
- Low-confidence integrations reliably land in the review queue, and approving
  or rejecting them behaves correctly ✅
- Deleting the wiki and replaying ingest over registered sources regenerates
  equivalent pages (repairability demonstrated) ✅ (byte-identical pages)

### Notes from execution
- **Write gate contract.** A plan is rejected when it introduces *new*
  mechanical lint findings; pre-existing findings never block an unrelated
  change. Rejection reverts exactly the pages the attempt wrote, so a
  human's uncommitted out-of-band edit is never collateral damage.
  Auto-apply threshold: confidence ≥ 0.8. A confident plan the gate rejects
  queues for review rather than being dropped.
- **User-authored passages** are protected mechanically: the pack may declare
  a `userAuthoredMarkers` pair, and any automated edit that fails to
  reproduce a marked passage verbatim is refused.
- **Engine writes are serialized** (one git index operation at a time) and
  marked, so the watcher never mistakes engine output for a human edit. Both
  live in `withEngineWrite`.
- **Reconciliation** is ingest's sibling: same confidence routing, but the
  human-edited page is authoritative and a plan that would rewrite it is
  refused. Its proposals carry no source.
- **Provider seam** is environment configuration: `VELUM_AI_PROVIDER`
  (`anthropic` | `bedrock`), `VELUM_AI_MODEL`, `VELUM_AI_DISABLED`. A runtime
  with no provider leaves ingest jobs pending rather than failing them —
  runners claim only job types they can handle.
- **API auth**: a per-install token in `<instance>/auth-token`; `/health` is
  the one unauthenticated route so a client can find the engine first.
- Imported sources may carry a sensitivity class assigned by path mapping
  (`sources.sensitivity`, validated against the pack).

---

## Stage 3 — Native Client MVP 🚧 (in progress)

### Goal
A fast, native-feeling Tauri client on Windows and macOS over the local
engine.

### Scope
- Tauri v2 shell + React/Vite frontend; engine lifecycle supervision
- Modules (per `NavigationAndModules.md`): Journal capture, Wiki browser with
  citation drill-down, Review queue, Settings/diagnostics
- Native-feel requirements from `TechnicalDesign.md` (menu bar, shortcut
  mapping, titlebar strategy, materials, system theme, custom-styled
  controls) implemented as specified, not approximated
- SSE-driven live updates (job progress, review-queue changes)
- Per-OS installers with engine + service registration

### Exit Criteria
- Cold launch to interactive under one second on both OSes — **Windows:
  partially met.** Warm launch reaches interactive in 691–859 ms; the first
  launch of a freshly built, unsigned binary takes 2.0–2.5 s. **macOS:
  unverified.** Numbers and method in `PlatformQA.md`.
- The per-platform QA checklist passes on both webviews — **partially.** The
  checklist exists (`PlatformQA.md`, 36 checks); the four automatable
  lifecycle checks pass on Windows. Everything needing visual or tactile
  judgment, and all of macOS, is open.
- A non-developer could install and use journal → review → wiki end to end —
  **close on Windows.** The app ships its own Node runtime and no longer
  needs anything preinstalled: verified with `node` absent from PATH.
  Installers are 25.2 MB (NSIS) and 37.3 MB (MSI). The remaining setup step
  is AI ingest, which drives the user's own Claude Code installation; without
  it capture, browsing, review, and lint all work and sources queue.
  Installing from the installer itself is still unrun.

### Status

**Done and verified** (against a live engine, not only in tests):
- Client-facing engine API: wiki browsing, citation drill-down to sources
  with cited-by back-links, page history from git, diagnostics, and an SSE
  event stream. Live updates read the event log, so a change made by the CLI
  or an MCP client reaches an open window unprompted — demonstrated.
- The React/Vite frontend: the four Stage 3 modules (Journal, Wiki, Review,
  Settings/diagnostics), the `VisualIdentity` design system, custom-styled
  controls only, system light/dark, and keyboard-first navigation with the
  platform's own modifier.
- Journal capture round-trips through the UI; the review queue renders a real
  low-confidence proposal with diffs and decides it.
- The Tauri shell **compiles, launches, and supervises the engine**: it
  starts the bundled engine when none is running, attaches to one that is
  already listening, and leaves it running when the client closes — the
  behavior MCP proxies and scheduled jobs depend on. Windows installers
  (MSI, NSIS) build from `pnpm tauri build`.

**Not verified**: everything requiring human judgment on a running app —
scrolling feel, context menus, IME composition, drag-drop, the accessibility
tree, and the look of the window materials. The macOS half is entirely
unrun, including the native menu bar (which is macOS-only code, so it has
never been compiled): no Mac available.

**Packaging** (both former blockers resolved — see `backlog.md`): the engine
ships as a 1.8 MB esbuild bundle beside a private Node runtime, so nothing
depends on the user's PATH, and the payload fell from 320.7 MB to 95.3 MB.
The Claude Code executable is deliberately not bundled; it belongs to the
provider seam, and the engine drives an installed one.

---

## Stage 4 — Conversations ✅ (completed 2026-08-01)

### Goal
Grounded chat in the client; conversations join the substrate as sources.

### Scope
- Conversation/message model (immutable messages, sequence-ordered)
- Chat UI with wiki-grounded context assembly per `AIDesign.md`
- Evidence-safe summaries: append-only, versioned, message-level provenance;
  debounced regeneration via the job queue with rate guardrails
- Quiet-conversation threshold promotes conversations to sources → ingest

### Exit Criteria
- Partner responses cite wiki pages when making claims about the user's
  history, and decline when evidence is insufficient ✅ — **verified against a
  real model**, 4/4 cases, recorded in `Evaluations.md`. It cited pages
  inline, declined cleanly on a topic the wiki knew nothing about without
  inventing one, labelled its own hypothesis as ungrounded, and pushed back
  under the challenge contract. Contract tests cover the harness; this run
  covers the behavior.
- Conversations flow into the wiki via the normal ingest path with citations
  back to specific messages ✅ — promote → ingest → the wiki is lint-clean
  and the Citation Ledger holds `msg-1`/`msg-4` fragments against the
  conversation source.

### Notes from execution
- **Messages are immutable and summaries append-only, enforced by database
  triggers** — messages reject UPDATE/DELETE; a summary may only flip
  `is_current`, so superseded versions remain and how understanding of a
  conversation changed stays inspectable.
- **Context assembly** follows the memory model in retrieval order: identity
  pages (profile/canon) always, compiled wiki pages ranked against the
  question and widened by one hop of link traversal, then the summary and the
  tail of the conversation. Raw sources are deliberately excluded — they are
  for drill-down. Page caps and message caps keep context small.
- **Summaries are rate-limited and debounced** (60 s debounce, 5 min minimum
  interval, 4-message floor) and skip when no new messages have been said.
- **Promotion is one-way and idempotent**: sources are immutable, so a
  conversation registers once. Conversations too small to be worth compiling
  are skipped by the sweep, not failed.
- The API and UI **degrade honestly with no provider**: 503 with a plain
  reason, surfaced in the composer, and the user's draft is kept.

- **Two chat backends**, because the seam is configuration: an API key uses
  the Anthropic SDK directly; otherwise an installed Claude Code, which
  carries its own credentials, so chat works with no API key to manage.
  `VELUM_CHAT_BACKEND` overrides the choice.

### Still to do
- Streaming responses. The provider streams internally, but the API returns
  the completed turn; a long reply currently arrives all at once. Tracked in
  `backlog.md`.
- The evaluation is one run on a small, friendly fixture wiki. Re-run it when
  the partner prompt changes, and widen the corpus before trusting it as a
  regression signal.

---

## Stage 5 — MCP Server

### Goal
Claude Desktop, Claude Code, and Kiro become chat surfaces over the substrate.

### Scope
- MCP stdio proxy binary → engine; official TS SDK
- Tools: `query_wiki`, `read_page`, `capture_journal`, `remember`,
  `get_brief` (stub until Stage 8), `list_tasks`/`complete_task` (stub until
  Stage 8)
- Client setup docs for Claude Desktop, Claude Code, Kiro
- `remember` write-back path exercised end to end from an external client

### Exit Criteria
- A conversation in Claude Desktop can query the wiki, capture a journal
  entry, and `remember` an insight that lands in the review queue/wiki

---

## Stage 6 — Maintenance (AI Lint)

### Goal
The wiki stays healthy without the user doing wiki-gardening.

### Scope
- Scheduled AI lint job: contradictions, staleness, missing cross-references,
  vocabulary drift — findings routed through the write gate
- Scheduled mechanical lint with client-visible health report
- Lint findings surface in the review queue alongside ingest proposals

### Exit Criteria
- Seeded contradictions and stale claims are detected and resolved through
  the gate; wiki health is visible in the client

---

## Stage 7 — Source Connectors

### Goal
The outside world flows in: mail, calendar, and (work) Teams-adjacent
surfacing.

### Scope
- `SourceConnector` seam + `connector_sweep` job + cursor persistence
- `google-mail-calendar` (personal instance): Gmail `history.list`, Calendar
  sync tokens; OAuth with tokens in the OS credential store
- `graph-mail-calendar` (work instance): Graph delta queries
- `copilot-sweep` (work instance): Retrieval API floor; Chat API sweep where
  available; digest-with-receipts source capture
- Engine-side triage with deliberately conservative promotion
- The admin-consent one-pager for work IT (read-only, delegated, local)

### Exit Criteria
- Nightly sweeps register sources with correct cursors, dedupe, and
  immutability; triage promotes a small, sensible fraction
- The degradation ladder works: each rung (full Copilot / Graph-only /
  manual paste) feeds the same pipeline

---

## Stage 8 — The Work View: Plans, Tasks, and Cadence

### Goal
The operational layer: Velum helps manage the day, in the sense-making
register defined in `AIDesign.md`, through the full Work view.

### Scope
- Task extraction during ingest into the action-state model (active,
  delegated, expectation, watch, intent, recurring) with mandatory
  next-action dates; decay lint live and feeding the brief
- Plan composition: computed candidate set (queries, never generation) +
  block-structured daily/weekly plan documents (typed blocks from the schema
  pack: task sections, focus, guidance, meetings with 1:1 agenda queues,
  criteria, carried-forward)
- Weekly freeze flow: user approval → immutable snapshot source → criteria
  scoring through the week
- Work view UI: focus rail smart views, thread panel (strategy → task → plan
  chains with receipts and computed urgency), deterministic quick actions on
  the event log, capture nudges
- Guided cadence sessions (morning / evening / weekly) per
  `NavigationAndModules.md`
- OS notifications (brief ready, review pending, cadence reminders)
- `get_brief` and task MCP tools go live

### Exit Criteria
- The morning plan's candidate set provably contains every task with a due
  next-action, every decay finding, and every meeting — enumeration is
  demonstrably query-backed (test: a task with a due date planted anywhere in
  the substrate cannot fail to appear)
- Completing/deferring from client and from Obsidian markdown produce
  identical event-log entries and identical plan-file state
- The brief is accurate, cited, fast — and useful enough that the user
  actually reads it

---

## Future Stages (deliberately unscheduled)

- **Remote MCP + hosted access** — streamable HTTP + OAuth for claude.ai and
  Claude Enterprise; requires the conscious decision to host the wiki (or a
  filtered subset for Enterprise governance)
- **Web interface** — a hosted or LAN view over the substrate
- **Mobile capture** — journal/`remember` from a phone
- **Hybrid search** — BM25 + embeddings when wiki scale demands it
- **Auto-update** — Tauri updater pipeline
