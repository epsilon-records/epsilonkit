---
id: incident-response
title: Incident Response and Postmortem Policy
version: 1
status: draft
owner: Nathaniel Houk
effective_date: 2026-12-23
supersedes: null
---

# Incident Response and Postmortem Policy

> **Status: draft.** Items marked **PROPOSED** need the owner's decision. Items marked **Accepted** restate existing decisions in the private knowledge repository or the owner-approved baseline in `epsilonkit` PR #8. Operational details are kept in the private knowledge repository.

## 1. Purpose

Define how Epsilon detects, declares, responds to, communicates about and learns from incidents, including outages, data/security events and agent-caused failures. Blameless postmortems and follow-through are mandatory.

## 2. Scope

Production services, sites, databases, storage and backups, company systems (GitHub, Linear, Orca, secrets/accounts), security/privacy incidents and significant agent/workflow failures. Affects the owner, staff/contractors, Oracle, orchestrators, workers and scheduled routines.

## 3. Policy statements

### 3.1 Ownership and operating rules

- **Accepted — incident owner:** The incident owner declares an incident, approves rollbacks, restores and cutovers (naming target and impact), decides what customers are told, and owns the postmortem. Current assignments are kept in the private knowledge repository.
- **Accepted — agent role during incidents:** Agents may investigate read-only, preserve bounded evidence, prepare fixes/rollbacks and verify afterwards, but perform no production write (restore, rollback, redeploy, migration, service settings) without explicit approval. They bring the incident owner one self-contained question with options, costs and a recommendation.
- **Accepted — alerts:** Alerts go to the incident owner by the approved route.
- **OPEN:** Some open items are not published here.
- **Accepted — no unapproved SLA claim:** Uptime or response-time promises are made to customers only when measured and approved by the owner.
- **Accepted — monitoring/checks:** Services, deploys and backups are monitored, and failures are escalated as `blocking`. Regular security checks feed security findings; critical/high findings are fixed ahead of product work. Monitoring configuration is kept in the private knowledge repository.
- **Accepted — outage fixes:** Outage fixes may deploy outside the normal release process with incident-owner approval. Normal merges require the normal approval path.
- **PROPOSED — ownership model:** Define primary and secondary responder roles, documented emergency access and an on-call rotation suited to team size and customer commitments.

### 3.2 Severity and declaration — PROPOSED

**PROPOSED** severity scale (to be approved by owner):

| Severity              | Definition                                                                                                                                                            | Examples                                                                | Target response                                                                                                       |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| **SEV1 Critical**     | Production down/severely degraded for many customers; confirmed or suspected personal-data breach; destructive data loss; security compromise of credentials/accounts | API/billing outage, database loss, leaked production secret, ransomware | Immediate page to primary/secondary; incident bridge; owner notified within 15 minutes; status update every 30–60 min |
| **SEV2 Major**        | Key feature broken, some customers affected, workaround limited; repeated backup failures; significant degradation                                                    | Login failures, billing delays, repeated deploy failure                 | Acknowledge within 1 hour during on-call; status updates every 2–4 hours                                              |
| **SEV3 Minor**        | Limited impact, workaround exists, no material customer harm; single non-critical error spike                                                                         | One report failing repeatably, non-critical integration issue           | Respond same business day; handle in normal work queue                                                                |
| **SEV4 Low/Internal** | Internal-only issue, near miss, minor policy breach, suspicious but unconfirmed event                                                                                 | Agent runaway stopped before harm, misconfigured non-production tool    | Triage next business day; record as issue/postmortem if learning-worthy                                               |

**PROPOSED:** Anyone (human or agent) who detects a potential SEV1/SEV2 declares a suspected incident immediately and preserves evidence; the incident owner may downgrade/close it. Agents open a `blocking` escalation to the Oracle and, if emergency, follow the owner-notification path. When in doubt, escalate.

### 3.3 Detection and response

