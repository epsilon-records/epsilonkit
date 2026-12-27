---
id: marketing
title: Marketing, Brand and External Communications Policy
version: 1
status: draft
owner: Nathaniel Houk
effective_date: 2026-12-23
supersedes: null
---

# Marketing, Brand and External Communications Policy

> **Status: draft.** Items marked **PROPOSED** need the owner's decision. Items marked **Accepted** restate existing decisions in the private knowledge repository or the owner-approved baseline in `epsilonkit` PR #8. This page defines brand voice and public-communication approval; trademark registration/usage rules are in [legal.md](legal.md).

## 1. Purpose

Keep Epsilon's public voice clear, honest and consistent, and ensure external statements are approved and evidence-backed. It covers brand voice, website/blog/newsletter content, social media, press and customer-facing announcements, with rules for AI-assisted content and social-media management.

## 2. Scope

All public-facing communication by or about Epsilon Records and its brands (public sites, social accounts, newsletters, press/media, community posts, public repo comments, conference talks, customer announcements and incident communications). Internal-only communication is in [communication.md](communication.md); incident communication procedures are in [incident-response.md](incident-response.md).

## 3. Policy statements

### 3.1 Brand voice and principles

- **PROPOSED — voice:** Clear, direct, warm, technically credible and modest. Explain the benefit in plain English, then the detail for experts. Use short sentences and active voice; no hype, jargon walls, vague superlatives ("revolutionary", "secret sauce") or unverifiable claims. Be helpful and generous with knowledge; admit limits and uncertainty honestly. Consistent with Epsilon's evidence-first working style.
- **PROPOSED — naming and consistency:** Use approved product/brand names consistently (Epsilon Records, Made by Epsilon, AudioKit, LabelKit, Epsilon Audio, Epsilon Neon and plugin/module names); don't rename products, misspell brands or reuse retired names. Respect the design/brand system and visual identity.
- **PROPOSED — inclusive, accessible communication:** Use inclusive language, avoid stereotypes/slurs, write descriptive link text and alt text for images, provide captions/transcripts for video/audio where practical, use accessible formats and plain language. Public sites/app pages follow design/accessibility standards; report accessibility issues via owner/engineering.
- **PROPOSED — privacy and data:** No personal data/customer content in public marketing without consent and privacy review; no tracking pixels/forms/lists without privacy-notice update in same change. Newsletter signups use approved lists with double opt-in/consent and unsubscribe. AI crawlers are allowed on public sites; keep robots, sitemap and analytics allowlist in sync.

### 3.2 External statements approval

- **Accepted — external communication is owner-only:** Anything sent outside the company is reserved to the owner; the Oracle relays approvals. Privacy notices and public wording/terms are approved by the owner before merge. Public repo content is public: never put internal secrets/vulnerability/security details there.
- **PROPOSED — approval workflow:** Drafts may be created by agents/marketing (subject to [ai-usage.md](ai-usage.md)); publication requires owner approval (or a recorded delegated approver). Approval applies to final text/graphic/video/link and channel; material changes require re-approval. Store the approved draft/link and approval in Linear/board/email/asset system (not just Slack DM). External statements include press releases, media interviews/quotes, blog/opinion pieces, partnership/customer announcements, pricing/terms/privacy/legal statements, public incident/crisis statements, public responses to regulatory/legal matters and paid promotions.
- **PROPOSED — delegated exceptions (when approved):** With a social media manager in place, routine social posts and community replies following an owner-approved content calendar/brand guide may be published without per-post owner approval within recorded limits; anything crisis/legal/security/pricing/new claim still requires owner approval. No agent gets standing external-publishing authority unless recorded in a decision record.
- **Accepted — social media ownership:** The owner assigns responsibility for social media. Agents do not publish posts. Current status is kept in the private knowledge repository.

### 3.3 Public claims and evidence

