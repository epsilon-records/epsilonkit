---
id: work-remote
title: Remote Work, Working Time and Focus Policy
version: 1
status: draft
owner: Nathaniel Houk
effective_date: 2026-12-23
supersedes: null
---

# Remote Work, Working Time and Focus Policy

> **Status: draft.** Items marked **PROPOSED** need the owner's decision. Items marked **Accepted** restate existing decisions in the private knowledge repository or the owner-approved baseline in `epsilonkit` PR #8.

## 1. Purpose

Set clear expectations for remote-first work, working hours and time zones, time off, focus time, and on-call/incident participation, so a distributed human team and scheduled AI workforce can work together without burnout or hidden dependencies.

## 2. Scope

All human workers (founder, employees, contractors) and anyone coordinating with Epsilon's AI agents and schedules. Agent schedules themselves are governed by the private knowledge repository; this policy sets human expectations around those schedules.

## 3. Policy statements

### 3.1 Remote-first

- **Accepted — cloud-based, device-independent operations:** Scheduled agent runs are stateless, with state in GitHub/Linear, not bound to a laptop, session or person's device. This makes remote-first the default operating model.
- **PROPOSED — remote-first by default:** Epsilon is a remote-first company. Work may be performed from home, a co-working space or another suitable location within the country/region permitted by the contract. There is no mandatory daily office. Any physical office or hub use is optional and governed by [spend-and-vendors.md](spend-and-vendors.md).
- **PROPOSED — location and legal eligibility:** Human workers must have the legal right to work where they are based and be reachable in a location approved for payroll/contractor compliance. Travel or relocation that changes tax/legal residence requires owner/CFO/accountant review before it becomes a permanent work location.
- **PROPOSED — equipment and security:** Remote work requires a secure device, encrypted storage, up-to-date OS, MFA and approved secret manager per [security.md](security.md). Public/shared spaces require screen privacy and no handling of restricted data without safeguards. Company equipment remains company property and is returned on offboarding.
- **Accepted — durable state, not transcripts:** Work state lives in Linear, board issues, decision records and runbooks; a person's or agent's session/transcript is never the source of truth.

### 3.2 Working hours and time zones

- **Accepted — company time zone:** Schedules and company routines use **Europe/Amsterdam** local time (CET/CEST); incidents and logs record UTC.
- **PROPOSED — standard working week:** Monday–Friday, with a flexible schedule around a core collaboration window of **10:00–15:00 Europe/Amsterdam** for humans who need live coordination. Outside that window, work is asynchronous. Total hours follow the employment/contractor agreement and applicable Dutch law; no fixed 9-to-5 expectation beyond contracts.
- **Accepted — agent schedules include daily/weekend routines:** Automated routines may run on weekends. Humans are not expected to work weekends to match them; agents report into the next human business day unless an incident path is triggered.
- **PROPOSED — time-zone etiquette:** Put time zone in meeting invites; use Europe/Amsterdam for company schedules and UTC in incident/technical logs; avoid scheduling outside the counterpart's local working hours; rotate inconvenient meeting times if any recurring meeting exists.
- **PROPOSED — business travel:** Only with owner pre-approval and per [spend-and-vendors.md](spend-and-vendors.md); use video/async by default.

### 3.3 Time off and absence

