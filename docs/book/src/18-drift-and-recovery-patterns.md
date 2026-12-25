---
title: 'Drift and Recovery Patterns (EPSILON-911 – 915)'
description: 'Five patterns that pay the entropy tax before it compounds: Drift Audit, Fold-Back, Attention Budget, Rewrite Over Patch, and Name the Exception — the maintenance half of EXP, with grounding and failure signs.'
---

# Drift and Recovery Patterns (EPSILON-911 – 915)

Verification patterns stop drift entering; these five handle the drift that
was already resident — the stale spec, the paraphrased prompt chain, the
module nobody can justify. They are the patterns of _paying_, which is a
different economics: smaller units, no green-field confidence, and one
standing trap, which is that cleanup always competes badly against features
unless a named human owns the competition.

---

## EPSILON-911 — Drift Audit

**Also known as:** the trace, ε measurement, the two-lists exercise.

**Problem.** Nobody can say how far the system has wandered from its intent,
so the only report is user-visible failure, which arrives unpaginated and
blames the newest change.

**Context.** Any subsystem older than two agent-weeks; any spec that hasn't
touched in a month of active code; post-handoff-chain, when the artifacts
agree with each other but nobody knows if they agree with reality.

**Forces.** Drift is invisible locally (each rung-2 paraphrase looked like a
clarification); full reconstruction is a rewrite-scale project; the audit's
own cost must be under a human-hour per subsystem or it won't recur; and the
findings are demoralising unless framed as a _budget_, not a rap sheet.

**Solution.** A scheduled, mechanical, two-directional trace with a fixed
sample (N behaviors, N spec sentences — ten each is a real number):
(1) behavior→license — for each sampled behavior, find the spec text that
permits it; no license means _invented_, which is either a new spec sentence
or a deletion; (2) license→implementation — for each sampled sentence, find
the check (905) or code that enforces it; no implementation means the spec is
_fiction_, which is either an amendment or the work item you just discovered.
Output is two lists, ε made visible, each list item with an owner assigned in
the same session. The audit is cheap because it reuses existing instruments —
`rg`, the spec files, the test names — and the lists are the same shapes the
diff gate (906) produces when a PR ignores a sentence; the audit just reads
the _stock_, not the _flow_.

**Grounding.** Chapter 3's instruments list item 3; its exercise section is a
thirty-minute solo version; the exception ledger (915) is this pattern's
per-PR microcosm.

**Anti-pattern.** _Audit Theater:_ a slide of numbers with no named owners,
reviewed quarterly, changing nothing — which is the sound of a team
preferring measurement to paying. **Consequences:** expect findings to
sting; the pattern is only safe in teams where the audit is done by people
who can also merge the fixes, or it becomes archaeology with a budget line.

---

## EPSILON-912 — Fold-Back

**Also known as:** the loop's exit, reality updates the spec.

**Problem.** The most expensive sentence in agent software engineering:
"we learned this last time." Each unrecorded learning is a future agent's
invention opportunity — or its bug.

