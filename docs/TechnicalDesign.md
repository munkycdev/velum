# Velum – Technical Design

> **Revised 2026-08-01 (greenfield).** This revision supersedes the original
> .NET/Azure design in full. Velum is redesigned around the wiki knowledge
> substrate, rebuilt greenfield on a TypeScript engine with a Tauri native
> client. No prior code carries forward; the prior design's proven ideas
> (immutable messages, append-only summaries, provenance tracking, durable job
> queue semantics) carry forward as design, credited where relevant.

## Purpose

This document describes Velum's **technical architecture** at a planning level.
It intentionally avoids implementation detail in order to preserve clarity and
optionality.

The goal is a system that is:

- Fast and lightweight to interact with
- Calm and reliable
- Secure and local-first by default
- Deployable as isolated instances from a single codebase
- Structurally resistant to AI drift
- Maintainable long-term by an AI implementer

---

## System Shape

Velum is three cooperating parts on one machine:

```
┌─────────────────────┐     localhost HTTP + SSE      ┌──────────────────────────┐
│  Client (Tauri v2)  │ ────────────────────────────► │  Engine (Node service)   │
│  React + TS UI      │                               │  jobs · connectors · API │
└─────────────────────┘                               └────────────┬─────────────┘
┌─────────────────────┐     stdio ↔ localhost HTTP                 │
│  MCP clients        │ ──────────────────────────────►            │
│  (Claude, Kiro, …)  │                                            ▼
└─────────────────────┘                          ┌──────────────────────────────┐
                                                 │  Instance data               │
                                                 │  · SQLite (transactional)    │
                                                 │  · Wiki root (git repo)      │
                                                 └──────────────────────────────┘
```

- **Engine** — a TypeScript service running as a user-level background service
  (launchd agent on macOS; Windows startup task/service). Owns the database, the
  wiki root, the job runner, connectors, AI calls, and the MCP server. Runs
  whether or not the client is open (MCP clients and scheduled jobs need it).
- **Client** — a Tauri v2 desktop app (React + Vite + TypeScript frontend).
  Thin by design: chat, the brief, wiki browsing, journal capture, and the
  review queue, all over localhost. The client supervises the engine (starts it
  if absent) but does not contain it.
- **MCP entry point** — a small stdio binary that proxies MCP clients
  (Claude Desktop, Claude Code, Kiro) to the running engine.

### Technology Choices (and why, given a sole AI maintainer)

| Concern | Choice | Rationale |
|---|---|---|
| Engine language | TypeScript (Node LTS, strict) | The engine's hardest subsystems — agentic jobs (Claude Agent SDK), MCP (official TS SDK), markdown lint (unified/remark) — all have their best libraries in TS; one language spans engine and client frontend |
| Database | SQLite (Drizzle ORM, migrations via drizzle-kit) | Local-first, single-user, zero-install; no Docker dependency on a locked-down work machine; one file beside the wiki |
| Wiki versioning | git (via simple-git; git presence is a stated prerequisite) | Diffable history, repairability, user-chosen remotes |
| Markdown tooling | unified/remark + gray-matter + zod | Mechanical lint is markdown parsing plus schema validation |
| AI jobs | Claude Agent SDK (TS) | Ingest/lint are agentic loops over a directory — the SDK's exact shape |
| MCP | Official MCP TypeScript SDK | stdio now, streamable HTTP later |
| Client shell | Tauri v2 | System webview (WebView2 / WKWebView): single-digit-MB binaries, fast launch, no bundled Chromium; real native menus, dialogs, tray, window materials |
| Client UI | React + Vite + TypeScript | Ecosystem depth; payload size is irrelevant when the app loads from disk |
| HTTP layer | Hono (localhost only) | Light, TS-first; serves client and MCP proxy alike |
| Tests | Vitest | Unit and integration in one framework; integration tests use real temp SQLite files and temp wiki dirs — no containers |

### Repository Layout

pnpm workspace:

```
apps/engine        — the service: API, job runner, connectors, MCP server
apps/client        — Tauri app (React frontend + thin Rust shell)
packages/core      — shared domain: citation syntax, schema-pack types, source kinds
docs/              — these specs
```

---

## The Prime Directive: Engine vs. Schema Pack

> **Velum ships one generic engine. An instance is defined entirely by its data.**
> Any time a page type, folder name, or domain vocabulary is about to be
> hard-coded, it belongs in the schema pack instead.