- **Accepted — no unverified SLA/claims:** Uptime or SLA claims are published only when measured and approved. Product claims follow verified capabilities; a feature/benchmark/performance claim needs evidence (test result, benchmark method, live check) and must state limits/assumptions honestly. Research, proposals and vision must not be presented as shipped.
- **PROPOSED — claim review:** Before publishing comparative/performance/security/privacy/AI claims, check source data/method, date and reproducibility; link to evidence or methodology; avoid misleading omissions; update/retract when inaccurate. Customer names/logos/testimonials require written permission (and comply with contracts); case studies approved by customer and owner. Third-party trademarks used only nominatively per [legal.md](legal.md).
- **Accepted — AI content provenance:** Provenance claims rest on declared or embedded evidence. For Epsilon's own marketing, **PROPOSED:** disclose material AI-generated imagery/audio/text where it could mislead or where platform/law requires; don't generate fake customer testimonials, fake reviews or impersonate real people; check licences/rights for AI-generated assets per [legal.md](legal.md).

### 3.4 Social media and community

- **PROPOSED — accounts and access:** Official company accounts owned and controlled by Epsilon (company email and approved secret manager); no personal accounts used to speak for company; credentials in the approved secret manager, MFA enabled, least privilege/2FA; social manager uses company account; access revoked on departure; no unofficial brand accounts unless owner approves. Domain/social handle ownership tracked in legal/brand register.
- **PROPOSED — content calendar and workflow:** Social manager owns calendar aligned with product/company priorities; drafts via content system; fact/product review by product owner; privacy/legal check for any claims/data; owner approves calendar/first posts or delegated limits; schedule via approved tool/budget.
- **PROPOSED — community moderation/response:** Reply helpfully and promptly within reasonable business-hours cadence (e.g. 1–2 business days); route support/bug reports to support inbox/Linear; never argue or engage in flame wars; escalate harassment/threats/legal/security to owner; do not delete criticism unless abusive/spam/illegal per platform rules; preserve evidence of threats/impersonation; use block/report with owner awareness.
- **PROPOSED — paid promotion/influencers:** Requires owner approval/budget under [spend-and-vendors.md](spend-and-vendors.md); contracts and disclosure rules (ad disclosure, platform policies) apply; verify audience/brand fit and no misleading claims; track results.
- **PROPOSED — press/media:** All media inquiries go to owner (or delegated spokesperson); never speculate on rumors/competitors/customers/legal; approved statement only; interviews prep with key messages and evidence; record coverage/corrections.

### 3.5 Channels and measurement

- **Accepted / decided channels:** Public sites, approved newsletters and official social accounts, with privacy-friendly analytics per [data-privacy.md](data-privacy.md).
- **PROPOSED — measurement:** Use privacy-friendly aggregate metrics (site traffic/analytics, email signups/open/click at aggregate level, organic search/AI visibility, conversion) without invasive tracking; define campaign goals and report periodically to owner; don't optimise vanity metrics at the cost of truth/trust; A/B tests must respect privacy/consent.
- **PROPOSED — customer/support communications:** Support inbox replies use approved brand voice, accurate info, no unapproved commitments/refund/pricing changes; escalation to owner for legal/security/privacy/pricing; templates reviewed; incident comms per [incident-response.md](incident-response.md) (owner approves).

## 4. Roles and responsibilities

| Role                                       | Responsibilities                                                                                                                                               |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Owner / CEO                                | Final approver of external statements/publication/brand voice/claims/spend; spokesperson for media/legal/crisis; approves delegated calendar                   |
| Social media manager                       | Owns social calendar/content/community under policy; routes approvals/escalations; reports metrics                                                             |
| Growth orchestrator / product owners       | Draft content/site copy within decisions; verify product claims; keep site/privacy/analytics in sync                                                           |
| Agents/Codex workers                       | May draft/research/create PRs for content per scope; never publish externally or make public commitments without owner approval; follow evidence/privacy rules |
| Marketing/design contributor (human/agent) | Produces on-brand assets, checks accessibility/rights, maintains design consistency and content quality                                                        |
| Oracle                                     | Relays approval requests to owner, records decisions, ensures agents don't publish externally, coordinates Growth/Codex PRs within authority                   |

## 5. Procedures

### 5.1 Draft → approve → publish

