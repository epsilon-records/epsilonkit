# Epsilon Patterns

A catalogue of the engineering patterns behind the [Epsilon Method](epsilon-method.md) and
its discipline, **EXP — Epsilon Extreme Programming** (pronounced "experience"). Each is a
reusable solution to a recurring problem in this codebase, written for the era of
AI-agent-built software: patterns that keep an agent's output coherent, reviewable, and
cheap to change.

Owner: Nate Houk; asked by Nate via Pepper Quill. New patterns are proposed on the method
ticket as checklist items and merged with a PR that includes an example and an anti-pattern
from real code.

---

## Upstream branch isolation (Orca + Pi)

**Problem.** This repo is a fork (`epsilon-records/epsilonkit` of `stablyai/orca`), and many
agents work on it simultaneously. Agents landing changes directly on `main`, or scattering
edits through upstream files, creates merge conflicts every weekly sync and makes it
impossible to tell our code from theirs.

**Solution.** All work happens on an isolated branch per task — created and managed as an
Orca worktree, executed by a Pi agent session — and our changes stay in our own files. The
fork keeps a thin, recorded set of diffs against upstream, and a scheduled sync PR brings
upstream in weekly, with conflicts settled explicitly rather than silently.

**Forces.** Weekly upstream churn vs. our velocity; many parallel agents vs. one main
branch; reviewability of a diff vs. convenience of a shared checkout; the need to keep
upstream's licence and copyright notices intact.

**Example.** `organizations/policies/forks.md` defines the sync: branch from main named
`sync/upstream-<version>`, one PR listing every conflict, always merged with a merge commit
so future syncs share history. Each agent task gets its own Orca worktree and its own
branch, and only the PR touches `main`.

**Anti-pattern.** Editing upstream-owned files inline for convenience, squashing the weekly
sync (which destroys shared history), or running several agents in one checkout so their
uncommitted changes interleave before anyone can review them.

---

## Capability-based plugins

**Problem.** Plugins are third-party code inside the product. A plugin that can silently do
anything the host can do is a supply-chain incident waiting to happen — and an agent-authored
plugin makes "anything it can do" even easier to get wrong.

**Solution.** Every host API a plugin can reach is named as a capability in its manifest,
the user grants capabilities explicitly at install, and the host refuses any call whose
capability was not granted. Capabilities are cheap to audit because they are declarative
data, not code.

**Forces.** Extension power vs. blast radius; user comprehension (a list of grants beats
"this plugin needs full access"); catalog review; version gating so an old host fails
politely instead of undefined-behaving.

**Example.** `docs/reference/plugin-manifest.md`: the `capabilities` field (at most 32),
event subscriptions requiring the event's domain capability (`workspace:read`,
`agent:read`), settings requiring `settings:own`, and `terminal:send` gated behind the
`trusted-worker` execution profile so the host refuses it rather than offering an unusable
grant.

**Anti-pattern.** A single "plugin API" surface where any registered handler can call
anything, "grant all" install flows, or inferring permissions from what the plugin's code
happens to import.

---

## Ports and adapters

**Problem.** The same core logic must run against wildly different hosts: local desktop,
SSH targets, remote Orca servers, cloud VMs, mobile, and native OS facilities. Wiring
business logic directly to any one of them turns every platform addition into a rewrite —
and agents, who add code faster than humans negotiate coupling, exploit every opportunity
to do exactly that.

**Solution.** The core defines ports (interfaces for what it needs: terminal hosting,
filesystem access, account services, notifications). Each environment supplies an adapter
that implements the port. Nothing outside an adapter knows which environment it is in.

**Forces.** Cross-platform support as a first-class requirement; testability (adapters
swap for fakes); remote hosts and mobile must reach the same behaviors; keeping per-platform
native code from leaking into shared TypeScript.

**Example.** `native/orca-terminal-host` and `native/orca-sidecar` implement platform
terminal and service ports consumed by the same backend that serves SSH and cloud targets;
`src/main/orcad/account-launch` treats account-provided services through an interface rather
than direct calls.

**Anti-pattern.** `if (isMac) … else if (isSSH) …` branches scattered through feature code;
a module importing its own platform's system API directly; "temporary" special cases that
make one adapter carry another adapter's logic.

---

## Rust-first boundaries

**Problem.** Electron/TypeScript is the wrong tool for OS-critical work: process control,
window servers, registry access, keyboard layouts, file-locking semantics. Crashes or
privilege bugs there take the app (or the machine) with them.

**Solution.** Anything at a hard OS boundary gets written as a small, single-purpose Rust
binary or native module, with the TypeScript side communicating through a defined port.
Memory safety and a compile-time contract sit exactly where a bug would be worst.

