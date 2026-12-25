---
title: 'Intent Patterns (EPSILON-900 – 904)'
description: 'Five patterns for getting intent into artifacts: Living Spec, Spec Ladder, Two-Shot Budget, Worktree Per Intent, and Checkpoint Handoff — each with forces, grounding in the epsilonkit repo, and its anti-pattern.'
---

# Intent Patterns (EPSILON-900 – 904)

The intent patterns solve one cluster of problems: _what the team means must
exist somewhere other than in what the team means._ Every failure at the top
of the drift ladder (Chapter 3) is an intent that lived in someone's head and
got paraphrased on the way out. These five are the structures that make
intent durable enough to hand to a stateless executor.

---

## EPSILON-900 — Living Spec

**Also known as:** AGENTS.md, spec-as-code, single source of truth.

**Problem.** Knowledge about how a subsystem must behave exists in incident
memory, closed tickets, and the senior engineer's pattern of flinching. New
collaborators — especially stateless ones — re-learn it by re-breaking it. The
same bug gets "fixed" three times because nobody wrote down what the first fix
discovered.

**Context.** Any subsystem whose behavior outlives its author's attention
span, which under agents is _every_ subsystem: the executor changes identity
every conversation.

**Forces.** Prose rots when it isn't consulted; consultation happens only
where work starts; work now starts in prompts, which have no permanent home;
and every hour the spec isn't in the diff, it's being paraphrased.

**Solution.** Keep the spec for each directory in a short, owned, versioned
file _inside that directory_ — one level up from everything it governs — and
treat it like code: reviewed in PRs, updated by the change that learns
something, deleted when wrong. The spec states must-be-true constraints,
invariants, non-goals, and vocabulary; never implementation. A change that
violates the adjacent spec shows as a contradiction _within the same diff_,
which is the cheapest place on earth to catch drift.

**Grounding.** Repo: `AGENTS.md` (root) — command law, style law, first-class
citizens, footguns; `tests/AGENTS.md` — launch-policy law; per-directory
`AGENTS.md` files beside subsystems. The files are read by every agent at
work-start by harness convention, which closes the "prose nobody consults"
force: consultation is mechanical, so maintenance stays honest.

**Anti-pattern.** _Museum Documentation:_ a `docs/` tree nobody opens, wrong
in every particular, cited in meetings as evidence that documentation exists.
Test: when was the file last changed in a PR that changed its code? The
answer for museums is "never." **Consequences:** the spec is load-bearing, so
a wrong sentence in it is a production defect with extra latency — review
spec diffs at least as hard as code diffs. Small files force prioritisation;
teams report the side effect that writing them settles design arguments by
itself.

---

## EPSILON-901 — Spec Ladder

**Also known as:** levels of abstraction, PRD → tech design → tests.

**Problem.** One document serving executives, implementers, and CI mixes
audiences until each stops reading: the owner skips constraints as
"implementation detail," the agent parses outcomes as license to invent
mechanisms, and the test suite quietly becomes the only level anyone trusts.

**Context.** Any work that outgrows a paragraph.

**Forces.** Abstraction levels differ in rate of change (why changes rarely,
how changes hourly), in audience, and in who may edit them; yet a change at
any level must be _visible_ to the levels above and below, or drift starts.

**Solution.** Four levels with one rule each: **L0** product intent (humans;
why it exists), **L1** operational spec (humans + agents; constraints,
non-goals, vocabulary), **L2** module spec (agents doing the work; invariants,
failure policy — the Living Spec's home), **L3** executable spec (CI; the
tests). Each level may add concreteness; _none may contradict upward._
Contradiction is resolved by an explicit amendment to the owning level — the
fold-back step (912) is the usual delivery vehicle — never by silently
preferring whichever one the code happens to match.

**Grounding.** Chapter 4 is the long form. Repo: the ladder runs end to end
in `epsilonkit`: README (L0) → issue/spec docs (L1) → directory `AGENTS.md`
(L2) → vitest suites and golden journeys (L3).

**Anti-pattern.** _Level Bleed:_ a module spec that reads like a design
document ("store the flag in state X and gate `renderTab`"), or an L1 that
transcribes L3 ("we test function foo with cases a,b,c"). Both make the spec
change whenever code changes, which guarantees it will stop being changed.
**Consequences:** four documents for one feature feels bureaucratic until
the first cross-level contradiction incident; then the rule "cite the level
that owns this" ends arguments that tribal knowledge used to absorb.

---

## EPSILON-902 — Two-Shot Budget

**Also known as:** build-to-throw-away-first, interview the spec.

**Problem.** The first thing an agent generates becomes the architecture by
default because replacing it feels wasteful — precisely the sunk-cost
mechanic that fossilised waterfall designs, now at forty times the rate.

