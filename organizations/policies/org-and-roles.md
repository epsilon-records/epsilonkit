---
id: org-and-roles
title: Organization, Roles and Accountability
version: 1
status: draft
owner: Nathaniel Houk
effective_date: 2026-12-23
supersedes: null
---

# Organization, Roles and Accountability

> **Status: draft.** Items marked **PROPOSED** need the owner's decision. Items marked **Accepted** restate existing decisions in the private knowledge repository or the owner-approved baseline in `epsilonkit` PR #8.

## 1. Purpose

This policy defines how Epsilon Records is organized, how human and AI-agent roles fit together, who reports to whom, and where human accountability sits. It aims for a simple, single-threaded organization that can move quickly without hiding who is answerable for consequential choices.

## 2. Scope

Applies to the founder, any future employees and contractors, all AI agents, bots, orchestrators, workers, subagents, scheduled routines and Orca sessions acting for Epsilon Records, and any vendor or volunteer acting on the company's behalf.

## 3. Policy statements

### 3.1 Organization design

- **Accepted — small, single-threaded ownership:** Work is partitioned so one writer owns a resource at a time; cross-cutting changes are serialized or routed through one owner.
- **Accepted — state lives in company systems, not sessions:** Every run is replaceable and fresh; durable state lives in GitHub, Linear, decision records, runbooks and Orca audit records.
- **Accepted — work and messages are separated:** Work is tracked in Linear; agent/owner coordination messages use the agent message board and Orca.
- **PROPOSED — role taxonomy:** Keep human roles few and outcome-based: Founder/CEO, future CEO/CFO/CTO (already priority hires in `hiring.md`), functional leads/owners, contractors and specialists. AI roles are Oracle, product orchestrator, worker/Codex, subagent, scheduled routine and Orca worker/coordinator. Every role has a written purpose, scope, owner and success measures.
- **PROPOSED — no shadow organization:** Any recurring responsibility that is not in this manual, an employee record, a runbook or a Linear workstream must be added to one of them before it becomes expected practice.

### 3.2 Human and AI roles