**Forces.** Crash isolation vs. extra build tooling per platform; the size of the unsafe
surface (keep it minimal and behind an FFI); cross-compilation for mac/linux/windows; agents
can be given a tight interface to test against.

**Example.** `native/` is a garden of these: `windows-registry`, `windows-notifications`,
`macos-menu-dead-key`, `keyboard-layout-macos`, `wayland-clipboard`,
`journal-file-lock`, `worktree-cow-clone` — each one narrow job, each `Cargo.toml` its own
module.

**Anti-pattern.** Piping shell one-liners through `child_process` to do registry or
window-manager work; writing one giant "native utils" crate that every platform depends on;
porting existing TS logic to Rust just for purity's sake (the rule is boundaries, not
language preference).

---

## DRY with a rule of three

**Problem.** Duplication is how drift enters: the same logic in four places means four
places to update when the spec changes, and agents are expert copy-modifiers. But premature
abstraction is the opposite tax — a wrong shared interface is now load-bearing in three
call sites.

**Solution.** Duplication is allowed the first time and tolerated the second; on the
third occurrence it must be factored into one shared implementation. Abstractions are
therefore grown from proven repetition, not predicted.

**Forces.** Spec-change cost vs. abstraction-guessing cost; agent behavior (a repeated
snippet is a strong signal to an agent that it should reuse; a speculative helper is noise);
review effort.

**Example.** CI's lint gate flags near-identical blocks, and the fix applied in review is
the same wording every time: "third copy — extract it." Shared primitives in
`src/renderer/src/components/ui/` came from repeated usage, not from upfront design.

