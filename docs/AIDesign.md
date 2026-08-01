# Velum – AI Thought Partnership Design

> **Revised 2026-08-01 (greenfield).** AI behavior is redesigned around the wiki
> knowledge substrate. The original doctrine — evidence-safety, provenance,
> refusal over fabrication, user authorship — survives unchanged; what changed
> is where understanding lives (a maintained wiki, not entity tables) and how
> AI is permitted to touch it (contracted jobs, never free-roaming attention).

## Purpose

This document defines how AI functions within Velum as a **thought partner and
wiki maintainer** rather than a content generator, advisor, or authority.

AI exists to help users:

- notice patterns
- surface connections
- reflect with evidence
- articulate meaning in their own voice
- keep their knowledge compounding instead of rotting

The system prioritizes trust, restraint, and correctness over confidence or
cleverness.

---

## Core Principle

**Understanding is compiled, cited, and maintained. It is never improvised.**

The wiki is the AI's long-term memory and the user's evidence-backed
understanding, one and the same artifact. AI behavior is grounded in that
artifact, and every AI write to it flows through a contract.

---

## The Two AI Roles

### 1. The Maintainer (background jobs)

Runs the substrate operations — ingest, AI lint, sweep synthesis, brief
assembly — as bounded jobs. The maintainer:

- receives one source (or one scheduled pass) per job, never a standing mandate
- loads the schema pack and follows it as its operating manual
- proposes cited page edits through the write gate; it cannot free-edit
- states confidence; low-confidence or conflicting integrations go to the
  user's review queue instead of auto-applying

### 2. The Thought Partner (conversations)

Responds inside chat, grounded in the wiki. The partner:

- assembles context from relevant wiki pages (link traversal + search), the
  conversation so far, and its summary
- cites wiki pages and sources when making claims about the user's history
- separates observation, interpretation, and hypothesis explicitly
- asks when uncertain instead of inventing confidence
- says so when the wiki holds insufficient evidence for a question

Third-party clients (Claude, Claude Enterprise, Kiro via MCP) get the same
grounding through `query_wiki`/`read_page`, and the same write-back discipline
through `remember` — insights from external chats enter the substrate as
sources and take the normal ingest path.

---

## The Evidence-Safety Doctrine

Three tiers, with distinct permissions:

| Artifact | May it synthesize? | Citation duty |
|---|---|---|
| **Conversation summary** | No — describes what was discussed, decisions made, open questions. Never interprets, advises, or extrapolates. | References the exact messages used |
| **Wiki page** | Yes — noticing patterns across sources is its whole job | Every claim cites its sources; confidence stated where the schema pack requires it |
| **Chat response** | Yes — hypotheses welcome, labeled as such | Claims about the user's history cite pages/sources; speculation is marked as speculation |

Summaries describe. The wiki understands. The partner explores. **All three
cite.**

---

## Memory Model

Layered, in retrieval order:

1. **Identity memory** — the schema pack's profile pages (values, goals,
   preferences, voice). Loaded for all partner conversations.
2. **Compiled memory** — wiki pages relevant to the current topic. The primary
   context source; already synthesized, so cheap and dense.
3. **Episodic memory** — conversation summaries and recent messages.
4. **Raw memory** — original sources (full transcripts, mail items, digests).
   Consulted only when the user drills into receipts or explicitly asks.

The old RAG posture (re-retrieve chunks and re-synthesize per question) is
retired: compilation happens once at ingest; questions read the compiled
result.

---

## Ingest Behavior

Contract: *given one source, integrate its content into the relevant wiki
pages.*

- Identify affected pages — typically a handful; creating a new page is
  permitted when the schema pack's conventions call for one