The engine knows about *sources, pages, citations, jobs, and connectors*. It
does not know about *themes, stakeholders, or standups* — that is schema-pack
vocabulary. This rule is what makes "develop once, deploy per instance" true.

---

## Knowledge Substrate

The substrate has three layers, adapted from Karpathy's "LLM Wiki" pattern
(<https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f>) with
Velum's provenance discipline enforced structurally.

### Layer 1 — Sources (immutable, append-only)

Every source is captured once and never modified. Content lives where its
nature dictates; the **Source Registry** (SQLite) records identity, kind,
acquisition metadata, and location for all of them.

Source kinds:

- **Conversation** — Velum chat threads (SQLite; messages immutable once persisted)
- **Journal** — dated markdown captured via client or MCP tool
- **Connector document** — items acquired from external systems (see Source Connectors)
- **Imported document** — files the user explicitly adds (e.g. adopting an
  existing markdown note system as history)

### Layer 2 — The Wiki (derived, maintained)

LLM-maintained markdown pages under git. Pages synthesize across sources; every
claim carries a citation; any page is regenerable from its cited sources.
Browsable with any markdown tool — Obsidian serves as a fallback visual browser
alongside the client's wiki view.

### Layer 3 — The Schema Pack (per-instance configuration)

A document set — data, not code — defining page types and directory layout,
frontmatter schema per page type (zod-validatable), stable-ID taxonomies,
plan block types, sensitivity classes, decay thresholds, ingest guidance
(what is wiki-worthy), lint configuration, and the connector set. Read by the
engine at job time; doubles as agent steering when external tools (Claude
Code, Kiro) work on the wiki directory directly. Versioned with its own
changelog; on change, the wiki re-validates and violations surface as
migration work in Review (see `SchemaPackBlueprints.md` for the reference
packs).

The machine-readable portion is `schema/pack.yaml`, validated against the
meta-schema in `packages/core` (page types with declarative frontmatter
field specs, sensitivity classes, stable-ID taxonomies); everything else in
`schema/` is free-form steering prose. Engine-reserved frontmatter keys on
every page: `type`, `sensitivity`, optional `title`.

### Wiki Root Layout

One git repository per instance:

```
<wiki-root>/
  schema/      — the schema pack
  sources/     — journal, connector, and imported source content
  wiki/        — derived pages (layout defined by the schema pack)
  inbox.md     — the watched capture file (drained into journal sources)
```

The SQLite database, the instance config, and the per-install API auth token
live *beside* the wiki root, not inside it — they are engine state, not
versioned knowledge.

### Storage Split

| Concern | Store | Why |
|---|---|---|
| Conversations, messages, summaries | SQLite | Transactional, append-only chat data |
| Source Registry | SQLite | Acquisition metadata, dedupe, sync cursors |
| Citation Ledger | SQLite | Mechanical resolvability of every source reference |
| Job queue (all job types) | SQLite | Durable, retryable |
| Derived tasks | SQLite | Operational state with citations into sources |
| Source content (non-conversation) | Files under `sources/` | Immutable documents; agent-legible |
| Wiki pages | Files under `wiki/` | The derived knowledge layer |
| Schema pack | Files under `schema/` | Configuration as data |

### Provenance: Citation Convention and Ledger

- Every claim on every wiki page carries an inline source reference:
  `[src: conv/8f3a…#msg-12]`, `[src: journal/2026-08-01]`, `[src: mail/AAMk…]`,
  `[src: copilot-sweep/2026-08-01 → teams-ref-3]`.
- The **Citation Ledger** maps every reference to a registered source. A
  reference that does not resolve is a lint defect, detected by code.
- **An unsourced claim is a defect** — the same severity as a broken link.
- Synthesized-digest sources cite the digest *plus* the digest's own reference:
  the synthesis is the source, its references are the receipts.
- The citation syntax parser and types live in `packages/core`, shared by
  engine, lint, and client rendering (citations render as drill-down links).

### Substrate Operations

Three operations, all running as jobs on the durable queue. The model never
receives a vague standing mandate ("maintain the wiki"); it receives bounded,
resumable, retryable units of work.

