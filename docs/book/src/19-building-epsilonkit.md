---
title: 'How EpsilonKit Builds EpsilonKit'
description: 'A guided tour of the epsilonkit repository as a working Epsilon installation: the AGENTS.md layer, targeted CI, the ratchet fleet, golden journeys, and which EXP gates are live versus ramping.'
---

# How EpsilonKit Builds EpsilonKit

EpsilonKit — the desktop workspace for building software with AI agents that
this repository ships — is the method's largest dogfood: an Electron app with
a mobile companion, a remote-host server, a CLI, and a docs site, developed
over hundreds of agent-executed changes per month. This chapter is the guided
tour: where each element of Parts II and III physically lives, and what a
newcomer (human or otherwise) meets on day one. Everything below is
open-source and linkable; the gaps are listed with the same care as the
mechanisms, because a case study without gaps is marketing.

## Day one is the spec

A fresh agent in this repo reads, in order: the root `AGENTS.md` — toolchain
law ("Never run raw `tsc`; use `pnpm tc:node|tc:web|tc:cli`"), platform law
(cross-platform, remote hosts, mobile, folder workspaces as first-class
citizens), the focus law ("Never steal focus… hidden renderers, CDP
screenshots"), and the test law (critically: _"Tests are the exception…
Delete low-value tests you touch instead of updating them"_) — then the
`AGENTS.md` of every directory it enters, including `tests/AGENTS.md`'s
launch-policy rules and `src/renderer/src/store/AGENTS.md`'s state-access
contract. This is EPSILON-900 and the L2 level of 901 operating as onboarding
itself: no wiki, no tribal-knowledge sprint, no "ask Dave." Dave is greppable
now.

## Every change enters the same gate stack

```mermaid
flowchart LR
    B[Branch from main] --> C[check:changed — targeted CI for the diff]
    C --> T[typecheck x4 flavors: node, web, cli, e2e]
    T --> L[oxlint + oxfmt + boundary imports]
    L --> R[ratchet fleet ~40 checks: sizes, bans, budgets]
    R --> U[unit tests, selected per change]
    U --> J[golden journeys on mac/linux/windows]
    J --> P[perf contracts where touched]
    P --> D[docs gates when docs touched: SEO, media budget, links]
    D --> RV[human review at the seams, PR template intent/spec/non-goals]
```

The topology encodes Chapter 9's inversion — the machine runs the loop, the
human decides direction. `check:changed` is the interesting root: CI is
_diff-scoped_ (Chapter 11's denominator, applied to the pipeline itself), so
agents get fast verdicts and the queue (913) stays short; if you touch the
renderer store, the store's contract tests run; touch nothing risky, skip
nothing risky, but _never_ the full suite — "That's CI's job" appears
verbatim in the root spec, which is a fold-back (912) about where each check's
truth lives.

The ratchet fleet is the institutional memory of the incident graveyard,
executable: synchronous-fs and daemon-blocking-call counts, import
boundaries, file budgets, `@ts-nocheck` counts, flaky-test patterns, the
wire-format and launcher-protocol admission checks (908 and its
admission-gate sibling from Chapter 13 — and 908's _trend line is the roadmap_
is literally reviewed as a trend line). Each exists because of a named freeze, breach, or migration, and
each pin commit cites it.

## The verification layer's evidence

Behavior ships with L3 attached where the cost of silent regression is
highest: parsers and codecs round-trip, security boundaries (escaping, path
traversal, auth), persistence and migrations, concurrency and state-machine
invariants. Elsewhere the golden journeys carry the composition: the agent TUI
launch, worktree create-and-switch, file open-edit-save, profile index fsync —
each one a `pnpm test:e2e:*-golden` target, run against the real built app on
the platform matrix, under Quiet Machine law (910) via
`ORCA_BACKGROUND_LAUNCH=1` and CDP screenshots of hidden windows. UI
presentation is verified _without Electron at all_ through
`pnpm fixtures:shot` — component fixtures rendered headless, cheap enough
that review actually looks at the pixels.

Docs ship under gates too, which is how this book was written honestly: the
site's `check:seo` fails any page lacking a unique title and a 40–220-character
description and rejects broken internal links; `check:media` caps images at
250 KB, bans video binaries, and keeps the public repo lean. A book chapter
that can't state its description in 40–220 characters has, mechanically,
discovered it doesn't know what it's for — the gate doing drift audit (911)
on prose.

## Where the machinery bends: the honest gaps

- **Diff Coverage Gate (906): adopting.** Per-package coverage exists as
  tooling and review reflex; blanket CI blocking is being ratcheted in from
  the green end. Do not cite us as done.
- **Mutation canary (907): adopting.** Experiment jobs on security- and
  codec-shaped subsystems; first-run scores were humbling (Chapter 12), and
  the promotion policy to blocking is per-subsystem.
- **Attention budget (913): reviewed, not gated.** Work-in-progress caps are
  team practice, not mechanism; the overflow response is still mostly heroics
  discipline, which is the pattern's own anti-pattern knocking.
- **Fold-back (912): enforced by culture, not check.** The AGENTS.md layer
  moves in PRs and the diff makes contradictions visible, but nothing fails a
  build for an unrecorded learning — the open engineering question Chapter 14
  ends on.

## What the tour argues

A codebase built this way stays _describable_: every module's license is a
file, every lesson is a check or a sentence in an owned spec, every change's
verdict is a job, and ε has measurement instruments (906, 907, 909, 911).
That property — describability — is the one agents can't fake and the one that
decides whether the hundredth agent on the repo is as effective as the first,
or a liability with your code style. The repo is open; check the chapters
against it. Where they disagree, the book is what needs updating, and
Chapter 20 explains exactly how we'd like to be told.

## Exercises

1. Open a repository you know well and map its L2 layer honestly: which
   directories have specs agents actually read, and which are Dave-shaped
   holes? Your ratchet-and-fold-back budget starts there.
2. Pick one gate from this chapter's diagram and port it to your stack this
   week — the media-budget or SEO style check is the easiest transplant,
   because prose gates generalise surprisingly well.
3. Find a check in your CI that no longer corresponds to a named incident or
   a spec sentence (the inverse of 908's Baseline Rot): either cite it a
   reason or retire it honestly.
