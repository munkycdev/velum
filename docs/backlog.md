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
