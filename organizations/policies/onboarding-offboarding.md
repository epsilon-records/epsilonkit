---
id: onboarding-offboarding
title: Onboarding, Provisioning and Offboarding Policy
version: 1
status: draft
owner: Nathaniel Houk
effective_date: 2026-12-23
supersedes: null
---

# Onboarding, Provisioning and Offboarding Policy

> **Status: draft.** Items marked **PROPOSED** need the owner's decision. Items marked **Accepted** restate existing decisions in the private knowledge repository or the owner-approved baseline in `epsilonkit` PR #8. This page complements — and does not repeat — `hiring.md`, `hr.md`, `bot-defaults.md` and `finance.md` in epsilonkit PR #8.

## 1. Purpose

Make joining, provisioning, changing and leaving Epsilon reliable and secure for both humans and AI agents/bots. Every worker should have a clear owner, least-privilege access, an auditable identity, a handoff plan and a clean offboarding path that leaves no orphaned credentials or schedules.

## 2. Scope

All human hires/contractors/founders, and all AI agents, bots, orchestrators, subagents, workers and scheduled routines acting for Epsilon. Covers provisioning, credentials, devices, records, knowledge transfer and decommissioning. It does not replace the hiring criteria or compensation baseline in `hiring.md`/`hr.md`/`finance.md` (epsilonkit PR #8).

## 3. Policy statements

### 3.1 Human hiring and onboarding

- **Accepted — hiring is owner-approved:** Hiring, spend and contracts are the owner's decisions; agents may draft role briefs when asked. Priority hires are CEO, CFO and CTO; selection considers temperament, vision, leadership and humour (owner-approved `hiring.md`, PR #8). Hiring needs documented legal/contract review (see [legal.md](legal.md)).
- **Accepted — reviews and promotions:** Every worker gets an annual performance review and promotions are recorded; Epsilon keeps no salary, equity or bonus records. See [performance.md](performance.md).
- **PROPOSED — pre-start requirements:** Before any access is granted: signed employment/contractor agreement, IP assignment/confidentiality terms, right-to-work/identity verification where applicable, tax/payroll setup, conflict-of-interest declaration, emergency contact, and security/privacy acknowledgement. No access before these are recorded.
- **PROPOSED — human onboarding checklist:**
  1. Owner/hiring manager confirms offer/contract, start date, role charter in writing; creates Linear onboarding issue.
  2. People/owner sets up payroll/contractor and statutory records with accountant; verifies right-to-work and tax location.
  3. IT/security owner creates accounts with least privilege: company email, Slack, Linear, GitHub org (role/team), Orca, secret-manager access, and product tools only as needed; enforce MFA/SSO/hardware key where supported; do not share credentials.
  4. Issue/manage device per [security.md](security.md) device policy; ensure disk encryption, updates, screen lock and approved software.
  5. Orientation: company manual, decision records index, how we work (email/Slack/scope), security/privacy training, incident reporting, code of conduct, system map/runbooks.
  6. Assign a buddy/owner and a first 30/60/90-day outcome plan; review at 30 days.
  7. Record completion and access list in the onboarding issue; schedule 30/90-day access review.

### 3.2 Agent/bot hiring and onboarding

- **Accepted — employee record required:** Every agent has an employee record in `epsilon-records/epsilonkit` with first, middle and last name, `@madebyepsilon.com` email, bot, role, model, status and start date; records are reachable by GUI, API and CLI. New agents are hired through the hiring flow, which creates the record and applies model/persona defaults from `bot-defaults.md`/`hr.md` (owner-approved, PR #8; schema in `organizations/employees/employees.schema.json`).
- **Accepted — model defaults and personas:** Default models by bot family, diverse personas, and automatic application to new bots are in owner-approved `bot-defaults.md` (PR #8). This page does not override them; it adds lifecycle and access controls.
- **Accepted — new providers/accounts need the owner:** A new model provider is a new vendor/spend and needs the owner's approval; private code needs specific approval per provider. Agents do not create accounts or accept DPAs. Agents do not copy themselves or create self-perpetuating processes.
- **PROPOSED — agent onboarding request:** The proposed human accountable owner opens a Linear issue describing role, purpose, scope, repos/systems, tools, model/provider, budget, autonomy class (see [ai-usage.md](ai-usage.md)), reporting line and success/verification test. Owner approval is recorded before creating the agent or granting access.
- **PROPOSED — agent provisioning checklist:**
  1. Create/update employee record (`status: hired` → `active`) with name, `@madebyepsilon.com` email, bot, role, model, reporting line/human owner, start date; apply `bot-defaults.md`.
  2. Create bot identity/signature (`**<Role>:**`/session name) for Orca, GitHub, Linear and board messages; agent comments are signed.
  3. Provision least-privilege credentials only for required repos/systems: scoped GitHub tokens/apps, Orca workspace/session, Linear/GitHub board access, read/write product access as required. Store secrets in approved secret manager, never in prompts, chat, code, logs or manifests; inject via runtime environment.
  4. Configure model/provider budget and autonomy class; set stop/kill switch (pause session, disable routine, revoke token) and audit logging (Orca session retention per [ai-usage.md](ai-usage.md)).
  5. Write/refresh `AGENTS.md`/prompt/playbook with boundaries, protocol, repos, checks, escalation path and no-merge/deploy rules where applicable.
  6. If scheduled, create/configure the scheduled routine in Europe/Amsterdam time; update the routine register if a standing routine; never bind to a personal device.
  7. Run a supervised test task with evidence; verify observed behaviour, cost, permissions and audit trail before marking `active`.
  8. Record access list, owner, review date and prompt/playbook version in employee record/Linear.

### 3.3 Credentials and access

- **Accepted — no secrets in chat/logs/repo:** Never commit secrets; never put secrets in issues, prompts, logs, messages or manifests; name variables, not values. Committed secret is exposed from commit time: rotate at provider first. No agent handles database credentials.
- **Accepted — agents don't create accounts:** Accounts and DPAs are the owner's responsibility. Account and emergency-access details are kept in the private knowledge repository.
- **PROPOSED — secret managers:** Use owner-approved secret managers for human/owner credentials and break-glass items, and for application/CI/service secrets injected at runtime. One source of truth per secret, named owner, rotation schedule, last-verified date; no password reuse; no plaintext `.env` committed or sent in chat.
- **PROPOSED — least privilege and review:** Grant minimum scope/time; production write credentials separate from read; MFA/SSO required; shared credentials avoided except documented break-glass; quarterly access review; revoke within 24 hours (immediately for cause) on role change/offboarding.

### 3.4 Human offboarding

- **PROPOSED — human offboarding checklist:**
  1. Owner/manager confirms departure date, notice/contract handling and final pay with accountant/legal; notify team appropriately.
  2. Revoke all access immediately on last working day (or immediately for cause): Slack, email, GitHub org, Linear, Orca, cloud/hosting, secret managers, bank/payroll; rotate shared secrets the person had access to.
  3. Recover company devices and physical assets; remote wipe where appropriate and permitted; verify encryption/backup handling.
  4. Collect handover: open work in Linear, decision/runbook updates, relationships/commitments, credentials owned/transferred to owner (never sent in chat), files returned/deleted per retention.
  5. Conduct exit interview (voluntary feedback, conflicts/legal issues), confirm IP/confidentiality obligations and return of property; record completion.
  6. Update employee records/access lists; remove from notification/on-call lists; update manual/owner metadata if they were an owner.
  7. Retain records per legal/retention policy; restrict access to confidential records.

### 3.5 Agent/bot offboarding and decommissioning

- **PROPOSED — agent decommission checklist:**
  1. Decide reason/date and owner approval; set employee record status `paused` or `departed` as appropriate; note decommission reason.
  2. Disable/remove schedules and routines (cloud routines, GitHub Actions, cron/webhooks) and revoke Orca sessions. Verify no remaining triggers/self-scheduling.
  3. Revoke tokens, API keys, bot accounts, webhooks and repo/system access; rotate any shared secret the agent could read; remove from allowlists.
  4. Archive audit/execution traces per [ai-usage.md](ai-usage.md) retention and legal hold; do not delete incident evidence.
  5. Knowledge transfer: move outstanding work/issues to a human/agent owner in Linear/board; capture playbooks, prompts, runbooks, decisions and lessons in version control; update documentation/manifest/employee registry.
  6. Remove/decommission ephemeral branches, worktrees, test data and cloud resources per [security.md](security.md) and data retention; do not delete customer data without owner approval.
  7. Verify revocation and no orphan jobs; record completion; if decommission follows failure/incident, link postmortem and preventative action.
- **PROPOSED — paused agents:** Pause is reversible and temporary; still restrict credentials to read-only/minimal if not active; record pause reason/date and review before resuming. A paused agent must not remain scheduled.
- **PROPOSED — no self-continuation:** Agents cannot create successors, copy prompts/credentials or keep themselves running. Human owner explicitly starts any successor under this policy.

### 3.6 Knowledge transfer

- **PROPOSED:** Every departure/decommission has a transfer note in Linear/decision/runbook: what was owned, open tasks/owners, systems/access map, upcoming deadlines, key contacts, risks/unknowns, and links to evidence. Transfer uses approved shared secret manager for credentials (owner-only transfer), never chat. For long-lived agents, periodically review/refresh prompts and handoff docs so no knowledge exists only in a session transcript.

## 4. Roles and responsibilities

| Role                                | Responsibilities                                                                                                                                                  |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Owner                               | Approves hiring/contracts/accounts/vendors; creates accounts/DPAs; accountable owner for all agents until delegated; approves emergency access                    |
| Hiring manager / future People lead | Runs human onboarding/offboarding, role charters, leave/payroll coordination, 30/60/90 reviews                                                                    |
| Security/IT owner (PROPOSED role)   | Provisions/revokes accounts, MFA/SSO, secret manager, devices, access reviews, verifies decommission                                                              |
| Agent accountable owner             | Requests agent, defines role/autonomy/budget, supervises test task, approves pause/decommission, ensures handoff                                                  |
| Oracle / orchestrators              | Ensure new agents follow worker rules and protocol; update status/issues; escalate provisioning needs; questions for the owner follow [Who decides](decisions.md) |
| Secret manager administrator        | Maintains vaults, rotation metadata, emergency access (owner)                                                                                                     |
| Departing human/agent owner         | Completes handoff, returns assets, confirms no retained credentials/data; supports knowledge transfer                                                             |

## 5. Procedures

### 5.1 Start a human worker

1. Owner approves hire/contract; confirm legal/right-to-work/payroll with accountant; create Linear onboarding issue.
2. Provision minimal accounts/device per checklist; record access; enforce MFA and security acknowledgements.
3. Run orientation and assign first outcomes; review at 30 days and 90 days; add to access review calendar.

### 5.2 Start an agent/bot

1. Submit agent onboarding request with role/scope/owner/autonomy/model/budget/test plan.
2. Owner approves (vendor/model/provider/spend if new); create employee record + defaults.
3. Provision scoped credentials via secret manager, Orca session, prompt/AGENTS.md, audit and kill switch.
4. Supervised test task; verify evidence/cost/audit; set active; schedule if needed and update routine docs.

### 5.3 Change role/access

1. Owner/manager approves change in Linear; update charter/employee record.
2. Add needed access minimally; remove stale access; re-run security acknowledgement if scope changes.
3. Review agent autonomy/budget if role expands; review human comp/promotion under [performance.md](performance.md).

### 5.4 Offboard human or decommission agent

1. Open offboarding Linear issue with date, reason, assets/access list and handoff owner.
2. Execute revocation first (or immediately for cause), then handover and asset return/cleanup.
3. Verify no remaining access/schedules/data copies; record evidence; update employee registry/manifest/manual.
4. Complete exit/learning follow-up; review access list and lessons at next review.

### 5.5 Emergency access / owner unavailability

1. **OPEN:** Some open items are not published here.
2. **PROPOSED:** Keep break-glass credentials in an approved emergency vault with named custodians; test access recovery at least annually; owner decides who has access. Never store break-glass secrets in chat/email/code.

## 6. Enforcement

- **PROPOSED:** Access granted before agreement/approval, failure to revoke on offboarding, sharing credentials, bypassing secret manager or leaving a departed agent active are security violations under [security.md](security.md) and [conduct.md](conduct.md); access is removed immediately and incident reviewed.
- **PROPOSED:** Creating an unapproved agent/account/vendor or self-replicating violates owner authority; agent is paused/revoked and owner notified.
- **PROPOSED:** Offboarding checklist must be evidenced (access list checked, manager/security sign-off); payroll/final payment may be withheld only as allowed by law/contract.
- **Accepted:** Any committed/exposed secret is treated as exposed and rotated at the provider first.

## 7. Review cadence

**PROPOSED:** Review this policy annually and after any security incident. Run access reviews quarterly; review agent employee records and routine list quarterly; audit offboarding evidence after each departure/decommission. **Accepted:** documentation/stewardship ownership updated when roles change.

## 8. Related pages and decisions

- [company-manual.md](company-manual.md), [org-and-roles.md](org-and-roles.md), [security.md](security.md), [ai-usage.md](ai-usage.md), [data-privacy.md](data-privacy.md), [performance.md](performance.md), [legal.md](legal.md), [spend-and-vendors.md](spend-and-vendors.md)
- `epsilon-records/epsilonkit` PR #8: [hr.md](hr.md), [hiring.md](hiring.md), [bot-defaults.md](bot-defaults.md), [finance.md](finance.md), `organizations/employees/employees.schema.json`
- Supporting decisions and runbooks: the private knowledge repository

## 9. Open decisions for the owner

- **PROPOSED:** Approve human onboarding/offboarding checklists, pre-start legal documents, device issuance, background/right-to-work approach and HRIS/leave/expense tooling.
- **PROPOSED:** Approve secret-manager standard and named vault administrators; approve break-glass access.
- **PROPOSED:** Approve agent onboarding/decommission checklist including who may request/approve agents, required fields beyond PR #8 schema, audit-retention rules and periodic agent registry review.
- **OPEN:** Some open items are not published here.
