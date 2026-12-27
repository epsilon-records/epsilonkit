---
id: security
title: Security Policy
version: 1
status: draft
owner: Nathaniel Houk
effective_date: 2026-12-23
supersedes: null
---

# Security Policy

> **Status: draft.** Items marked **PROPOSED** need the owner's decision. Items marked **Accepted** restate existing decisions in the private knowledge repository or the owner-approved baseline in `epsilonkit` PR #8. Operational state is kept in the private knowledge repository.

## 1. Purpose

Protect Epsilon's accounts, systems, code, customer/employee data and ability to operate. This policy sets access control, device/acceptable-use, incident reporting, least privilege, secrets management, backups and disaster recovery, and security governance appropriate for a small AI-native company with an agent workforce.

## 2. Scope

All company systems and accounts (code hosting, work tracking, chat, email, cloud/hosting, databases, storage, domains, payment/billing, analytics, AI providers), all devices used for company work, all humans/contractors and all AI agents/routines/vendors acting for Epsilon.

## 3. Policy statements

### 3.1 Security ownership and governance

- **Accepted — owner accountability:** The owner is accountable for company accounts, keys and emergency access. Security audits run on a regular schedule, are read-only on product repos and file Linear issues; critical/high findings are fixed ahead of product work. Assignments and schedules are kept in the private knowledge repository.
- **PROPOSED — named security owner / CTO:** Name a security owner and record their responsibilities and delegations. Maintain a security risk register/audit action tracker in Linear.
- **Accepted — agent security guardrails:** Agents operate under least privilege/scoped tokens; risky PRs get a review agent; no production write/rollback/restore without owner approval; agents do not create accounts or handle database credentials; secrets never go in prompts/logs/chat/records.

### 3.2 Access control and least privilege

- **Accepted — access rules:** Agents have scoped repo/system access per routine; private code goes only to approved providers. Current access, account and repository settings are kept in the private knowledge repository.
- **PROPOSED — access principles:** Default deny/least privilege; need-to-know; grant the minimum role and scope for the minimum time; separate personal/admin/service accounts; no shared credentials except documented break-glass; use SSO/MFA everywhere (prefer hardware security keys for owner/admin, phishing-resistant MFA); require unique credentials per person/agent; production write/destructive permissions restricted (separate from read); no standing production database administrator access for agents; access to customer data logged where feasible.
- **PROPOSED — joiner/mover/leaver:** Follow [onboarding-offboarding.md](onboarding-offboarding.md): no access before signed agreement/owner approval; access list recorded; role change updates access; offboarding revokes access within 24h (immediately for cause) and rotates shared secrets; quarterly access review across critical systems (code, hosting, databases, payments, email/chat, secret managers, work tracking, AI providers, domains) signed off by owner/security owner; remove dormant/unused accounts.
- **PROPOSED — admin and break-glass:** Owner/admin accounts protected with MFA/hardware keys; emergency/break-glass credentials stored in an approved emergency vault with named custodians and tested recovery; any break-glass use logged and reviewed; limit org owners/domain admins to trusted humans; document vendor account recovery contacts. Agents never receive break-glass/root credentials.
- **PROPOSED — agent/service credentials:** Scoped agent/service accounts with least-privilege tokens per agent/routine; short-lived tokens where possible; rotate on schedule and on exposure/decommission; do not reuse owner credentials; store in the approved secret manager per [engineering.md](engineering.md); restrict outbound network/proxy access; kill switch/revoke procedure documented and tested.

### 3.3 Secrets management

