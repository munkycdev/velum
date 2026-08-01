# Velum – Navigation & Modules

> **Revised 2026-08-01 (greenfield).** Modules are redefined around the wiki
> substrate and the native client. The original Profile, Experience, and
> Understanding modules are no longer navigation destinations of their own:
> Profile and Experience are schema-pack page types, and Understanding *is*
> the Wiki module. The original Search module (opportunities, pipeline,
> interview prep) is likewise schema-pack vocabulary — a personal instance may
> define those page types during a career transition — not engine navigation.

## Purpose

This document defines the native client's **navigation structure and core
modules**, grounded in how people actually think, reflect, and run their days.

Velum is not organized around outputs or workflows. It is organized around
**memory, context, and reflection** — with one operational surface for the day
at hand.

---

## Core Navigation Model

The client's navigation reflects a simple daily rhythm:

* What's in front of me today?
* Let me get this out of my head.
* Let me think this through.
* What does my accumulated understanding say?
* What is the system asking me to check?

The system never requires users to configure themselves before receiving
value. Every module works from day one and gets richer as the wiki compounds.

---

## 1. Today (the Work view)

### Purpose

The operational surface: the day, grounded in evidence, with the lines from
strategy to action made visible.

### Structure

Three cooperating surfaces (technical contract in `TechnicalDesign.md`):

* **Focus rail** — smart views as queries with counts (Today, This Week,
  Waiting On, Watching, Review) plus the Corpus: every schema-pack section,
  sources, journal, and the plans archive. The consolidated window into all
  stored state; Obsidian remains valid on the files beneath.
* **Plan surface** — the daily plan as a block-structured document: task
  sections in the user's arrangement, focus, guidance-from-the-wiki (cited),
  meetings with person-keyed agenda queues, week criteria with running
  score, carried-forward. Block types come from the schema pack.
* **Thread panel** — select anything, see the whole line: problem → OKR →
  task → weekly placement → today, plus *why this exists* (receipts) and
  *why it's urgent* (computed decay, shown). Both directions navigable — from
  a task up to strategy, from a problem page down to everything serving it.

### Interaction

Deterministic and keyboard-first: complete, defer, bump, reorder — instant
engine mutations, never AI-gated. Capture nudges appear only where an event
is thin evidence, and never block. Urgency is computed from decay signals
with receipts; there are no manual priority flags to maintain.

### Mental Model

**"What's actually on my plate, why it exists, and why now."**

Today observes and reminds; it does not manage. No streaks, no urgency
theater, no engagement mechanics. Borrowed from good to-do systems: smart
views, dates, quick capture, keyboard flow. Deliberately not borrowed:
manual priorities, orphan tasks, list gardening, gamification.

---

## 2. Journal

### Purpose

Fastest possible capture. The front door for raw thought.

### What Lives Here

* A capture box and today's entries
* Recent journal history

### Behavior

* An entry is captured in seconds and becomes an immutable source; ingest
  integrates it into the wiki in the background
* No required structure, tags, or titles — dump first, shape later

### Mental Model

**"Get it out of my head; Velum will file the meaning."**

---

## 3. Conversations

### Purpose

The primary thinking space: AI-assisted dialogue where messy, unfinished
thought is encouraged.

### What Lives Here

* Conversation threads (nullable titles; messages immutable once sent)
* The thought partner, grounded in the wiki per `AIDesign.md`
* Evidence-safe summaries with drill-down to the exact messages used

### Relationship to the Wiki

Quiet conversations become sources; their insights flow into wiki pages with
citations back to specific messages. Chat here is also the only surface where
Velum owns the full transcript — external MCP clients contribute through
`remember` instead.

### Mental Model

**"This is where I think in writing — with a partner who has actually read my
wiki."**

---

## 4. Wiki

### Purpose

Accumulated understanding, browsable. This is the system's heart.

### What Lives Here

* The derived pages — whatever the instance's schema pack defines: themes,
  people, projects, canon, profile, experiences; or stakeholders,
  initiatives, decisions, commitments
* Wiki-links between pages; citations rendering as drill-down links to
  sources
* Page history via git (how understanding evolved)

### Key Characteristics

* Entirely derived from evidence — an unsourced claim is a defect
* Editable: user-authored passages are marked and never rewritten by ingest;
  user corrections are themselves sources the system reconciles to

### Mental Model

**"What seems to be true, based on everything I've said and done — with
receipts."**

---

## 5. Review

### Purpose

The human half of the write gate.

### What Lives Here

* Proposed integrations the maintainer wasn't confident enough to auto-apply
* Lint findings (contradictions, staleness) awaiting a human call
* Diff-style inspection; approve or reject

### Mental Model

**"The system did the bookkeeping; these few items want my judgment."**

Review should be a short, occasional visit — if it grows demanding, triage
and confidence thresholds are mistuned, and that is a defect.

---

## 6. Guided Cadence Sessions

### Purpose

The rituals that keep human judgment in the loop, as interactive flows — not
background jobs and not free-form chat.

### What Lives Here

* **Morning planning** — review the composed plan, adjust the arrangement,
  confirm the focus; minutes, because the candidate set is already computed
  and integrated (capture-triggered ingest means there is no backlog to
  process first).
* **Evening reflection** — walk the day's event log together: completions
  worth capturing, deferrals worth a note, review-queue items wanting
  judgment; ends with "captured."
* **Weekly review** — approve and freeze next week's plan with success
  criteria; score last week's; review decay findings that accumulated.

Sessions are invoked from the client (with gentle OS notifications on
cadence), driven by the engine's computed state, and conversational where
judgment is needed. Skipping one degrades nothing structural — integration
already happened; sessions are where *judgment* is applied, not where
bookkeeping catches up.

### Mental Model

**"The system did the bookkeeping continuously; the ritual is where I think."**

---

## 7. Settings & Diagnostics

### Purpose

Instance configuration and operational calm.

### What Lives Here

* Instance identity: wiki root, git remote, schema pack
* Connectors: accounts, scopes (read-only, stated plainly), sweep schedules,
  cursor state
* AI provider configuration and usage metadata (model, tokens)
* Wiki health (mechanical lint report), job history, engine status
* MCP client setup (Claude Desktop, Claude Code, Kiro)

### Mental Model

**"The engine room — visible, quiet, and honest."**

---

## Design Principles Reinforced by This Structure

* Thinking precedes structure
* Memory precedes output
* Meaning emerges over time — and is maintained, not just accumulated
* AI acts as a partner and a maintainer, never an author or an authority
* Users are never punished for messiness
* The operational layer stays in the sense-making register

---

## Foundational Principle

**Dump first. Shape later. Understand slowly. Keep it maintained.**

Velum exists to make reflection safe, cumulative, and useful over time.