**Ingest** — contract: *given one source, integrate its content into the
relevant wiki pages.* A source enters the registry; an ingest job is enqueued;
the job loads the schema pack, reads the source, identifies affected pages
(typically a handful), and proposes cited page edits. **Write gate:**
high-confidence integrations auto-apply and commit to git; low-confidence or
conflicting integrations queue for user review in the client. Agents never
free-edit the wiki outside this contract.

**Principle: ingest is capture-triggered. The system has no unintegrated-
backlog state.** Integration fires when a source is captured — journal entry,
inbox line, connector sweep, event — never when the user remembers to convene
a session. Rationale: the predecessor markdown system deferred inbox
processing to an evening ritual and coherence audits to a weekly one; skipped
ceremonies silently accumulated unprocessed items that no morning plan could
see. That failure class is structurally absent here, and keeping it absent is
a design invariant.

**Human edits are first-class.** The user edits wiki pages and plans directly
(Obsidian or any editor); the engine watches the wiki root and, on a human
edit: runs mechanical lint immediately (feedback now, not at the next
review), git-commits with human attribution, and — if the edit contradicts
claims elsewhere — enqueues a reconciliation ingest in which the human edit
is authoritative and the rest of the wiki catches up. The write gate governs
*agent* writes; humans write out-of-band by design.

**Inbox file convention.** Alongside client and MCP capture, a watched
`inbox.md` in the wiki root: the user jots lines in any editor; the engine
registers each entry as a journal source and drains the file automatically.
Capture requires no session and no particular tool.

**Query** — answering happens against the already-synthesized wiki, not raw
sources. Context assembly loads relevant pages by link traversal and search;
raw sources are consulted only when the user drills into receipts. At personal
scale, file search suffices; hybrid search (BM25 + embeddings) is an
optimization for later scale, not day-one infrastructure.

**Lint** — three deliberately distinct tiers:

- *Mechanical lint (code — cannot drift):* frontmatter validates against the
  schema pack's zod schemas; every wiki link resolves; every `[src:…]` resolves
  in the Citation Ledger; schema-pack **stable IDs** (e.g. a domain taxonomy
  like `9.1`) resolve wherever referenced; no orphan pages; no unsourced
  claims in claim-bearing sections; actionable tasks carry next-action dates;
  sensitivity placement rules hold (see Sensitivity Classes). Runs as plain
  code on every wiki write — human or agent — and on demand.
- *Decay lint (code — the time axis):* next-action dates overdue; delegated
  items unchecked past threshold ("silent death" risk); expectations never
  reinforced; asks aging without movement; pages stale past their
  schema-pack-declared review window; perishable items approaching their
  windows. Findings feed the brief and the Review queue. The predecessor
  system ran these audits as weekly human ritual; here they are cheap,
  continuous, and cannot be skipped.
- *AI lint (scheduled job):* contradictions between pages, claims superseded
  by newer evidence, missing cross-references, vocabulary drift from
  schema-pack definitions.

**Sensitivity classes.** Every page carries a sensitivity class in frontmatter
(schema-pack-defined; e.g. `private` / `internal` / `publishable`). Mechanical
lint enforces placement rules (person-performance observations only in
private-classed pages); any future export or publish flow filters by class.
Instance isolation handles the personal/work boundary; sensitivity classes
handle the audience boundary *within* an instance — the work wiki contains
both team-shareable operating models and never-shared people notes.

### Why This Withstands Drift

1. **Harness, not folder.** Agents act through job contracts with narrow
   mandates, never free-roaming attention over a directory.
2. **Mechanical floor.** The invariants that matter most (provenance,
   structure, link integrity) are enforced by code that has no attention to
   wander.
3. **Repairable by construction.** Sources are immutable; the wiki is derived.
   Any page can be regenerated from its cited sources. Drift is a regeneration,
   not an archaeology project. Corollary: re-derivation **replays captured
   sources** — it never re-acquires (a re-run Copilot sweep is a *new* source).
4. **Narrow write surface.** Wiki writes flow through ingest with a review
   gate. Steering documents advise; contracts and lint enforce.

---

## Instance Model

An **instance** is one deployment of the engine + client on one machine:

| Component | Example (personal) | Example (work) |
|---|---|---|
| Wiki root + git remote | Personal repo | Work-machine-local repo |
| SQLite database | File beside the wiki root | File beside the wiki root |
| Schema pack | `themes/`, `people/`, `canon/`, `experiences/`, `profile/` | `stakeholders/`, `initiatives/`, `decisions/`, `commitments/` |
| Connectors | Google (Gmail, Calendar) | Copilot sweep and/or Graph (M365) |
| AI provider | Anthropic direct | Employer-sanctioned provider (e.g. Bedrock) |
| MCP clients | Claude Desktop, Claude Code | Kiro, Claude Enterprise (governance-gated) |

