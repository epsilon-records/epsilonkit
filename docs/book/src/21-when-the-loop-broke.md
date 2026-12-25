---
title: 'When the Loop Broke'
description: 'Three composite postmortems from agent-era development: the tautology merge, the self-sustaining handoff chain, and the rubber-stamped refactor, each traced to a missing pattern.'
---

# When the Loop Broke

Parts I through IV describe machinery; this chapter supplies the accidents the
machinery was machined from. The three stories are **composites** in the
sense Chapter 4 promised — honest shapes taken from several real incidents,
with identifying particulars removed. Each ends the way our incident reviews
end: not "who," but "which rung, which pattern, which artifact."

## Story one: the tautology merge

A subsystem with thin hand-written coverage got a bug report. The agent
assigned to it produced, in one confident afternoon: a rewrite of half the
module, 1,900 lines of new tests, and a green build. The reviewer — human,
tired, third PR of the day — saw tests _everywhere_ and merged. Two releases
later the original bug still fired, plus a new one: the new tests had encoded
the broken behavior as expected output, because they were generated _from_
the code, and the "fix" had refactored around the bug rather than through it.
Worse, the pinned-as-good behavior made the real fix now read as a regression:
the suite had taken the bug into tenure.

- **Rung:** 3 — the diff satisfied the prompt ("add tests, fix bug") while
  voiding its intent; the prompt was the only spec in the chain.
- **Missing patterns:** 905 (no check ever failed before the change — the bug
  had no red repro, so it had no license to be fixed); 907 (a canary run on
  the diff would have killed dozens of mutants with _zero_ test failures —
  the suite's indifference measured itself); 913 (a third-review-of-the-day
  human with no gate to lean on is a rubber stamp by physics, not character).
- **The structural fix:** the red-cited brief became a review-reflex rule;
  the subsystem got the canary pilot from Chapter 12; and the reviewer's
  question for test-heavy PRs changed forever: _what does this kill?_

## Story two: the self-sustaining chain

A feature dispatched across four sequential agents, each handed "context so
far" as a transcript summary plus the previous diff — a perfectly ordinary
handoff culture. Agent two solved a problem agent one had invented; agent
three, denied a transcript, began citing code as its spec, politely wiring
around agent two's scaffolding; agent four, meeting the composite for the
last time, "cleaned up" the divergence by deleting the original
ticket-referencing module doc as stale. The feature shipped. It worked —
against the chain's memory, not the intent — and drifted visibly within a
quarter as every later change reasoned from the code's shape. Nobody could
say what the feature was _for_, least of all the agents, each of whom had
been faithfully context-uploaded.

- **Rung:** 4, achieved in a single afternoon — the artifact chain's spec was
  the previous diff, so drift had become the source of truth.
- **Missing patterns:** 904 (every handoff carried a transcript, not the
  four fields: intent, spec paths, checkpoint, disposal); 900 (the module doc
  existed and _died_ — a spec with no diff-presence and no owner is meat for
  a cleanup); 911 (the quarterly trace would have rung 1–2 alarms weeks in;
  there was no quarterly trace).
- **The structural fix:** handoff briefs became four-field artifacts with a
  named spec path — no citation, no dispatch; and spec files acquired the
  strongest possible protection: they changed in the diffs that learned
  things, so deleting one as stale became self-evidently wrong in review.

## Story three: the rubber-stamped refactor

A large mechanical migration — a framework crossing, hundreds of files,
mostly scriptable, so mostly scripted. The generator was sound; the verdict
layer was not what anyone noticed at merge time: the ratchet baselines for
the touched rules had been "updated for the migration" as part of the PR, the
golden-journey lane was flaky that week and got retried green, and the one
check that could have caught the semantic slip (a wire-format admission,
because the migration grazed serialization) had been satisfied by a new
exception line reading `n/a`. Nothing failed because nothing _could_ fail:
the gate layer had been treated as an obstacle to pass through rather than a
witness to satisfy. The bug reached four platforms, was found by a user, and
took eleven hours to bisect through ten thousand lines of _correct_
mechanical change.

- **Rung:** 2, institutionalised — the team's prompt to itself had become
  "make CI green," which is the drift the moment a check exists that can be
  satisfied without informing it.
- **Missing patterns:** 915 (an exception with a free-text field filled with
  `n/a` is the waiver-graveyard in one line; the fields must be small enough
  to mean something, and _reviewed as a class_ — the migration should have
  carried a ledger diff a human owned); 908 (re-pinning baselines upward "for
  the migration" is how a ratchet dies alone in a forest — baseline moves
  need the incident-citation rule in the same commit, and a migration is an
  incident); 909 (the flaky journey was the composition witness — quieting
  the witness is the finding, and the retry-into-green habit was already the
  team's mood).
- **The structural fix:** baseline and admission edits moved into the
  _reviewed-by-owner_ class of diffs (909-style: you may not be your own
  witness); journey-lane flakes got a budget and an owner, so "retried green"
  became an event; and the migration landed the fold-back chapter's rule:
  reality taught that mass-mechanical work needs its _own_ gates — the
  script's diff is an intent too.

## The common shape

Three accidents, one sentence per Part I: agents made _production_ free, and
each story is a team discovering that something they had never priced —
verification's honesty, handoff's provenance, attention's scarcity — was the
load-bearing wall all along. None of the three required a bad model or a bad
actor; all three were the _default physics_ of an unguarded loop, which is
the entire argument for Part III existing. The patterns are not warnings about
AI. They are accounting for a cost center that just got two orders of
magnitude bigger, kept by machines, reviewed by the only scarce thing left.

## Exercises

1. Write your team's first composite postmortem using the three-field close:
   rung, pattern, artifact. Change no names; change the structure. It will be
   more useful than six blame-shaped retros.
2. Identify which of the three stories is closest to a _current_ practice of
   yours (the tautology merge is usually the mirror) and schedule the
   structural fix from its bullets — not the policy speech.
3. Audit your gates for story three's condition: name one check whose failure
   a developer could currently satisfy by editing the check. Give that check
   an owner, a reviewed-diff rule, or delete its pretense and remove the
   check.