**Context.** Every iteration that ends with something true that wasn't true
(or wasn't known) when it began. Which is most of them.

**Forces.** The learning is fresh exactly when the person is tired; writing
it costs minutes now against hours of archaeology later; specs that only
receive prose become novels; and not every fact is spec-grade — some belong
in a test, some in a non-goal, some nowhere.

**Solution.** A required closing step in every change: _name each fact reality
produced, route it, and cite its source._ Alternate renderer has its own
resize path → L2 spec sentence referencing the incident PR. "Scrollback
survives resize" → it's already a test; nothing to write. Rate limit we've
decided not to chase → named non-goal, which is prose that prevents the next
helpful agent. The routing decision is the whole pattern; the artifacts
already exist (900, 905, 915). Its rhythm partner is the weekly graveyard
review (Chapter 14): individual learnings become spec sentences, repeated
review arguments become ratchets (908), and both get retired when they stop
killing.

**Grounding.** Chapter 8's 11:00; the `AGENTS.md`-per-directory convention
(900) is what makes fold-back a single file edit rather than a wiki project;
`Repo: docs/agents-md-refs/` as the fold-back destination for cross-cutting
laws.

**Anti-pattern.** _Inbox Zero Mentality:_ knowledge "handled" by closing the
ticket; and _Changelog Archaeology:_ every learning dumped into one
ever-growing notes file nobody reads at decision time — presence without
addressability, which Chapter 4 already condemned. **Consequences:** folded
facts make the next agent _faster_, which is the only feedback loop that
keeps the habit alive past its first week.

---

## EPSILON-913 — Attention Budget

**Also known as:** review bandwidth as the constraint, human-in-the-loop
rations.

**Problem.** Generation outran review. The queue grows, quality collapses
into approval-by-fatigue, and the gates (905–910) start rubber-stamping
whatever the human lacks the hours to contest. Agent-era teams don't die of
code shortage; they die of _trust exhaustion_.

**Context.** Any configuration where one human supervises more change than
they can read: agent fleets, parallel worktrees (903), a busy review lane —
which is now everyone.

**Forces.** Human attention is the only unscalable resource in the loop;
"review harder" is a mood, not a mechanism; the temptation when the queue
builds is to weaken gates, which trades the permanent for the temporary at
exactly the wrong moment; and reviewers protect their budget by skipping the
work that _feels_ routine, which is where drift nests.

**Solution.** Budget review attention explicitly, like capacity: estimate the
hours available per day, cap the number of changes allowed to reach "ready
for review" to what that hours figure can contest _at seam depth_ (interfaces,
spec diff, exception lines — Chapter 5's five-minute read), and spend the
surplus on the gates rather than on heroics. When the queue overflows, the
only permitted responses are: batch by blast radius, raise gate coverage on
the overflowing class (906/907/908 absorb what humans would otherwise read),
or _reduce generation_ — an agent fleet sized to review capacity, not the
reverse. The pattern's sign of health is boring: PRs wait minutes, reviews
run short, and nobody has a favourite subsystem they trust too much to read.

**Grounding.** Chapter 9's sustainable-pace inversion ("protect the
attention budget, not the typing budget"); `check:changed` targeting — CI
spends machine hours so review spends human hours only where the diff
reaches.

**Anti-pattern.** _The Hero Lane:_ one senior reading everything, which
converts a budget into a person and breaks at the person's first vacation.
**Consequences:** caps on work-in-progress can _feel_ like throttling
throughput; the accounting is simply honest, and honesty at this specific
ledger is what the pattern buys.

---

## EPSILON-914 — Rewrite Over Patch

**Also known as:** strategic restart, generation-zero again.

**Problem.** Some modules are un-iteratable: the behavior nobody can
describe, the state machine whose transitions only fire in the order that
history permits. Iteration cost has grown past generation cost, but sunk
cost keeps the team patching — and each patch adds another scar nobody will
survive.

**Context.** High blast radius plus low comprehension plus _cheap
regeneration_: the three-term test; all three must hold, and their order is
the discipline. Under agents the third term is new — rewriting stopped being
expensive around 2024 and most teams haven't re-priced the decision.

**Forces.** Patches to opaque code are drift machines (each one is a
rung-3 diff with no license); rewrites lose in-head knowledge that was never
folded back (912), so the honest comparison is _rewrite against the spec_, not
against the code; the team will feel the pull to rewrite exactly when
comprehension is gone, which is also when the original intent may be gone;
and deletion is scary in a way that generating is not, which is backwards.

**Solution.** When the three-term test holds: (1) freeze the old module —
bugfixes only, no new behavior; (2) write or repair its L1/L2 spec _from
interviewing the old code and its incident history_ — this is the rewrite's
real cost and the point where sunk cost becomes sunk _knowledge_; (3)
one-shot the replacement against that spec (902's two-shot budget applies);
(4) migrate behind the ratchet gates with equivalence checks on the
_interfaces_ (905), not the internals; (5) delete the old path completely — a
rewrite with a "just in case" fallback is a second system, which reopens the
original problem with double the surface. The golden-journey suite (909) is
the rewrite's referee: it knows the arc even if nobody remembers the
functions.

**Grounding.** Chapter 1's first one-shot/iterate table ("structure is cheap
to generate and ruinous to retrofit" read at module scale); the deletion
reflex in Repo: `AGENTS.md`'s test-culling posture is the same economics
applied at file size.

**Anti-pattern.** _Rewrite Tourism:_ regeneration started because writing is
fun and understanding skipped because it isn't — arrives as a rewrite with
mysteriously different behavior and no spec diff to explain it. **Consequences:** the pattern is _rare on purpose_; a team rewrites two or
three modules a year in proportion to how many are quietly rotting, and every
rewrite's spec (step 2) should make the next rewrite unnecessary. If it
doesn't, reread 912.

---

## EPSILON-915 — Name the Exception

**Also known as:** greppable waivers, the exception ledger.

**Problem.** Every rule is approximately right, and every rule has cases
where it is wrong. Unnamed exceptions — "it's fine here because reasons" —
are how gates decay into folklore, and folklore does not survive an agent
handoff.

**Context.** Every gate that has produced its first reasonable violation:
coverage lines that can't run in CI, admission surfaces with urgent
legitimate crossings, ratchet budgets a correct refactor will exceed.

**Forces.** A rule that never bends gets ignored rather than enforced; a
bend that leaves no trace is indistinguishable from a violation; the human
who knows why gets replaced forty times a day; and the ledger invites both
review at the right granularity (the bend, not the build) and its own
expiration.

**Solution.** Exceptions live in the diff, in a fixed declarative shape the
tools can read: the rule id (or gate name), the scope (one line, one file,
one subsystem), the owner, the _why in one sentence_, and where structural —
an expiry condition ("remove when the migration lands", a date, a linked
checkpoint). No prose field may be free enough to mean nothing. The gate
still fails by default; the exception is what turns the failure into a
reviewed decision rather than a muted warning. The quarterly job reads the
ledger as a _policy review_: exceptions with the same cause three times mean
the rule is wrong and the rule changes; one-off expirations just expire;
silent accumulation means the ledger isn't being reviewed, which is the real
finding. The exception ledger is a Drift Audit (911) that performs itself.

**Grounding.** Chapter 11's exception process; Repo: the ratchet baselines
_are_ named exception ledgers with a count attached — the pin commit carries
the incident citation, which is step four of this pattern; rollout flags and
gate manifests (`pnpm check:feature-wall-assets`) are its admission-gate
sibling.

**Anti-pattern.** _Waiver Graveyard:_ exceptions granted at launch pressure
and kept out of inertia until the rule's original failure mode returns, now
fully legalised; and _Free-Text Rot:_ three optional fields that fill with
`n/a` when the reviewer isn't watching (Chapter 13's design rule).
**Consequences:** the ledger makes the _true_ policy visible, which is
occasionally embarrassing — that embarrassment is the pattern working; a
team whose rules and ledgers already agree is a team that hasn't shipped
under pressure lately.