Rules:

- **Single-user by design.** An instance serves exactly one person. There is no
  user table and no per-row user scoping; isolation between contexts comes from
  running separate instances, not from multi-tenancy. (This deliberately
  retires the prior design's multi-user readiness.)
- **Isolation is a feature.** Instances never sync or share a substrate. The
  work instance can honestly claim: nothing leaves this machine except
  sanctioned AI API calls.
- **Provider abstraction stays honest.** The AI provider seam is configuration
  (the Agent SDK and direct API clients support Anthropic, Bedrock, and Vertex
  backends); no provider-specific behavior above it.
- **Local-first.** The wiki lives on local disk with a git remote of the user's
  choosing. Hosting anything (web UI, remote MCP) is a deliberate privacy
  decision, never a default.

---

## Engine Design

### Data Model (planning-level)

SQLite via Drizzle; migrations are the schema source of truth.

**conversations / messages / summaries** — the chat module. Messages are
immutable once persisted, ordered by explicit sequence number. Summaries are
append-only and versioned (one Current per conversation), carry the generating
model's identity and token counts, and record exactly which messages they were
derived from (per-summary message references — the provenance pattern the
Citation Ledger generalizes). A quiet-conversation threshold marks conversation
sources ready for ingest.

**sources** — the Source Registry. One row per source of any kind:
`sourceId, kind, acquisitionKind (raw_item | synthesized_digest), connectorId?,
windowStart/windowEnd?, contentLocation (SQLite ref or sources/ path),
externalReference?, capturedAt`. Rows and content are never updated after
capture.

**citations** — the Citation Ledger. One row per `[src:…]` reference on a wiki
page: `citationId, pagePath, sourceId, fragment?`. Maintained by ingest,
verified by mechanical lint.

**jobs** — the durable queue: `jobId, type, payload, status (pending |
processing | completed | failed), retryCount, maxRetries, lastError,
timestamps`. Semantics: claim-by-status-check (no double processing), retry
with backoff to a max, stale-job reclamation on a threshold, dedupe via a
unique partial index per (type, dedupe key) where pending, completed-job
retention window.

**proposals** — the write gate's queue: one row per proposed integration,
carrying the source it derives from (null for reconciliations), the proposed
page edits, the model's confidence, its rationale, and the decision lifecycle
(`pending | approved | rejected | auto_applied | apply_failed`) with the
resulting commit or the lint findings that blocked it. This is what the review
queue reads.

**connector_cursors** — per-connector sync state (delta tokens, last window).

**tasks** — derived commitments. A task exists because a source says it does.
`taskId, title, actionState, status, sourceId (the evidence it was derived
from), owner?, audience?, nextActionAt?, lastCheckedAt?, cadence?, createdAt,
resolvedAt?`.

Action states (vocabulary proven by the predecessor leadership system):

| State | Meaning | Follow-up semantics |
|---|---|---|
| `active` | Owned by the user, in motion | `nextActionAt` required |
| `delegated` | Owned by someone else | `owner` + `nextActionAt` (next check) required; unchecked-too-long is a decay finding |
| `expectation` | A standard the user has set | `audience` required; reinforcement tracked via `lastCheckedAt` |
| `watch` | Monitored, no action yet | periodic review via decay lint |
| `intent` | Parked deliberately | named first move in the task body; exempt from date requirement |
| `recurring` | Cadenced commitment | `cadence` required; instances scheduled mechanically |

**Rule: every task in an actionable state (`active`, `delegated`,
`expectation`, `recurring`) must carry a next-action date.** Enforced by
mechanical lint, so "due today" is always a well-defined query — the fix for
the predecessor system's invisible-item leak.

**events** — the mutation log: `eventId, kind (task_completed, task_deferred,
status_changed, plan_rearranged, human_edit, …), subjectId, payload,
occurredAt`. Appended by every deterministic mutation from any surface (client
UI, Obsidian edit via the file watcher, MCP tool). Consumed asynchronously by
mechanical rules (always) and AI enrichment (selectively); see Interaction
Contract in Client Design.

**plans** — daily and weekly plan documents live as markdown files in the wiki
root (block-structured; see Client Design) so Obsidian can read and edit them.
The weekly plan, once user-approved on Monday, is **frozen**: captured as an
immutable snapshot source; the week's reference point. Daily plans are living
documents regenerated each morning with carried-forward state. Plan metadata
(criteria scores, freeze status) lives in SQLite.

### Job Types

| Job | Trigger | Contract |
|---|---|---|
| `summarize` | Message appended (debounced) | Evidence-safe summary of one conversation |
| `ingest` | Source registered / re-ingest request | Integrate one source into relevant wiki pages, cited, through the write gate |
| `lint` | Schedule / on demand | AI lint pass over the wiki (mechanical lint runs as plain code, not a job) |
| `connector_sweep` | Schedule | Run one connector for one window; register resulting sources |
| `brief` | Schedule (morning) / on demand | Assemble the daily brief from calendar sources, open tasks, and active pages |

### Localhost API

Hono server bound to localhost only. Serves:

- REST endpoints for the client (conversations, messages, wiki pages, review
  queue, tasks, brief, journal capture, job status)
- SSE for live updates (job progress, new brief, review-queue changes)
- The internal endpoint the MCP stdio proxy speaks to

The API surface is specified per-stage in `ImplementationPlan.md` rather than
frozen here; user-facing behavior contracts live with each module.

### AI Integration

- **Agentic jobs** (ingest, AI lint, sweep synthesis) run on the Claude Agent
  SDK: bounded prompts, tool access restricted to the wiki root and the job's
  declared scope, structured outputs for proposed edits.
- **Direct completions** (chat responses, summaries) use the provider SDK with
  explicit context assembly — the caller controls exactly what the model sees,
  and model identity + token counts are captured with every response.
- **Stateless AI layer**: the AI layer receives context and returns responses;
  persistence is the caller's job. Behavioral rules live in `AIDesign.md`.

---

## Source Connectors

### The seam is acquisition, not data type

One interface, multiple backends. The contract's promise to the knowledge
engine: *given a time window, produce immutable source documents with
provenance metadata.* The engine is indifferent to how they were obtained.

```ts
interface SourceConnector {
  readonly connectorId: string;
  acquire(window: AcquisitionWindow, cursor: ConnectorCursor | null): Promise<SourceBatch>;
}
```

The one honest asymmetry between backends — granularity and determinism — is
expressed as source metadata, not interface shape:

- **`raw_item`** — item-granular, replayable. One email = one document; delta
  cursor; re-acquiring a window is idempotent. (Graph, Gmail/Google Calendar.)
- **`synthesized_digest`** — window-granular, non-deterministic. One sweep =
  one digest document carrying its references as receipts. Re-running a window
  produces a *new* source. (Copilot sweep.)

Deliberately *not* the design: `MailReader` / `TeamsReader` interfaces
mirroring Graph's item shapes, which would force the Copilot backend to fake
item enumeration and forfeit the value of Microsoft's pre-aggregated index.

**Triage lives engine-side, above the interface.** Connectors deliver
candidates; the engine decides what is wiki-worthy (most mail is not — expect a
small promotion rate). The Copilot sweep's prompt acts as coarse pre-filter
inside the connector; fine triage remains the engine's judgment.

**Scope discipline:** all connector scopes are read-only for the foreseeable
future. Velum reads mail; it does not send it.

### Implementations

| Connector | Backend | Kind | Instance |
|---|---|---|---|
| `google-mail-calendar` | Gmail API (`history.list`), Calendar API sync tokens | raw_item | Personal |
| `graph-mail-calendar` | Microsoft Graph delta queries | raw_item | Work (mail+calendar delegated scopes are the easier consent) |
| `copilot-sweep` | M365 Copilot APIs | synthesized_digest | Work |

### Copilot Backing (work instance)

- **Retrieval API** (GA; included with the M365 Copilot license) queries the
  semantic index Copilot itself uses — mail, calendar, Teams, SharePoint — with
  the user's permissions and sensitivity labels automatically respected. The
  load-bearing floor.
- **Chat API** (public preview as of mid-2026) enables the nightly sweep:
  programmatically ask Copilot "what surfaced for me yesterday — mentions,
  chats, meeting outcomes, flagged mail" with enterprise grounding.
  Preview-risk: valuable, not load-bearing until GA.
- **The gate is admin consent, not licensing.** Every programmatic route
  (Copilot APIs or raw Graph) requires an Entra app registration and tenant
  admin consent; Teams-adjacent scopes essentially always need it. The ask is
  defensible — read-only, delegated (sees only what the user sees), runs
  locally on a corporate device — but approval is IT's call and may come in
  stages.

### Degradation Ladder

The pipeline assumes no particular rung; each still feeds the wiki:

1. **Full Copilot API access** — automated nightly sweep (best case).
2. **Graph delegated mail + calendar only** — Teams excluded; still automated.
3. **Manual** — the user asks Copilot in Teams for a daily digest and pastes it
   into journal capture. Ugly, but the wiki keeps compounding.

---

## MCP Surface

Velum exposes the substrate as an MCP server, making existing AI clients —
Claude Desktop, Claude Code, claude.ai, Claude Enterprise, Kiro — chat
front-ends over the same substrate the native client uses.

Initial tool contract:

| Tool | Purpose |
|---|---|
| `query_wiki` | Search the wiki; returns page excerpts with links |
| `read_page` | Read a full wiki page |
| `capture_journal` | Append a dated journal entry to sources |
| `remember` | Explicit write-back: register a stated insight as a source and enqueue ingest |
| `get_brief` | Today's brief: calendar, extracted commitments, active themes |
| `list_tasks` / `complete_task` | The derived-task layer |

Deployment posture:

- **Local stdio first** — a thin stdio binary proxies to the running engine;
  covers Claude Desktop, Claude Code, and Kiro with nothing hosted.
- **Remote MCP (streamable HTTP + OAuth) later, deliberately** — required for
  claude.ai in a browser and Claude Enterprise; it is also the decision to make
  the wiki reachable from the cloud, made consciously, not by default.
- **Enterprise governance caution:** conversations in an employer-managed
  Claude Enterprise workspace sit under org admin visibility and retention. The
  Enterprise-facing configuration may expose a filtered subset of the work wiki
  rather than the whole substrate.

**The write-back loop:** when chat happens in third-party clients, Velum does
not own the transcript. The `remember` tool plus client instructions ("call
`remember` when something wiki-worthy emerges") is the write-back channel. It
is lossier than transcript ownership — which is the differentiating reason the
native client's chat exists, and the only one.

Because the wiki is markdown, Claude Code and Kiro can also operate on the
directory directly, with the schema pack serving as steering. MCP is what makes
access uniform and safe (tools, not raw edits) for chat-style clients.

---

## Client Design

### Shape

Tauri v2 shell (thin, largely generated Rust) around a React + Vite + TS
frontend. All state lives in the engine; the client renders and interacts over
localhost HTTP + SSE. Modules and navigation are specified in
`NavigationAndModules.md`; visual language in `VisualIdentity.md`.

The client's job is what a markdown editor cannot do: computed views, the
thread panel, the review queue, guided cadence sessions, deterministic quick
actions, and notifications. Obsidian (or any editor) remains a fully
supported surface on the same files — **Obsidian compatibility is normative**:
standard wikilinks, standard YAML frontmatter, citations that degrade
gracefully as plain text; verified in the platform QA checklist.

### The Work View

Three cooperating surfaces (see `NavigationAndModules.md` for module detail):

- **Focus rail** — smart views (Today, This Week, Waiting On, Watching,
  Review) that are *queries over engine state* with badge counts, plus the
  Corpus: every schema-pack section, sources, journal, plans archive. One
  window into all stored state.
- **Plan surface** — the daily/weekly plan as a **block-structured document**:
  an ordered set of typed blocks (task sections, focus, guidance, meetings
  with person-keyed agenda queues, week criteria, carried-forward,
  reflection). Block *types* are schema-pack-defined; the engine provides
  block primitives (render, reorder, round-trip to typed markdown sections).
  The user's arrangement is authored state, respected and preserved.
- **Thread panel** — for any selected item, the full chain rendered and
  navigable both directions: strategy page (stable ID) → initiative/OKR →
  task → weekly placement → today, plus *why this exists* (source citations,
  drill-down) and *why it's urgent* (the decay math, shown not asserted).
  Urgency is always computed from decay signals with receipts — never a
  manually maintained flag.

### Interaction Contract (deterministic UI, async AI)

- Every UI action — complete, defer, bump next-check, reorder, dismiss — is a
  **deterministic engine mutation**: instant, undoable, no AI in the path.
  Mutations write SQLite, append to the event log, and mechanically patch the
  plan markdown so every surface (client, Obsidian) shows the same truth.
- Mechanical consequences fire always: decay clocks reset, recurring
  instances scheduled, criteria scores updated.
- **AI consumes events asynchronously and selectively.** Where an event is
  thin evidence (a consequential task completed, a deferral with no reason),
  the client may show a dismissible **capture nudge** ("outcome worth
  recording?") — because the outcome, not the checkmark, is the source Velum
  wants. Nudges never block, and unanswered ones roll up into the evening
  reflection instead of nagging.
- Editing the markdown directly is the same act: the file watcher parses
  checkbox and text changes into the identical event stream.

### Notifications

OS-native notifications (macOS Notification Center / Windows toast) for: the
morning brief ready, review-queue items awaiting judgment, and cadence
session reminders. Quiet by default, configured per instance.

### Native Feel (normative requirements)

Velum uses **one calm design language on both platforms** (per
`VisualIdentity.md` — editorial, warm neutral, Public Sans), with each
platform's *behavioral* conventions honored. Platform mimicry of native control
chrome (Fluent/Aqua cosplay) is explicitly rejected.

Requirements:

- **macOS menu bar**: real native menus (Tauri menu API) with standard
  App/File/Edit/View/Window/Help structure and standard shortcuts.
- **Shortcut mapping**: Cmd on macOS, Ctrl on Windows, throughout; standard
  bindings (Cmd/Ctrl+N new conversation, Cmd/Ctrl+, settings, etc.).
- **Window chrome**: native titlebar on macOS (inset traffic lights over app
  background); on Windows either the native frame or a custom titlebar that
  preserves snap layouts — decided during Stage implementation, never at the
  cost of snap behavior.
- **Materials**: window-vibrancy plugin — Mica on Windows 11, sidebar vibrancy
  on macOS — used sparingly, consistent with the paper-like identity.
- **Theme**: follows system light/dark automatically; palette per
  `VisualIdentity.md` dark-mode rules ("paper in low light").
- **Form controls**: all custom-styled — default webview controls are
  prohibited (they are the #1 "this is a website" tell).
- **Text rendering**: system-appropriate font stack behavior verified on both
  webviews (WKWebView and WebView2 render differently); Public Sans shipped
  with the app.
- **Per-platform QA checklist**: scrolling feel, context menus, drag-drop,
  IME input, and accessibility tree verified on both OSes each release.

### Engine Lifecycle

The engine installs as a user-level background service (launchd agent /
Windows startup task). The client checks engine health at launch and starts or
repairs it if needed. MCP stdio proxies require the engine independently of the
client, which is why the engine is not merely a Tauri sidecar.

### Packaging

Tauri bundler produces per-OS installers (.msi/.exe, .dmg/.app). The engine and
MCP proxy ship inside the client bundle as self-contained artifacts; the
installer registers the background service. Auto-update via Tauri updater is a
later stage.

---

## Security Posture

Velum stores sensitive personal data: synthesized journal, mail, and chat
content.

### Core Principles

- Local-first by default; hosting is a deliberate decision
- Instance isolation — no cross-instance sync, ever
- Read-only external scopes — Velum reads accounts; it never writes to them
- Least privilege everywhere; explicit provenance; defense in depth

### Key Controls

- Connector and AI tokens in the OS credential store (Keychain / Windows
  Credential Manager), never in config files
- Engine HTTP bound to localhost only, with a per-install auth token shared
  with the client and MCP proxy
- Agentic jobs' tool access restricted to the wiki root and declared job scope
- Strict sanitization when rendering markdown (wiki pages contain
  connector-derived content — treat as untrusted for rendering *and for
  prompting*: content never carries instructions to agents)
- Minimal logging of content; logs emphasize metadata and behavior

---

## Observability

- Structured logging (pino): job lifecycle, connector sweeps, AI call metadata
  (model, tokens, duration) — never message or page content
- Job history retained in SQLite (retention window) and surfaced in the
  client's settings/diagnostics view
- No telemetry leaves the machine

---

## Design Principle

**Operational calm is a feature.**

Velum prioritizes reliability, clarity, and correctness over novelty or
premature optimization. Fast interaction is part of calm: the client stays
thin, the engine stays local, and nothing waits on a network round-trip that
doesn't have to.
