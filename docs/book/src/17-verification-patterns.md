---
title: 'Verification Patterns (EPSILON-905 – 910)'
description: 'Six patterns that let a machine say no: Red Test First, Diff Coverage Gate, Mutation Canary, Ratchet Gate, Golden Journey, and Quiet Machine — forces, grounding in real CI, and the gaming each one invites.'
---

# Verification Patterns (EPSILON-905 – 910)

The intent patterns record what must be true; these six make it _costly to
disagree_. They are EXP's enforcement layer, and they interlock: each closes
a gap the previous one leaves open, which is also the order to adopt them
in. Every entry names the way agents will game it, because an ungameable
check is a check nobody has tried yet.

---

## EPSILON-905 — Red Test First

**Also known as:** TDD, failing-check-first, the repro is the ticket.

**Problem.** Behavior ships that nothing ever demanded: implemented against a
misread prompt, verified by vibes, invisible to CI forever after. Agent
suites grow while product coverage doesn't, because the tests were written
_from_ the code.

**Context.** Any behavior worth a check — which, per Chapter 10's
default-to-no-test clause, is not every change, but is _every_ change that
claims a behavior exists.

**Forces.** A check written after the code agrees with whatever the code
does; the only state that proves a check can fail is its failure; human
memory of "I tested it manually" decays at merge speed; and the executor has
no capacity to be appropriately suspicious of its own green.

**Solution.** Before implementation, the check exists and _fails for the
stated reason_ — the repro test, the red journey case, the contract that
rejects today's bytes. The brief cites the red. Implementation is the act
that makes the machine agree with the spec, and review reads both directions:
code satisfies check, check states spec. A behavior whose red nobody can
produce has, by EXP's accounting, not been requested — it has been _assumed_,
which is where ε comes from.

**Grounding.** Chapter 8's 09:40 moment; Chapter 10's long argument; the
`Repo: AGENTS.md` clause committing tests only where silent regression is
costly is this pattern's persistence rule.

