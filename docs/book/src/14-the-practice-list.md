---
title: 'The Practice List'
description: 'EXP as sixteen named practices with owners and cadence: which are CI-gated in the epsilonkit repo today, which are enforced in review, and how the list grows — one practice per observed failure mode, never more.'
---

# The Practice List

A discipline is a list you can audit against, or it is a mood with a logo.
This chapter is EXP's list: sixteen practices, each with the failure mode it
exists to kill (that's the whole justification test — a practice without a
graveyard is fashion), its owner, and its status in the `epsilonkit` repo
today. Status honesty matters: **Gated** means CI says no; **Reviewed** means
the check is a human with a checklist and the will to bounce; **Adopting**
means we are ratcheting toward gated and you should not cite us as evidence
yet. Appendix A prints these as the actual checklists; this chapter is the
explanation of the table.

| #   | Practice                                                                   | Kills                                 | Owner             | Status                |
| --- | -------------------------------------------------------------------------- | ------------------------------------- | ----------------- | --------------------- |
| 1   | Red test id before the build (Ch. 10)                                      | Behavior shipped unlicensed           | Change author     | Reviewed              |
| 2   | Briefs cite spec paths, never prose copies (Ch. 3)                         | Drift rung 2                          | Change author     | Reviewed              |
| 3   | One buildable unit per one-shot (Ch. 5)                                    | Confident wrong skeleton, unjudgeable | Spec owner        | Reviewed              |
| 4   | Two-shot budget spent on structure (Ch. 5)                                 | First-guess architecture fossilised   | Spec owner        | Reviewed              |
| 5   | Diff Coverage Gate, 100% or named (Ch. 11)                                 | Uncovered new behavior                | CI + reviewer     | Adopting              |
| 6   | Mutation canary on changed code (Ch. 12)                                   | Photographer suites                   | CI                | Adopting              |
| 7   | Ratchet every repeated review argument (Ch. 13)                            | Lesson decay                          | Subsystem owner   | Gated (40+)           |
| 8   | Admission gate per protected surface (Ch. 13)                              | Technically-legal disasters           | Subsystem owner   | Gated                 |
| 9   | Golden journeys pinned and green (Ch. 10)                                  | Composition rot                       | Team              | Gated                 |
| 10  | Smallest honest change, commit per iteration (Ch. 6)                       | Un-attributable verdicts              | Change author     | Reviewed              |
| 11  | Deletion is a first-class iteration (Ch. 1)                                | Zombie scaffolding                    | Anyone            | Gated (size ratchets) |
| 12  | Fold-back: reality updates the spec (Ch. 6)                                | Silent re-learning                    | Change author     | Reviewed              |
| 13  | Worktree per intent; branches are the memory (Ch. 6)                       | Chat-state handoff                    | Anyone            | Gated by tooling      |
| 14  | Handoff briefs name spec + checkpoint (Ch. 3)                              | Drift rung 4                          | Dispatching human | Reviewed              |
| 15  | Verify invisibly: hidden windows, CDP screenshots (see below)              | Focus-stealing, flaky GUI suites      | Test author       | Gated                 |
| 16  | Default to no test; the check persists only where drift is silent (Ch. 10) | Suite sprawl that tests the past      | Test author       | Reviewed              |

A few rows need prose.

**Practice 15** is the one visitors ask about: agent-run UI suites on shared
machines must never steal the user's keyboard or foreground a window, so
every test launch runs hidden (`ORCA_BACKGROUND_LAUNCH=1`) and screenshots
come from CDP against the offscreen renderer. Repo: `tests/AGENTS.md` — four
paragraphs of hard-won rules ("Never set `ORCA_E2E_FOREGROUND=1` on the
desktop") with a ratchet and a launch-policy CI behind the habit. It's on the
list because it generalises: **your verification machinery must not become
the thing you're verifying against** — a suite that needs the machine's
focus is a suite that can't run while a human works, which is a suite that
secretly stops running.

**Practice 16** keeps practice 1 honest. The suite is a budgeted artifact:
every check costs maintenance forever, so the two allowed reasons to make a
check permanent are (a) silent-regression classes — parsers, codecs,
migrations, auth, concurrency, persistence, the list `Repo: AGENTS.md` names
verbatim — and (b) fold-back facts that earned an invariant. Everything else
gets run, shown, and shipped without a new test. The anti-pattern doc is the
long form; the cadence below is the enforcement.

**Practices 5 and 6 are Adopting in our repo, not Gated**, exactly as
promised in their chapters — the gates exist as jobs and review reflexes, the
blocking CI is subsystem-by-subsystem, and anyone copying EXP should schedule
their own ramp rather than inherit our unfinished one. What _is_ fully Gated
and load-bearing today: typecheck across four project flavors, lint/format,
targeted CI via `check:changed`, the ratchet fleet, wire-format admission,
golden journeys on macOS/Linux/Windows matrices, docs-site SEO and media
budgets. That mix — heavy mechanical gating of structure and memory, human
gating of intent — is EXP's actual balance of trust, not a gap to apologise
for.

## The rhythm that keeps the list alive

- **Per change:** practices 1, 2, 10, 12, 14 happen in the brief and the
  fold-back; they take minutes because the artifacts (spec files, test ids,
  worktree names) already exist.
- **Per PR:** the gates (5–9, 11, 13, 15) run without anyone remembering;
  the review reads the seams: interfaces, spec diff, exception lines.
- **Weekly:** the graveyard review, fifteen minutes. Every bounced PR from
  the week is a candidate failure mode; every failure mode without a named
  practice is an admission. New practice gets: a number, a status, an owner,
  and the check or checklist that encodes it — or it stays folklore honestly.
- **Per quarter:** review the list for practices that have _nothing to kill
  anymore_ (the risk migrated away or the gate made them automatic) and
  retire them. A list that only grows is status theater with a calendar.

The discipline is sixteen practices because that is how many distinct ways
we have watched agent-built software fail in anger. When you find the
seventeenth, it will either need a ratchet, an admission, a test, or a named
exception — and if it needs none of those, it needs your attention, which is
where the list always ends: machines run the loops, humans own the ε.

## Exercises

1. Score your team against the table: how many rows are Gated, Reviewed,
   mood? The moods are your incident backlog; pick the one that bit last month.
2. Hold one graveyard review this week. Bring the three most-recent bounced
   changes and ask the list question for each: _is there a practice for this,
   and does the practice have a machine?_ Write the missing one in the
   table's shape: kills / owner / status.
3. Retire one rule your team enforces that has nothing left to kill, and
   feel the difference between deleting a practice and deleting code. Same
   verb, same dignity, one of them needs an owner.
