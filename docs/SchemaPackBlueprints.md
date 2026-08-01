# Velum – Schema Pack Blueprints

**Adopted 2026-08-01.** Reference blueprints for the two initial instances.
These are *data designs*, not engine features — everything here lives in each
instance's `schema/` directory, per the prime directive. The work blueprint is
distilled from the predecessor Kiro-based leadership operating system, whose
ontology was proven in daily use; its content imports as seed material
(steering → schema pack; documents → user-authored pages + historical
sources).

---

## Work Instance ("leadership operating system")

### Page types

| Section | Page type | Notes |
|---|---|---|
| `problems/` | Problem statement | Carries a **stable domain ID** (e.g. `9.1`) from the domain taxonomy; decomposition list; every claim cited |
| `strategy/` | Intervention tiers, narratives, OKRs | OKRs carry roll-up tags (e.g. `RDQ-KR1`) referencing the upstream org OKR set |
| `stakeholders/` | Person / team page | Role, relationship, accountabilities; feeds meeting blocks |
| `people/` *(private class)* | Observations, 1:1 queues | Sensitivity: `private`; agenda queues keyed by person |
| `operating-models/` | Model page | RASCI-style accountabilities; `publishable` class |
| `programs/` | Program page | Outcomes, OKR alignment, problem mapping via stable IDs |
| `canon/` | Leadership principles, voice, challenge contract | Feeds guidance blocks and the thought partner |

### Stable ID taxonomy

A domain taxonomy (the predecessor's 15-domain RASCI numbering) declared in
the schema pack. Problem statements, tasks, tracker items, and program pages
reference domains by ID; mechanical lint verifies every referenced ID exists.
One numbering system, no mapping tables.

### Task conventions

Action states per `TechnicalDesign.md`, with work-instance semantics:
delegations carry owners and check cadences; expectations carry audiences and
reinforcement tracking; asks are keyed to the person who asked (skip-level
asks surfaced with aging). Decay thresholds tuned here (e.g. delegated
unchecked > 7 days → brief).

### Plan block types

`focus` · `guidance` (composed from canon/narratives, cited) · `meetings`
(calendar + 1:1 agenda queues) · `tasks` (sectioned: Ron-aligned,
time-sensitive, delegated check-ins, skip-level, if-time-allows) ·
`criteria` (weekly success criteria + score) · `carried-forward` ·
`reflection` (evening).

### Sensitivity classes

`publishable` (operating models, programs — shareable with team/leaders) ·
`internal` (default) · `private` (people observations, performance context,
1:1 prep). Lint rule: person-performance content only in `private` pages.

### Predecessor import plan

The work instance bootstraps by importing the live Kiro leadership repo at
cutover. **Import from the live repo at migration time — any snapshot copied
around during design (e.g. the two-week-old copy used to derive this
blueprint) is reference material, never import material.**

Flow (`velum import <dir>`):

1. Every file registers as an immutable **imported source** (kind:
   Imported), including `private/` — sensitivity class assigned by path
   mapping during import.
2. **Bootstrap ingest** builds the wiki from those sources: operating
   models, problem statements, OKRs, narratives → user-authored pages
   (marked as such, citing their originating import); status tracker,
   weekly/daily plans, activity log, closed items, unstructured → evidence
   sources only.
3. `.kiro/steering/` maps to the schema pack, not the wiki: working-with-*
   → profile/canon pages + challenge contract; working-cadence → cadence
   session config; org context → stakeholder pages.
4. Task extraction runs over the imported tracker: rows → action-state tasks
   with citations into the imported source (delegations keep owners and
   last-checked; asks keep their asker).
5. Domain-ID taxonomy and OKR tags import verbatim — mechanical lint
   validates them immediately.

Cutover discipline: keep the Kiro system live until the import stage is
ready; freeze it (final commit), import, verify (lint clean + spot-check
threads), then switch daily use to Velum. The old repo's git history remains
the pre-Velum archaeology; it is not replayed.

---

## Personal Instance

### Page types

`themes/` · `people/` · `projects/` · `experiences/` · `profile/` (values,
goals, tone, challenge contract) · `canon/` · `journal/` (sources).

### Plan block types

`focus` · `meetings` · `tasks` · `reflection` · `themes-active` (what the
wiki noticed lately, cited). Lighter than the work pack by design.

### Notes

- Connectors: Google mail/calendar; Anthropic direct provider.
- Decay thresholds gentler; no publishable class needed initially (nothing
  exported).

---

## Schema Pack Versioning

- The pack carries a version and a `CHANGELOG.md` — structural changes to the
  system are recorded separately from content changes (which git already
  tracks per page).
- On pack change, mechanical lint re-validates the whole wiki against the new
  schemas; violations surface in Review as migration work, and ingest/lint
  jobs always read the current pack at job time.
- Pack edits are user-approved changes (they redefine the instance); agents
  propose pack amendments through the same review gate as low-confidence
  ingest.
