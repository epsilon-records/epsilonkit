---
title: 'One-shot: Building It Whole, Once'
description: 'The one-shot phase: scoping a spec to one buildable unit, generating the whole skeleton in a single pass, and using throwaway one-shots so structure is decided where it is cheapest to change.'
---

# One-shot: Building It Whole, Once

The one-shot is the act of generating a whole thing from a spec in a single
pass: the module, its interfaces, its tests, its docs — before iterating on
any of it. It sounds like a prompt trick. It is a scoping discipline, and the
trick part is minor.

The reason to build whole-and-once is in Chapter 2's economics: structure is
cheap to generate and ruinous to retrofit. A one-shot is how you _decide the
shape_ of a thing while the shape costs nothing. Nobody loves the first
skeleton; the point is that you're allowed to love it least at the exact
moment replacement is free.

## Scope: one spec, one unit, one shot

A one-shot is scoped by the spec it implements. Three rules, learned expensively:

1. **One buildable unit per shot.** A package, a service, a screen, a
   protocol. If the spec has sections that could ship independently, that is
   two specs and two shots. Multi-unit one-shots produce multi-unit confusion:
   the agent averages your priorities and nobody can tell which half it was
   aiming at.
2. **The spec must name its non-goals** (Chapter 4). In a one-shot, an
   unstated boundary is an invented boundary. This is the single highest-
   leverage sentence you can add to any prompt.
3. **Expect to throw the first one away — budget it.** For anything structural,
   run _two_ one-shots and keep the better skeleton: the first discovers what
   the spec actually means, the second is written knowing that. Teams that
   shot-once-and-keep are, in our review data, simply choosing whichever
   shape the agent guessed.

Repo: `config/scripts/typecheck/project-execution/` — the typecheck
separation landed as a discardable one-shot skeleton during an experiment
week; the kept version is the second one. Nobody regrets the hour.

## The brief

A one-shot brief is a document, not a chat message, and it has five parts in
this order:

```mermaid
flowchart LR
    A[Spec path — cite, never paste] --> B[Non-goals restated]
    B --> C[Interfaces that must exist]
    C --> D[Verification contract: how the shot is judged]
    D --> E[Disposal: what happens to the output]
```

- **Cite the spec path.** Provenance discipline (Chapter 3): the shot's output
  must trace to a spec, not to a paraphrase. Pasting spec text into prompts
  is where rung 2 starts.
- **Restate non-goals even if the spec has them.** Restating is free; the
  model attending to them twice is the cheapest guard against the helpful
  adjacent build.
- **Name the interfaces that must exist.** The one point where the shot is
  allowed to be told _how_ — because the interfaces are the thing your next
  iteration depends on being stable. Everything inside them is the agent's.
- **State the verification contract before the build:** which tests must
  exist, what CI job judges this, what "done" checks. A one-shot without a
  verdict is a demo. (Part III exists to make verdicts automatic.)
- **Decide disposal up front.** Ship candidate, comparison entry, or trash.
  An unowned shot becomes a zombie branch by entropy alone.

## What goes wrong, and what it teaches

**The confident wrong skeleton.** The most common one-shot failure is a build
that is structurally sound against a misread spec, because structure is
exactly what a confident generator does well. You will not notice in review,
because the diff looks like what you asked for. You notice at the second
feature, which is too late. Countermeasure: judge a one-shot by its
_interfaces and invariants first_ — five minutes reading the exported surface
and the L2 spec file the shot wrote for itself — not by its internals.

**The shapeless blob.** Sometimes the agent produces a faithful transcription
of the spec with no opinion: a class with the spec's paragraph structure,
functions named after sentences. This is fine and cheap: run the second shot
asking explicitly for the seam where you expect change. Never let shot one
become the design by default.

**The overbuild.** Your forty-line requirement arrived as a framework. The
invariant to check: _can I name the code path that would not exist if the spec
hadn't been written this week?_ Overbuild is drift arriving early, in the
shot rather than after it. Delete it now, while deleting costs one message.

## One-shotting outside code

The same move works on any artifact whose structure is sticky: API shapes,
database schemas, CI pipeline topologies, directory layouts, this book's
table of contents (Chapter 20 shows the two drafts of it). The general form:

> Generate the whole thing fast, judge the skeleton while it's cheap, keep or
> discard, then let iteration do the expensive behavioral tuning that structure
> can't decide.

If you take one sentence from this chapter into your week, take this one:
**the first one-shot is not the build, it's the interview.** You're finding
out what your spec knows. Budget for two, judge by shape, and dispose
deliberately.

## Exercises

1. Take a pending structural change and write the five-part brief. Before
   running it, hand the brief alone to a colleague (or a fresh model) and ask
   "what would this build?" Any surprise is a spec bug you fixed for free.
2. Run the two-shot protocol on something small: build it, read only the
   exported surface, build again asking for a seam at the place you expect to
   change. Note which skeleton you kept and the one sentence that decided it.
3. Open your last merged agent PR and find the code path that "would not
   exist if the spec hadn't been written this week." If you can't find any,
   congratulate the reviewer. If you find several, start measuring overbuild
   the way you measure bug counts.