- **PROPOSED — paid time off for employees:** 25 days of annual leave (pro-rata for part-time/first year) plus applicable Dutch public holidays, subject to the employment contract and statutory minimums. Contractor time off is governed by contract and should be communicated to the team; no statutory entitlement is created here.
- **PROPOSED — notice and coverage:** Request time off in the agreed leave system (**PROPOSED:** start with owner/calendar + Linear handoff), normally at least 2 weeks ahead for planned leave and same-day for sick leave. Post handoff notes for open work, name a backup for urgent matters, set Slack/email OOO, and move personal deadlines; do not leave an unowned blocking task.
- **PROPOSED — sick leave and emergency leave:** Notify the owner/manager as soon as practical; no expectation to check messages; handoff only if able. Follow Dutch statutory sick-pay/contract rules; sensitive medical details are not shared in Slack and are handled confidentially per [conduct.md](conduct.md) and [data-privacy.md](data-privacy.md).
- **PROPOSED — parental/other statutory leave:** Follow applicable Dutch law and contract; owner/CFO/accountant should document arrangements before hires start.
- **Accepted — agents have status, not leave:** Agent employee records support status values including `candidate`, `hired`, `active`, `paused`, `departed` (epsilonkit PR #8 `employees.schema.json`). Pausing an agent/routine is a recorded operational change, not informal time off. Agents do not accrue leave.
- **Accepted — time off (owner decision, 2026-12-27):** Unlimited paid time off, paid sick days and paid holidays apply to every staff member on the roster; see the [company manual](company-manual.md). Capacity is still managed through pausing, model routing, budgets and schedules. Humans should not be expected to cover agent runs manually during their leave; routines continue unless deliberately disabled.

### 3.4 Focus time

- **PROPOSED — protected focus:** Humans may block focus time in their calendar, default **two half-days or one full day per week** (team norm; agree a common meeting-light day). Treat focus blocks as unavailable for non-urgent meetings; use async messaging.
- **PROPOSED — notification hygiene:** Slack/email responses are not expected during focus blocks; use threads and a stated deadline. Interrupt only for incidents/urgent safety or time-sensitive customer issues per [communication.md](communication.md).
- **PROPOSED — meeting-load budget:** Cap recurring meetings (e.g. no more than 4 hours/week of scheduled meetings per human unless project-required) and keep at least one shared meeting-free day when the team grows. Review meeting load at each policy review.

### 3.5 On-call and incident response

- **Accepted — incident participation:** Incidents are handled by the incident owner. Agents provide read-only investigation and prepare options; the owner approves production writes. Outage fixes can deploy outside the normal release process. Current coverage is kept in the private knowledge repository.
- **PROPOSED — target on-call model:** Define a documented primary/secondary on-call rotation with escalation contacts, a paging standard for critical alerts, response-time targets by severity, and on-call compensation or equivalent time off. Do not advertise an SLA or response-time commitment to customers.
- **PROPOSED — agent on-call:** Agents are not a pager. Scheduled runs check systems and escalate; human on-call/owner remains accountable for incident declaration, rollback, restore, customer communication and legal/privacy decisions.
- **PROPOSED — after-hours and recovery:** Incident work outside normal hours should be time-boxed and followed by rest/compensatory time; post-incident review in [incident-response.md](incident-response.md). No one is penalised for escalating an alert that turns out minor.

## 4. Roles and responsibilities

| Role                          | Responsibilities                                                                                                                                   |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Owner / CEO                   | Sets working model, leave terms, on-call/incident authority; approves travel/expenses; maintains legal/contract compliance with accountant/counsel |
| Managers / future People lead | Approve leave/coverage, monitor workload/meeting load, ensure handoffs, handle leave records confidentially                                        |
| All humans                    | Follow core hours/async norms, request leave with coverage, set OOO, respect focus/quiet hours, report incidents                                   |
| Oracle / orchestrators        | Keep schedules and status reporting aligned with Amsterdam time; escalate production incidents; never schedule/devices tied to a personal laptop   |
| Agent owners                  | Pause/resume agents and routines deliberately; record status changes in employee record; ensure no gap in coverage                                 |
| Incident owner                | Owns incident declaration, rollback/restore/cutover, customer comms and postmortem (see [incident-response.md](incident-response.md))              |

## 5. Procedures

### 5.1 Requesting planned leave (humans)

1. Check team calendar and upcoming deadlines; propose dates at least 2 weeks ahead where possible.
2. Identify a backup for urgent items and write handoff notes.
3. Get owner/manager approval; record in leave tracker (**PROPOSED** to select tool).
4. Set Slack/email OOO, update status, move or delegate deadlines.
5. On return, triage messages asynchronously; do not attempt to replay every channel.

### 5.2 Sick or emergency absence

1. Notify owner/manager as soon as practical; keep medical details private.
2. If unable to hand off, the manager/owner reassigns urgent work and pauses dependent agent routines if needed.
3. Follow statutory/contract sick pay and return-to-work process when established.

### 5.3 Setting or changing work schedules

1. Company-wide schedules/routines are changed only with owner approval; edit the routine and its register in the same change.
2. Individual human schedules are agreed with manager/owner and kept in the team calendar.
3. Agents are paused/resumed via [onboarding-offboarding.md](onboarding-offboarding.md) and employee records; schedules never depend on one person's device.

### 5.4 Focus blocks and meeting changes

1. Block focus time in calendar; publish it to the team.
2. For any recurring meeting, require an agenda/owner/expiry; review at the policy review date or cancel.
3. Escalate urgent interruptions only per [communication.md](communication.md).

### 5.5 Incident paging and escalation

1. Follow [incident-response.md](incident-response.md) and the incident runbook.
2. Agents provide read-only diagnosis and one self-contained question to the incident owner.
3. If an agent detects a production failure, open a `blocking` escalation to the Oracle immediately with evidence; do not attempt unapproved production writes.

## 6. Enforcement

- **PROPOSED:** Repeated failure to follow leave/handoff or focus/quiet-hours norms is addressed through feedback and manager review; abuse of remote-work flexibility may be managed under [performance.md](performance.md).
- **PROPOSED:** Working from an unapproved location, using an insecure device, or handling restricted data in public may lead to access suspension under [security.md](security.md).
- **PROPOSED:** Advertising an unapproved SLA, response time or on-call promise to a customer is a policy breach and must be corrected; it may also create legal/contract exposure under [legal.md](legal.md).
- **Accepted:** Changing schedules/routines outside approved records or binding runs to personal devices violates schedule governance.

## 7. Review cadence

**PROPOSED:** Review annually, and when on-call/SLA commitments are introduced, or after a significant incident. Review leave balances/meeting load at least twice a year. **Accepted:** Routine schedules are kept current in one register, updated in the same change.

## 8. Related pages and decisions

- [company-manual.md](company-manual.md), [org-and-roles.md](org-and-roles.md), [communication.md](communication.md), [onboarding-offboarding.md](onboarding-offboarding.md), [performance.md](performance.md), [incident-response.md](incident-response.md), [security.md](security.md), [spend-and-vendors.md](spend-and-vendors.md)
- Supporting decisions and runbooks: the private knowledge repository
- Owner-approved baseline: [hr.md](hr.md) (employee status values in epsilonkit employees schema)

## 9. Open decisions for the owner

- **PROPOSED:** Approve remote-first eligibility, core collaboration window, 25-day leave baseline, notice periods, focus-day/meeting-load norms and any statutory arrangements with accountant/counsel.
- **PROPOSED:** Choose leave tracking and expense/travel tools (owner approval for spend; see [spend-and-vendors.md](spend-and-vendors.md)).
- **PROPOSED:** Approve the on-call model, paging standard, severity response targets and on-call compensation.
- **OPEN:** Confirm employment/contractor terms and any office/hub policy.
