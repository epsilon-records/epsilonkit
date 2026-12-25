---
title: 'Mutation Testing: Proving Tests Can Fail'
description: 'Coverage says a line ran; mutation testing says a line mattered. How injecting small faults into a changed diff proves whether agent-written checks can actually fail, and how to afford it.'
---

# Mutation Testing: Proving Tests Can Fail

The Diff Coverage Gate answers "was this line executed?" It cannot answer
"did anything _depend_ on this line being right?" A test suite can be
faithfully run, fully green, and completely indifferent — the photographer
problem (Chapter 10) with a percentage stapled to it. One tool measures
indifference directly, and it is EXP's check on its own checks:

> **EXP rule (Mutation Canary).** For code a PR changes, CI runs the test
> suite against deliberately corrupted copies of that code. A surviving mutant
> — a broken version your tests call green — is a finding, treated like a bug
> in the tests, not a shrug.

A _mutant_ is the diff with one small, plausible fault injected: a `<`
flipped to `<=`, a constant bumped, a boolean negated, a return value
swapped, a condition removed, a string changed. The mutation score is
_killed mutants / total mutants_. The claim of this chapter in one sentence:
**a check is worth exactly the number of mutants it kills**, and for agent-era
teams that sentence replaces most of what code review used to be for.

## Why this is the agent-era metric

Pre-agile-era intuition: mutation testing is expensive and mostly a curiosity,
humans write few tests and can eyeball them. Both premises died. Agents write
_many_ checks, at _zero marginal_ confidence cost, and they have a documented
weak spot for the precise shape mutation testing detects: checks derived from
the implementation rather than the spec _cannot_ kill mutants, because they
agree with whatever the code says by construction. The tautology factory is,
mechanically, a 0% mutation score. So the canary does something no other gate
does: it scores the _tests_, so test-quality policy stops being a style
argument and becomes a number a reviewer can read in ten seconds.

It is also the only honest answer to the gaming objection from Chapter 11.
An agent that games coverage by importing dead code gets an instant mutation
finding: the injected faults in the new lines are undetected, because the
"tests" never _depended_ on them. Coverage and canary are the same lock from
two sides: _seen_ and _needed_.

```mermaid
flowchart LR
    A[Changed source files] --> B[Generate mutants one fault each]
    B --> C[Run diff-relevant tests per mutant in parallel]
    C --> D{Any test fail?}
    D -- yes --> K[Killed: check mattered]
    D -- no --> S[Survived: behavior change nobody notices]
    D -- timeout --> T[Killed-equivalent: infinite loop caught]
    S --> R[Report: line + fault + nearest red test if any]
```

## Making it affordable

Mutation on everything is a research project; on the _diff_ it's a CI job
under a minute most days, and the diff is again the honest denominator:

- **Scope:** mutate only changed functions, run only the tests that cover
  them (the same coverage instrumentation the gate already computes gives
  you the mapping for free).
- **Budget:** cap mutants per PR (the obvious ones — boundaries, booleans,
  returns — catch most drift), and _fail_ only on classes you've decided are
  findings. "Equivalent mutant" survivors (a fault that doesn't change
  observable behavior) get triaged, not chased to zero: a 70% canary kill
  rate with a policy is stronger than a 95% score that's a month of CI.
- **Placement:** nightly on changed-heavy subsystems plus blocking on the
  subsystems where silent failure is costly — parsers, codecs, migrations,
  auth, scheduling. (This is exactly the set `Repo: AGENTS.md` already names
  as test-worthy; the canary audits the same boundary it tests enforce.)

Our current posture, stated honestly the way Chapter 11 states the gate's:
canaries run as experiment jobs on security- and codec-shaped packages today;
promotion to blocking is ratcheted per subsystem (Chapter 13). The reasoning
for publishing this rule before it's universal in our CI is in its favor:
the technique needs no new truth from us — it's 1971 and 1978 literature
(Appendix C) that every study since has reproduced. You can adopt the canary
before we finish.

## What mutants teach about your specs

A killed mutant means a behavior is _stated_. A survivor on new code means one
of three concrete, fixable things: the check is an echo (rewrite it from the
spec sentence, Chapter 10's product-fact audit); the branch is dead on
arrival (delete it — Chapter 5's overbuild check); or the behavior is real
and nobody thought about it enough to state it (the canary just filed a spec
bug, and the fold-back step from Chapter 6 owns it). This is why the
discipline likes mutation even where it costs: it is the only gate that
reports on _intent coverage_, which is the ε of Chapter 3 with a line number.

Expect your first numbers to be humiliating. The first canary run on a
subsystem here — 140 mutants, hand-picked diff, a suite a senior engineer had
written by hand — killed 51%. Not the agents' fault; the tautology factory
has been open since 2019 and nobody had a thermometer. Six months of
canary-in-CI later, the same subsystem sits at 86%, the suite is a third
smaller (deletion is progress, Chapter 10), and the reviewers' question for
new tests shifted from "is this asserting enough?" to "what does this kill?"
— which is the right question, and now a _cheap_ one.

## Exercises

1. Hand-mutate one function you shipped this week: flip a boundary, negate a
   condition, bump a constant. Run the suite. If it stays green, you've found
   your first finding — and the check it was missing; write that check from
   the spec sentence, not the code.
2. Pick the subsystem where a silent wrong-output is worst (codec, money,
   auth, migration). Estimate a diff-scoped canary run for it: which tests
   map to which changed functions, what a cap of 30 mutants costs. That's a
   pilot, not a project.
3. For one PR you reviewed recently, ask: which one-fault changes would this
   PR's tests have missed? If you can't name one, the review was vibes — book
   a canary slot for that subsystem before the next PR.
