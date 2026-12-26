---
id: legal
title: Legal, Intellectual Property and Compliance Policy
version: 2
status: draft
owner: Nathaniel Houk
effective_date: 2026-12-26
supersedes: null
---

# Legal, Intellectual Property and Compliance Policy

> **Status: draft.** Items marked **PROPOSED** need the owner's decision. Items marked **Accepted** restate existing decisions in the private knowledge repository or the owner-approved baseline in `epsilonkit` PR #8. This is not legal advice. Owner approval is required before engaging counsel or making commitments.

## 1. Purpose

Clarify who owns what Epsilon creates, how we license and contribute to software, how contracts are made, and how the Epsilon/AudioKit/LabelKit/Epsilon Audio brands may be used. It gives humans and agents simple rules so they don't accidentally give away IP, violate a licence, sign a contract or misuse a trademark.

## 2. Scope

All intellectual property created or used by Epsilon Records (code, audio, music/recordings, plugins, models, datasets, designs, copy, brand assets, documentation, prompts/playbooks, inventions, know-how); all software dependencies and third-party assets; all contracts/agreements/terms/DPAs; all company names, marks, domains and social handles; all humans, contractors, agents, vendors and partners.

## 3. Policy statements

### 3.1 Corporate and contracting authority

- **Accepted — contracts and external commitments are owner-only:** Contracts and anything sent outside the company are reserved to the owner; the Oracle relays approvals. Agents may draft contract summaries/terms/privacy text but may not accept terms, bind the company, send notices or create accounts.
- **Accepted — entity and tax:** Company, controller and tax details are kept in the private knowledge repository and are not restated here. **OPEN/PROPOSED:** Some open items are not published here.
- **PROPOSED — contract protocol:** Only the owner (or a recorded delegate with authority limit) signs/accepts contracts, DPAs, NDAs, terms of service, leases, loans or partnership agreements. Material contracts get review by counsel/CFO/accountant before signature: scope, deliverables, payment, IP/licence, data/privacy/DPA, confidentiality, liability/indemnity, security, term/renewal/termination, governing law/venue, insurance, export/sanctions. Keep executed contracts in a restricted company repository (not in chat/email only), maintain a contract register with renewal dates/owner, and follow [spend-and-vendors.md](spend-and-vendors.md) for vendor renewals.
- **PROPOSED — standard terms:** Customer-facing terms of service, privacy notices, acceptable-use and refund policies are owner-approved, versioned and dated; product orders/click-wrap must incorporate them; changes communicated as required. Current product terms/privacy decisions remain binding.

### 3.2 Intellectual property ownership

- **PROPOSED — company ownership:** All work product created by Epsilon's employees, contractors, founders or agents in the course of company work belongs to Epsilon Records, including code, designs, documentation, prompts, content, audio/recordings, datasets, inventions and know-how, to the extent permitted by law. Employment/contractor agreements must include written IP assignment, confidentiality and moral-rights waiver/consent where permitted. No work starts before the agreement is signed.
- **PROPOSED — third-party and open-source inputs:** Epsilon claims ownership only of what it creates or lawfully acquires. Third-party code, libraries, models, weights, datasets, fonts, images, music, sounds and other assets remain under their own licences; respect attribution, copyleft, non-commercial/no-AI-training and other restrictions. Maintain a third-party inventory/licence record per product where practical. Do not copy code/audio/content from another source without checking licence and permission. AI-generated output ownership is legally uncertain in some jurisdictions; **PROPOSED:** treat AI-assisted outputs as company work product only after checking provider terms, third-party similarity/licence risk and required disclosures; keep records of tool/provider used for material assets.
- **Accepted — provenance/AI content:** Provenance and AI-use features rely on declared or embedded evidence, and detectors are measured before any score is built on them. Check detector, model and dataset licences before commercial use.
- **PROPOSED — music/audio rights:** Epsilon only uses or distributes recordings/masters with documented rights and permissions; artist pay and contract terms are owner decisions; label/customer data and masters remain customer property/licensed per contract; no use of customer masters to train models or for promotion without written permission; respect artists' moral rights/credits and sample clearances. Product licensing follows each project's recorded decisions.

### 3.3 Software licensing and open-source

- **Accepted — repository visibility:** Treat everything written in a public repository as public. Private repositories are confidential, and private code must not leave Epsilon's control without the owner's approval.
- **Accepted — free software licences for public code (owner decision of 26 December 2026):** Asked "Should GPLv3 and AGPLv3 replace MITNC across your public code?", the owner chose "Replace MITNC with GPL/AGPL". His stated aim: "per the philsophy and strongly held beliefs of FSF and RSM". The policy below is the wording put to him with that choice:
  - `AGPL-3.0-or-later` for anything people use over a network.
  - `GPL-3.0-or-later` for other public first-party code: plugins, apps, libraries and firmware.
  - Private repositories keep their current terms until they are released. The licence is chosen at release, under this policy.
  - Third-party code keeps its own licence and notices. This includes the Orca code in EpsilonKit, DPF and NanoVG.
  - Copies already released keep the terms they were released under. Do not rewrite Git history or old releases.
  - Repositories already on MIT, and MIT-licensed examples inside other repositories, are not changed by this decision. A change there is proposed to the owner case by case.
  - Each public repository changes in one pull request that updates `LICENSE`, the README, package metadata, SPDX headers and the dependency licence checks together. The owner reviews every one before it merges.
  - Before each change, check who holds the copyright, including outside contributors whose agreement may be needed, and check that every dependency and SDK is GPL-compatible. Record a blocker instead of working around it.
