---
title: 'Spec: Writing Down What You Mean'
description: 'The spec artifact in depth: levels of the spec ladder, what belongs and never belongs in a spec, the AGENTS.md convention, and how a spec earns the right to be an input to a one-shot.'
---

# Spec: Writing Down What You Mean

A spec, in Epsilon, is one thing: **a statement of what must be true, in
prose, versioned with the code, small enough to read.** Not a plan, not a
design doc, not a transcript of the implementation. Every argument in this
chapter follows from that sentence, including the ones about what to leave out.

You write a spec because agents are the first collaborators who genuinely
have no access to tribal knowledge. The human who joined in March learned the
weird retry rule from the incident review. The agent learns it from your
spec or from breaking production. Write the spec for the collaborator who
wasn't there.

## The spec ladder

Specs come in levels; the level is a promise about who reads it. Mixing levels
in one file is the most common way a spec dies, because the reader who needs
level 2 will not wade through level 4 to find it.

```mermaid
flowchart TD
    P["L0 Product intent — for humans: the outcome, in a paragraph, no technical nouns"]
    O["L1 Operational spec — for humans and agents: what must be true, constraints, non-goals"]
    M["L2 Module spec — for agents doing the work: interfaces, invariants, failure policy"]
    E["L3 Executable spec — for CI: tests, fixtures, golden journeys that encode L1–L2"]
    P --> O --> M --> E
```

| Level | Answers                            | Fails how                                       | Lives in                  |
| ----- | ---------------------------------- | ----------------------------------------------- | ------------------------- |
| L0    | Why does this exist at all?        | Becomes a manifesto nobody cites                | README, roadmap           |
| L1    | What must be true of any solution? | Becomes a wishlist with acceptance criteria     | Issue/epic body, `docs/`  |
| L2    | What may this module never do?     | Becomes a second implementation in prose        | `AGENTS.md`, package docs |
| L3    | How do we know?                    | Becomes theater: asserts the code, not the spec | Test suite, CI            |

The ladder is a one-way ratchet of concreteness: each level may add detail,
none may contradict upward. If L3 says something that would embarrass L1,
the test is wrong or the spec is stale — and that disagreement is, precisely,
ε asking to be paid.

## What belongs in a spec

- **Outcomes and constraints.** "The daemon survives the terminal dying."
  "Cold start under two seconds on a 2019 laptop." The _what_ that must be
  true and the _bounds_ that make "true" decidable.
- **Non-goals.** The most valuable sentences in the file, because they are the
  only ones that stop an agent from helpfully building the adjacent thing.
  Every L1 spec gets a "Not doing:" list even when it's two items long.
- **Invariants** — things true between every pair of states. Agents are
  extraordinarily good at implementing point-to-point transitions and
  correspondingly bad at noticing that one transition was never allowed to
  exist. If you know the illegal move, write it down.
- **The vocabulary.** Name the nouns once, then never paraphrase them.
  "Worktree" that sometimes means "workspace" that sometimes means "folder
  context" is a bug report against your own spec.

## What must never appear

- **Implementation steps.** The moment a spec says "add a boolean to the
  store and gate it in `renderTab`", a refactor is required to fix the spec.
  The how is the one-shot's output, not its input.
- **Negotiation history.** "Per Alice we're doing X, though Bob wanted Y" is
  archaeology for the humans who weren't there — and the agents reading it
  will drift toward whichever version they cite.
- **Anything the code already says better.** A spec that transcribes
  signatures is a file guaranteed to be wrong within a week.

## AGENTS.md: the spec convention that shipped

Epsilon's L2 level exists in the wild as `AGENTS.md` files: short, directory-
scoped instructions that any coding agent reads on entry, reviewed like code.
This repository dogfoods it hard.

Repo: `AGENTS.md` (root) — build commands, style law, the "never steal focus"
rule, first-class citizens (platforms, remote hosts, mobile, non-git
workspaces), footguns. Repo: `tests/AGENTS.md`, `docs/agents-md-refs/`,
per-directory files beside subsystems. The pattern is general: put the spec
one level up from everything it governs, keep it under thirty lines if you can
and sixty if you must, and treat a stale rule as a failing test.

Two properties make this work that a wiki never achieves. It is **in the
diff** — a change that violates a nearby spec rule shows up in review as a
contradiction between two files in the same commit, which is the cheapest
place to catch rung-2 drift (Chapter 3). And it is **addressable**: an agent's
brief can cite a path instead of pasting prose, which keeps prompt and spec
from diverging, the exact failure of the drift ladder's second rung.

## Earning the right to be an input

A spec is only an input to a one-shot (Chapter 5) if it has: one owner named,
an explicit non-goals section, and at least one L3 artifact that fails when
behavior contradicts it. A document without an owner goes stale at the speed
of politics; without non-goals it invites scope creep with a straight face;
without an executable layer it is fiction that CI cannot cross-examine. If
your spec can't meet that bar yet, run the one-shot anyway and spend the
results on the spec — that trade is what the iterate phase is for.

The discipline has a one-line form, and you'll see it again in every checklist
in this book:

> Write down what must be true, what must not happen, and the words both use.
> Everything else is an experiment.

## Exercises

1. Take your most recent ticket/issue and rewrite its body as an L1 spec:
   outcome, three constraints, a non-goals list, the nouns. Cut at least half
   the original word count. The paragraph you can't cut is the spec.
2. Audit the nearest L2 spec in your codebase (README-as-spec counts). Find
   one line that transcribes implementation (forbidden content) and one
   invariant you know from experience that is missing. Fix both in one commit;
   cite the incident or it's hearsay.
3. Pick two files whose names paraphrase each other (`utils` and `helpers`,
   `manager` and `handler`, "worktree" and "workspace"). Make one vocabulary
   correct in the spec, then rename or fold the loser in code. Note how much
   prompt text this saves per future conversation.
