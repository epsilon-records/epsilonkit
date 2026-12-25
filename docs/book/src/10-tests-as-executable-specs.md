---
title: 'Tests as Executable Specs'
description: 'The TDD-first rule of EXP: behavior must exist as a failing check before an agent implements it, tests state the spec rather than the code, and the deliberate exception of default-to-no-test for low-value coverage.'
---

# Tests as Executable Specs

This is the load-bearing chapter of Part III. The rule, first, without
decoration:

> **EXP rule (TDD-first).** No behavior ships that is not stated as a
> check _before_ it is implemented. The check's failure is the ticket; its
> green is the verdict; its text is the spec.

Humans can get away with weaker rules because a human who implements a
misread requirement can _notice_ mid-typing. An agent cannot notice in that
sense: it has no experience of the product being wrong. The only way "wrong"
exists for an agent is as a failing check — so the check _is_ the
nervous system, and a codebase's worth is capped by how much of its behavior
the checks can see. The day in Chapter 8 was won at 09:40, when the repro
became a test; everything after that was mechanics.

## What an executable spec is, and the one it isn't

An executable spec states **what must be true of the system from the
outside**, in the vocabulary of the L1/L2 spec, and fails for the reasons a
spec is violated — not the reasons a refactor was ugly. The corruption of the
idea, and it is _the_ failure mode of agent-written suites, is the test that
restates the implementation:

| Executable spec (keeps ε honest)                  | Implementation echo (dead weight)                                               |
| ------------------------------------------------- | ------------------------------------------------------------------------------- |
| "Resizing preserves visible scrollback"           | `expect(store.buffer).toBe(rebuiltBuffer)`                                      |
| "A dismissed session never rejoins the roster"    | `expect(mock.remove).toHaveBeenCalledTimes(1)`                                  |
| "Wire v2 parses v1 payloads and pins the version" | `expect(serialize(msg)).toEqual({...literal shape...})`                         |
| "The user sees one toast per error burst"         | `expect(wrapper.find(Toast)).toHaveLength(1)` after reimplementing the debounce |

The left column survives any refactor and dies on any behavior change —
exactly the wrong-failure detector you want. The right column survives any
behavior _rot_ and dies on any rename: it doesn't test the product, it
photographs the code. Agents are prolific photographers. `Repo:`
`docs/agents-md-refs/test-antipatterns.md` is our short, blunt policy
against it, and its first line is the EXP posture: "Default to no test: prove
a change by running it." That sounds like it contradicts the TDD-first rule.
It doesn't, and the reconciliation is the most useful paragraph in this book:

**Default-to-no-test is about what to _keep_; TDD-first is about what to
_ship_.** You must not ship behavior without a check that states it; but for
many changes the honest check is _you ran it_ — a script, a fixture
screenshot, a golden-journey pass — and its permanent cost as a maintained
test outweighs what it would catch. A one-off UI nudge: run it, show it, ship
it, no new test. A protocol change, a migration, a security boundary,
concurrency, state machines: the check must persist, because these fail
silently and _future_ drift (Chapter 3) only sees persistent checks. The
repo encodes the boundary verbatim: commit a test where "a silent regression
is costly"; prove the rest by running it. EXP inherits that rule and generalises
the test clause: **write the check before the change; choose its lifetime
after.**

## The agent as test author — a controlled capability

Agents write executable specs under one of two regimes, and the difference is
who states the target:

- **Human-stated, agent-encoded (the rule).** The brief carries the behavior in
  prose ("resize preserves visible scrollback; non-goal: no reflow changes");
  the agent encodes it, watches it fail, implements to green. This is the
  09:40 sequence and it works because the prose came from the person holding
  ε.
- **Agent-stated, agent-encoded (the forbidden).** Ask an agent to "add tests
  for your change" post-hoc and you get a tautology factory: assertions
  derived from the code it just wrote, green on arrival, blind on impact. The
  suite grows; the coverage of _intent_ does not. If your CI's mutation score
  (Chapter 12) flatlines while test count climbs, this regime has leaked in.

Two mechanics keep the leak closed. First, the failing-check-first rule is
cheap to enforce procedurally: briefs _cite the red test id_ — if there's no
red, the work order is illegal, and reviewers send it back on sight. Second,
the anti-pattern doc above is a _reviewed_ artifact: ratchets flag the
mechanically detectable cases (mock-call assertions, self-oracles, snapshot
padding), and human review reads the rest for the question that costs one
sentence: _what product fact does this test state?_

## Coverage's little sibling: journeys

Unit-level executable specs pin behaviors; **golden journeys** pin the story.
A journey is a scripted session against the real app — create worktree,
launch agent, edit, review diff, commit — asserting the user-visible arc, not
the function graph. They're expensive, so the suite is deliberately tiny:
the handful of arcs whose simultaneous failure means the product is down.
Repo: `tests/e2e/golden-journeys/`, runnable as one pnpm target per arc
(`test:e2e:workspace-session-golden` and siblings). Journeys are the L3 that
catches what unit tests structurally can't: the composition being wrong while
every part is right — waterfall's Ghost 1, defeated per-release instead of
per-phase.

## The failure this chapter exists to prevent

In 2024 we merged an agent series that "added full test coverage" to a
subsystem while fixing nothing anyone wanted fixed: 1,900 added lines of
tests asserting its own pre-refactor behavior, all green, one behavior
stated, the bug (the actual ticket) still present and newly guaranteed _not_
to be fixed, because the suite now pinned the broken behavior as expected.
That is what a photographer's suite does with a rubber stamp on it. TDD-first
is the inversion that makes this structurally impossible: the check must be
written _from the spec, before the change, and must fail_ — and a suite that
pinned broken behavior cannot survive that gauntlet, because the broken
behavior is already green and the fix is the only red in sight.

## Exercises

1. Pick your most recently merged agent PR. Does every behavior in it have a
   check that failed before the code existed? If none do, tomorrow's policy is
   the cheap one: every brief must cite a red test id or an explicit "no new
   check; here's what I ran."
2. Run the _product-fact audit_ on ten tests of your choice: one sentence
   each, "this fails when `<fact>` about the product becomes false." Tests whose
   sentence contains a function name they're shadowing are photographers;
   delete candidates are usually most of them.
3. Name your three golden journeys — the arcs whose joint failure means the
   product is down. If they don't exist as runnable checks, write the L1
   prose today; you can encode them next week, but you cannot state them in
   a hurry.
