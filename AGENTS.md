# AGENTS.md

This file defines the operating rules for AI coding agents (Claude and others) working in the Velum repository.

The intent is not to micromanage implementation, but to ensure **consistency, safety, and architectural integrity** as work is delegated in small, context-limited batches.

If an instruction conflicts with this file, **AGENTS.md wins**.

---

## Core Philosophy

Velum is a **calm, trust-oriented system for reflection and identity**, not a demo app.

That means:
- Prefer clarity over cleverness
- Prefer boring correctness over speculative abstraction
- Prefer explicitness over magic

If unsure, choose the option that is easier to reason about six months from now.

---

## Scope Discipline (Very Important)

Claude **will be given small instruction packets** (typically 5–8 files).

Rules:
- **Do not modify files outside the explicitly listed file set**
- **Do not create new files** unless explicitly instructed
- **Do not delete files** unless explicitly instructed
- If a change feels like it belongs elsewhere, **stop and explain** rather than acting

Partial or incomplete implementation is preferred over scope creep.

---

## Architecture Rules

### 1. User Scoping Is Mandatory

- All user-owned data **must** include a `UserId`
- All queries **must** be scoped to the current user
- UI components must never infer or invent user identity

Assume multi-user correctness even during dev auth.

---

### 2. Dev Auth Is the Default (for now)

- Local development uses a dev-auth identity
- User identity is accessed **only** via `ICurrentUser`
- No direct reads from configuration, claims, or headers outside the auth abstraction

This allows production auth to replace dev auth later without refactoring call sites.

---

### 3. Service Layer Owns Business Logic

- Razor components handle presentation and user interaction only
- Data access and business rules live in services
- DbContext is not accessed directly from UI components

If logic feels reusable, it probably belongs in a service.

---

### 4. Database First, But Not Database-Driven

- EF Core migrations are the source of truth for schema
- Avoid clever EF tricks or provider-specific hacks
- Prefer explicit configuration over convention when clarity improves

The database should be understandable by inspection.

---

## AI-Specific Rules

### 5. No AI Shortcuts in Early Stages

Until explicitly instructed:
- Do not introduce AI-generated summaries
- Do not infer meaning from user data
- Do not add “helpful” automation beyond the spec

AI integration is a **deliberate later stage**.

---

### 6. Provenance Matters

When AI is introduced later:
- Derived understanding must reference source material
- No silent synthesis
- Every conclusion should be explainable

If provenance cannot be tracked, the feature should not exist.

---

## Code Style Guidelines

### 7. Keep It Boring

- Prefer straightforward C# over clever patterns
- Avoid unnecessary abstractions
- Avoid premature generalization

You are building a foundation, not a framework.

---

### 8. Be Explicit About Tradeoffs

If you must make a judgment call:
- Choose the simplest reasonable option
- Leave a short comment explaining the choice

Comments are allowed when they clarify intent, not when they narrate obvious code.

---

## Error Handling & Validation

### 9. Fail Loudly in Development

- Throw clear exceptions when configuration is missing
- Validate assumptions early (e.g., missing UserId)
- Prefer crashing fast over silently continuing

Production hardening will come later.

---

## Definition of Done (Non-Negotiable)

### 10. Any change is only considered complete when:

1) Tests are created at all places that make sense
   - Unit tests for pure logic and domain/application behavior
   - Integration tests for API endpoints, persistence, and auth boundaries (when present)

2) All tests are run locally and passing. The solution builds.
   - `dotnet run Velum.sln`
   - `dotnet test Velum.sln`

3) If a change introduces a bugfix, a test must be added that would have failed before the fix.

4) If a change adds a new feature or endpoint, integration tests must cover the happy path and at least one failure case.

5) No TODO is allowed as a substitute for tests unless explicitly approved in the prompt, with a follow-up ticket noted.

Claude must:
- Add tests alongside production code
- Run all tests before declaring completion
- Include the exact commands used and confirm results
- All warnings should be considered errors and be fixed
- If tests are not feasible for a portion of code, explain why, propose a testable refactor, and implement that refactor.

---

## What To Do When Unsure

If you are unsure about:
- File ownership
- Architectural boundaries
- Whether a change exceeds scope

**Stop and explain the concern instead of guessing.**

The human will decide.

---

## Final Rule

Velum values **trust** over speed.

Any change that risks confusing data ownership, provenance, or intent is worse than no change at all.

