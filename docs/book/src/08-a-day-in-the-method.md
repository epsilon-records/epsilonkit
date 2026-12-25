---
title: 'A Day Inside the Method'
description: 'A worked walkthrough of Spec → One-shot → Iterate over one ordinary engineering day in a repo built this way, including the two moments where the method is tempted and what it chooses.'
---

# A Day Inside the Method

Parts I and II so far have been anatomy. This chapter is the organism walking.
Below is one ordinary day of a real-shaped change in a repo built the Epsilon
way — composite in the way Chapter 1 flagged, but every mechanism in it is
described as it actually runs here. If you read only one chapter before trying
the method, read this one; if you read this one, you should still read the
rest, because the day elides every decision that made it possible.

**09:05 — The observed falsity.** Priya opens an issue she filed herself last
week: _the remote terminal drops scrollback when the window resizes._ She
reproduces it in ten seconds. That's the loop input — not a task from a
backlog, a fact about reality.

**09:20 — Triage by the budget rule.** Is this structure or behavior?
Behavior: a data path exists and is shaped fine; it loses state on an event.
So: iterate, no one-shot, no ceremony. Labeling took ninety seconds and kept
her from the trap (a "comprehensive terminal-state redesign" one-shot) that
the same bug generated in a less disciplined week.

**09:25 — The brief.** She writes the iteration brief as a file in the
worktree: _Resize must preserve the visible scrollback and the buffer._ The
brief cites `src/terminal/AGENTS.md` (which already states the buffer's
ownership invariant — written six weeks ago because of a _different_ resize
bug; that's the ladder paying rent) and names the non-goal: _not changing
resize reflow semantics, again._

**09:40 — Temptation one.** The agent's first attempt passes all existing
tests while fixing nothing, because nothing tests "visible scrollback after
resize." The verdict machinery shrugs; the bug is invisible to it. This is the
moment the method decides its own honesty: **the fix is not allowed to ship
until the behavior exists as a test.** (Part III's whole argument compressed
into one sentence.) Priya converts her repro into a golden-journey test case
— executable spec, L3 — in eleven minutes, and watches it fail.

**09:55 — Iterate, turn one.** Fresh brief with the failing test cited. Agent
makes it green plus deletes a now-redundant buffer-rebuild branch. +18/−34.
**Turn two** on the same brief: a second resize path in the alternate renderer
also loses scrollback; test extended, fixed. 40 minutes, three commits, each
red-to-green, revertable individually.

**10:30 — The verdict.** CI is boring by design: typecheck, unit selection,
golden journeys, coverage on the diff (100% gate — the new lines are all in
the two resize paths _and_ the test counts as covering them because a human
wrote what it proves), the flaky-pattern ratchet, and the wire-format
admission check because the daemon protocol was grazed. The PR body template
forced: intent → spec cited → non-goals → what the second turn changed.
Review by a colleague is five minutes, mostly reading the interface of the
change rather than its guts — which is what the gates make safe.

**11:00 — The fold-back.** Two facts this morning's reality produced that no
spec owned: (1) the alternate renderer has its own resize path — now a
sentence in `src/terminal/AGENTS.md`, because an agent that doesn't know this
will "fix" resize again next month; (2) golden-journey coverage of
scrollback-after-resize now exists — no doc needed, the test _is_ the doc.
Priya files (1) as a one-line spec diff that references this PR. Epsilon
shrunk; the tax on the next person did too.

**11:15 — The other one-shot.** The morning's second half is a _structure_
change: the team is splitting the notification fan-out into its own module.
That's a two-shot day: brief, skeleton, judge the exported surface at lunch,
second skeleton after the spec survives the conversation, then the iteration
phase starts tomorrow. (The 09:40 temptation, by the way, is what the L3
plan for the new module will pin down _before_ the first skeleton is trusted —
the day's two halves teach each other.)

## The three temptations

Every day shaped like this one has three moments where the method is cheaper
to violate than to follow, which means every day shaped like this one _will_
be violated by someone, which is why this section exists:

1. **"Just fix it, the test is annoying."** Without the executable spec, the
   bug is unlicensed in both directions — it can silently return, and the fix
   can silently mean something else. Eleven minutes is the whole cost.
2. **"Also clean up while you're in there."** The loop's value is causal
   attribution between verdicts. Each `also` is a tax on that attribution,
   paid by the next reader.
3. **"The spec is wrong, but the code works."** Either the spec gets amended
   or the behavior gets a named exception, but "works" is not an argument —
   it is a snapshot of what nobody tested yet.

## What the day did _not_ need

No estimation meeting. No "which model should we use" debate (the brief cited
specs, not vibes; the executor is fungible — that's a _feature_ of
provenance discipline). No QA ticket for the regression, because the repro
became a journey test at 09:40. No postmortem, because the fold-back step at
11:00 is postmortem-as-workflow, ninety seconds per fact. The method's claim
is not that days like this are magical; it's that they're _composable_ — a
hundred of them produce a codebase you can still describe, which is the only
codebase agents can keep working on.

## Exercises

1. Time your next three bug fixes from repro to merged. Note where the eleven
   minutes went: brief writing, verdict building (tests!), spec folding. The
   largest share is your team's method gap, whichever it is.
2. Write today's version of Priya's 11:00 fold-back for something you learned
   last week and never wrote down. One sentence, nearest spec file, link the
   incident.
3. Find a PR you merged recently that contains two "also clean up"s. Re-split
   it in your head: which verdict would each half have had? If you can't say,
   the PR had no verdict — it had a mood.
