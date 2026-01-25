# Velum – AI Thought Partnership Design

## Purpose
This document defines how AI functions within Velum as a **thought partner** rather than a content generator, advisor, or authority.

AI exists to help users:
- notice patterns
- surface connections
- reflect with evidence
- articulate meaning in their own voice

The system prioritizes trust, restraint, and correctness over confidence or cleverness.

---

## Core Principle

**Understanding is computed, versioned, and revisable. It is never improvised.**

AI behavior in Velum is grounded in accumulated user data, explicit provenance, and user control.

---

## Canonical Objects

### Conversations
- The primary unit of thinking
- AI-assisted dialogue threads
- Messy, unfinished thought is encouraged

### Artifacts
- Optional distillations from conversations
- Typically markdown
- Created intentionally by the user
- Never replace the original conversation

### Derived Understanding
- Summaries, themes, and canon statements
- Always linked to source evidence
- Continuously updated over time

---

## Memory Model

Velum uses layered memory to balance depth, cost, and accuracy.

### Identity Memory (Always Included)
- Profile summary
- Values, goals, preferences
- Voice and tone settings

### Domain Memory (Contextual)
- Job summaries
- Experience summaries
- Active search context

### Episodic Memory (Retrieved)
- Relevant conversation and artifact chunks
- Retrieved at runtime for precision

### Raw Memory (Explicit)
- Full conversation transcripts
- Used only when directly requested

---

## Derived Understanding Artifacts

### Conversation Summaries
Summaries are **evidence-safe** derived artifacts:
- What was discussed
- Decisions made
- Open questions
- Key claims with evidence references

**Summaries explicitly avoid:**
- Interpretation or analysis
- Advice or recommendations
- Extrapolation beyond what was said
- Assumptions about intent or meaning

### Theme Candidates
- Recurring patterns across conversations
- Stored with:
  - supporting evidence
  - frequency
  - confidence level

### User Canon

A continuously evolving representation of the user's professional identity, including:
- strengths and differentiators
- values as demonstrated in practice
- recurring patterns
- narrative arcs
- tensions and tradeoffs
- explicit unknowns

Each canon statement includes:
- evidence references
- confidence level
- last-updated timestamp

The canon is editable and correctable by the user.

---

## Update Pipeline

### Event-Driven Processing
Changes to conversations trigger background work to:
- invalidate stale summaries
- enqueue summarization jobs
- extract claims and themes (future)
- update derived understanding (future)
- refresh retrieval indexes (future)

### Incremental Consolidation
- Only changed content is processed immediately
- Canon consolidation runs periodically
- Understanding evolves gradually rather than being constantly recomputed

---

## Modes of Insight

Velum expresses understanding through three distinct interaction modes.

### 1. Passive Surfacing

Ambient, low-friction observations that appear without being requested.

Characteristics:
- brief
- dismissible
- evidence-backed
- non-prescriptive

Examples:
- noticing recurring themes
- identifying writing opportunities
- surfacing unresolved tensions

Passive surfacing never provides advice and never demands action.

---

### 2. Exploratory Understanding

A dedicated space where users can explore derived understanding.

Includes:
- themes and patterns
- confidence levels
- supporting evidence
- evolution over time

All insights are navigable back to source conversations.

---

### 3. Conversational Insight

On-demand reasoning initiated explicitly by the user.

The assistant:
- references the current canon
- retrieves supporting evidence
- separates observations from hypotheses
- clearly states uncertainty when present

If sufficient evidence is not available, the assistant must say so.

---

## Retrieval-Augmented Reasoning

All non-trivial AI responses are grounded using retrieval.

- Azure AI Search retrieves relevant chunks
- Retrieval is always scoped by user identity
- Retrieved evidence is included explicitly in prompts

AI responses must cite sources or refuse to speculate.

---

## Hallucination Controls

Velum enforces strict behavioral constraints:
- no unsupported claims
- refusal over fabrication
- evidence required for confidence
- explicit separation of observation, interpretation, and hypothesis

User corrections override inferred understanding.

---

## Tone and Interaction Style

### Tone as a User Preference

Tone defines **how** the assistant communicates, not **what** it concludes.

Tone is:
- explicitly user-controlled
- stored as part of the profile
- applied consistently across AI interactions

Tone influences:
- directness
- tentativeness
- level of challenge

Tone does not affect:
- factual grounding
- evidence requirements
- hallucination controls

---

### Tone Suggestions

The system may occasionally suggest tone adjustments.

Rules:
- suggestions are rare
- suggestions are tentative
- suggestions are behavior-based
- tone is never changed automatically

Suggestions reference observable interaction patterns, not inferred emotions.

---

## Cost Management

AI usage is controlled through:
- summary-first reasoning
- small default context
- tiered model usage
- strict token and retrieval limits
- caching based on canon version

Background processing prioritizes efficiency over immediacy.

---

## User Experience Commitments

Velum commits to:
- visible provenance for all insights
- clear distinction between fact and interpretation
- easy disagreement and correction
- respectful, non-judgmental interaction

---

## Design Principle

**AI should help users understand themselves more clearly, not tell them who they are.**

---

## Implementation Status

### Completed (Stage 1)

- Stateless `IAIService` interface with `StubAIService` for development
- `AIContext` and `AIResponse` records for context assembly and metadata capture
- Conversation flow: persist user message → assemble context → call AI → persist response
- `ConversationSummary` with append-only versioning and status tracking (Current/Superseded/Invalidated)
- Provenance tracking via `SummaryMessageReference` junction table
- Background job infrastructure with `SummarizationJob` entity and `BackgroundJobService`
- Domain events (`MessageAppendedEvent`) triggering summary invalidation and job enqueueing
- Evidence-safe summarization prompts
- Rate limiting and guardrails for regeneration requests
- Message selection strategy pattern for future customization
- Structured logging with event IDs for observability

### Pending Implementation

- Real AI provider (Azure OpenAI integration)
- Identity Memory (profile context injection)
- Domain Memory (job/experience context)
- Episodic Memory (Azure AI Search retrieval)
- Theme extraction pipeline
- Canon generation and updates
