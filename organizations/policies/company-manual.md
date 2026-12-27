---
id: company-manual
title: Epsilon Company Manual
version: 2
status: draft
owner: Nathaniel Houk
effective_date: 2026-12-23
supersedes: null
---

# Epsilon Company Manual

> **Status: draft.** This manual and every policy page beside it are drafts prepared for owner review. Plain text restates accepted decisions from the private knowledge repository or the owner-approved pages in `epsilon-records/epsilonkit` PR #8. Anything marked **PROPOSED** needs the owner's decision before it becomes policy. Where this manual and an accepted decision record disagree, the decision record wins.

## 1. Purpose

This manual is the single entry point to how Epsilon Records works: why we exist, how decisions are made, who is accountable, how humans and AI agents collaborate, and the operating policies for communication, engineering, security, privacy, finance, legal, marketing and conduct.

It is written for a small, AI-native company: people working with an auditable workforce of AI orchestrators, workers, routines and agents. It is intentionally practical. A policy that cannot be followed in day-to-day work is a bug.

**Scope.** This manual covers all work and conduct of Epsilon Records, its human founder/employees/contractors, its AI agents, orchestrators, workers, routines and Orca sessions, and its external communications and vendors. Product-specific technical decisions remain in each project's decision log and `AGENTS.md`.

**Placement.** Canonical copies live in `epsilon-records/epsilonkit` under `organizations/policies/`, alongside the existing owner-approved pages [hr.md](hr.md), [hiring.md](hiring.md), [finance.md](finance.md) and [bot-defaults.md](bot-defaults.md). This page is a non-policy index and is not listed in [manifest.json](manifest.json); the 14 policy pages it indexes are listed there with status `draft`.

## 2. Company facts and draft identity

