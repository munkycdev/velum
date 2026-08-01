# Velum – Project Foundation

> **Revised 2026-08-01.** This revision broadens Velum from a professional
> reflection system into a personal knowledge and operations system built on a
> maintained wiki substrate. The original framing ("professional memory,
> not a productivity system") is superseded deliberately, not by drift — see
> *What Velum Is Not*, which explains what survived that rule.

## One-Line Summary

**Velum is a personal memory, sense-making, and operations system: it compiles a
person's conversations, journals, and working life into a maintained, evidence-backed
body of understanding — and uses that understanding to be a genuine thought partner
and to help manage their days.**

---

## Core Problem

People struggle to:

* remember what they have actually done, said, and committed to
* see patterns across years of thinking and work
* translate lived experience into coherent narratives
* keep any knowledge system alive — notes rot, wikis get abandoned, AI attention drifts

Their memory is fragmented, anxious, and under-leveraged — and every system built
to fix this has historically died of maintenance burden.

---

## Core Insight

A life of thinking is not a pile of documents.

It is an **accumulating body of evidence whose meaning emerges over time** — if,
and only if, something keeps compiling it.

Understanding requires:

* memory
* context
* reflection
* evidence
* **maintenance** — the part humans abandon and AI, properly harnessed, does not

Velum's architectural bet: knowledge should be **compiled once and maintained**,
not re-derived on every question. An LLM incrementally builds and maintains a
persistent, interlinked wiki of markdown pages over an immutable evidence base.
(The pattern is adapted from Andrej Karpathy's "LLM Wiki" note —
<https://gist.github.com/karpathy/442a6bf555914893e9891c11519de94f> — with Velum
supplying the discipline the pattern leaves to prompting.)

---

## What Velum Is

* A **personal memory system** — an immutable, append-only base of sources:
  conversations, journal entries, and what surfaced in mail, calendar, and chat
* A **maintained understanding** — a wiki of themes, people, projects, and canon,
  synthesized from sources, where every claim cites its evidence
* An **AI thought partner** — grounded in the wiki, not improvising
* An **operational companion** — a daily brief and derived commitments, because
  "what did I agree to and why" is a sense-making question
* A **substrate for other AI tools** — Claude, Claude Enterprise, and Kiro connect
  to it as clients; Velum is the memory they share

---

## What Velum Is Not

* Not a resume generator
* Not a job board
* Not an AI content mill
* Not a self-optimization tool
* Not a task manager — the original rule "not a productivity system" survives in
  narrowed form: Velum derives commitments *from evidence* and presents a daily
  brief, but it does not compete with dedicated task tools on task-management
  features, gamification, or workflow. Tasks exist here because sources say they
  do, never because the system wants engagement.

---

## Canonical Concepts

### Sources (immutable)

The evidentiary base. Captured once, never modified: conversations, journal
entries, connector-acquired documents (mail, calendar, Teams), imported files.

### The Wiki (derived, maintained)

Markdown pages — themes, people, projects, experiences, profile, canon — that
synthesize across sources. Every claim carries a citation back to a source. Any
page can be regenerated from its cited evidence.

### The Schema Pack (configuration)

A per-instance document set defining page types, conventions, and maintenance
rules. The engine is generic; the schema pack is what makes an instance personal
or professional. **Profile and Experience — separate modules in the original
design — are page types in the schema pack, not code.**

### Conversations

The primary unit of thinking. AI-assisted dialogue where messy, unfinished
thought is encouraged. Immutable once persisted; the first and richest source
kind.

### The Brief (derived)

The operational surface: today's calendar, commitments extracted from recent
sources, active themes — every line citing its evidence.

---

## Instances

Velum is developed once and deployed as isolated instances — e.g. a personal
instance and a work instance. Instances differ only in data: wiki, schema pack,
connectors, AI provider. They never sync. Work data never touches the personal
instance, and vice versa. Isolation is a feature, not a limitation.

---

## AI Philosophy

AI helps by:

* asking good questions
* surfacing patterns — with evidence
* maintaining the wiki through bounded, contracted jobs
* improving clarity

AI does not:

* invent achievements or facts
* overwrite the user's voice
* present ungrounded confidence
* free-roam the knowledge base — every write flows through a contract, and the
  structural rules are enforced by code, not by model attention

The user remains the author.

---

## Safety and Trust

Velum treats personal memory as sensitive personal data.

The system prioritizes:

* explicit provenance — an unsourced claim is a defect
* refusal over fabrication
* user control and correction
* local-first storage; anything hosted is a deliberate decision
* read-only access to external accounts — Velum reads mail; it does not send it
* calm, respectful interaction

---

## Design Principles

**Dump first. Shape later.** Clarity is earned through reflection, not required
upfront.

**Compile once. Maintain forever.** Understanding is a persistent, compounding
artifact — not something re-derived per question, and not something allowed to rot.

**The floor is code.** Provenance, structure, and link integrity are enforced
mechanically. Steering advises; contracts and lint enforce.
