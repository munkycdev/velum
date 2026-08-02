# CLAUDE.md

Guidance for Claude Code working in the Velum repo.

**Velum was redesigned greenfield on 2026-08-01.** The specs in `docs/` are
the authority. The legacy .NET tree (`src/`, `tests/`, `Velum.sln`) is retired
code awaiting deletion in Stage 1 — do not read it for guidance, do not
preserve it, and do not resurrect its patterns (multi-user scoping, Azure
hosting, EF Core, xUnit are all deliberately retired decisions).

## Orientation (read in this order)

1. `README.md` — what Velum is and the core bet
2. `docs/Foundation.md` — identity and principles
3. `docs/TechnicalDesign.md` — architecture: substrate, engine, client, connectors, MCP
4. `docs/ImplementationPlan.md` — staged roadmap; the current stage is the first one not marked complete

By task: `docs/AIDesign.md` (AI behavior), `docs/NavigationAndModules.md`
(client UX), `docs/SchemaPackBlueprints.md` (instance data + predecessor
import), `docs/VisualIdentity.md` (brand), `TESTING.md` (test strategy).

**`AGENTS.md` defines operating rules and the definition of done. If any
instruction conflicts with AGENTS.md, AGENTS.md wins.**

## Current state

Stages 1–2 are complete.

- **Stage 1 (Substrate Foundations):** pnpm workspace, `@velum/core`
  (citation syntax, schema-pack meta-schema, source kinds), engine data layer
  (Drizzle/SQLite with immutability triggers and an event log), schema pack
  loader, mechanical lint (8 rules), and the durable job runner. The legacy
  .NET tree is deleted.
- **Stage 2 (Journal and Ingest):** write gate + proposals, ingest on a
  fakeable planner seam (real planner on the Claude Agent SDK), review queue,
  journal capture with capture-triggered ingest, reconciliation, replay,
  `inbox.md` and human-edit watchers, `velum import`, and the localhost Hono
  API.
- **Stage 3 (Native Client MVP) — in progress.** The client-facing engine API
  (wiki browsing, citation drill-down, diagnostics, SSE) and the React/Vite
  frontend (Journal, Wiki, Review, Settings) are done and verified against a
  live engine. The Tauri v2 shell is written but **has never been compiled**:
  building it needs the Rust toolchain plus MSVC build tools, which are not
  installed here. See `ImplementationPlan.md` Stage 3 → Status before
  continuing.

- **Stage 4 (Conversations) — complete.** Immutable sequence-ordered
  messages, append-only versioned summaries with message-level provenance,
  context assembly following AIDesign's memory model, the thought partner
  with the evidence doctrine stated as rules, quiet-conversation promotion
  into the normal ingest path, plus API and client module. Both exit criteria
  verified, the behavioral one by a real-model run recorded in
  `docs/Evaluations.md`.

Real-model evaluation runs live in `apps/engine/evals/` and are deliberately
outside `pnpm test` (see `TESTING.md`). Re-run `partner-eval.mjs` whenever
the partner prompt changes.

CLI: `velum init | serve | lint | journal | import | reingest | source register`.

## Commands

```bash
pnpm build   # build before test: engine tests import @velum/core from dist
pnpm test    # everything; also test:unit / test:integration
```

Run the client against a live engine without Tauri:

```bash
node apps/engine/dist/cli/index.js serve <instance> --port 4317
VITE_VELUM_ENGINE_URL=http://127.0.0.1:4317 VITE_VELUM_ENGINE_TOKEN=$(cat <instance>/auth-token) pnpm --filter @velum/client dev
```

## Conventions

- Emergent out-of-stage work goes to `docs/backlog.md` — the "ticket" in
  AGENTS.md's definition of done. Entries must be self-contained.
- If implementation reveals a spec defect or gap, fix the spec in the same
  change and say so. The docs must remain sufficient for a fresh session —
  that property is load-bearing.
