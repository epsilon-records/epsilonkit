---
title: 'B. Glossary'
description: 'Definitions for the loaded words of Epsilon: ε, spec drift, the ladder levels, one-shot, budget rule, ratchet, canary, golden journey, fold-back, Quiet Machine, Checkpoint Handoff, and the EXP status markers.'
---

# Appendix B. Glossary

Ordered by first load-bearing use, not alphabet — this is a book you'll flip,
but a vocabulary you'll learn.

| Term                         | Definition                                                                                                                                                                                          |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **ε (epsilon)**              | The distance between the intent of a system and the behavior of a system. Never zero; the method's goal is convergence, not elimination.                                                            |
| **Epsilon Method**           | Spec → One-shot → Iterate: the journey of one change from intent to shipped.                                                                                                                        |
| **EXP**                      | Epsilon Extreme Programming — the verification discipline of Part III; "extreme" now refers to verification strength, not cadence. Informally also "experience," because the list grew from graves. |
| **spec**                     | A versioned statement of what must be true, with owner, non-goals, and at least one check that can fail against it. Not a plan, not a design doc, not a transcription of code.                      |
| **spec drift**               | Growth of ε by paraphrase: every hop of intent between representations loses constraints; drift is the accumulated loss, rung by rung.                                                              |
| **drift ladder / rungs 1–5** | Stale spec → divergent prompt → divergent diff → diffs-as-spec (self-sustaining) → spec deleted as wrong.                                                                                           |
| **L0–L3 (the ladder)**       | Spec levels of abstraction: product intent; operational spec; module spec; executable spec. May add concreteness downward; may not contradict upward.                                               |
| **non-goals**                | The named things this work will not do. The highest-leverage section of any spec; unstated boundaries are invented boundaries.                                                                      |
| **one-shot**                 | Generating a whole buildable unit from a spec in one pass, for the purpose of _judging structure while it's cheap_.                                                                                 |
| **budget rule**              | Structure changes get one-shots; behavior changes get iterations. Misclassifying is the phase error behind most agent-era accidents.                                                                |
| **two-shot budget**          | Structural work pays for two one-shots; the first is the interview, only the second accumulates.                                                                                                    |
| **fold-back**                | The loop's exit step: new facts from reality are routed — spec sentence, test, named non-goal — not left in transcripts.                                                                            |
| **AGENTS.md (Living Spec)**  | The short, owned, directory-level L2 spec file every agent reads at work-start and every PR may amend.                                                                                              |
| **worktree per intent**      | Isolation law: one named worktree per intent from creation to deletion; the branch _is_ the checkpoint.                                                                                             |
| **Checkpoint Handoff**       | Four-field handoff — intent, spec paths, checkpoint, disposal — replacing transcript context.                                                                                                       |
| **smallest honest change**   | Iteration unit: one falsity, one cause, one change; no "also"s.                                                                                                                                     |
| **verdict**                  | The machine-made answer to an iteration: green/red from a named check, never "looks right".                                                                                                         |
| **golden journey**           | A tiny set of scripted real-app arcs (not component tests) whose joint failure means the product is down.                                                                                           |
| **Diff Coverage Gate**       | 100% of _changed_ lines executed by asserting checks, or a named exception in the diff.                                                                                                             |
| **named exception**          | A gate waiver declared in the diff with rule id, scope, owner, one-line why, and expiry — greppable, reviewed as a class.                                                                           |
| **photographer suite**       | Tests that photograph the implementation: green on arrival, blind on impact; the default failure mode of post-hoc agent tests.                                                                      |
| **mutation canary**          | Faults injected into changed code; tests must kill them. A survivor is a finding that something changed nobody depends on.                                                                          |
| **equivalent mutant**        | A fault with no observable behavior change; triaged, not chased. Kill rate near 100% is a lie or a waste.                                                                                           |
| **ratchet**                  | A CI check pinning the current count of a bad state; growth fails, shrinkage re-pins. The baseline's trend is the roadmap.                                                                          |
| **admission gate**           | A CI check requiring a declared, owned exception artifact before a protected class of change may exist at all.                                                                                      |
| **Quiet Machine**            | Verification law: no check may require the machine's attention to give the machine an answer — hidden windows, CDP screenshots, background launches.                                                |
| **attention budget**         | Review hours per day are the capacity ceiling; WIP caps and gate investment follow from it, not the reverse.                                                                                        |
| **[G] / [R] / [A]**          | EXP status markers: Gated in CI / enforced in Review / Adopting. Never collapse them; a checklist that mixes them is theatre.                                                                       |
| **composite**                | A labelled honest shape from several real incidents with particulars removed — the book's only allowed anecdote genre.                                                                              |
| **pattern id**               | Stable `EPSILON-9xx` catalogue number; retired, never reused; the 8xx band is tickets, 879 is this book's epic.                                                                                     |

## Exercises

1. Pick the three terms you've never seen defined this way. For each, write
   one sentence about your codebase using the definition exactly as written —
   that's the fluency test.
2. Which term does your team already have a _different_ name for? (Most do
   for "non-goals" and "ratchet".) Choose one and adopt the book word in
   reviews this week; report whether arguments got shorter.
3. Add the term your team uses constantly that's missing from this glossary.
   That's a candidate pattern — and a candidate comment on this appendix.