1. Define audience, objective, channel, key message and evidence; check it matches product reality/decisions and brand voice.
2. Draft in approved tool/repo; product owner verifies factual/product claims; privacy/legal check if personal data/claims/terms; accessibility check.
3. Submit final draft + link/channel + planned date to owner (via Oracle/board/email/LinkedIn etc.) for approval; record approval in Linear/board/content record. For delegated calendar posts, follow recorded exception.
4. Publish from official account/channel; verify live page/email/links render correctly and analytics/privacy allowlist okay.
5. Record results/feedback; correct errors promptly with owner awareness; archive final asset/version.

### 5.2 Social media

1. Owner + social manager agree brand voice guide, content pillars, calendar, approval limits and crisis escalation.
2. Social manager drafts/schedules; product/fact check; owner approves calendar/first batch within limits.
3. Monitor mentions/community; reply within brand/response norms; escalate threats/security/legal/PR issues to owner immediately.
4. Monthly report on engagement/feedback/learnings; adjust; review access/2FA and vendor costs.

### 5.3 Customer/newsletter communication

1. Identify audience/consent (list rules; no purchased lists; unsubscribe honored promptly).
2. Draft value-focused content, accurate claims, required legal/privacy footer, sender identity, unsubscribe link; check deliverability and segmentation.
3. Owner approval (or approved template/calendar); send test; verify rendering/links; monitor replies/unsubscribes; handle data requests per [data-privacy.md](data-privacy.md).

### 5.4 Incident/crisis communication

1. Follow [incident-response.md](incident-response.md): only owner approves external statements; prepare facts/what is affected/next update time; no speculation/secrets/PII.
2. Use official channels only; coordinate with legal/privacy if data breach or regulator involved; preserve evidence; update/correct as facts change.
3. After incident, review message effectiveness and update templates/status-page process if approved.

### 5.5 Corrections/retractions

1. If a published claim/statement is wrong, notify owner immediately; stop further distribution if harmful.
2. Publish a clear correction on the same channel(s), date/version it, update original asset/notice; log cause and approval.
3. For material misstatement/legal issue, involve counsel/owner; preserve records.

## 6. Enforcement

- **Accepted:** Unapproved external statement/commitment or publishing secrets/privacy/security details violates owner authority and is removed/corrected; agent access restricted/decommissioned.
- **PROPOSED:** Publishing unverified/false claims, fake reviews/testimonials, unlicensed assets, undisclosed paid promotion or privacy-invasive tracking is a policy breach under [conduct.md](conduct.md)/[legal.md](legal.md)/[data-privacy.md](data-privacy.md); corrective action including public correction and discipline/contract consequences.
- **PROPOSED:** Social account/credential sharing outside the approved secret manager/MFA or using personal accounts for company voice is a security violation ([security.md](security.md)).
- **PROPOSED:** Persistent brand/voice or approval-process violations lead to removal of publishing access and retraining/review.

## 7. Review cadence

**PROPOSED:** Review this policy annually, when marketing ownership changes, and after any external communication/privacy incident. Review brand voice/content calendar and claims quarterly with product/marketing.

## 8. Related pages and decisions

- [company-manual.md](company-manual.md), [communication.md](communication.md), [legal.md](legal.md), [data-privacy.md](data-privacy.md), [incident-response.md](incident-response.md), [ai-usage.md](ai-usage.md), [engineering.md](engineering.md)
- Supporting decisions and runbooks: the private knowledge repository
- Owner-approved baseline: [hr.md](hr.md) (communication channels), [agent-defaults.md](agent-defaults.md) (personas)

## 9. Open decisions for the owner

- **PROPOSED:** Approve brand voice guide, naming/visual guidelines, external-statement approval/delegation workflow and crisis/press protocol.
- **PROPOSED:** Confirm the social-media role and delegated publishing limits, and the scope of marketing work.
- **PROPOSED:** Approve public-claims evidence standard, AI-generated content disclosure rules, customer testimonial/case-study permission process and paid promotion rules.
- **PROPOSED:** Approve analytics/measurement approach (privacy-friendly tools/allowlist), newsletter cadence/list ownership and community response norms.