- **PROPOSED — licence policy:** Default proprietary/all-rights-reserved for internal/product code unless a decision states otherwise. For open-source releases, use a recorded standard licence with SPDX identifier, NOTICE/Copyright, contributor terms and security/export review. Dependency licence allowlist **PROPOSED**: MIT, Apache-2.0, BSD-2/3-Clause, ISC, 0BSD, CC0/public domain allowed with notices; LGPL/MPL/EPL require legal/architecture review; GPL/AGPL/SSPL/Commons Clause or non-commercial/field-of-use/model licences require owner/legal approval before use in products or distribution. For public code released under the GPL or AGPL decision above, this allowlist needs revising, since GPL-compatible dependencies are then acceptable and GPL-incompatible ones are not (**PROPOSED**, not yet decided). No licence text changes, removal of notices or relicensing without owner approval. Generate/check third-party notices for distributed binaries/apps/SDKs. Any licence ambiguity or audit finding is recorded and resolved before release.
- **PROPOSED — open-source contribution policy:** Employees/contractors/agents may contribute to third-party OSS only with owner approval, under the project's contribution terms (CLA/DCO) after checking license compatibility and no company confidential code/secrets/customer data. Do not contribute code that Epsilon cannot license, or disclose patent/confidential material. Contributions to Epsilon repos follow repo `AGENTS.md`/CONTRIBUTING terms and review; no external contributor gets write access without owner approval and IP/licence terms. Security vulnerabilities in Epsilon repos follow coordinated disclosure (owner-approved contact/process; no public disclosure without fix/plan).
- **PROPOSED — licence/trademark auditing:** Run periodic dependency/license checks in CI (e.g. cargo deny, license checker, SBOM where practical); review licence changes in dependency updates; keep notice files for public distributions; handle DMCA/takedown complaints promptly via owner/legal; record licence exceptions with expiry.

### 3.4 Trademarks and brand usage

- **Accepted — brand names and look:** Use approved product and brand names and the current recorded look. Naming and renaming decisions are recorded as decisions.
- **PROPOSED — trademark ownership/use:** Epsilon Records owns/controls its names, logos, wordmarks, domain names, social handles and brand assets; register trademarks where commercially sensible (owner/legal decision/budget). Keep domains/social handles in company-owned accounts with owner control. Third parties may use Epsilon names only for truthful, nominative references (e.g. "works with AudioKit") without implying endorsement/partnership; no use in company/product names, logos, domains, paid ads or confusingly similar marks without written owner permission. Epsilon must similarly respect others' trademarks (no fake affiliation).
- **PROPOSED — brand asset rules:** Do not alter logos, colors, typography or product names; use approved assets and current design tokens; don't create unofficial accounts/pages/merch; don't use Epsilon brand for personal projects, political endorsements or misleading claims. Brand usage requests/permissions go to owner; monitor impersonation/domain squatting and report to owner. Marketing voice/approval follows [marketing.md](marketing.md).

### 3.5 Compliance and records

- **PROPOSED — compliance register:** Owner/CFO/legal maintain a compliance calendar/register covering corporate filings, tax/VAT, payroll/employment, privacy/GDPR ([data-privacy.md](data-privacy.md)), consumer/e-commerce terms, accessibility (aim WCAG 2.2 AA for public sites/apps where practical), export/sanctions, AI transparency/provenance, intellectual property renewals, insurance and contracts. Confirm which obligations apply; seek professional advice when required (owner approval for spend).
- **PROPOSED — records retention/legal hold:** Keep corporate, tax/accounting, contract, IP and employment records for statutory periods (e.g. Dutch tax/bookkeeping generally 7 years — confirm with accountant); keep data-processing records per privacy policy; preserve evidence under legal hold/incident without deletion; restrict access to confidential/legal records. Never commit contracts/secrets to public repos.
- **Accepted — privacy/AI compliance interfaces:** Privacy controller/contact, notices, analytics, AI-use declarations and data boundaries are governed by [data-privacy.md](data-privacy.md) and [ai-usage.md](ai-usage.md); this legal page does not override them.

## 4. Roles and responsibilities

| Role                                        | Responsibilities                                                                                                                                                                   |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Owner / CEO                                 | Company signatory; approves contracts, licences, OSS contributions, brand usage, counsel spend; owns IP/brand/domains; accountable for compliance                                  |
| Future CFO/legal counsel (external or hire) | Contract review, corporate/tax compliance, IP/trademark filings, DPA/terms, policy review, training; reports to owner                                                              |
| Product/engineering owners                  | Track dependencies/licences/assets; ensure notices/SBOM; check third-party rights before use; follow licence policy                                                                |
| All humans/agents                           | Only use licensed assets/code; no external commitments/terms/signatures; disclose inventions/AI tools; protect confidential info; route brand requests; report infringement/misuse |
| Oracle / orchestrators                      | Draft analyses/contract summaries for owner; ensure agents don't accept terms/create accounts/publish; record owner approvals and decision records                                 |
| Marketing/social hire                       | Uses approved brand assets/voice; requests permission/owner approval for new uses or external claims                                                                               |