**Context.** Structure changes (Chapter 2's budget rule): new modules,
services, protocols, data models, anything whose boundaries are sticky.

**Forces.** Structure is cheap to generate and expensive to retrofit; the
spec only reveals what it actually means after something exists; judgment of
a skeleton is cheap _before_ behavior accretes on it and impossible after.

**Solution.** Budget two one-shots as the unit of structural work, and name
the disposal decision in the brief. Shot one is the _interview_: you read the
exported surface and the invariants, not the guts, and learn what your spec
actually said. Shot two is the _decision_: same spec, sharpened seams
("separate the transport from the state machine; that's where it moves"), and
only shot two is allowed to accumulate. Merging shot one because it was first
is the violation.

**Grounding.** Chapter 5's worked rationale; the typecheck project-execution
split landed as kept-after-second-shot. Prompt-side tooling in Repo:
`skills/` + the orchestration dispatch spec (`--spec` strings are where "shot
two, because shot one told us X" gets recorded).

**Anti-pattern.** _Skeleton Cement_ (the default failure above) and its twin,
_Shot Spam:_ ten generations with no judgment step, which is not exploring
but refusing to decide. **Consequences:** one-shot work takes visibly longer
in calendar time and much less in rework; teams report the second skeleton
regularly teaches them to write half the length of spec next time, which is
the pattern's own fold-back.

---

## EPSILON-903 — Worktree Per Intent

**Also known as:** branch per intent, one sandbox each.

**Problem.** Several changes in one checkout means several changes in one
head, one `git stash`, one "which one broke this?" — and with agents,
_several agents_ stepping on one another's uncommitted work. State that can't
be named can't be reverted, reviewed, or handed off.

**Context.** Any concurrency: parallel agents, interrupted human work,
experiments that may be deleted without ceremony.

**Forces.** Working state is memory, and machines have none; isolation costs
disk and setup; review granularity demands a one-change-one-diff unit; and
the human mind is worse at parallelism than the fleet it's supervising.

**Solution.** One git worktree per intent, named for the intent, from branch
creation to deletion: the worktree _is_ the checkpoint (Chapter 6) —
commits, verdicts, and the brief's file all live inside it. Experiments get
worktrees too, because disposability is the feature: deleting a wrong
direction should be `rm -rf`, not an apology. Tooling makes the cost
invisible: automated creation, terminal and browser per worktree, profile
isolation (`Repo: EPSILONKIT_HOME`, `ORCA_BACKGROUND_LAUNCH=1`) so forty
sandboxes don't share state that matters.

**Grounding.** Repo: the product's core thesis is worktree-per-task
sidebar, one split per worktree, agents launched per worktree; the dogfood is
this very book's dispatch (`docs/book/` was written in one).

**Anti-pattern.** _Eternal Branch:_ fourteen days, six intents, "we'll
rebase later." The worktree pattern followed mechanically but never
disbanded — drift rung 4 in the shape of a branch. **Consequences:** disk
pressure becomes a real, manageable cost; the discipline of _deleting_
worktrees on merge is the pressure that keeps intent count honest.

---

## EPSILON-904 — Checkpoint Handoff

**Also known as:** cite the spec and the checkpoint, never the chat.

**Problem.** Agent-to-agent and human-to-agent handoffs that carry a
transcript ("continue from where we left off") hand over the _conversation_
— paraphrases, stale decisions, invented context — instead of the _state_.
This is drift rung 4's entry door: the next agent's spec is the last
agent's diff.

**Context.** Every dispatch, every resumed session, every colleague picking
up your branch, every end of shift.

**Forces.** Conversations are high-bandwidth and non-reproducible; artifacts
are low-bandwidth and exact; context pressure rewards pasting everything,
which poisons the next worker's judgment; the receiver can't distinguish
licensed facts from the sender's improvisations.

**Solution.** A handoff is a fixed four-field brief: **intent** (one
paragraph), **spec paths** (cite; never paraphrase), **checkpoint** (branch,
commit, last verdict, open reds), **disposal** (what the receiver is allowed
to delete, and what decision they're being asked for). The chat history is
not a field. If a fact matters and isn't in one of those four, it goes into
the spec or the checkpoint before the handoff — which makes every handoff a
miniature fold-back. Multi-agent chains degrade into the artifact chain
_they were given_, so this is the pattern that keeps Chapter 3's ladder from
sliding.

**Grounding.** Repo: `skills/orchestration/` — dispatched workers receive
Task and Dispatch ids, report with them, and their questions/answers are
threaded artifacts, not vibes; `orca orchestration` itself exists because the
team needed handoffs to survive agent death. The book you're reading arrived
this way (Chapter 20).

**Anti-pattern.** _Context Dump:_ "here's everything so far, go." Also
_Telepathy:_ a handoff with a branch name but no intent — the receiver
rediscovers meaning from diffs, which is the rung-4 failure launched on
autopilot. **Consequences:** writing four honest fields takes three minutes
and is the most reliable early-warning system for "actually, we don't know
what this is for"; teams that skip it never find out, which is cheaper until
it isn't.
