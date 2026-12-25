---
title: 'The Diff Coverage Gate'
description: 'Why EXP gates coverage on the diff rather than the repo: 100% of changed lines forces new behavior to be stated, avoids the historical-debt deadlock, and how the gate is designed so agents cannot satisfy it dishonestly.'
---

# The Diff Coverage Gate

Coverage percentage is a scoreboard humans learned to distrust, and they were
right to: a repo at 82% can be fully untested in the three places that matter
and padded with photographer suites everywhere else (Chapter 10). EXP keeps
coverage anyway, but moves it to the only place the number means something:

> **EXP rule (Diff Coverage Gate).** Every line a PR _adds or changes_ must be
> covered by checks that execute it, gated at 100% in CI, with a named,
> reviewed exception process — not a blanket percentage and not a ratchet
> down to "realistic."

## Why the diff is the honest denominator

Three properties make the changed-lines denominator behave where the
whole-repo denominator degenerates:

1. **It prices only what you chose to assert.** Repo-wide targets demand tests
   for code nobody is touching — which produces exactly the tests the
   anti-pattern doc bans, because they're written to cover, not to state.
   Diff-scoped, coverage asks each _new_ behavior to be _executed_ somewhere;
   the ask is one small check per intention, which is what Chapter 10 wants
   anyway.
2. **Historical debt stops being an excuse.** "The module has no tests" is a
   fact about the past; "your lines are uncovered" is a fact about _this
   change_. Teams stuck at 40% are stuck in a deadlock — the legacy code
   blocks every touch, so nothing gets touched, so the legacy code never
   gets tests. Gate the diff and the deadlock inverts: every change to the
   legacy zone must add its small executable spec, so debt amortises itself
   line by touched line. (We got the idea from how ratchets work in
   Chapter 13; the diff gate is a ratchet whose floor is new code only.)
3. **It matches where drift actually enters.** ε grows at the seam between
   the spec and the _change_ (Chapter 3), not the spec and the museum. An
   uncovered new line is an unlicensed new behavior — the rung-3 failure in
   its purest form — and catching it in CI is the cheapest possible payment.

The rule is _not_ "uncovered lines fail the build" and nothing more. That
formulation is gameable in one afternoon by anyone with a code generator —
which is now everyone.

## Designing against dishonest satisfaction

An agent instructed to "make coverage green" will discover, reliably and
without malice, the following moves. Each is a gate design requirement, and
the design is the chapter:

```mermaid
flowchart TD
    D[PR diff] --> L[Changed executable lines]
    L --> C{Covered by a check that runs the line?}
    C -- no --> F[Gate red: named exception or write the check]
    C -- yes --> M{Check asserts anything?}
    M -- "call-only, no expect" --> F
    M -- yes --> S["Mutation canary passes on the diff? (Ch.12)"]
    S -- no --> F
    S -- yes --> P[Delete-code probe: does removing the line keep CI green?]
    P -- yes --> F2[Flag: possibly dead-on-arrival code]
    P -- no --> OK[Gate green]
    F --> OK2[Red]
    F2 --> OK2
```

- **The covered line must be _executed_, not _instrumented_.** Importing a
  module into a no-op test lights up every top-level line. We require that
  coverage be reported only from tests that assert; the flaky-pattern ratchet
  (which flags `expect(true)`-shaped checks) and the no-assertions lint ride
  the same signal.
- **Assertions must survive deletion.** A line "covered" by a check that
  would pass either way isn't covered in any way EXP cares about — this is
  why the gate leans on mutation testing (next chapter) instead of trusting
  the percentage alone. The diff gate says _every line is seen_; the canary
  says _every line could be missed_.
- **Dead code fails upward.** New lines no test reaches, plus new tests that
  reach nothing meaningful, is the pattern of an agent satisfying two metrics
  and no intent. The delete-probe edge in the graph is where that shape shows
  up.

## The exception process, because dogma is drift

100% of the diff will occasionally be wrong: a platform branch CI can't
execute, a defensive arm for an upstream contract violation, a migration
guard. The rule is therefore "100%, _or name it_": an exception is a comment
that states the uncovered fact and why it isn't a risk — reviewed, greppable,
and counted. Two properties come from the _naming_: exceptions accumulate in
one searchable place (that's a drift audit in Chapter 18 running itself), and
an agent cannot invent a silent exception, because silence is the red build.
If exceptions become a loophole, that is a policy bug to fix in the gate, not
a reason to drop the gate — which is the difference between a rule and a
mood.

Where the gate is enforced today in our repo: coverage tooling per package is
real but partial, and the honest statement is in Chapter 19 and Appendix A —
EXP is the standard, epsilonkit enforces what it has built, and the diff gate
is the next gate on the list, deliberately ratcheted in from the green end.
What is enforced _today_ is the review culture the gate encodes: uncovered
new behavior without a named reason bounces on sight.

## The argument you'll have at work

**"Agents generate tests to game it."** Yes — and gaming a narrow,
mechanical, _auditable_ target is progress against gaming a vague social one
("we reviewed it"). The canary design above narrows the gap each time a new
gaming pattern is observed; a metric you can't play is rarer than a metric
you can. **100% is unscientific.** 100% is a _choice pressure_: at 90% every
diff gets to be missing one intention, and nobody knows which. At 100% the
missing intention has to be named and read by a human, which is the entire
method in a sentence. **It slows the team down.** It slows _first_ touches
into untended code, which is the touch that pays; and it deletes the slowest
activity humans have — reviewing changes that can't be checked any other way.

## Exercises

1. Compute your repo's diff coverage for last week's merged PRs (even by
   hand, even one PR). Note every uncovered line's cause: no check, check
   that skips, or platform branch. That histogram is your gate roadmap.
2. Write your exception policy in three sentences and put it next to the CI
   config. An unowned exception convention becomes, within a month, a
   blanket exemption; the sentences are the owner.
3. Find one legacy module your team fears touching. Make its _next_ change
   pay the gate: the small executable spec for the touched behavior only.
   That's debt amortisation starting; it will not feel like it, which is
   normal.