## 5. Procedures

### 5.1 Accepting/negotiating a contract

1. Owner/sponsor defines need/budget; request via [spend-and-vendors.md](spend-and-vendors.md); route to owner (Oracle if agent).
2. Gather counterparty terms; check IP/licence, data/DPA, privacy/security, liability, term/auto-renewal, payment, governing law, exit.
3. Counsel/CFO/accountant review where material (owner approves spend for external counsel); owner signs/accepts; record in contract register (restricted) with renewal/owner.
4. Communicate obligations to affected team/agents; implement privacy/security/access requirements; set renewal reminder.

### 5.2 Using third-party code, assets or AI outputs

1. Identify source and licence/terms; check compatibility with licence policy and product distribution; record attribution/restrictions.
2. For datasets/models/audio/fonts/images verify commercial-use/AI-training restrictions; don't use non-commercial/unlicensed content in products or training.
3. For AI-generated material, record provider/tool, check terms/similarity/disclosure requirements, review quality/rights risk; get owner/legal review for material brand/public assets.
4. Add notices/SBOM/third-party inventory; include licence checks in CI where configured; if uncertain, ask owner before shipping.

### 5.3 Open-source contribution or release

1. For a release: confirm licence decision/record, copyright/NOTICE, security review, export/trademark check, owner approval; publish source/assets with licence and contribution process.
2. For contributing to an external project: owner approves external action/licence/CLA; check no confidential code/secrets/PII; follow project contribution rules; sign DCO/CLA only with owner/authorized signer; record contribution.
3. For accepting external contributions: confirm contribution licence/DCO/CLA and provenance; review code/security/licence; no secrets/customer data; merge under repo rules.

### 5.4 Trademark/brand use request

1. Requestor states intended use/context/assets; marketing/owner checks accuracy, affiliation/endorsement risk, visual guidelines.
2. Owner approves in writing (or denies); any permission is limited to stated use/term and does not transfer ownership; record approval.
3. For misuse/impersonation, owner/counsel sends takedown/cease request; preserve evidence; don't engage publicly without owner approval.

### 5.5 Infringement, licence or compliance issue

1. Report to owner immediately; preserve evidence; stop distribution/use of disputed asset if risk of harm.
2. Owner/counsel assesses; remove/replace/obtain licence; notify affected customers/partners only if owner/legal approves; record decision/contracts.
3. Update licence register/CI checks/training; follow incident/compliance process and budget for legal costs (owner approval).

## 6. Enforcement

- **Accepted:** Signing/accepting terms, creating external commitments, publishing external statements or creating accounts without owner authority is a policy violation and may be voided/removed; agents are restricted/decommissioned.
- **PROPOSED:** Using unlicensed/non-commercial code/assets, removing licence notices, misusing trademarks, copying confidential third-party content or failing to disclose conflicts/inventions is a policy violation under [conduct.md](conduct.md) and may carry legal liability; remediation/cost recovery applies.
- **PROPOSED:** Contracts/DPAs signed outside the contract protocol are not recognized; owner/legal takes corrective action and updates controls.
- **PROPOSED:** Failure to maintain required corporate/tax/privacy records may lead to compliance escalation and external advice at owner's direction.

## 7. Review cadence

**PROPOSED:** Review legal/licence/trademark/contract policies annually and when entity, counsel, products, major contracts, licences or regulations change. Review contract registry/renewals quarterly with CFO/finance; review third-party licence/SBOM checks at release and annually; update compliance calendar at least annually with accountant/counsel. **Accepted:** privacy notices/site terms change only with owner approval and versioning.

## 8. Related pages and decisions

- [company-manual.md](company-manual.md), [org-and-roles.md](org-and-roles.md), [spend-and-vendors.md](spend-and-vendors.md), [data-privacy.md](data-privacy.md), [marketing.md](marketing.md), [security.md](security.md), [engineering.md](engineering.md), [conduct.md](conduct.md)
- Supporting decisions and runbooks: the private knowledge repository
- Owner-approved baseline: [hiring.md](hiring.md), [hr.md](hr.md), [finance.md](finance.md) (PR #8)

## 9. Open decisions for the owner

- **PROPOSED:** Approve contract protocol and signature authority/delegations.
- **PROPOSED:** Approve IP assignment/confidentiality terms for employees/contractors and agent-output ownership position; approve music/audio rights/customer-master usage policy.
- **PROPOSED:** Approve licence policy/allowlist, open-source release/contribution policy, CLA/DCO approach, SBOM/licence tooling and security disclosure process.
- **PROPOSED:** Approve trademark registration/budget, brand usage guidelines/approval process, domain/social handle ownership and monitoring; confirm compliance calendar/insurance/retention with accountant/counsel.