**Anti-pattern.** Abstracting on the first duplication ("it looks like it might be useful
again"); the inverted error — tolerating the fifth copy because "refactoring is risky";
extracting a helper whose parameters exist only to paper over the differences the two
copies actually had.

---

## Tests as executable specs

**Problem.** A written spec and shipped code can disagree, and prose can't prove which side
is right. Agents especially will read intent loosely and "pass" by asserting nothing.

**Solution.** Every testable spec requirement is expressed as an automated test that fails
if the behavior is reverted. The test suite is the executable second copy of the spec; the
prose names the behavior, the test runs it. Per repo rules, committed tests are reserved for
where silent regression is costly (parsers/codecs, security boundaries, migrations,
concurrency, cross-platform paths) — so what _is_ committed is load-bearing by design.

**Forces.** Spec ↔ code reconciliation; the agent temptation to write tests that assert
mocks instead of real code; keeping suites small enough that CI on every push stays fast.

**Example.** `AGENTS.md` requires each committed test to "call real code with minimal
mocks, hardcode its expectations, and fail if the fix is reverted." Codec and parser tests
(e.g. `src/cli/automations/*.test.ts` for flag parsing) encode the CLI contract; golden
journeys in `tests/e2e/golden-journeys` encode the product contract.

**Anti-pattern.** Testing wiring and mocks ("verifies `fs.readFile` was called"), asserting
constants or copy, timing-dependent tests, and — on the other side — prose specs with no
test at all, which the method treats as an unenforceable clause.

---

## Test-driven development, coverage-gated

**Problem.** Tests written after the code describe what the code happened to do, not what
it was required to do — and agents reliably produce "coverage" that executes lines without
asserting anything. A spec enforced by tests is only as strong as the discipline making
sure those tests exist first and actually test.

**Solution.** Always write the test first: spec requirement → failing test → implementation
turns it green → refactor, in that order, in every phase of the method. Enforce
**100% coverage of new and changed code in CI** with a threshold gate on the diff, and run
**mutation testing** — deliberately break the implementation and require the suite to go
red — so the coverage number cannot be gamed. See
[TDD and coverage](epsilon-method.md#tdd-and-coverage).

**Forces.** Test-first only works when requirements are expressible upfront (they are, in
this method, because the spec comes first); 100% of the diff rather than the baseline keeps
legacy code from blocking merges while the ratchet tightens; mutation testing costs CI time
and so runs on spec-bearing modules, with surviving mutants treated as bugs in the tests.

**Example.** The changed-code coverage gate is a required CI check: a PR adding an uncovered
branch cannot merge. Mutation checks run against parsers and codecs (the highest-drift
surfaces); a mutant that survives — say, a boundary condition flipped in
`src/cli/automations` flag parsing with the suite still green — files as a test bug that
must be fixed before the feature PR merges.

**Anti-pattern.** Code-then-tests PRs where 40 commits of implementation precede the first
test; asserting only that a call happened so coverage is green and the behavior is
unverified; excluding files from the gate with config entries ("generated" applied to
hand-written code); chasing 100% on trivial glue while the spec-bearing logic keeps a low
mutation score — the percentage is the floor, the mutation kill rate is the real signal.

---

## No code smells (CI-enforced)

**Problem.** Agents generate code faster than humans review it. Any tolerated smell —
dead branch, unhandled promise, inconsistent format — replicates: the next agent learns the
smell is house style from the surrounding code.

**Solution.** Linters, formatters and safety checks run on everything, on every push, in
CI, and the local loop mirrors them (`pnpm check:changed`). Code quality is a gate, not a
review comment, so style arguments never spend human attention.

**Forces.** Agent context is shaped by whatever the repo tolerates; shared machines and
parallel agents mean "I'll fix it next PR" never happens; CI time vs. check coverage.

**Example.** `oxlint` and `oxfmt` gate every PR; CI runs everything on every push, which is
why AGENTS.md tells contributors to run only what they touched locally and let CI prove the
rest. The test-file runners check (`config/scripts/ci/unit-selection/`) mechanically keeps
committed tests honest.

**Anti-pattern.** `--no-verify` and lint-ignore ladders; suppressing a rule repo-wide because
one file is awkward (the exception is scoped or it isn't an exception); letting a smell
survive review silence, which teaches every future agent that it is wanted.

---

## Extensive doc comments

**Problem.** In an agent-built codebase, the consumer of your documentation is often the
next agent, and an agent with no in-file context will invent its own. Human review can
catch a bad comment; it rarely catches a _missing_ one.

**Solution.** Public APIs, manifest fields, ports, and non-obvious invariants carry
doc comments written for someone who can't ask the author — what it is for, what it
requires, what breaks if misused. References are generated from these comments so they
cannot drift from the code.

**Forces.** Agent comprehension at read time vs. file size; single-source-of-truth (docs
generated from comments beat docs that rot); the repo's own rule that code comments explain
_why_, concisely — doc comments on interfaces can be more expansive.

**Example.** `docs/reference/plugin-manifest.md` and its sibling references are generated
from manifest field doc comments — the field-by-field rules contributors read are exactly
what the code declares. Host APIs like the capability gating in
`docs/reference/plugin-authoring.md` trace back to doc-commented definitions.

**Anti-pattern.** Commenting the implementation line-by-line (`// increment the counter`);
hand-maintaining a separate reference document that silently diverges; doc comments that
restate the type signature instead of stating the contract; deleting doc comments to "clean
up" right before agents need them most.

---

## Capability / permission model

**Problem.** The product runs agents and automations with access to terminals, files,
Git, accounts and networks. "What is allowed to do what" cannot be folklore — it has to
be data the host checks on every call, for first-party code, bots, and plugins alike.

**Solution.** One system-wide model: privileged actions are named capabilities, every actor
(user, bot, plugin, automation, remote host) has an explicit grant set, defaults are
least-privilege, and the checks live in the host, not in the callers. Execution profiles
bundle capability sets for trust tiers.

**Forces.** Auditability (grants are inspectable lists); UX (a prompt per action is
unusable, so grants are batched at install/first-use); the plugin capability system reusing
the same vocabulary as the platform; remote hosts needing narrower rights than local ones.

**Example.** Plugin capabilities (`terminal:send`, `workspace:read`) are an instance of the
platform-wide model, with `trusted-worker` as an execution-profile tier. Bots document their
own security boundary in `docs/site/content/docs/bots/security.mdx`; secrets are scoped per
worktree in `epsilon.yaml` rather than ambient.

**Anti-pattern.** Permission checks inside feature code (each new caller can forget one);
"admin" and "user" as the only tiers; treating a capability name as a secret; granting at
runtime "just for this flow" so the audit trail no longer describes anything.

---

## Feature flags

**Problem.** A method that one-shots large implementations lands large changes. Trunk-based
shipping needs the merge and the rollout decoupled: a risky Bun runtime change should not
hold back the PR it rode in on, and the revert path must not be a redeploy.

**Solution.** New or risky behavior ships behind a named flag, default off or default-on-old,
with rollout ramped per platform and cohort through the flag, and the flag deleted once the
decision is made. Flags are versioned config, not code branches — they also let a spec
describe both old and new behavior while the transition is live.

**Forces.** Blast radius vs. merge velocity; per-platform ramping (macOS vs. older macOS
can differ); flag debt (stale flags lie about the system); agents needing the _current_
contract, so active flags must be visible in docs and specs.

**Example.** Recent history: portable settings shipped "behind a rollout flag"
(#78932), and the v2 Bun AOT rollout was ramped "to 100% macOS and 50% older macOS"
(#79026) — same build, different populations, adjusted without a deploy.

**Anti-pattern.** Flags that outlive their rollout and become archaeology; using a flag to
ship two divergent implementations of the same behavior indefinitely (that's a fork with a
bool); flag reads scattered as ad-hoc `if (featureX)` through business logic instead of
one gated boundary; defaulting a risky flag on for everyone to "test it."
