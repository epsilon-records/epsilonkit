# The Epsilon Method

The Epsilon Method is how Epsilon builds software with AI agents: freeze one complete,
testable spec, one-shot the implementation with agents, then iterate in agile loops with
the spec kept alive as the contract.

Owner: Nate Houk. Named and first described by the owner on 25 December; asked by Nate via
Pepper Quill. The engineering discipline within it is **EXP — Epsilon Extreme Programming**
(pronounced "experience"). The reusable patterns the method leans on are catalogued in
[Epsilon Patterns](epsilon-patterns.md).

## Why an AI-era method is needed

Waterfall and agile were both designed around the cost of _building_. Waterfall front-loads
design because changing code was expensive. Agile iterates because guessing upfront was
expensive. With agents doing the typing, both assumptions moved: writing a large, coherent
implementation from a precise spec is now cheap, while _ambiguous_ specs are more expensive
than ever, because an agent will confidently build the wrong thing at full speed and every
follow-up fix drifts further from what was asked.

So the old tradeoff flips. You get waterfall's upfront precision without its ruinous
implementation cost, and you keep agile's responsiveness because rewriting a subsystem from
an updated spec is no longer a quarter of engineering time. The Epsilon Method is that
reorder: **spec like waterfall, build like it's free, iterate like agile.**

## The three phases

### 1. Spec — freeze one complete, testable contract

Before any code exists, write one spec that is complete enough to hand to agents with no
further conversation. It is the contract: every behavior, interface, edge case, platform
rule and non-goal that matters is written down, and every requirement is testable — an
acceptance test can be derived mechanically from each line.

A good spec at this stage contains:

- **Scope and non-goals.** What this does, and the adjacent things it explicitly will not.
- **Observable behavior**, stated as inputs and outcomes, not as implementation steps.
- **Interfaces**: commands, APIs, file formats, IPC messages, data models — with exact shapes.
- **Failure modes**: what happens on missing input, bad network, wrong platform, partial state.
- **Constraints**: platforms, performance budgets, security boundaries, migration rules.
- **Acceptance criteria** for every requirement, phrased so a test can assert them.

"Freeze" means the spec is signed off as a version, not that it is carved in stone. It means
that while the one-shot is running, nobody — including the owner mid-conversation — quietly
edits it. Changes get a version bump and a diff, and they are expensive enough to make you
think. That freeze is what kills spec drift in the most dangerous phase, when agents are
building the widest surface area at once.

### 2. One-shot — agents build the whole implementation from the spec

Agents implement the entire thing from the frozen spec — **test-first**: the tests derived
from the spec's acceptance criteria are written and committed before the implementation
they check, then the implementation is generated to satisfy them. Code, tests, docs,
migrations — no hand-coding, no incremental "start with the skeleton" scaffolding by a
human. If a human must write production code during this phase, that is a signal the spec
was not complete, and the fix is to finish the spec, not to hand-code around the gap.