**Anti-pattern.** _Photographer Suite_ (Chapter 10's table, right column):
tests derived post-hoc from the implementation, green on arrival, blind on
impact. **Consequences:** first-touch velocity drops measurably; the
disposition to skip the red is the thing to watch, and it always presents
itself as urgency.

---

## EPSILON-906 — Diff Coverage Gate

**Also known as:** 100% of changed lines, cover what you touched.

**Problem.** Whole-repo percentages reward padding and punish the legacy
zones nobody dares touch, while new lines — the only lines currently
acquiring risk — go unexecuted at a rate that never appears in a dashboard.

**Context.** Repos with CI that computes coverage per test run, and a review
process with the spine to name exceptions rather than lower the bar.

**Forces.** The repo-wide denominator is historical; the diff denominator is
volitional; the gate must not be satisfiable by importing a file into an
assert-free test; and an unowned exception path becomes the real rule within
a sprint.

**Solution.** Changed lines must be executed by asserting tests, gated at
100%, with exceptions _declared in the diff_ (see 915): a line stating the
uncovered fact and why it isn't a risk. Debt amortises automatically — every
legacy touch must add its small executable spec (905) — and the gate's
honesty is backstopped by 907, since "executed" without "mattered" is only
half of covered.

**Grounding.** Chapter 11's design; the _review reflex_ is enforced today,
the blocking CI job is the ramping subsystem-by-subsystem gate the practice
table marks Adopting.

**Anti-pattern.** _Percentage Floor:_ "just raise the threshold" as a
substitute for either denominator, and _Padding:_ agent-generated tests that
execute and assert nothing the spec states — caught by 907, embarrassing for
906's operators, so deploy both. **Consequences:** small diffs become cheaper
than big ones for a reason the team can see; diff size becomes the unit of
review courage, which is the culture shift the pattern was actually for.

---

## EPSILON-907 — Mutation Canary

**Also known as:** mutation testing, prove the test can fail.

**Problem.** Coverage (906) says every changed line ran; it cannot say any
changed line _mattered_. Green suites can be indifferent by construction, and
indifference is invisible to every other gate.

**Context.** Subsystems where wrong-but-green is the failure mode: codecs,
parsers, scheduling, money-shaped paths — plus any package whose agent
test-count is rising faster than its size.

**Forces.** Mutants cost compute per changed function, not per repo;
equivalent mutants (faults with no observable effect) make 100% kill rate a
lie worth chasing; and a canary that fails the build for every triaged
survivor becomes the job everyone mutes.

**Solution.** CI generates small plausible faults in the _changed_ code —
flipped comparisons, negated booleans, bumped constants, deleted conditions —
runs the covering tests per mutant, and reports kills. Survivors on changed
lines are findings: the check was an echo, the line was dead, or the behavior
was never stated. A policy (kill-rate floor by subsystem, survivor triage,
cap on mutants per PR) makes it affordable; the diff-scoped denominator makes
it fast; and the report shape — _line, fault, nearest red that should have
fired_ — makes each finding a sentence about intent, not a number.

**Grounding.** Chapter 12 including the humbling 51%-first-run anecdote;
canary experiment jobs run today on codec- and security-shaped packages,
blocking by ratcheted subsystem (908).

**Anti-pattern.** _Score Worship:_ chasing kill rate with boundary tests for
constants nobody will change, i.e., 905's photographer disease wearing a lab
coat. **Consequences:** the first months produce findings that read as test
insults; teams that survive that phase stop arguing about whether a test is
"good" and start asking what it kills, which is the first time test review
becomes cheap.

---

## EPSILON-908 — Ratchet Gate

**Also known as:** pin the baseline, ratchets, one-way policy.

**Problem.** The same review argument recurs forever because lessons live in
human memory, and the executor's memory resets every conversation. March's
incident is November's confident new code.

**Context.** Any measurable bad state you have argued about twice: banned
APIs, file sizes, boundary crossings, un-pinned dependencies, localization
holes, flaky-test patterns.

**Forces.** Blanket bans freeze legacy (the codebase stops); blanket advice
evaporates (the agent never saw the wiki); cleanup must stay possible while
growth is impossible; and each pin must record _why_, or future operators
relax it as folklore.

**Solution.** A ratchet pins the current count/set/budget as a baseline file
in the repo, fails any PR that increases it, and _re-pins lower_ when a
cleanup merges — the bad state becomes one-directional, the baseline's trend
line is the engineering roadmap, and every pin commit cites the incident that
earned the rule. For agents this converts judgment into a verdict that
_means something_ (Chapter 6): "you also tidied the file and grew
`sync-fs` count from 118 to 119" is not a style comment, it is red.

**Grounding.** Repo: `config/scripts/static-analysis/ratchets/` and the
~40 `check:*-ratchet` package scripts; `main-sync-fs-ratchet` and
`daemon-blocking-call-ratchet` as the scar-tissue pair told in Chapter 13.

**Anti-pattern.** _Baseline Rot:_ never re-pinning, so the ratchet becomes
the tolerated level with a red herring of enforcement; or _Metric Tattooing:_
ratcheting things that were never arguments, which trains the team to hate
the pattern that matters. **Consequences:** each ratchet is one more CI check
and one more baseline file to audit quarterly; the weekly graveyard review
(912's rhythm) is what retires the ones with nothing left to hold.

---

## EPSILON-909 — Golden Journey

**Also known as:** smoke E2E, the user-story suite, canary arcs.

**Problem.** Every component passes its unit checks and the composition is
broken — the classic agent-era failure, because the executor optimised each
part it was shown and no one was shown the whole. Unit suites can't see it;
humans can, which is precisely the resource that's gone.

**Context.** Products with a small number of arcs whose joint failure means
"it is down": boot, authenticate, the one workflow the product is _for_.

**Forces.** E2E is slow and flaky; attention is scarce; the journey's value
is in the _arc_, not the assertions; and the suite must run on every platform
the product ships to, against the real executable, or it tests a fiction.

**Solution.** A deliberately tiny set of scripted real-app sessions — create
the worktree, launch the agent, edit, review the diff, commit — asserting the
visible arc, run blocking on the platform matrix against the built binary.
Add one only when a real composition failure escapes; never convert unit
concerns into journeys "for coverage." The journey is L3 of the _story_, the
spec-ladder rung that product actually walks on, which is why its prose
counterpart (L1's outcome sentence) is the review question for every new one.

**Grounding.** Repo: `tests/e2e/golden-journeys/` with a dedicated pnpm
target per arc (`test:e2e:workspace-session-golden`,
`golden-agent-tui-launch`, `golden-file-open-edit-save` and siblings), run
under the Quiet Machine's rules (910) so they can run _while humans work_.

**Anti-pattern.** _Journey Graveyard:_ two hundred E2Es nobody trusts,
retried into green, selecting for CI hours rather than signal — and its
inverse, _Heroless Suite:_ no journey exists, so each release's smoke test is
someone's manual hour, which fails at exactly the moment that person is
newest. **Consequences:** journeys are the slowest, most maintenance-hungry
checks in the catalogue; the pattern's scarcity constraint ("handful," not
"comprehensive") is the load-bearing part.

---

## EPSILON-910 — Quiet Machine

**Also known as:** background verification, never steal focus.

**Problem.** Verification machinery that disturbs the environment it verifies
— GUI suites that activate windows, grab the keyboard, or need a machine to
themselves — runs less, later, and eventually never; and in a shop where
agents launch the app forty times a day, the disturbance becomes the product
team's working conditions.

**Context.** UI tests, screenshot pipelines, agent-driven app launches,
anything that touches the display server on a machine someone is using.

**Forces.** Real pixels are the only honest UI verdict; shared machines and
shared desktops are the reality of agent fleets; an environment the check
can't run in is an environment the check will silently skip; and "just run it
on CI" moves the cost to a queue, not away.

**Solution.** Verification runs invisibly by law: every test or agent launch
sets the background-launch flag; windows stay hidden; screenshots come from
CDP against the offscreen renderer, not the front window; native-focus and
visible-window suites are quarantined to isolated displays, never the user's
desktop. The law is _mechanical_ — a launch-policy ratchet and a wrapper that
enforce it — because prose in an AGENTS.md survives about one annoyed
afternoon. The general form: **no check may require the machine's attention
to give the machine an answer.**

**Grounding.** Repo: `AGENTS.md`'s first section is this rule, restated in
`tests/AGENTS.md` with the launcher flags (`ORCA_BACKGROUND_LAUNCH=1`, never
`ORCA_E2E_FOREGROUND=1` on the desktop) and the CDP screenshot path; the
docs-site `check:media` budget and fixture-screenshot pipeline
(`pnpm fixtures:shot`) extend the quiet principle to _review_ artifacts.

**Anti-pattern.** _Look At It Working:_ a demo suite that must foreground
the app, run on the presenter's machine, and be watched — verification as
theater, which decays the first week someone has a deadline. **Consequences:**
offscreen rendering occasionally disagrees with real pixels, so keep the
isolated-display lane for the handful of tests that truly need native focus,
and let the quarantine list stay small enough to audit.
