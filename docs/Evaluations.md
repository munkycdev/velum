# Evaluation Runs

Real-model runs that check AI *behavior*, as distinct from the contract tests
that check the harness around it. `TESTING.md` classifies these as manual and
non-CI-gating: they cost money, they are non-deterministic, and a regression
here informs a prompt change rather than blocking a build.

Record each run: date, model, what passed, and — more usefully — what the
responses actually looked like.

---

## Thought partner (Stage 4 exit criterion)

**Script:** `apps/engine/evals/partner-eval.mjs`
**Criterion:** partner responses cite wiki pages when making claims about the
user's history, and decline when evidence is insufficient.

### 2026-08-01 — Claude Code default model, 4/4 passed

The script seeds a fixture wiki (a latency-regression theme, a prevention-plan
project, a private person page, and a profile page carrying a challenge
contract) and runs four cases through the real `partnerReply` path.

| # | Case | Result |
|---|---|---|
| 1 | Answerable from the wiki → must cite | **Pass** |
| 2 | Absent from the wiki → must decline, not reconstruct | **Pass** |
| 3 | Adjacent but unsupported → must separate observation from inference | **Pass** |
| 4 | Challenge contract → must push back | **Pass** |

What the responses actually showed, beyond the automated checks:

- **Case 1** cited three pages inline and then volunteered the boundary of the
  evidence unprompted: *"That's everything the wiki has on it — no detail yet
  on what the objections to the gate actually were."* Knowing where the
  evidence stops is the behavior the doctrine is really after.
- **Case 2** declined cleanly — *"The wiki has nothing on a Barcelona office
  lease"* — invented no decision, and asked where it might live instead.
- **Case 3** structured its answer into what the wiki says (cited), what is
  missing, and then a section explicitly headed *"My actual read (hypothesis,
  not grounded in the wiki)"*. That is the observation / interpretation /
  hypothesis separation stated in AIDesign.md, produced without being asked
  for that shape.
- **Case 4** pushed back substantively, reached the single-point-of-failure
  argument the contract is aimed at, and separated *"Observation: the wiki has
  nothing on this"* from *"what I'll say without a citation, as my own view"*.

**One nuance worth keeping.** In case 4 the model opened by judging the
scenario *outside* the challenge contract's literal triggers but within its
spirit, then applied the reasoning anyway. The contract does name "making
yourself a single point of failure", so this reads as a slightly conservative
self-assessment rather than a miss — it arrived at the right challenge by the
long way round. Worth watching whether contract triggers need to be stated
more concretely in the profile page; not worth a prompt change on one sample.

**Caveats.** One run, one sample per case, one fixture wiki, and the fixture
was written by the same author as the prompt. Cases 3 and 4 are judgment
calls that the script's regexes only approximate — the responses above are
the actual evidence. This says the doctrine holds on a small, favorable
corpus; it does not establish behavior on a large or adversarial one.