| Item                           | Status                                                                                                                                                                                  | Record                                          |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Name and brands                | Epsilon Records; Made by Epsilon; product brands AudioKit, LabelKit, Epsilon Audio, Epsilon Neon                                                                                        | Public sites and repos                          |
| Founder                        | Nathaniel Houk                                                                                                                                                                          | Owner of the company and all reserved decisions |
| Privacy controller and contact | As named in the published privacy notices                                                                                                                                               | Accepted                                        |
| Company details                | **OPEN / PROPOSED:** confirmed by the owner                                                                                                                                             | Kept in the private knowledge repository        |
| Fiscal year                    | Starts 1 January; quarterly valuation and 10-Q, annual 10-K prepared by the CFO function                                                                                                | Owner-approved baseline in `finance.md` (PR #8) |
| System of record               | Decisions: the private knowledge repository; work: Linear; coordination messages: the agent message board and Orca; policy text: `epsilon-records/epsilonkit` `organizations/policies/` | Accepted records                                |

### Draft mission — PROPOSED

**PROPOSED:** Help independent labels, artists and audio teams run their catalogue and audio work with clarity, control and trustworthy evidence — using automation for repetition and keeping people accountable for creative, commercial and consequential decisions.

It is a draft for owner approval.

### Draft values — mostly PROPOSED

The following are **PROPOSED** as company values, grounded where noted in accepted ways of working:

1. **Evidence over assertion.** Claims carry evidence: a deploy ID, CI run, commit, log line, PR or issue. Unsupported statements are labelled assumptions. (Accepted.)
2. **One source of truth, written down.** Decisions live in decision records; work lives in Linear; agent coordination lives on the board and in Orca; sessions are replaceable. (Accepted.)
3. **Human accountability for consequential choices.** Agents research, draft, build and verify; humans approve spending, vendors, deletions, contracts, pay and anything external. (Accepted.)
4. **Small, reversible steps.** No blanket rewrites; bounded changes behind contracts; rollback and review built in. (Accepted.)
5. **Finish the loop.** The owner of a task verifies it in the running system, writes the record and closes the issue; no one waits for the owner to relay between sessions. (Accepted.)
6. **Least privilege and privacy by default.** Read only what the task needs; no secrets in prompts, logs, chat or manifests; minimise personal data. (Accepted; extended in [security.md](security.md) and [data-privacy.md](data-privacy.md).)
7. **Calm, auditable communication.** Email and Slack are official channels; agent communication is auditable through Orca and the board; no side channels for decisions. (Owner requirement, detailed in [communication.md](communication.md).)

### Draft culture — PROPOSED

**PROPOSED:** Async-first and written by default, with a bias to shipping and verifying; direct, respectful feedback; no blame for honest mistakes reported promptly; documented handoffs; respect for focus time and boundaries; zero tolerance for harassment or retaliation. Specific behaviours are in [communication.md](communication.md), [performance.md](performance.md) and [conduct.md](conduct.md).

### How we build — Lean Startup themes — Accepted (owner decision, 2026-12-27)

We run the company on the ideas in Eric Ries's book "The Lean Startup":

- **Build, measure, learn.** Every product change is an experiment. We build the smallest thing that tests an idea, measure what users do, and decide from that. The goal is to get through this loop quickly, not to produce more.
- **Validated learning.** Progress is what we have proved about users with evidence, not how much we shipped. An untested belief is written down as an assumption.
- **Minimum viable product.** The first release is the smallest version that lets us learn from real users. Polish comes after the idea is proved.
- **Actionable metrics, not vanity metrics.** We track numbers that change a decision, such as activation, retention and revenue per user. Totals that only go up, such as sign-ups, commits or staff count, do not count as progress.
- **Pivot or persevere.** At each quarterly review every product either shows that its numbers are moving or changes direction. Keeping a product that is not learning is a decision the owner makes on purpose.
- **Small batches and continuous delivery.** We ship small changes often, so a problem is found within hours and is cheap to undo.
- **Five whys.** After a failure we ask why until we reach the root cause, then fix the cause in proportion to the harm. We do not stop at the first symptom and we do not blame the person or agent who reported it.
- **Go and see.** Decisions about users come from talking to them and watching them use the product, not from opinions inside the company.

### Staff size and time off — Accepted (owner decision, 2026-12-27)

**Lean staff.** Epsilon stays small on purpose: the aim is a billion-dollar company with very few people. The roster in `organizations/employees/employees.json` is the whole staff, and a new role needs the owner's approval. The rules are in [lean-staff.md](lean-staff.md).

**Time off.** These apply to every staff member on the roster:

- **Unlimited paid time off.** Take the time off you need. There is no fixed allowance, nothing accrues and nothing is lost at year end. Agree the dates with your manager, hand over open work and name a backup before you go.
- **Paid sick days.** Sick days are paid and not capped. Tell your manager as soon as you can; you do not owe anyone medical details. A day on which an agent fails is recorded as a sick day for it.
- **Paid holidays.** Dutch public holidays are paid days off. Staff based elsewhere take their local public holidays instead.

"Paid" means time off never lowers pay, standing or a performance review. Epsilon keeps no salary records today, so this is a commitment for any paid contract we sign. Statutory minimums under Dutch law still apply where they give more.

## 3. How the company decides and who is accountable

The following chain is **accepted** and must not be contradicted by local practice:

- **The owner** is the final decision-maker. Reserved to the owner alone: spending money or adding a vendor, deleting anything, contracts, artist pay, hiring/compensation commitments, and anything sent outside the company.
- **The Oracle** reports to the owner, gathers questions, translates agent messages into plain English, and makes binding decisions on matters delegated to it. Questions for the owner follow [Who decides](decisions.md): they go up one step at a time and the Chief of Staff brings them to the owner. If the owner is unavailable for more than four hours, a decision waiting on the owner goes to the Oracle.
- **Product orchestrators** report to the Oracle; subagents and workers report to their orchestrator or coordinator. Codex is a worker with its own queue and stops at the PR.
- **Every AI role has a human accountable owner.** Roles and accountability are detailed in [org-and-roles.md](org-and-roles.md).
- **Every agent action must be attributable and auditable.** Agent messages use the fixed message protocol, are signed, and consequential actions have recorded approval ([communication.md](communication.md)).

## 4. Manual structure and chapter coverage

| Chapter                      | Page                                                   | Status | Primary coverage                                                                                                                               |
| ---------------------------- | ------------------------------------------------------ | ------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Company manual (this page)   | `company-manual.md`                                    | draft  | Mission, values, culture, governance, index, precedence                                                                                        |
| Organization and roles       | [org-and-roles.md](org-and-roles.md)                   | draft  | Org design, human and AI roles, chain of command, accountability, decision rights                                                              |
| Communication                | [communication.md](communication.md)                   | draft  | Email and Slack as official channels, async-first, response norms, meetings, agent protocol via Orca, no side channels, notification etiquette |
| Remote work and time         | [work-remote.md](work-remote.md)                       | draft  | Remote-first, Amsterdam timezone and hours, time off, focus time, on-call expectations                                                         |
| Onboarding and offboarding   | [onboarding-offboarding.md](onboarding-offboarding.md) | draft  | Human and agent lifecycle, provisioning, credentials, decommissioning, knowledge transfer                                                      |
| Performance and promotion    | [performance.md](performance.md)                       | draft  | Feedback, annual reviews, promotion, recognition (human and agent)                                                                             |
| Engineering                  | [engineering.md](engineering.md)                       | draft  | Decision records, specs, PR review, release train, CI frugality, branch protection, testing, blameless postmortems, secrets, least privilege   |
| Data and privacy             | [data-privacy.md](data-privacy.md)                     | draft  | GDPR posture, controller/contact, classification, retention, AI training/data-use boundaries, customer data                                    |
| AI usage                     | [ai-usage.md](ai-usage.md)                             | draft  | Model/provider budgets, approval gates, autonomy classes, audit trails, prompt and playbook governance, bot defaults                           |
| Spend and vendors            | [spend-and-vendors.md](spend-and-vendors.md)           | draft  | Spend approval, budgets, procurement, expenses, vendor management (extends `finance.md`)                                                       |
| Security                     | [security.md](security.md)                             | draft  | Access control, device policy, incident reporting, backups and DR, least privilege                                                             |
| Incident response            | [incident-response.md](incident-response.md)           | draft  | Ownership, on-call proposal, incident severities, response, comms, blameless postmortems                                                       |
| Legal and compliance         | [legal.md](legal.md)                                   | draft  | IP, licensing, open-source contributions, contracts, trademark and brand                                                                       |
| Marketing and communications | [marketing.md](marketing.md)                           | draft  | Brand voice, external statements approval, social media, public claims                                                                         |
| Ethics and conduct           | [conduct.md](conduct.md)                               | draft  | Code of conduct, harassment, whistleblowing, conflicts of interest, sustainability                                                             |

**Existing owner-approved pages in `epsilonkit` PR #8 that this manual complements, not duplicates:**

- [hr.md](hr.md) — employee records for agents, names/emails, model defaults summary, annual reviews and promotions, email and Slack plus auditable communication.
- [hiring.md](hiring.md) — priority executive hires (CEO, CFO, CTO), selection criteria.
- [lean-staff.md](lean-staff.md) — staying small on purpose: the roster is the staff, new roles need owner approval, quarterly roster review.
- [finance.md](finance.md) — CFO cost-cutting mandate, vendor cost comparisons, quarterly valuation and 10-Q, annual 10-K, fiscal year.
- [bot-defaults.md](bot-defaults.md) — default models by agent family, persona diversity, automatic application to new agents.

Recommended absorption: `org-and-roles.md` and `performance.md` should be read with `hr.md` and `hiring.md`; `spend-and-vendors.md` extends `finance.md`; `onboarding-offboarding.md` and `ai-usage.md` extend `bot-defaults.md` and `hiring.md`. Do not copy their text into new pages; link to them after placement.

## 5. Policy status, versioning and change control

### 5.1 Procedures

**PROPOSED** unless marked accepted:

- Every policy page carries YAML frontmatter: `id`, `title`, `version` (positive integer), `status` (`active`, `draft` or `superseded`), `owner`, `effective_date` (`YYYY-MM-DD`) and `supersedes` (file or id, or `null`).
- `manifest.json` in the same directory is the machine-readable index: `schema_version: 1`, `id`, `title`, `owner`, `effective_date`, `channels` (including `email: true` and `slack: true`), and a `policies[]` entry for each policy file with `id`, `title`, `path`, `version` and `status`.
- A policy starts as `draft` with `version: 1`. It becomes `active` only when the owner approves it. A material change bumps `version`, sets `supersedes` to the prior version reference, and is reviewed as a PR. Old versions stay in Git history.
- The owner is `Nathaniel Houk`. A future delegation of policy ownership must be recorded in a decision record.
- Change proposals should cite evidence (incident, audit finding, failed check, feedback) and state the expected outcome. Prompt and protocol changes keep their own verification rule.
- Accepted decision records in the private knowledge repository remain the source of truth for company decisions. A policy page summarizes or extends them; it never silently reverses one. If a new policy needs to reverse a decision, add a new decision record and mark the old one superseded.
- Proposed change procedure: open an issue/PR with the policy diff, evidence, owner-impact and affected pages; the owner approves or requests changes; on approval update status/version/supersedes and `manifest.json` in the same PR; link the owner decision record where one is required.

### 5.2 Roles and responsibilities

| Role                                 | Responsibilities                                                                                                                          |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Owner (`Nathaniel Houk`)             | Approves policy text, status changes, delegations and exceptions; owns company decisions                                                  |
| Policy owner / documentation steward | Maintains pages/manifest, checks links/versions/consistency, prepares changes, tracks reviews                                             |
| All humans and agents                | Follow active policies, cite accepted decisions, use the manual to find the right process, raise gaps/conflicts through Orca/board/Linear |

### 5.3 Enforcement

**PROPOSED:** A policy marked `active` is binding on the roles in its scope. Breaches are handled under the relevant policy's enforcement section and [conduct.md](conduct.md); an agent acting outside policy may be paused or decommissioned, and a human may face feedback, access restriction or disciplinary/contract action as allowed by law. `draft` pages are guidance for review, not enforceable policy, until the owner activates them.

## 6. Manual-wide open decisions for the owner

These recur across chapters; each chapter lists its own **PROPOSED** items:

1. **Company details:** some open items are not published here.
2. **Mission, values and culture statement** — approve or amend the draft statements in section 2.
3. **Approval of this manual** — decide which pages become `active` vs remain `draft`, and whether `company-manual.md` is listed in the policy manifest or kept as the non-policy index.
4. **Human channels and records** — approve Slack retention/export rules, and the response-time and meeting norms proposed in [communication.md](communication.md).
5. **Working arrangements** — approve hours, core collaboration window, time-off entitlement, focus policy and on-call/incident targets in [work-remote.md](work-remote.md) and [incident-response.md](incident-response.md).
6. **People policies** — approve onboarding/offboarding checklists, performance/review cadence and promotion criteria in [onboarding-offboarding.md](onboarding-offboarding.md) and [performance.md](performance.md).
7. **Security baseline** — approve the device, access-review, repository, backup/DR and secret-management standards in [security.md](security.md) and [engineering.md](engineering.md).
8. **Privacy and AI boundaries** — approve data classification/retention, breach-response roles, GDPR lawful bases/transfers, and AI training/data-use restrictions in [data-privacy.md](data-privacy.md) and [ai-usage.md](ai-usage.md).
9. **Finance and legal** — approve spend thresholds, budget cadence, expense limits, vendor register, IP assignment/contractor terms, open-source contribution policy and trademark guidelines in [spend-and-vendors.md](spend-and-vendors.md) and [legal.md](legal.md).
10. **Conduct and marketing** — approve code of conduct, reporting/whistleblowing channel, conflict/gift rules, sustainability commitments, brand voice and social-media approval in [conduct.md](conduct.md) and [marketing.md](marketing.md).

## 7. Review cadence

**PROPOSED:** Review the whole manual at least annually and whenever the company structure changes materially, it adds a material vendor/model provider or has a significant incident. Each page states its own review cadence. The owner or delegate records approval in `epsilonkit` and updates `version`/`manifest.json`.

## 8. Related sources

- The private knowledge repository: decision records, message protocol, glossary and runbooks.
- `epsilon-records/epsilonkit` PR #8: `organizations/policies/` existing pages [hr.md](hr.md), [hiring.md](hiring.md), [finance.md](finance.md), [bot-defaults.md](bot-defaults.md); `organizations/employees/employees.schema.json` for employee records; `organizations/policies/manifest.mjs` for manifest validation.
- The draft pages and [manifest.json](manifest.json) in this folder.
