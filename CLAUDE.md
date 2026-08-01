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

Pre-implementation. Stage 1 (Substrate Foundations) is next. Executing a
stage means the stage's Scope in `ImplementationPlan.md` is your instruction
packet — see AGENTS.md scope modes. Stage 1 explicitly authorizes deleting
the legacy tree (git history preserves it).

## Commands

pnpm workspace (exists after the Stage 1 scaffold):

```bash
pnpm build
pnpm test
```

## Conventions

- Emergent out-of-stage work goes to `docs/backlog.md` — the "ticket" in
  AGENTS.md's definition of done. Entries must be self-contained.
- If implementation reveals a spec defect or gap, fix the spec in the same
  change and say so. The docs must remain sufficient for a fresh session —
  that property is load-bearing.
