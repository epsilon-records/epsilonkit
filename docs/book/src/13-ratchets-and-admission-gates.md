---
title: 'Ratchets and Admission Gates'
description: 'How lessons become law mechanically: ratchets freeze a bad-state count and allow only decrease, admission gates require a signed-up exception before a violation can land, and both are the CI form of the spec ladder.'
---

# Ratchets and Admission Gates

The previous three chapters are about checking _this_ change. This chapter is
about the institutional memory problem, which in an agent shop is acute:
**how does a lesson learned in March still prevent the same mistake by a
stateless executor in November?** Humans answer with culture, which decays at
review speed. Epsilon answers with mechanism, in two shapes small enough that
CI runs them thousands of times a day and agents can't paraphrase them.

## The ratchet

> **A ratchet is a CI check that pins the current count (or set, or budget) of
> a measurable bad state, and fails on any increase.** The number may only go
> down — never back — and each decrease is _re-pinned_, so today's violation
> can become a hard zero while a cleanup branch that touches nothing else
> stays green.

Repo: `config/scripts/static-analysis/ratchets/` and the ~40 `check:*-ratchet`
targets in the root package.json — file-length budgets (`check:max-lines-
ratchet`), banned API counts, import-boundary weights, localization coverage,
flaky-test patterns, `@ts-nocheck` occurrences, vague module names. Each
ratchet is one JSON baseline plus a script. This is what a team's scar tissue
looks like when it's _executable_ rather than folkloric: `main-sync-fs-
ratchet` exists because a synchronous `fs` call froze the app's main process;
`daemon-blocking-call-ratchet` because of a _second_ freeze with worse
consequences. Before the ratchets, those incidents lived in the memory of two
people; now they live in every PR, including PRs whose author (human or model)
wasn't born for the incident. This is Chapter 3's instrument list, generalized
into a _style of CI_: every lesson gets the cheapest check that can re-
teach it forever.

Why not just forbid the pattern? Because a blanket ban on existing counts is
a freeze on the codebase, and frozen codebases rot faster than ratcheted
ones; a blanket "be careful" is nothing. The ratchet is the move that is both
truthful and movable: today's mess is legal, growth is illegal, the baseline
trend _is_ the engineering roadmap, and reviewers can tell you in one number
which direction a subsystem is going. For agents specifically, it also
converts judgment into a visible verdict (Chapter 6): an agent that "also
tidies" the file it's editing and grows a ratcheted count gets a _red that
means something_ rather than a human comment it will paraphrase into oblivion.

```mermaid
stateDiagram-v2
    [*] --> Baseline: pin current bad-state count
    Baseline --> PR: any change
    PR --> Green: count same or lower
    PR --> Red: count higher
    Red --> PR: fix the new violations
    Green --> Repin: cleanup merged, lower count pinned
    Repin --> Baseline
```

## The admission gate

A ratchet measures quantity. Its sibling handles quality on the axes where
measurement would lie — where the _right_ answer needs a human on record.
An admission gate fails any diff that touches a protected surface _without a
named, structured exception_: a flag declaration, a signed-off protocol
migration, a compat-fence crossing, an entry in an owned allowlist.

Repo: `check:daemon-protocol-crossing`, `check:compat-boundary-imports`,
`check:runtime-launcher-protocol-ratchet`, the typecheck `e2e-admission`
gate, and `check:reliability-gates` — plus the protected-telemetry-milestone policy in
`Repo: docs/agents-md-refs/protected-telemetry-milestones/`, which requires
milestone-shaped changes to declare themselves where a reviewer (or a
ratchet) can find them. Where a ratchet says "this count may not grow," admission says
"this _kind_ of change requires a signature before it exists," which is the
difference between a speed limit and a gate with a person at it. The person
is the point: in agent shops the failure mode is a very confident PR that
_technically_ fits the rules, and the only defense is a rule shaped like
"stop and get a human to own this decision."

Design rules, learned from gates we've had to redo: an exception must be
declarative and greppable (a line of code, a manifest entry — never a
"reviewed in Slack"), it must name its owner, and it must be _small_: an
exception with three free-text fields gets filled with `n/a`, and your gate
is now theater with paperwork.

## The two gates in their place

Together, ratchet and admission are how the spec ladder (Chapter 4) reaches
into CI. L1 and L2 prose can catch a human; the agent catches only what is
_checked_, and checked things are L3 by definition. Ratchets encode
quantitative invariants ("sync fs calls on main may never increase"); admission
gates encode structural ones ("the wire format changes only with a migration
plan"). The rest — the qualitative judgment of _is this the right behavior_ —
stays with humans, which is exactly the division of labor Chapter 9 promised:
the machine gets the loops, the human gets the assertions about direction.

Teams adopting these start with the obvious ratchet (the count you already
argue about weekly), pin it once, and let the argument die. Within a quarter,
the habit inverts: instead of relitigating the style, you ship a two-line
baseline and it relitigates itself, on your side, forever. That is what
institutional memory is for.

## Exercises

1. List the five patterns your team argued about most in reviews last quarter.
   For each, name the number that would ratchet it. If no number exists,
   that's information — you need an admission gate or a better argument.
2. Pin one ratchet this week: the banned call, oversized files, un-pinned
   dependencies, whatever your current embarrassment is. Write the baseline
   today, and note in the commit which incident earned it (the memory is the
   point; cite it).
3. Choose your most dangerous surface (schema, auth, money path, wire
   protocol). Write its admission rule in one sentence: what must exist in the
   diff before this change is allowed to exist. Add the template line that
   enforces it, or the check that reads it.
