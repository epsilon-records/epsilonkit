---
title: 'Iterate: The Small Loop'
description: 'The iteration phase in detail: smallest honest change, verdict from CI, keep or revert, checkpoints for state the machine cannot remember, and how reality gets folded back into the spec.'
---

# Iterate: The Small Loop

Iteration is where agents stop being a novelty and become a workmanship
question. The one-shot decided the shape; now the shape meets reality, hourly,
and the method is: **make the smallest honest change, get a verdict, keep or
revert.** Every word of that sentence has a scar attached.

## The smallest honest change

Honest means it actually addresses the thing you noticed, not a symptom one
layer out. Smallest means it contains nothing else. This sounds like standard
engineering hygiene; under agents it becomes load-bearing, because an agent
allowed to "also" fix things in an iteration turn is manufacturing drift at
rung 3, at volume, in your house style.

Concretely, in Epsilon an iteration turn is one of:

- one failing behavior → one cause → one change that makes the verdict green;
- one green-but-wrong artifact → one correction to spec, test, or name;
- one confirmed dead end → one deletion (which is a change, and often the best one).

If the loop needs two of these, it runs twice. The discipline buys the only
property iteration is actually for: **when the verdict changes, you know what
caused it.** A human doing a three-hundred-line drive-by fix loses that
property on a good day. An agent doing it loses it structurally — it was never
going to remember which of its "also" edits mattered.

## The verdict must not be "looks right"

```mermaid
stateDiagram-v2
    [*] --> Observed: something is false
    Observed --> Brief: state the target + cite the spec
    Brief --> Changed: one agent turn
    Changed --> Verdict: tests / typecheck / coverage diff / ratchet
    Verdict --> Kept: green, reviewed at the seam
    Verdict --> Changed: red, same brief
    Verdict --> Brief: red, brief was wrong
    Kept --> Spec: reality taught something
    Spec --> [*]: next observed falsity
```

The arrows out of `Verdict` are the whole method. _Red, same brief_ means the
change was insufficient. _Red, brief was wrong_ means the iteration taught you
something — go fix the brief or the spec, not just the code. The failure mode
is the arrow nobody draws: verdict by vibe, where "CI is green-ish and the
screenshot looked fine" becomes keep. Vibe verdicts are how drift survives to
production with a smile.

Part III's gates (coverage on the diff, mutation, ratchets) exist to make the
verdict honest _mechanically_, because humans — and now agents — cannot
maintain a discipline of "I will actually check" across forty turns a day.

## Checkpoints, because the machine doesn't remember

Agents don't carry state between turns the way a developer carries a working
morning. So the loop runs against _artifact_ memory, not conversational
memory:

- **Worktree per intent.** The branch name and its commits are the state. A
  handoff to a fresh agent cites the branch and the spec, never the chat.
  (EPSILON-903, EPSILON-904)
- **Commit-per-iteration, squash for humans.** The loop's unit of work is the
  commit; the reader's unit is the PR diff. Reverting is a first-class verb:
  _revert to the last green and re-brief_ beats _iterate on top of a wrong
  direction_ every time, but only if the loop commits each turn, so there is a
  last green to revert to.
- **The spec is the save file.** When a chain reaches rung 4 (citing diffs,
  not specs — Chapter 3), stop the loop, re-cite, restart from a checkpoint.
  Restarting costs one brief; continuing costs you the archaeology project
  where you reconstruct what the last six agents meant.

## Folding reality back: the loop's exit

Iteration produces a constant trickle of facts the spec didn't know: the
upstream rate limit is real but undocumented, users paste the verification
code before they read the label, the terminal emulator really does send that
byte sequence. The loop exits by _deciding_ each fact: it goes into the spec
(then the next agent inherits knowledge), into a test (it became an
invariant), or into a named non-goal (we decline to solve this). Facts that go
into neither are not free — they are ε, and Chapter 3 told you what the tax
does.

This is also the moment the iterate phase feeds the _next_ one-shot. An
iteration that discovers the module is shaped wrong is not an iteration
anymore; it's a structure change, and it gets a spec update and a fresh shot.
Budget rule, inverted: when small changes keep needing large briefs, stop
iterating and re-structure. Teams that never notice this produce systems whose
architecture is a pile of scars.

## What good looks like

From the outside, a healthy iteration loop on a repo built this way is almost
boring: many small commits, most red-to-green in one or two turns, a
noticeable rate of pure deletions, and the spec file touching in a larger
share of PRs than it "should." If your agent branches are long, mixed, and
silent about intent, you don't have an iteration problem; you have an honesty
problem in the brief, and no model upgrade fixes it.

## Exercises

1. Instrument your next five agent turns: after each, write one line — what
   changed, what verdict decided it, was the brief right. The ratio of _brief
   was wrong_ to _red, same brief_ tells you whether you're iterating or
   guessing.
2. Take your longest open agent branch and split it into honest iterations.
   Expect one "the direction was wrong at commit three" discovery; write its
   lesson into the nearest spec before you forget why.
3. For one week, log every fact discovered in iteration that dies in a chat
   thread. End-of-week, pick the top three and file them: spec sentence,
   test, or named non-goal. Measure the difference next week in re-learned
   mistakes.