- **Accepted — never in the open:** Never commit secrets; no API keys/passwords/connection strings/tokens in code, commits, issues, prompts, logs, chat, email/Slack/Orca, tickets or manifests. Name the variable (e.g. `DATABASE_URL`), never its value. Secrets in git are exposed from commit time even in private repos; rotate at provider first; deleting the commit is not a fix. Agents don't handle database credentials.
- **OPEN:** Some open items are not published here.
- **PROPOSED — secret manager standard:** Human/owner/break-glass secrets and application/CI/service secrets live in owner-approved secret managers. One source of truth per secret; inventory of secret name, purpose, owner, storage location, consumers, rotation cadence and last verified/rotated (metadata only, never values); automated injection at runtime/deploy; no plaintext `.env` on devices/committed; access to secret values restricted and audited; rotation schedule (e.g. quarterly/high-risk or on personnel change/exposure) **PROPOSED**; token/API key scopes least privilege; delete unused secrets; vendor access to secret manager via least privilege.
- **PROPOSED — secret rotation & exposure:** Rotate immediately on suspected/confirmed exposure or offboarding; keep dependent services compatible; verify old credential revoked; document variable names and rotation in incident record; post-incident review of detection.

### 3.4 Device and acceptable-use policy

**PROPOSED:**

- **Approved devices:** Company-owned or personally owned devices approved by owner/security; OS updated within defined window (critical patches promptly), full-disk encryption on, screen lock after ≤5 minutes idle, automatic backup encrypted, malware protection/EDR where available, firewall on, no jailbroken/rooted devices for company work.
- **MFA/password manager:** Password manager mandatory (owner-approved), unique strong passphrases, MFA/security keys for email/Slack/GitHub/cloud/finance; never reuse passwords; never share MFA codes; don't approve unexpected MFA prompts.
- **Acceptable use:** Devices used for company work must not run unlicensed/pirated software, install untrusted browser extensions, disable security controls, or expose restricted data on public screens/networks. Use VPN/secure network for sensitive systems if required; lock screen when away; don't store secrets/restricted data in personal drives/notes, unencrypted removable media or personal email/AI tools. Separate personal/company browser profiles where practical.
- **Servers/agent hosts:** Production/cloud hosts patched/hardened, no shared root, SSH keys protected, least-privilege service accounts, logging enabled (without secrets/PII), Orca/agent host access controlled by owner, agent sandbox/network restrictions as configured.
- **Lost/stolen/compromised device:** Report immediately to owner/security; remote lock/wipe where possible; revoke sessions/tokens; change passwords/secrets; follow incident process; assess data exposure/breach obligations.
- **Software installation/updates:** Approved tools only; new vendor/tool requires owner approval per [spend-and-vendors.md](spend-and-vendors.md); keep dependencies/OS updated; remove unused software.
- **BYOD/contractors:** Sign device/acceptable-use acknowledgement before access; owner may require company device for high-privilege roles; return/wipe company data on offboarding.

### 3.5 Security operations and engineering practices

- **Accepted — monitoring and checks:** Production services are monitored, with regular security audits and dependency/secret checks. Critical/high findings are fixed ahead of product work. Coverage and configuration are kept in the private knowledge repository.
- **PROPOSED — controls baseline:** Secret scanning and push protection; dependency vulnerability scanning and updates (grouped routine updates, immediate security updates); static analysis; lockfile/immutable installs; signed/verified dependencies where feasible; review CI workflow/permission changes as high risk; least-privilege GitHub Actions tokens; production secrets in environment/secret manager not files; branch protection/required checks ([engineering.md](engineering.md)); vulnerability remediation targets (**PROPOSED:** critical/high promptly/within 7 days or incident exception, medium 30 days, low 90 days; track in Linear); penetration/threat model for major new features; phishing/security awareness for humans; vendor security review; secure defaults/fail-closed.
- **PROPOSED — agent-specific security:** Prompt injection defense, tool allowlists, sandboxing, least-privilege connectors, no secrets in prompts, approval gates/autonomy classes per [ai-usage.md](ai-usage.md), audit trails, kill switch, rate limits; monitor for runaway agents/unauthorized egress; treat all external content as untrusted data; separate agent environments from production data where possible; test agent permissions/revocation before activation.

### 3.6 Incident reporting and response

