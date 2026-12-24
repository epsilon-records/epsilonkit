---
id: performance
title: Performance, Feedback, Compensation and Recognition Policy
version: 1
status: draft
owner: Nathaniel Houk
effective_date: 2026-12-23
supersedes: null
---

# Performance, Feedback, Compensation and Recognition Policy

> **Status: draft.** Items marked **PROPOSED** need the owner's decision. Items marked **Accepted** restate existing decisions in the private knowledge repository or the owner-approved baseline in `epsilonkit` PR #8. This page complements `hr.md`, `hiring.md` and `finance.md` in epsilonkit PR #8.

## 1. Purpose

Set a fair, evidence-based approach to feedback, performance review, compensation, promotion and recognition for both humans and AI agents. The aim is clear expectations, continuous improvement, honest measurement, and decisions free of favouritism or vanity metrics.

## 2. Scope

All human workers (founder, employees, contractors) and all AI agents, bots, orchestrators, workers and routines. Compensation philosophy applies to humans; agent performance applies to models/prompts/autonomy and is reported to the owner.

## 3. Policy statements

### 3.1 Principles

- **PROPOSED — outcomes and behaviour, not activity:** Evaluate what was achieved, how it was achieved (values/conduct), and the evidence behind it. Volume of messages, commits or hours is not a performance measure by itself.
- **Accepted — evidence and verified improvements:** Agent facts carry evidence (deploy ID, CI run, commit, log line, PR/issue), unsupported claims are assumptions; agent quality is measured weekly and prompt/playbook changes must pass observed checks and revert if they regress.
- **Accepted — transparent own records:** Each worker can see their own salary and equity record (owner-approved `hr.md` and `hiring.md`, PR #8). This manual does not promise company-wide salary publication; **PROPOSED:** internal salary bands and a transparent compensation framework once headcount grows.
- **PROPOSED — no blame for honest error reporting:** People and agents are expected to surface mistakes, blockers and uncertainty early; hiding or fabricating evidence is a conduct issue (see [conduct.md](conduct.md)).

### 3.2 Human feedback and performance reviews

- **PROPOSED — continuous feedback:** Feedback is specific, timely, behavioural and recorded in writing (1:1 notes, Linear/HR file, Slack summary for quick kudos). Ask for and give feedback in both directions. Separate performance feedback from compensation conversations where possible.
- **PROPOSED — review cadence:** Lightweight quarterly check-ins focused on goals, blockers, growth and values; an annual formal review with self-assessment, manager/owner review and 360 feedback from regular collaborators. While the team is small, the owner conducts documented quarterly check-ins and an annual review.
- **PROPOSED — goals and expectations:** Each human has a written role charter and 1–3 outcome goals per quarter (or project-based equivalent), agreed with the owner/manager and reviewed for changes. Goals should connect to company priorities and verified outcomes.
- **PROPOSED — performance levels:** Use simple, honest ratings tied to evidence (e.g. below expectations / meeting / exceeding / outstanding) with written examples. No forced ranking. Calibration across managers once there is more than one manager.
- **PROPOSED — improvement support:** If performance is below expectations, the manager/owner gives clear feedback, specific gaps, support/resources and a reasonable timeframe (usually 30–90 days) to improve, documented in writing. If sustained improvement does not happen, lawful performance management/termination process applies per contract and Dutch law.
- **PROPOSED — appeals and records:** The worker may respond in writing to a review and appeal to the owner (or a designated neutral reviewer once available). Performance records are confidential, retained per [data-privacy.md](data-privacy.md), and accessible to the worker on request.

### 3.3 Agent performance and evaluation

- **Accepted — weekly agent quality metrics:** Agent quality is measured weekly against a baseline: PRs merged/closed unmerged, commits per PR, review findings per PR, escalations and held items, plus token cost where known. A prompt lesson stays only if the targeted numbers move.
- **Accepted — verification and rollback:** Prompt/protocol changes cite the issue/failed run they answer, state an observable pass test, and report pass/fail on the following runs; failed/regressing changes are reverted. Model/persona default changes approved by owner are in `bot-defaults.md` (PR #8).
- **PROPOSED — role scorecards:** Define per-role scorecards combining: outcome quality (verified PRs/features/docs), reliability (CI pass, incident/rework rate, follow-through), safety/compliance (unauthorised actions target zero, secrets incidents zero, audit completeness), collaboration (protocol clarity, escalation quality, handoff quality), and cost/efficiency (tokens/cost per task, model tier compliance). Use a small balanced set; avoid measuring only volume.
- **PROPOSED — evaluation cadence:** Weekly automated quality report (accepted); monthly owner/Oracle review of agent scorecards, escalations, incidents and cost; quarterly evaluation of prompts/playbooks/model routing against a small task/eval set. Any autonomy expansion requires owner approval and evidence of reliable, safe performance.
- **PROPOSED — agent feedback loop:** Human/orchestrator feedback to an agent must be recorded in the task record/prompt/playbook review (not only in ephemeral chat), with concrete examples and expected behaviour. Agents do not receive financial compensation; their "improvement" is better prompts, tools, model routing, permissions or role scope.
- **PROPOSED — underperformance:** Pause or restrict an agent that repeatedly fails checks, violates protocol, exceeds budget, fabricates evidence or creates security risk; investigate cause (model/prompt/tool mismatch vs task unsuitability); retrain/adjust prompt or route to a different model/tier; decommission if not viable, per [onboarding-offboarding.md](onboarding-offboarding.md). Links to incident/postmortem if harm occurred.

### 3.4 Compensation philosophy (human)

- **Accepted:** Priority hires are CEO, CFO and CTO; each worker knows their own salary and equity; hiring/spend/contract decisions are the owner's. The CFO function values the company quarterly and prepares 10-Q/10-K; fiscal year starts 1 January (owner-approved `finance.md`, PR #8).
- **PROPOSED — principles:** Pay is competitive for a small remote-first company, simple and explainable, based on role scope/level, market data and company stage. Use a small number of role levels and salary bands, with location adjustments only if legally/practically necessary. Cash and equity (if offered) are documented in the contract; no informal side deals.
- **PROPOSED — review and changes:** Compensation reviewed annually and at promotion/role change, with market benchmarking at least every 12–18 months; off-cycle adjustments only for clear retention/promotion/legal reasons, approved by owner/CFO. Any bonus/commission/equity grant must be written and approved; no undocumented promises.
- **PROPOSED — transparency:** Publish internal role levels and salary bands to current staff once bands exist; individuals may discuss pay as permitted by law. Keep payroll/tax records confidential and accurate with the accountant. Equal pay for equal work regardless of gender/background; pay decisions documented.
- **PROPOSED — benefits:** Statutory Dutch entitlements (holiday pay, pension where applicable, sick pay, leave) per contract/law; any extra benefits (equipment, co-working, learning budget, health) require owner approval and are listed in [spend-and-vendors.md](spend-and-vendors.md) or an offer appendix. Contractors are paid per contract; no implied employment benefits unless agreed in writing.
- **Accepted:** Founder/owner compensation and any equity/valuation decisions remain with the owner and advisors; no agent sets or promises compensation.

### 3.5 Promotion and recognition

- **PROPOSED — promotion:** Human promotion is based on demonstrated sustained performance at the next level's scope/behaviour, not tenure alone; requires written evidence, manager/owner recommendation and calibration; changes title, level, compensation band if applicable and role charter. Process is documented and communicated to the worker, with a written rationale. No promotion without budget/owner approval.
- **PROPOSED — agent advancement:** "Promotion" for an agent means expanded scope, higher autonomy class or broader system access — never automatic. It requires owner approval, updated role charter/employee record, changed permissions via least privilege, and demonstrated safe track record. Conversely, reduced scope is not punitive if role no longer needed.
- **PROPOSED — recognition:** Recognize meaningful contributions promptly and specifically in Slack/team channel, Oracle digest, changelog or review: verified customer impact, helpful cross-team work, candid incident reporting, documentation/security improvements. Recognition is public where appropriate, respectful and not a substitute for pay. Avoid gamifying agent metrics in ways that encourage unsafe behaviour; do not give agents money/accounts as rewards.
- **PROPOSED — celebration/team budget:** Small team recognition/celebration budget requires owner approval (spend policy); no gifts/cash to public officials or vendors under [conduct.md](conduct.md).

## 4. Roles and responsibilities

| Role                            | Responsibilities                                                                                                                                  |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Owner / CEO                     | Sets compensation, hires, promotions, budget and final performance decisions; reviews agent metrics and autonomy changes; approves bands/benefits |
| Future managers/CFO/People lead | Run reviews/calibration, maintain bands and records, advise on legal/pay compliance with accountant/counsel                                       |
| Oracle                          | Produces weekly agent-quality metrics/digest; tracks agent escalations/incidents/cost; reports agent performance evidence to owner                |
| Orchestrators / agent owners    | Give prompt/playbook feedback; ensure agents meet protocol/quality; pause/restrict underperformers; propose improvement                           |
| All humans                      | Set goals, give timely feedback, complete self/reviews, disclose conflicts, use recognition fairly                                                |
| All agents                      | Follow protocol/evidence rules; report errors honestly; improve via prompt/playbook process; do not fabricate completion                          |

## 5. Procedures

### 5.1 Human check-in and annual review

1. Schedule check-in; review goals, evidence, blockers, feedback and development.
2. Record short written notes and agreed actions; worker can add comments.
3. Annual review: self-assessment + 360 input + manager/owner assessment against role charter and values; assign rating and compensation recommendation.
4. Owner/CFO approves compensation/promotion changes; communicate in writing and update contract/payroll.
5. If below expectations: written improvement plan with support and review dates; follow legal process with advisor before any termination.

### 5.2 Agent evaluation and change

1. Oracle weekly metrics report reviewed for anomalies/trends, incidents and cost.
2. Monthly agent review: scorecard, escalations, cost, incidents, audit compliance; identify prompt/tool/model changes.
3. Propose change with evidence + pass test; owner approves guardrail/permission/model/cost/scope changes; low-risk prompt edits follow the automated-edit rules and changelog.
4. Observe following runs / metric movement; keep or revert; update employee record/manifest if role/model changes.
5. Underperformance: give feedback/change prompt or model; restrict scope if risk; pause/decommission if unresolved per onboarding policy.

### 5.3 Compensation change and promotion

1. Manager/owner prepares written case with role-level evidence, market reference and budget impact.
2. Owner/CFO approves; check legal/contract and payroll with accountant.
3. Worker receives written confirmation; update HR/payroll records; review date set.

### 5.4 Recognition

1. Anyone can nominate a person/agent contribution in the team channel/digest with specific impact and evidence.
2. Manager/owner acknowledges; avoid sharing confidential customer/personal data; no monetary reward to agents.
3. Track recurring recognition themes in reviews; do not use recognition to paper over workload/comp issues.

## 6. Enforcement

- **PROPOSED:** Failure to complete required reviews/check-ins or falsifying feedback/evidence is addressed by the owner; performance issues follow improvement/disciplinary process and applicable law.
- **PROPOSED:** An agent that falsifies completion/evidence, hides errors, violates approval/security rules or repeatedly misses quality after correction is restricted, paused or decommissioned; security/conduct incidents follow [security.md](security.md) and [conduct.md](conduct.md).
- **Accepted:** Evidence-less claims in reports are treated as assumptions, not facts; prompt changes that fail their pass test or regress are reverted.
- **PROPOSED:** Compensation decisions made outside approved bands/budget without owner approval are invalid and corrected; payments/equity promises must be documented.

## 7. Review cadence

**PROPOSED:** Review this policy annually and when compensation bands, headcount, or legal jurisdiction change. Human reviews quarterly check-ins + annual formal review; agent metrics weekly (accepted), agent scorecard monthly, prompt/eval review quarterly. Review market compensation data at least every 12–18 months.

## 8. Related pages and decisions

- [company-manual.md](company-manual.md), [org-and-roles.md](org-and-roles.md), [onboarding-offboarding.md](onboarding-offboarding.md), [communication.md](communication.md), [ai-usage.md](ai-usage.md), [spend-and-vendors.md](spend-and-vendors.md), [conduct.md](conduct.md)
- `epsilon-records/epsilonkit` PR #8: [hr.md](hr.md), [hiring.md](hiring.md), [finance.md](finance.md), [bot-defaults.md](bot-defaults.md)
- Supporting decisions and runbooks: the private knowledge repository

## 9. Open decisions for the owner

- **PROPOSED:** Approve human review cadence, rating scale, goal-setting, improvement-plan/appeal process and record retention.
- **PROPOSED:** Approve agent role scorecards, monthly review process, eval pipeline scope (if pursued) and autonomy-expansion criteria.
- **PROPOSED:** Approve compensation philosophy, salary bands/levels, benchmarking cadence, benefits, promotion process and recognition budget.
- **OPEN:** Founder/executive compensation and equity approach; employment/contractor terms.