- **Accepted — AI employee records:** Every agent has an employee record in `epsilon-records/epsilonkit` with first, middle and last name, `@madebyepsilon.com` email, bot, role, model, status and start date, reachable through GUI, API and CLI; new agents are hired through the hiring flow and receive model/persona defaults (owner-approved `hr.md`, `hiring.md`, `bot-defaults.md` in epsilonkit PR #8).
- **Accepted — AI chain of command:** The owner is at the top. The Oracle reports to the owner. Product orchestrators report to the Oracle. Subagents report to their orchestrator. Only the Oracle asks the owner. Oracle decisions are binding on orchestrators and subagents.
- **Accepted — Codex is a worker, not a manager:** Codex takes only assigned issues in its approved repos, delivers one branch/PR per issue, runs repo checks, signs `**Codex:**`, never merges or deploys, and sends blockers to the Oracle. Codex may order/split its own existing queue when no scope, API, contract, merge or deploy is added.
- **Accepted — standing roles change only by the owner:** Orchestrators and their routines are started, paused and resumed by the owner. Current status is kept in the private knowledge repository.
- **Accepted — model tiering:** Match the model tier to the task, name the model for every subagent and justify top-tier use in one line. Owner-approved defaults per bot family are in `bot-defaults.md` (PR #8).
- **Accepted — agents do not create accounts or self-perpetuate:** agents do not create accounts, accept DPAs, copy themselves or keep themselves running beyond schedules the owner controls.
- **PROPOSED — human accountable owner for every AI role:** Each agent, bot, routine and autonomous workflow has a named human accountable owner recorded in its employee record or runbook. Where none is recorded, the owner is accountable. An agent never holds final accountability for a consequential decision.
- **PROPOSED — role charters:** Each standing human or AI role has a one-page charter covering purpose, inputs/outputs, repositories/systems it may access, autonomy class (see [ai-usage.md](ai-usage.md)), reporting line, handoff contract and human owner.

### 3.3 Chain of command, escalation and decision rights

| Decision / action                                                                                           | Who decides                                                                     | Who must be informed / recorded                                 |
| ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Spending money, adding a vendor, contracts, artist pay, hiring commit                                       | **Owner only** (Accepted)                                                       | Oracle relays approval; record in Linear/board/decision record  |
| Deleting anything (data, columns, branches, files, accounts)                                                | **Owner only** (Accepted)                                                       | Oracle relay; evidence and approval linked                      |
| Anything sent outside the company (public statement, customer/regulator communication, PR to external repo) | **Owner only** (Accepted)                                                       | Recorded approval before sending                                |
| Production deploy / merge                                                                                   | Release engineering runs the nightly release ([engineering.md](engineering.md)) | Release engineering records the release and deploy verification |
| Contract/API changes                                                                                        | Owner approval for merge; deployment waits for each consumer's reply            | Notice issue per consumer; Oracle tracks                        |
| Architecture/stack/hosting/scope change                                                                     | Owner-approved decision record before implementation                            | New numbered record + index row; specs refreshed                |
| Product work priority and execution                                                                         | Oracle assigns; orchestrators plan and dispatch; workers execute                | Linear issue, board status/report, PR                           |
| Critical/high security audit findings                                                                       | Orchestrator fixes ahead of product work; merge still needs approval            | Audit report and Linear issue                                   |
| Medium/low findings, bugs, refactors                                                                        | Scheduled by the owner                                                          | Backlog                                                         |
| Agent queue order within already-assigned Codex issues                                                      | Codex may self-decide if no scope/API/contract/merge/deploy change              | Recorded on the issue; Oracle may overrule                      |
| Documentation stewardship assignments                                                                       | Assigned owners as recorded                                                     | Update ownership metadata when changed                          |
| Emergency incident declaration, rollback, restore, cutover                                                  | Incident owner; agents investigate read-only and prepare options                | Linear incident issue, board/Orca evidence, postmortem          |

- **PROPOSED — delegated approval matrix as the team grows:** When the first CEO/CFO/CTO or functional leads start, the owner records delegated spend, contract, access, hiring and publication authority in a decision record and updates this table. No delegation is implied by a job title until recorded.
- **PROPOSED — escalation rules:** Blocking questions go to the responsible orchestrator or coordinator first; any question requiring owner authority is routed to the Oracle. Anything unanswered for more than 24 hours and blocking is escalated with one self-contained question. Emergency safety/security issues go to the owner directly through the incident path in [incident-response.md](incident-response.md).

### 3.4 Human-AI working norms

- **PROPOSED:** Humans and agents share one written record. An agent may not act on an instruction that exists only in a private chat or unrecorded call; the decision or instruction must be posted in Orca, the board, Linear or an email/Slack thread summarized into the record (see [communication.md](communication.md)).
- **PROPOSED:** Agents do not impersonate humans or other agents; signatures identify the session/role.
- **PROPOSED:** When the owner gives an answer in direct chat, the receiving agent carries it back to the board/Linear/decision record and closes the loop.
- **PROPOSED:** Agent autonomy expands only after measured reliability and explicit owner approval; permissions are never expanded implicitly by a prompt (see [ai-usage.md](ai-usage.md)).

## 4. Roles and responsibilities

| Role                      | Holder / status                                                  | Responsibilities                                                                                                                            | Human accountable owner                |
| ------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| Owner / Founder           | Nathaniel Houk                                                   | Final authority; owner decisions; finances; legal; external communications; emergency incident owner                                        | The owner                              |
| Oracle                    | AI orchestrator over product orchestrators                       | Gather escalations, answer within authority, ask the owner, write digests/decisions, review merge lists, check reporting and service status | The owner                              |
| Product orchestrators     | AI orchestrators per product                                     | Plan/dispatch product work, review PRs, verify deploys, report status                                                                       | Oracle / Owner                         |
| Codex worker              | AI worker across approved repos                                  | One issue → one PR, run checks, escalate blockers, never merge/deploy                                                                       | Oracle / the owner                     |
| Subagents / Orca workers  | Ephemeral AI workers                                             | Scoped task execution, evidence, PR/comment, stop at boundaries                                                                             | Dispatching orchestrator / coordinator |
| Scheduled routines        | Scheduled AI routines                                            | Stateless scheduled checks and reports                                                                                                      | Owner (routine owner)                  |
| Future C-suite            | CEO, CFO, CTO priority hires (owner-approved `hiring.md`, PR #8) | Delegated leadership per recorded charters                                                                                                  | The owner until delegated              |
| Human staff / contractors | Per employee record or contract                                  | Role-specific work under contracts and policies                                                                                             | Owner / delegate                       |
| Social media manager      | Role under [marketing.md](marketing.md)                          | Manage social media under brand policy                                                                                                      | Owner / CEO                            |

## 5. Procedures

### 5.1 Creating or changing a role

1. Draft a role charter (purpose, scope, systems, autonomy, reporting line, human owner).
2. For a human role, confirm budget/contract/hiring approval with the owner and record in Linear.
3. For an AI role, create the employee record/status per `hr.md`/`hiring.md`/`bot-defaults.md` (PR #8), complete [onboarding-offboarding.md](onboarding-offboarding.md) provisioning, and record model/provider budget.
4. Link the role in the relevant team/manual page and assign a first concrete outcome.
5. Review at 30 days and at the policy review cadence.

### 5.2 Changing reporting lines or accountability

1. Propose the change with reason and impact in a decision record or owner-approved policy PR.
2. Update the table in this page, the employee record (if any), Orca session/coordinator assignments, and status/runbook references in the same change.
3. Communicate the change to affected humans/agents through official channels; ensure no orphaned schedules or credentials.

### 5.3 Escalation

1. Try to resolve within documented scope and authority.
2. If blocked or outside authority, open one self-contained message using protocol v1 (`type: ask` or `blocker`, `need:` options + recommendation) to the next level.
3. Human-facing escalation goes through the Oracle; direct owner chat is recorded back to the system.
4. Emergency: follow [incident-response.md](incident-response.md); agents may perform read-only diagnosis and preserve evidence, but no production write without approval.

### 5.4 Emergency authority

- **Accepted:** During an incident, the incident owner approves rollback, restore, cutover and customer communications; agents investigate read-only and prepare options.
- **PROPOSED:** Record approver roles and an emergency break-glass procedure; only recorded approvers may authorize production writes.

## 6. Enforcement

- **PROPOSED:** Acting outside recorded authority is corrected: unauthorized changes are reverted, access is revoked, and the event is reviewed. Repeated or intentional violations may lead to removal from the role, contract termination or agent decommissioning.
- **Accepted:** Oracle answers on issues are binding on orchestrators/subagents; refusal without new owner input is a process failure.
- **Accepted:** Agents must not merge, deploy, create accounts, spend money, delete or contact outside parties without the required approval.
- **PROPOSED:** Falsifying a status report, evidence link or completion claim is treated as a integrity issue under [conduct.md](conduct.md).

## 7. Review cadence

**PROPOSED:** Review this policy annually, and immediately after a C-suite appointment, a change in company structure, or a significant incident. Verify the owner/accountability table and employee records at each review. **Accepted:** Documentation stewardship assignments are reviewed when ownership changes.

## 8. Related pages and decisions

- [company-manual.md](company-manual.md), [communication.md](communication.md), [onboarding-offboarding.md](onboarding-offboarding.md), [performance.md](performance.md), [ai-usage.md](ai-usage.md), [security.md](security.md)
- `epsilon-records/epsilonkit` PR #8: [hr.md](hr.md), [hiring.md](hiring.md), [bot-defaults.md](bot-defaults.md), `organizations/employees/employees.schema.json`
- Supporting decisions and runbooks: the private knowledge repository

## 9. Open decisions for the owner

- **PROPOSED:** Approve role taxonomy/charters and the named human accountable owner requirement.
- **PROPOSED:** Decide whether the Oracle's authority includes any additional standing approvals and how release authority is documented.
- **PROPOSED:** Approve emergency approver roles and confirm whether C-suite titles carry delegated authority before hires start.
- **OPEN:** Some open items are not published here.