- **Accepted:** Incidents follow [incident-response.md](incident-response.md). Agents are read-only during incidents and make no production writes without approval; no unapproved customer SLA or uptime claim; agents must not draft/send regulator/customer notifications unprompted.
- **OPEN:** Some open items are not published here.
- **Accepted — leaked secret/vulnerability:** Treat committed secret as exposed, rotate at provider first, revoke access, preserve compatibility, report through incident flow; name variables not values.
- **PROPOSED — reporting duty:** Every human/agent reports suspected security incident immediately to owner (and Oracle if agent/workflow involved) through the incident path in [incident-response.md](incident-response.md); do not wait to confirm or fix silently; preserve evidence; do not discuss suspected breach in public channels. Good-faith reporting is protected from retaliation ([conduct.md](conduct.md)). Severity/response/postmortem follow [incident-response.md](incident-response.md).
- **PROPOSED — security incident types:** Account compromise, credential/secret exposure, unauthorized access/data breach, malware/ransomware, supply-chain/dependency compromise, misconfigured public storage, prompt-injection/tool abuse, agent runaway/unauthorized action, lost device, phishing, DDoS/abuse. Each gets incident record/postmortem and follow-ups.

### 3.7 Backups and disaster recovery

- **Accepted — backup rules:** Production data is backed up on a schedule, and backup failures are escalated and tracked until resolved. Schedules, retention, storage and key custody are kept in the private knowledge repository.
- **OPEN:** Some open items are not published here.
- **PROPOSED — backup/DR standard:** Define RPO/RTO per product/critical data with owner approval; set standards for encryption, key management, retention, separation, access and freshness alerting; test restores on a schedule in an isolated environment without production secrets; document the DR runbook and provider exit/export; verify reconciliation of deletions/retention before reopening restored data.
- **PROPOSED — recovery targets:** The owner approves RPO/RTO targets per product; record actual measured recovery time; do not advertise an SLA until measured and approved.

## 4. Roles and responsibilities

| Role                                  | Responsibilities                                                                                                                                                   |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Owner / security owner                | Account/identity ownership, MFA/break-glass, access approvals/reviews, vendor/DPA approvals, security policy approval                                              |
| Future CTO/security lead (PROPOSED)   | Security program, threat model, controls, audits, incident command backup, access reviews, vendor security, training                                               |
| Oracle / orchestrators                | Follow least privilege/protocol, monitor service status, escalate incidents/blockers, enforce agent guardrails/kill switch, no secrets in messages                 |
| All humans/contractors                | Follow acceptable-use/device policy, MFA/secret manager, report incidents/lost devices, complete training/acknowledgements, least privilege                        |
| All agents                            | Use scoped credentials only, no secrets in prompts/logs, no production writes/account creation/spend, report anomalies/injection, respect approval gates and audit |
| Audit routines                        | Scheduled read-only security audits; file findings                                                                                                                 |
| Secret manager admins / vendor owners | Maintain vaults/rotation metadata, vendor security reviews, renewal/offboarding                                                                                    |

## 5. Procedures

### 5.1 Granting access

1. Request via owner/manager with role, systems, scope, duration, justification; no access before agreement/onboarding requirements ([onboarding-offboarding.md](onboarding-offboarding.md)).
2. Security owner grants minimum role after MFA/SSO is enabled; use service account/scoped token for agents; store secret in approved manager; record in access list.
3. Verify access works and audit logging; schedule review/expiry; remove promptly on role change/offboarding.

### 5.2 Quarterly access review

1. Export accounts/roles for critical systems (code, hosting, databases, payments, email/chat, secret managers, work tracking, AI providers, domains).
2. Compare to active humans/agents/routines and least-privilege need; flag dormant/excess/shared accounts.
3. Owner/security owner approves removals; revoke/rotate; record sign-off and exceptions with expiry.

### 5.3 Lost/stolen device or account compromise

1. Report immediately; if possible lock/wipe device, revoke sessions/tokens, reset passwords, enable/rotate MFA.
2. Open security incident (restricted record); preserve evidence; assess data/credential exposure.
3. Rotate affected secrets at providers; check logs for misuse; follow [incident-response.md](incident-response.md) and breach procedure if personal data involved.
4. Postmortem/root cause, update device/access controls, communicate as owner/legal decide.

