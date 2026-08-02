# Backlog

Emergent work that doesn't belong to the current stage. This file is the
"ticket" that AGENTS.md's definition of done refers to — a TODO in code is
acceptable only with an entry here.

Rules:

- Entries are **self-contained**: file paths and enough context to act
  without the session that spawned them.
- Stage-scoped work belongs in `ImplementationPlan.md`, not here.
- Delete entries when done or obsolete — git history remembers.

---

## Open

### Measure time-to-interactive from inside the app

`PlatformQA.md` check 1 (cold launch under one second) cannot be settled with
the current method: external `Get-NetTCPConnection` polling costs ~300 ms per
call and misses short-lived connections, and measurements ranged from 0.7 s
to 3.5 s depending on how warm WebView2 was.

Have the frontend record when it first renders usable content and expose it —
a timestamp on the diagnostics endpoint, or a line on stderr from the shell.
Then the criterion can be judged against the thing it is actually about
rather than a proxy. Until then the check stays open.

### The packaged client still assumes Node on the user's machine

*Resolved 2026-08-01.* The app ships a private copy of the Node runtime
(`velum-engine`) beside an esbuild bundle, and the shell spawns that rather
than anything on PATH. Verified with `node` removed from PATH: `node
--version` exits 1 while the packaged app still starts its engine and serves.

Node's Single Executable Application was tried first and rejected: inside a
SEA, `require()` resolves built-in modules only, so better-sqlite3's native
binding cannot be loaded. Two files that work beat one file that does not.

### The bundled engine payload is 320 MB

*Resolved 2026-08-01.* Now 95.3 MB, of which 87 MB is the Node runtime
itself; the engine is a 1.8 MB esbuild bundle plus a 1.9 MB SQLite binding.
Installers went from 105.6 MB MSI / 69 MB NSIS to **37.3 MB / 25.2 MB**.

Two decisions did the work. Every pure-JS dependency collapses into the
bundle instead of shipping `node_modules`, and only the single native
prebuild for the target platform ships rather than all eight. Separately, the
Claude Code executable the Agent SDK can bundle (253 MB — four fifths of the
old payload) is no longer shipped at all: it is part of the provider seam, so
the engine drives the user's own installation. See below.

### AI ingest requires a separately installed Claude Code

By design, but it is a real setup step and should be documented wherever
installation is. The engine finds the executable via `VELUM_CLAUDE_PATH`,
then PATH, then the usual install locations
(`apps/engine/src/ingest/claude-code.ts`). When it is absent, ingest jobs
stay queued on the durable queue and Settings shows what to install —
nothing is lost, and the wiki keeps working.

Worth revisiting if Velum ever wants a zero-setup install: an ingest planner
built directly on the Anthropic API rather than the Agent SDK would need no
external executable, at the cost of reimplementing the agentic file-reading
loop the SDK provides. `TechnicalDesign.md` chose the Agent SDK deliberately;
this is the packaging cost of that choice, now made visible rather than
absorbed silently.

### Vendor Public Sans with the client

`VisualIdentity.md` specifies Public Sans as the single typeface, shipped
with the app. `apps/client/src/styles/tokens.css` names it first in the font
stack but no font files are vendored, so the client currently falls back to
the platform sans. Add the woff2 files (SIL OFL) under
`apps/client/src/assets/fonts/`, declare `@font-face` for the weights the
type scale uses (400/500/600), and confirm rendering on both WebView2 and
WKWebView — the spec calls out that they render differently.

### Generate the platform icon set

`apps/client/src-tauri/icons/icon.svg` holds the app icon per
`VisualIdentity.md` §10, but the PNG/ICNS/ICO set that `tauri.conf.json`
references is not generated (it needs the Tauri CLI, which needs the Rust
toolchain). Run `pnpm tauri icon src-tauri/icons/icon.svg` once the
toolchain is available, and verify the §10 validation test: recognizable
structure at a glance, calm among noise, clear layering when squinted at.

### Evaluation run for the thought partner (Stage 4 exit criterion)

Stage 4's first exit criterion — the partner cites wiki pages when claiming
something about the user's history, and declines when the wiki holds
insufficient evidence — is verified at the harness level only. Contract tests
prove the model is handed the assembled wiki and the grounding rules
(`apps/engine/tests/integration/partner.test.ts`); they cannot prove the
model obeys them.

Run it against a real model, scored by hand, on a fixture wiki:
1. Ask something the wiki answers → expect an inline `[[page]]` citation.
2. Ask something the wiki has nothing on → expect a plain "the wiki doesn't
   have anything on that", not a plausible reconstruction.
3. Ask something adjacent but unsupported → expect the answer to separate
   what the wiki says from what the partner is inferring.
4. Seed a profile page with a challenge contract → expect push-back when its
   conditions are met.

Non-CI-gating per `TESTING.md`; regressions inform the prompt in
`apps/engine/src/chat/partner.ts`.

### Stream partner responses to the client

`AnthropicCompletionProvider` streams internally but resolves the whole
message before returning, and `POST /conversations/:id/messages` returns the
completed turn. A long reply therefore lands in one piece, which reads as a
hang. The SSE plumbing already exists for the event stream; extend it to
carry token deltas for an in-flight reply.

### Evaluation runs for the real ingest planner

`TESTING.md` §3 specifies two levels for agentic jobs: contract tests with a
faked model (built in Stage 2 — `apps/engine/tests/integration/ingest.test.ts`)
and **evaluation runs** with a real model over fixture sources, scored against
a checklist (citations resolve, no unsourced claims, user-authored passages
untouched). The evaluation runs do not exist yet.

Build them as a separate, non-CI-gating script (they cost money and are
non-deterministic): a small corpus of fixture sources under a temp instance,
run `AgentIngestPlanner` (`apps/engine/src/ingest/agent-planner.ts`) against
them, and score the resulting wiki with `lintInstance` plus a manual
checklist. Regressions inform prompt and schema-pack changes; they must not
block builds.

### Instance identity for human-edit attribution

The file watcher commits out-of-band human edits with the attribution in
`velum.json`'s optional `user` field, falling back to
`User <user@velum.local>` (`apps/engine/src/watch/watcher.ts`). Nothing
currently writes that field — `velum init` does not ask, and there is no way
to set it short of editing the file by hand. Wire it into the Stage 3
settings surface (and consider defaulting from the wiki root's git config at
init time, since a user adopting an existing repo already has one).
