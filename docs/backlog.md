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

### The packaged client still assumes Node on the user's machine

The Tauri shell starts the engine with `node engine/cli/index.js`
(`apps/client/src-tauri/src/engine.rs`, `spawn_engine`). That is fine for
development and wrong for the Stage 3 exit criterion "a non-developer could
install and use journal → review → wiki end to end" — a non-developer has no
Node, and the app would fail at first launch with nothing to act on.

Options, roughly in order of preference: build the engine into a Node
single-executable application and ship it as a Tauri sidecar; bundle a
private Node runtime in the app; or port the engine's entry point to a
compiled binary. Whichever is chosen must also carry `better-sqlite3`'s
native binding for each target platform.

`apps/client/scripts/bundle-engine.mjs` now installs the engine's production
dependencies into the staged tree, so the bundled engine does start — but it
starts by invoking whatever `node` happens to be on PATH. Until that is
removed, the produced installers are developer-only.

### The bundled engine payload is 320 MB

Measured on 2026-08-01: `velum.exe` is 4.2 MB — Tauri delivering exactly what
`TechnicalDesign.md` promises — but the staged engine tree is 320.7 MB,
producing a 69 MB NSIS installer and a 105.6 MB MSI. Nearly all of it is
`node_modules` installed verbatim by `bundle-engine.mjs`.

Bundle the engine with esbuild into a single file and ship only that plus
`better-sqlite3`'s `.node` binding, rather than the dependency tree. This
pairs naturally with the Node-runtime work above — both are about turning the
engine into one shippable artifact — and it will also cut first-launch time,
which today is dominated by scanning and paging a large unsigned payload.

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