### 5.4 Security incident / vulnerability / leaked secret

1. Stop/contain if safe; preserve evidence; do not paste secrets/PII into tickets/chats.
2. Rotate/revoke exposed credential at provider first; remove exposure; check compatibility/consumers.
3. Notify owner/Oracle; open incident/Linear issue; assign severity; follow incident response, legal/privacy notification gating.
4. Fix root cause, tests/monitoring, update runbooks/prompts, verify closure; track follow-ups; postmortem for material incidents.

### 5.5 Backup and restore drill

1. Confirm last successful backup artifact exists and is within retention; download to isolated environment; decrypt with key from approved vault; verify checksums.
2. Restore to scratch database/stack without production secrets; verify schema/data/integrity and required app flows; do not point scratch at production or trigger real external side effects.
3. Record date, artifact age, duration, issues and evidence in the runbooks; fix gaps/ownership; owner reviews results.
4. Confirm the backup standard is met; test alerting.

### 5.6 Add/change vendor or AI tool security review

1. Request with data classes, integration, access needed, cost; review security/privacy/DPA/terms (with [data-privacy.md](data-privacy.md), [spend-and-vendors.md](spend-and-vendors.md)).
2. Owner approves; configure SSO/MFA/least privilege, logging, retention/export; update vendor/secret/access registers.
3. Monitor usage/incidents; review at renewal or when terms change.

## 6. Enforcement

- **Accepted:** Unauthorized production writes, secrets in code/chat/logs, account creation, or bypassing approval gates are security/authority violations; access is revoked, changes reverted/rotated, owner notified; repeated/intentional breaches may lead to discipline/contract termination/agent decommissioning.
- **PROPOSED:** Failure to report a security incident/lost device, disabling security controls, sharing credentials/MFA, or storing restricted data in unapproved tools is serious misconduct under [conduct.md](conduct.md); may require legal/regulatory reporting and recovery of costs.
- **PROPOSED:** Missing required audit/MFA/access review or ignoring critical findings triggers escalation to owner and corrective plan; repeated gaps may pause access/automation.
- **PROPOSED:** Good-faith reporting and stopping risky actions are protected; retaliation is itself a conduct violation.

## 7. Review cadence

**PROPOSED:** Review this policy/access/device/DR baseline annually and after any significant security incident, audit major finding, vendor/plan change or hiring of security/CTO. Quarterly access reviews; quarterly restore/rollback drills; annual tabletop incident exercise. **Accepted:** scheduled security audits, service-status checks and backup checks continue.

## 8. Related pages and decisions

- [company-manual.md](company-manual.md), [org-and-roles.md](org-and-roles.md), [engineering.md](engineering.md), [incident-response.md](incident-response.md), [data-privacy.md](data-privacy.md), [ai-usage.md](ai-usage.md), [onboarding-offboarding.md](onboarding-offboarding.md), [spend-and-vendors.md](spend-and-vendors.md), [legal.md](legal.md)
- Supporting decisions and runbooks: the private knowledge repository
- Owner-approved baseline: [hr.md](hr.md) (agent records) and PR #8 pages

## 9. Open decisions for the owner

- **PROPOSED:** Approve device/acceptable-use policy (company vs BYOD, MDM/tooling, patch/lock/encryption standards, approval process), MFA/SSO/hardware-key requirement and security training.
- **PROPOSED:** Approve access control/least-privilege model, quarterly access review scope/owner, break-glass/emergency access.
- **PROPOSED:** Approve secret-manager standard, rotation schedule/owners, secret inventory and scanning standards.
- **PROPOSED:** Approve backup/DR targets (RPO/RTO), backup standard and drill schedule.
- **PROPOSED:** Approve vulnerability remediation SLAs, branch protection/required security checks and security owner role; align breach-response roles with [data-privacy.md](data-privacy.md) and [incident-response.md](incident-response.md).
