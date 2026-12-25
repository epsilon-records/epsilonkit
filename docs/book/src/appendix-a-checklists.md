---
title: 'A. Checklists'
description: 'Printable checklists: starting a spec, briefing a one-shot, running an iteration, reviewing a PR, the weekly graveyard review, and EXP gate status with Gated/Reviewed/Adopting marked honestly.'
---

# Appendix A. Checklists

Copy these into briefs, PR templates, and review checklists. Status markers
in the gates list are honest to `epsilonkit` as of the preprint date: **[G]**
gated in CI, **[R]** enforced in review, **[A]** adopting (see Chapter 19's
gap list).

## A1. Before the work starts (30 seconds, prevents 90% of drift)

- [ ] Can I state this in one sentence of _what must be true_? (If no → the
      work is exploration: say so in the brief, budget two shots.)
- [ ] Structure or behavior? (Boundaries/contracts = structure → one-shot.
      Tuning/fixing = behavior → iterate. Chapter 2's budget rule.)
- [ ] Which spec file owns this area? Does it still match reality?
      (900, 911)
- [ ] Am I about to paraphrase a spec into a prompt? Cite the path instead.
      (904, ladder rule 2)
- [ ] What will say _no_ if this is wrong? (Answer "CI: `<job>`" or "a new test
      that is red now" or honestly "me". A vague answer is a budget signal.)

## A2. One-shot brief (structure changes)

- [ ] Spec path cited, not pasted (904)
- [ ] Non-goals restated in the brief even though the spec has them (901)
- [ ] Interfaces that must exist named; everything else delegated (902)
- [ ] Verification contract in the brief: which checks exist _red_ before the
      build, which job judges it (905, 906)
- [ ] Disposal decision written: ship-candidate / comparison-entry / trash
- [ ] Two-shot budget acknowledged: shot one is the interview; only shot two
      accumulates code (902)

## A3. Iteration loop (behavior changes), per turn

- [ ] One observable falsity → one cause → one change (Chapter 6)
- [ ] Brief cites: red check id (or "ran it, no new check — here's why") +
      spec path
- [ ] No "also"s: cleanup rides a separate commit or a separate branch
- [ ] Verdict is machine-made: which job is green and why it could fail
- [ ] Commit per turn so _revert_ is a real verb
- [ ] Fold-back: name each new fact; route it — spec sentence, test,
      non-goal, or deliberately nowhere (record the decision) (912)

## A4. Reviewing a PR at the seams (5 minutes)

- [ ] Does the PR body state intent → spec cited → non-goals → verdict?
- [ ] Interfaces first: exported surface, invariants, L2 spec diff — before
      any function body (902)
- [ ] Every behavior change has a check that _failed before it existed_ (905)
- [ ] New lines: covered or exception-named; exceptions are one-line, owned,
      non-`n/a` (906, 915)
- [ ] Ratchet baselines moved? Each movement has a reason in the diff and a
      human owner (908, story three)
- [ ] Tests deleted? The PR says what made them unnecessary or it's wrong
- [ ] One question, always: _what did the confident skeleton not know?_
      (Chapter 7, Ghost 4)

## A5. Weekly graveyard review (15 minutes, Chapter 14's rhythm)

- [ ] Bounced PRs this week — is there a named practice for each failure?
- [ ] Repeated review arguments — is there a ratchet or admission for each?
- [ ] New ratchet candidates: the _count_ and the baseline, with the incident
      cited in the pin commit
- [ ] Practices with nothing left to kill — retire one if the lane is empty
      (retired keeps its id; Chapter 15)
- [ ] Exception ledger: any waiver older than its expiry, any cause seen 3×
      (policy change candidate)

## A6. EXP gate status snapshot (preprint date)

| Gate                          | Status | Mechanism                                       |
| ----------------------------- | ------ | ----------------------------------------------- |
| Typecheck (node/web/cli/e2e)  | [G]    | `pnpm tc:*` / CI                                |
| Lint & format                 | [G]    | oxlint, oxfmt                                   |
| Targeted CI for the diff      | [G]    | `pnpm check:changed`                            |
| Static-analysis ratchet fleet | [G]    | ~40 `check:*-ratchet`                           |
| Wire/protocol admission       | [G]    | daemon-protocol crossing checks                 |
| Golden journeys on 3 OSes     | [G]    | `test:e2e:*-golden`                             |
| Localization coverage         | [G]    | `verify:localization-coverage`                  |
| Docs SEO & media budget       | [G]    | docs-site `check:seo`, `check:media`            |
| Background-launch policy      | [G]    | `tests/AGENTS.md` + launch wrappers             |
| TDD-first red-test reflex     | [R]    | review rule, A4                                 |
| Diff Coverage Gate            | [A]    | tooling exists; blocking ramping (Ch. 11)       |
| Mutation canary               | [A]    | experiment jobs on selected subsystems (Ch. 12) |
| Attention budget              | [R]    | team practice, not mechanism (913)              |

## Exercises

1. Print A1 and tape it to your prompt editor. For one week, nothing is
   dispatched until the five boxes can be ticked from the brief alone.
2. Hold A5 in your next team meeting, once, with the bounced-PR list in hand.
   Report which missing practice became a ratchet, and what the baseline
   number shocked you with.
3. Replace A6 with your own team's table, same three statuses. The [R]s are
   your automation backlog; the empty rows are the story-three ones.