- **Accepted — first 15 minutes:** Note UTC time and alert; check monitoring/health/providers; identify recent deploy; contain (rollback only if schema-compatible, otherwise preserve data and stop writes); decide/declare incident; if customers affected, owner decides communication.
- **Accepted — rollback vs restore vs fix:** Code rollback only if prior version is compatible with current schema; after migrations, roll forward/revert commit keeping migration; data loss is a restore into scratch target then owner-approved cutover; never move migration ledgers or delete volumes during an incident. A code rollback does not undo migrations, completed deletions, external payment state, object deletion or credential rotation.
- **Accepted — verification is required:** After action, verify in the running system: deploy state, health/real request, error rate recovering, monitoring clean; "CI is green" is not evidence. Resolve the monitoring issue so a recurrence alerts again.
- **PROPOSED — incident roles:** For SEV1/SEV2: Incident Commander (decision authority), Operations lead (technical fix), Communications lead (customer/internal updates, owner-approved), Scribe (timeline/evidence in Orca/Linear). One person may hold multiple roles in a small team. Agents can act as scribe/monitor/read-only investigator under human direction.
- **PROPOSED — incident record:** Open a Linear incident issue immediately with UTC start, affected service, last deployment/commit, symptom, severity, incident owner, actions and decisions. Keep a running timeline in the issue/Orca; name variables only, never secret values, and omit credentials, account identities and request payloads. Link monitoring/CI/deploy/log evidence.
- **PROPOSED — stop-the-line authority:** Any human or agent may stop a risky deploy/release or pause an agent/routine when they see credible risk of harm; they must notify the incident owner/Oracle immediately and record why. Pausing is reversible and not blameworthy.

### 3.4 Communication during incidents

- **Accepted — customer communication:** Agents prepare drafts for the owner; they do not send external notifications unprompted.
- **Accepted — personal data incidents are owner-only:** An agent must not draft or send regulator/customer notifications unprompted; the owner decides, with professional advice where needed.
- **OPEN:** Some open items are not published here.
- **PROPOSED — communication rules:** One owner-approved spokesperson/approver; internal updates in the incident channel/Orca; customer updates state what is affected, what is being done, next update time, and avoid speculation/secrets; regulatory/privacy notifications follow legal advice and statutory deadlines (GDPR 72-hour regulator assessment). Log all external statements and approvals in the incident issue.
- **PROPOSED:** Customer incident channels are owner-approved and reflected in the privacy notices where they process personal data.

### 3.5 Blameless postmortems and follow-up

- **PROPOSED — when required:** Every SEV1/SEV2, any personal-data/security incident, any destructive or costly near miss, and any incident where monitoring failed or a runbook step could not be followed. SEV3/4 may get a lightweight review if there is a useful lesson.
- **Accepted — timing:** Write a postmortem within a few days. **PROPOSED:** keep postmortems in one owner-chosen location, linked from the runbooks.
- **PROPOSED — blameless principle:** Focus on systems, incentives, tooling, permissions, tests, monitoring and unclear instructions — not individual blame. People and agents are expected to report mistakes promptly; hiding or falsifying is the violation. Accountability still applies for policy breaches, recklessness or repeated negligence.
- **PROPOSED — required sections:** Impact (who/what, start/end UTC, how found); timeline (detect/assess/action/recovery); cause with evidence (log line, deploy id, commit); what worked/did not; detection and response gaps; data loss/exposure and reconciliation; follow-ups each with an owner, Linear issue, due date and verification method; decisions made (link new decision records); runbook/test/monitoring changes.
- **PROPOSED — closure:** Follow-ups enter Linear and the weekly/monthly review until verified done. The postmortem owner confirms closure and checks recurrence. Recurring incidents trigger a policy/prompt/monitoring change with an owner and verification measure.
- **PROPOSED — drills:** At least one restore/rollback drill per product/quarter; record evidence in the runbooks. Claim readiness only on the evidence of a passed drill.

## 4. Roles and responsibilities

| Role                             | Responsibilities                                                                                                                                                                    |
| -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Incident owner                   | Declare/close incident, decide severity, approve production writes/rollback/restore/cutover, approve external/regulator communication, own postmortem, assign follow-ups            |
| Secondary / on-call (PROPOSED)   | Respond when primary unavailable; follow escalation; keep runbooks current                                                                                                          |
| Oracle                           | Monitors service status on runs, routes escalating blockers to the owner, ensures agents pause/continue correctly, records decisions                                                |
| Orchestrators / workers / agents | Detect/report with evidence; investigate read-only; preserve data/evidence; prepare options and fix PRs; never write production without approval; help timeline/postmortem if asked |
| All humans                       | Report incidents immediately, follow stop-the-line, follow OOO/on-call rules, participate in blameless review                                                                       |
| Future security/compliance owner | Coordinates breach assessment/legal notification with owner/counsel; maintains incident policy, drills and vendor contacts                                                          |

