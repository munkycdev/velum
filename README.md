# Velum

Velum is a calm, trust-oriented **personal memory, sense-making, and operations
system**.

It compiles your conversations, journals, and working life into a maintained,
evidence-backed body of understanding — a wiki that an AI keeps healthy on your
behalf — and uses that understanding to be a genuine thought partner and to
help you run your days.

Velum is not an AI oracle, not a resume generator, and not a task manager. It
is a **place to think**, with structure that compounds over time.

> **2026-08-01:** Velum was redesigned greenfield around the wiki knowledge
> substrate (adapted from Karpathy's "LLM Wiki" pattern) on a new stack. The
> prior .NET implementation is retired; specs in `docs/` describe the current
> design. The project is in the spec/implementation-start phase.

---

## The Core Bet

Knowledge should be **compiled once and maintained**, not re-derived on every
question — and not left to rot the way notes systems always rot.

- **Sources** (immutable): conversations, journal entries, and what surfaced in
  your mail, calendar, and chat. Captured once, never modified.
- **The Wiki** (derived, maintained): markdown pages — themes, people,
  projects, canon — synthesized across sources. Every claim cites its
  evidence. Any page can be regenerated from its receipts.
- **The Schema Pack** (configuration): per-instance rules for what pages exist
  and how they're maintained. The engine is generic; instances are data.

An AI maintainer runs the substrate through bounded jobs — ingest, lint,
brief — behind a write gate. It never free-edits, and the rules that matter
(provenance, structure, links) are enforced by code, not by model attention.
That is why this system withstands AI drift where markdown-and-prompts systems
don't.

---

## What You Get

- **A native desktop client** (Windows + macOS, Tauri): journal capture, a
  browsable wiki with drill-down receipts, grounded chat, a review queue, and
  a daily brief — fast and lightweight by design.
- **A thought partner with real memory**: chat grounded in your compiled
  understanding, citing its evidence, refusing to improvise.
- **Your other AI tools, connected**: Claude Desktop, Claude Code, claude.ai,
  Claude Enterprise, and Kiro plug in over MCP and share the same substrate.
- **The day, grounded**: a morning brief and derived commitments — every line
  traceable to the source that justified it.
- **Isolated instances**: develop once, deploy per context (a personal
  instance and a work instance that never touch). Local-first; nothing is
  hosted unless you decide it should be.

---

## Architecture at a Glance

```
apps/engine        — TypeScript service: SQLite, job runner, connectors, AI, MCP server
apps/client        — Tauri v2 app (React + TS): Today, Journal, Conversations, Wiki, Review
packages/core      — shared domain: citation syntax, schema-pack types, source kinds
docs/              — the specs (start with Foundation.md)
```

- **Engine**: Node + TypeScript, SQLite (Drizzle), unified/remark for
  mechanical lint, Claude Agent SDK for agentic jobs, official MCP TS SDK.
  Runs as a user-level background service.
- **Client**: Tauri v2 — system webview, single-digit-MB, sub-second launch —
  with one calm design language on both platforms and each platform's
  behavioral conventions honored (see `docs/TechnicalDesign.md`).
- **AI provider**: configuration, not code — Anthropic direct on a personal
  instance, an employer-sanctioned provider (e.g. Bedrock) at work.

---

## The Documents

| Doc | What it owns |
|---|---|
| [`docs/Foundation.md`](docs/Foundation.md) | Identity, principles, canonical concepts |
| [`docs/TechnicalDesign.md`](docs/TechnicalDesign.md) | Architecture: substrate, engine, client, connectors, MCP, security |
| [`docs/AIDesign.md`](docs/AIDesign.md) | AI behavior: maintainer + thought partner, evidence doctrine |
| [`docs/ImplementationPlan.md`](docs/ImplementationPlan.md) | Stages; MVP = Stages 1–4 |
| [`docs/NavigationAndModules.md`](docs/NavigationAndModules.md) | Client navigation and modules |
| [`docs/SchemaPackBlueprints.md`](docs/SchemaPackBlueprints.md) | Reference schema packs for the work and personal instances |
| [`docs/VisualIdentity.md`](docs/VisualIdentity.md) | Logo, color, typography system |
| [`AGENTS.md`](AGENTS.md) | Operating rules for AI coding agents in this repo |
| [`TESTING.md`](TESTING.md) | Testing strategy and definition of done |

---

## Project Status

| Stage | Description | Status |
|-------|-------------|--------|
| 1 | Substrate Foundations (workspace, SQLite, schema pack, mechanical lint, job runner) | **Complete** (2026-08-01) |
| 2 | Journal and Ingest (Agent SDK, write gate, review queue) | **Complete** (2026-08-01) |
| 3 | Native Client MVP (Tauri, Windows + macOS) | In progress — frontend + engine API done; Tauri shell needs a Rust toolchain to build |
| 4 | Conversations (grounded chat, evidence-safe summaries) | Built — one criterion awaits a real-model evaluation run |
| 5 | MCP Server (Claude Desktop / Claude Code / Kiro) | Not started |
| 6 | Maintenance (AI lint) | Not started |
| 7 | Source Connectors (Google, Graph, Copilot) | Not started |
| 8 | Brief and Derived Tasks | Not started |

---

## Working With AI Agents

This repository is designed to be built and maintained by AI coding agents.

Before making changes, **read `AGENTS.md`**. If an instruction conflicts with
`AGENTS.md`, AGENTS.md wins.

---

## License

License information will be added later.