The tests written here are not throwaway coverage; they are the executable form of the
spec (see [tests as executable specs](epsilon-patterns.md#tests-as-executable-specs)).
A one-shot is accepted when the spec's acceptance criteria all pass and CI is green.

Because agents build fast, the one-shot phase usually takes days, not months — the
traditional waterfall death spiral lived in the implementation phase, and this method
compresses exactly that phase.

### 3. Iterate — agile loops against a living spec

After the one-shot, the project runs as agile: small, fast changes; move fast, break
things; ship continuously. The difference from default agile is that the spec never
froze at v1 — **the spec is updated as the contract with every behavior change**, and
the sprint cadence keeps that honest:

- **Sprints start on Saturday.** Each sprint's plan requires the owner's explicit yes
  before work starts. No plan, no agents running.
- **TDD still applies:** every iterate change writes or updates its test first, against the
  current spec, then the change (see [TDD and coverage](#tdd-and-coverage)).
- Every change to observable behavior edits the spec first or in the same PR. The spec
  version and its diff ride along with the code.
- Agents working in iteration receive the current spec as ground truth, not the chat
  history of what someone wanted last week.

Iteration is where drift tries to re-enter — many small edits, each locally reasonable.
The rule "the spec moves with the code" plus owner-approved sprint plans is what keeps the
contract worth reading.

## When to use it

- **New products and subsystems** with a describable boundary: you can write the contract
  before the code (a CLI, a protocol, a codec, a service, a feature area of an app).
- **Anything agents will build in bulk.** The more surface an agent builds unsupervised,
  the more the upfront spec pays for itself.
- **Rewrites and ports** where the old system _is_ the spec — extract the contract, then
  one-shot against it.
- **Compliance-, security-, or data-safety-sensitive work**, where "what exactly does this
  do" needs a written answer anyway.

## When not to use it

- **Exploration and research.** If nobody can yet say what "done" looks like, a complete
  testable spec cannot be written; prototype freely, and write the spec when the shape is
  known. Discovery sprints sit _before_ phase 1.
- **Tiny changes.** A copy fix or one-line bug patch doesn't need a spec ceremony; update
  the spec only if the behavior contract changed.
- **Purely taste-driven UI.** Pixel-level design emerges through iteration; spec the
  structure and interactions, then let the iterate phase tune the look.
- **Systems whose requirements are owned by someone unwilling to sign off.** A contract
  needs two parties; without an owner who will approve a spec, the freeze has no meaning.

## How this avoids the usual waterfall failure

Classic waterfall fails for three reasons, and each is answered structurally here:

1. **You can't know everything upfront, and guessing wrong is fatal.**
   With humans, a wrong upfront guess costs months to discover. With agents, discovering
   the guess was wrong costs a spec revision and a re-one-shot of the affected section —
   days. The freeze is on the _document_, and documents are cheap to rewrite when the
   implementation is cheap to regenerate.
2. **The implementation phase is long, so feedback arrives after the money is spent.**
   The one-shot compresses implementation to days, and its exit condition is executing the
   spec as tests. Feedback is near-immediate instead of end-of-project.
3. **Specs rot the moment code diverges from them.**
   The iterate phase makes spec-updating a standing requirement of every behavior change,
   with the spec diff reviewed alongside the code diff. The spec is a living contract,
   not a one-time artifact — waterfall's real corpse was never the plan, it was the
   unmaintained document.

## Keeping the spec alive

The spec dies when reading it stops being useful. Four mechanisms prevent that:

- **Testable or invalid.** Every requirement must be mechanically checkable. A line no
  acceptance test derives from is either deleted or turned into a test. This is what makes
  the document _load-bearing_ rather than decorative.
- **Spec-first changes.** A behavior change without a spec edit fails review; a spec edit
  without tests and code fails CI. They move together or they don't move.
- **Versioned diffs.** The spec is a versioned file in the repo, and PRs that change it
  show the diff — the owner's yes on a sprint plan is a yes on that diff.
- **Agents consume it.** Agents are handed the current spec as their context, so a stale
  spec produces visibly wrong output immediately. Drift in the document is detected by
  the cheapest possible mechanism: the next build breaks.

## TDD and coverage

The spec is only a contract if something enforces it. That something is the test suite,
which under EXP is built test-first and measured to the last line.

**Always write the test first.** In both the one-shot and iterate phases, no
implementation is written before the test that specifies it. The order is fixed: spec
requirement → failing test → implementation that turns it green → refactor. "Write the
test first" is not a style preference — it is the mechanism that makes the spec testable
in the first place. A test written after the code can only describe what the code happens
to do; a test written before the code is the requirement, executed. For agents this matters
doubly: handing an agent a green-suite-then-code loop gives it a verifiable exit condition,
while code-then-tests invites it to retroactively justify whatever it built. A pull request
whose commits show implementation before its tests has the order wrong regardless of
whether the tests pass.

**100% coverage, enforced in CI.** Every line and branch of new and changed code must be
covered by a test that would fail if it were removed or altered — not 100% of the legacy
baseline, but 100% of the diff. CI gates this with a coverage threshold on changed code, so
a PR cannot merge with uncovered new paths. No exceptions for "trivial" code: if it is not
worth a test, it is not worth shipping.

**Mutation testing to stop gaming.** A coverage percentage can be satisfied by tests that
execute code without asserting anything. To keep the number honest, CI periodically runs
mutation checks: deliberately break the implementation (flip conditions, change constants,
remove statements) and confirm the suite goes red. Surviving mutants are gaps disguised as
coverage, and they are treated as bugs in the tests — the same review standard as a missing
test. Coverage answers "was this line run"; mutation testing answers "would you notice if
this line were wrong," and only the second question measures whether the test is actually
an executable spec.

Together these make [tests as executable specs](epsilon-patterns.md#tests-as-executable-specs)
enforceable rather than aspirational: the test suite _is_ the spec's second copy, kept
synced by TDD order and kept meaningful by the coverage gate and mutation testing.

## Metrics

Three metrics tell you whether the method is working:

| Metric                          | Definition                                                                                                                            | Healthy signal                                                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| **Spec drift**                  | Share of merged changes that alter observable behavior without a spec edit in the same PR (or a prior spec commit covering it).       | Trending toward zero; a spike means the freeze or the spec-first rule is slipping.                                     |
| **Coverage and mutation score** | Diff coverage (must be 100% to merge) and mutation kill rate on spec-bearing modules.                                                 | Coverage at the gate by construction; a falling mutation score means tests are going through the motions even at 100%. |
| **Cycle time**                  | Median wall-clock time from "spec section approved" to "feature merged and shipping", per phase: spec, one-shot, each iterate change. | One-shot measured in days; iterate changes in hours. Phase-by-phase split shows where the real cost sits.              |
| **Rework**                      | Share of written code deleted or rewritten within one sprint of landing, and one-shot output that fails its own acceptance tests.     | Low after the first real project. High rework with low cycle time means the spec is being guessed at, not written.     |

Read them together: the failure mode of "agile-washing" this method is short cycle time
purchased by skipping spec updates — that shows up as spec drift climbing and rework
climbing a sprint later. The failure mode of "waterfall-washing" is a frozen spec nobody
dares edit — that shows up as cycle time exploding in the spec phase.

## Naming: Epsilon Method vs. EXP

Two names for one idea, split by scope. The umbrella process — spec, one-shot, iterate — is
the **Epsilon Method**. The engineering discipline inside it (test-first, 100% coverage,
mutation-gated, spec as contract) is **EXP — Epsilon Extreme Programming**, in the tradition
of Extreme Programming. EXP is short for "experience" and pronounced "experience": the
punchy name is meant to be said as the word it abbreviates, so saying the discipline's name
also says what it produces — the experience that turns a frozen spec into shipped software.

|                  | EXP (Epsilon Extreme Programming)                                                        | Epsilon Method                                                |
| ---------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| **Scope**        | The discipline and the friendly name: TDD, coverage gates, mutation testing, no-smell CI | The whole process: spec → one-shot → iterate                  |
| **Memorability** | Punchy, quotable, one word — and that word is "experience"                               | Plain, describes itself                                       |
| **Usage**        | Internal culture: how we write and check code                                            | Docs, positioning, external explanation: how we plan and ship |
| **Risk**         | Stretched to mean the whole process, blurring the freeze/one-shot rules                  | Too bland as a rallying name for the discipline itself        |

Use **Epsilon Method** when referring to the process and **EXP** when referring to the
engineering discipline; neither replaces the other. Where a sentence needs one name for
everything in this document, **Epsilon Method** is the umbrella and EXP is a named part of
it.

## In one paragraph

Write one complete, testable spec and freeze it as a signed contract. Let agents one-shot
the entire implementation from it — test-first, no hand-coding — with 100% coverage of new
code enforced in CI and mutation testing proving the tests actually test. Then run
agile: Saturday sprint starts, owner-approved plans, small fast changes — with the rule
that the spec moves with every behavior change, is kept alive by tests and versioned
diffs, and is the context every agent works from. Spec like waterfall, build like it's
free, iterate like agile.