## 5. Procedures

### 5.1 Detect and declare

1. Alert or report arrives (monitoring alert, board `blocking`, user/support report, agent observation). Note UTC time.
2. Check whether it is real/recovered; if potential material impact, declare a suspected incident in the incident channel/Linear issue and notify incident owner.
3. Assign draft severity (section 3.2); preserve logs/evidence; avoid risky changes.
4. Agent path: investigate read-only, collect evidence, bring one self-contained question with recommendation; post `blocking` escalation to Oracle; no production writes.

### 5.2 Assess and contain

1. Record service, last deploy/commit, symptom, customer impact, data impact; name variables only, no secrets/payloads.
2. Check canonical health endpoints and provider status pages; correlate recent deploys/migrations; check auth, queue, third-party providers.
3. Decide rollback vs fix vs restore using runbook rules; stop writes/preserve data if corruption/loss suspected; do not deploy staged changes during incident.
4. Incident owner approves production action; record approval and exact action in incident issue. Verify in the running system after action.

### 5.3 Communicate

1. Internal status updates at severity cadence; one source of truth in incident issue/Orca.
2. External/customer communication: draft by agent/incident team, approved and sent by owner from official channel; no unapproved SLA/commitments.
3. Personal data suspected: stop external notification until owner/counsel assessment; follow [data-privacy.md](data-privacy.md) breach procedure; record decisions.

### 5.4 Recover and close

1. Confirm service restored via real request/health/error-rate/monitoring; resolve the alert; close incident issue with timeline summary.
2. Notify stakeholders who were told of the incident; capture any remaining risks/monitoring gaps.
3. If data was restored, reconcile deletions/retention/external state before reopening; follow the recovery runbook gates.

### 5.5 Postmortem

1. Within a few business days, the incident owner or delegate drafts the blameless postmortem using required sections.
2. Review with affected people/agents; record contributing factors without blame, link evidence, avoid secrets/PII.
3. Create Linear follow-up issues with owners/dates; link incident; track to verified closure; update runbooks/tests/monitoring/prompts and decision records as needed.
4. Share learnings in the digest/team channel; measure recurrence.

### 5.6 Drills and readiness

1. Keep runbooks current and accurate.
2. Run restore/rollback drills with owner approval, isolated targets, no production secrets; record date/evidence and fix gaps.
3. Review alert delivery end-to-end at least annually or after changes; update the runbooks and this policy.

## 6. Enforcement

- **Accepted:** No production write without required approval; violations are access/policy incidents, reverted where possible, reviewed by owner.
- **PROPOSED:** Failing to report an incident promptly, hiding evidence, or sending unapproved external/regulator communication is a serious violation under [conduct.md](conduct.md), potentially leading to discipline/contract termination/agent decommissioning.
- **PROPOSED:** Postmortem follow-ups left unowned/unverified are escalated in the weekly review; repeated recurrence triggers a decision/policy change.
- **Accepted:** Never include secrets, credentials, account identities or request payloads in incident tickets, logs excerpts, messages or postmortems.

## 7. Review cadence

**PROPOSED:** Review this policy annually and after every SEV1/SEV2 or major near miss. Review runbooks and alert routing at least annually and after vendor/plan changes; run restore/rollback drills quarterly. **Accepted:** security audits and checks operate on their own schedules.

## 8. Related pages and decisions

- [security.md](security.md), [work-remote.md](work-remote.md), [data-privacy.md](data-privacy.md), [engineering.md](engineering.md), [communication.md](communication.md), [legal.md](legal.md)
- Supporting decisions and runbooks: the private knowledge repository
- Owner-approved baseline: [hr.md](hr.md) (email/Slack and auditable communication)

## 9. Open decisions for the owner

- **PROPOSED:** Approve severity definitions, response/update targets, stop-the-line authority and the responder/on-call model.
- **PROPOSED:** Choose canonical postmortem home location, template and publication/access rules.
- **PROPOSED:** Approve customer incident communication channels and breach-response roles.
- **PROPOSED:** Approve backup/DR targets (RPO/RTO), backup standards and drill schedule; confirm owners for follow-ups.