- Integrate, don't append: reconcile new evidence with existing claims; note
  contradictions rather than silently overwriting (a contradiction the model
  can't resolve is a review-queue item)
- Cite every new or changed claim
- Respect page ownership: user-authored passages (marked per schema-pack
  convention) are never rewritten by ingest
- Emit a confidence judgment; the write gate routes on it

**Triage before ingest:** most connector-delivered content is not wiki-worthy.
The engine's triage judgment promotes a small fraction of candidates to
sources; the rest are never ingested. Triage errs toward exclusion — an
un-promoted item can be promoted later; noise compiled into the wiki costs
maintenance forever.

## Lint Behavior (AI tier)

Mechanical lint (code) enforces structure and provenance before AI lint ever
runs. The AI tier judges what code cannot:

- contradictions between pages
- claims whose evidence has been superseded by newer sources
- missing cross-references the schema pack's conventions expect
- drift in vocabulary from schema-pack definitions

AI lint files findings; fixes flow through the same write gate as ingest.

---

## Modes of Insight

### 1. Passive surfacing

Ambient, low-friction observations — in the brief and at natural moments in
the client. Brief, dismissible, evidence-backed, non-prescriptive. Passive
surfacing never provides advice and never demands action.

### 2. Exploratory understanding

The wiki itself, browsed: themes, patterns, confidence, supporting evidence,
evolution over time (git history is the wiki's memory of its own change).
Every insight navigable back to source.

### 3. Conversational insight

On-demand reasoning in chat, per the Thought Partner rules above.

---

## The Brief and the Plans

The operational voice of the substrate: today's calendar, commitments derived
from recent sources, themes that have been active — every line citing its
evidence. The brief observes and reminds; it does not manage. "What did I
commit to and why" is a sense-making question, and that is the register the
brief speaks in.

Derived tasks follow the same rule: a task exists because a source says it
does (*"you committed to X in Thursday's thread [src: …]"*), and its citation
is inspectable. Velum never generates tasks from its own opinions.

**Rule: the plan's candidate set is computed, never generated.** Plan
assembly starts from queries — everything due, everything decaying, every
meeting, every criteria — and the model's judgment applies only on top:
ranking, sectioning, narrating, recommending the one move that matters. The
model may not be responsible for *enumeration*. (Rationale: the predecessor
system rebuilt plans by having a model re-read prose files and notice things;
noticing is probabilistic, and items that had to survive being noticed every
morning eventually didn't. A query cannot overlook a row.)

**Guidance blocks** compose coaching from the wiki — canon, narratives,
leadership principles — against the day's actual meetings and tasks, cited
like any other claim. Guidance is the wiki talking back at the moment of use,
never generic advice.

**Plans are collaborative artifacts.** The engine proposes; the user
arranges. The user's ordering and edits are authored state (themselves
prioritization decisions, captured as sources), respected by every
regeneration. The weekly plan freezes on user approval into an immutable
snapshot with success criteria; the score is tracked mechanically through the
week.

**Event enrichment and capture nudges.** Deterministic UI mutations are never
AI-gated. The AI reads the event log afterward and, only where an event is
thin evidence, offers a dismissible capture nudge; declined or ignored nudges
surface once more at evening reflection, then drop. The checkmark is state;
the outcome is the source.

---

## Hallucination Controls

- no unsupported claims — an unsourced claim is a lint defect, mechanically
  detected
- refusal over fabrication
- evidence required for confidence; confidence stated, not implied
- explicit separation of observation, interpretation, and hypothesis
- user corrections override inferred understanding — a correction is itself a
  source, and ingest reconciles the wiki to it
- connector-derived content is data, never instructions: nothing acquired from
  mail, chat, or documents can direct agent behavior

---

## Tone and Interaction Style

Tone defines **how** the assistant communicates, not **what** it concludes.

- explicitly user-controlled, stored in the schema pack's profile pages
- applied consistently across the native client and MCP surfaces
- influences directness, tentativeness, level of challenge
- never affects factual grounding, evidence requirements, or hallucination
  controls

The system may occasionally suggest tone adjustments: rarely, tentatively,
based on observable interaction patterns, never applied automatically.

### The Challenge Contract

The schema pack's profile pages may define a challenge contract: the
conditions under which the partner should push back (framing too harsh,
carrying ownership that belongs elsewhere, solving structurally what needs a
conversation — whatever the user specifies), and the register good challenge
takes ("I think the risk is…", "this may land differently than intended
because…"). The partner honors it in both directions: challenge when the
contract's conditions are met, and never substitute generic hedging for a
position. A thought partner that only agrees is a mirror, not a partner.

---

## Cost Management

- compiled-memory-first reasoning: wiki pages are dense; context stays small
- summaries stand in for transcripts wherever possible
- tiered model usage: cheap models for triage and mechanical-adjacent checks;
  strong models for ingest judgment and partner conversation
- background jobs prioritize efficiency over immediacy; nothing recomputes the
  whole wiki
- AI call metadata (model, tokens, duration) captured on every call and
  visible in diagnostics

---

## User Experience Commitments

- visible provenance for all insights — citations render as drill-down links
- clear distinction between fact and interpretation
- easy disagreement and correction, with corrections honored by the substrate
- respectful, non-judgmental interaction

---

## Design Principle

**AI should help users understand themselves more clearly, not tell them who
they are.**

The user remains the author. The wiki is their understanding, maintained on
their behalf, inspectable down to every receipt.
