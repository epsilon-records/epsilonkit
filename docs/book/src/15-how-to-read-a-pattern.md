---
title: 'How to Read a Pattern'
description: 'Conventions for the Epsilon Pattern catalogue: the eight-section pattern form, the reserved EPSILON-900 id band under epic EPSILON-879, how patterns relate to the Method and EXP, and a symptom index.'
---

# How to Read a Pattern

This part is a catalogue, not a narrative: you'll use it like a reference —
lookup by problem, read the entry, steal the structure. It follows the
Alexander/Gamma convention because that convention has survived forty years of
people trying to improve it, with one Epsilon addition: every pattern carries
an _anti-pattern_ and a _crime scene_ — the failure it prevents, named in the
past tense, because a pattern nobody can connect to a wound is decoration.

## The pattern form

Each entry has eight sections:

| Section                         | The question it answers                               |
| ------------------------------- | ----------------------------------------------------- |
| **Id & name**                   | What do we call this at 2am?                          |
| **Also known as**               | Words your team may already use for it                |
| **Problem**                     | The recurring force-shaped pain, stated as symptoms   |
| **Context**                     | When this pattern applies — and when it's too early   |
| **Forces**                      | The competing truths it has to satisfy simultaneously |
| **Solution**                    | The structure, with its rules and boundaries          |
| **Grounding**                   | Where this runs in the real world (`Repo:` paths)     |
| **Anti-pattern & consequences** | Its impostor; what to watch for as cost               |

Read the Problem and Anti-pattern sections first; they decide whether the
rest is worth your minute.

## The id band

Patterns are numbered `EPSILON-900` through `EPSILON-915` — the band reserved
for the pattern language under the catalogue epic EPSILON-879. Ids are
stable, cited in briefs and reviews (`908` is faster to type than _ratchet
gate_ and cannot be paraphrased — Chapter 3 would like a word). Ids are
**retired, never reused**: a pattern that dies of success or of evidence keeps
its number in the graveyard appendix. The numbering was deliberately placed
above the live ticket range so a citation can never be ambiguous about
whether it means a pattern or a ticket.

## Where patterns sit relative to the method and EXP

```mermaid
flowchart TD
    M["The Method (Part II) — how one change travels: Spec, One-shot, Iterate"]
    X["EXP (Part III) — the law: what must be true of every change"]
    P["Patterns (this part) — the reusable structures that make the law buildable"]
    M --> P
    X --> P
    P --> C["Case studies (Part V) — the catalogue, working"]
```

The method is a _process_; EXP is a _rulebook_; patterns are _shapes you
choose_. "Add a ratchet" is EXP; "The ratchet as designed here — baseline
file, red-on-increase, re-pin on decrease, incident citation in the pin
commit" is EPSILON-908. You cite patterns in review the way you cite clauses:
_"this PR violates 902, the two-shot was never budgeted"_ is a sentence that
ends arguments, which is the entire point of naming things.

## The catalogue, indexed by symptom

- The docs don't describe the code, or the code doesn't describe the docs → 900, 901, 912
- I asked for one thing and the diff contains four → 902, 905, 906
- The agent broke something that had already been fixed → 900, 904, 908
- Tests are green and the bug is real → 905, 907, 909
- Nobody can say why this module exists → 900, 911, 914
- The handoff chain has lost the plot → 904, 911, 914
- CI takes forever and still lets things through → 906, 907, 908
- Tests pass only on the author's machine, or only when watched → 909, 910
- The team is drowning in PRs it's afraid to merge → 906, 907, 909, 913

## Exercises

1. Read the sixteen Problem sections in order, in ten minutes. Note which
   three describe your current project. That's your adoption queue; the other
   thirteen will describe it by spring.
2. In your next review, cite one pattern by id against a real PR (yours). If
   the id feels silly out loud, the naming failed — report it to the
   catalogue (epsilons@epsilon-records is the wrong address; file against
   EPSILON-879) and keep using the name anyway until it stops feeling silly,
   which takes about three weeks.
3. Find a pattern from the catalogue your project enforces by vibes. Write
   its missing artifact — the baseline, the gate, the spec sentence, the
   exception list — and close the gap between discipline and accident.
