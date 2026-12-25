---
title: 'One Shot, Then Iterate'
description: 'The shape of agent-era work: a spec-driven one-shot for structure, then tight agile iterations for behavior, with the budget rule that decides which mode a change belongs to.'
---

# One Shot, Then Iterate

Ask ten teams how they work with agents and you get ten superstitions: always
prompt once, never prompt once, plan everything, plan nothing. This book takes
a position instead, and it is a two-phase one, because the two phases fail in
opposite ways.

**Phase one is spec-driven and deliberately "waterfall-shaped": write the
spec, then generate the thing whole — the one-shot.** You do this because
structure is cheap to generate and ruinous to retrofit. A module boundary
invented at the second iteration is a migration; invented at the first, it is
a prompt.

**Phase two is agile and stubbornly small: change one thing, watch the
verdict, keep or revert.** You do this because behavior is expensive to
predict and cheap to try. No spec, however good, survives contact with a real
workload; the loop is where the truth gets in.

```mermaid
flowchart TD
    I[Intent] --> S[Spec]
    S --> O[One-shot build]
    O --> V{Verdict from CI}
    V -- red --> IT[Iterate: smallest honest change]
    IT --> V
    V -- green, reviewed --> SH[Ship]
    SH --> D{Did reality teach us something?}
    D -- yes --> S2[Update the spec, then the next change]
    D -- no --> E[Next intent]
    S2 --> E
```

Notice the loop's edges: the spec is _before_ the build and _updated after_
reality teaches something. The mistake people make is reading either half as a
religion. Spec-first purists generate beautiful scaffolding nobody can
change; iterate-only maximalists generate sludge nobody can describe. Epsilon
is the pair, with a budget rule for switching between them.

## The budget rule

Every change gets classified before it starts, in one sentence, by the person
who owns it:

- **Structure changes get one-shots.** New component, new protocol, new data
  model, new service, a rename that touches forty files. High blast radius,
  low behavioral ambiguity. Write the spec, ask for the whole thing, expect
  to throw the first answer away cheaply. (Chapter 5 covers how.)
- **Behavior changes get iterations.** Bug fixes, tuning, copy, error
  messages, "make the retry give up after ten seconds, not thirty." One-shot
  here is a trap: the change is small but its _meaning_ is discovered, and
  discovering by generation is the expensive way. (Chapter 6 covers how.)

The rule's real work is preventing the failure we've seen in every team
that's adopted agents: doing small changes in one big shot because it
_feels_ fast, then paying for it in an integration storm; or doing structural
changes incrementally, one accreted branch at a time, until the module is a
delta with no shape. Either way the cost is a multiple of the other way.

## Why the order matters

One-shot before iterate is not arbitrary. A one-shot into an unstructured
problem produces confident slop; an iteration loop with no first skeleton has
nothing to converge _on_. Epsilon's order — whole, then right — mirrors how
you'd rebuild an engine: lift it out as a unit, then fix the one part that's
worn. Iteration is only cheap when structure is already settled enough that a
change means one thing.

And the loop closes through the spec, not through memory. When the running
system teaches you something the spec didn't know — the API is slower than
advertised, users paste the code before reading the label — the correction
lands in the spec first on the next change. Otherwise every future agent
discovers the same thing by breaking it, which is how knowledge becomes
archaeology.

## Reading the failure modes early

You will recognise two ghosts in this loop, because they have careers: this
looks like waterfall with the bad parts (big spec, then the floor drops out),
and it looks like agile with the discipline removed (iterate, but a machine
did the typing so nobody actually knows what changed). Chapter 7 takes the
waterfall ghost apart in detail; Part III is the answer to the second one. The
short version, which you should treat as the book's thesis:

> Agents invert who does the work but not who does the thinking. A method that
> assumes either one changed — that planning is now free, or that thinking can
> be delegated — is a method for someone else's accident.

## Exercises

1. Take the next three changes on your plate and label each _structure_ or
   _behavior_ in one sentence each. Note how long the labeling takes. If it
   takes more than a minute per change, your team lacks a module map — that's
   pattern EPSILON-900's problem, not yours.
2. Pick one past change you one-shot that should have been iterated (or the
   reverse). Write the two-sentence postmortem: what it cost, what the other
   phase would have cost.
3. Find a fact your team knows that lives only in heads — a rate limit, a
   deployment quirk, a UI behavior. Put it in the nearest spec-adjacent file
   in one commit. Watch how long until an agent quotes it back to you.
