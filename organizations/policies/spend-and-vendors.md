---
id: spend-and-vendors
title: Spend, Budgets, Procurement and Vendor Policy
version: 1
status: draft
owner: Nathaniel Houk
effective_date: 2026-12-23
supersedes: null
---

# Spend, Budgets, Procurement and Vendor Policy

> **Status: draft.** Items marked **PROPOSED** need the owner's decision. Items marked **Accepted** restate existing decisions in the private knowledge repository or the owner-approved baseline in `epsilonkit` PR #8. This page extends `finance.md` in epsilonkit PR #8 (CFO cost-cutting mandate, valuation/reporting) and does not repeat it.

## 1. Purpose

Set practical controls for spending company money, planning and monitoring budgets, procuring goods/services, reimbursing expenses and managing vendors — with clear owner authority appropriate for a small company and safe guardrails against unauthorized or wasteful spending by humans or agents.

## 2. Scope

All company spend and commitments: software/SaaS, cloud/hosting, model providers, domains, hardware/equipment, contractors, professional services (legal/accounting), marketing, travel/events, co-working, office supplies, taxes/fees, and any expense incurred on behalf of Epsilon Records. Applies to founder, future employees/contractors, agents and routines.

## 3. Policy statements

### 3.1 Authority and approval

- **Accepted — owner-only spending:** Spending money, adding a vendor, contracts and hiring commitments are reserved to the owner; the Oracle relays approvals. Agents may draft role briefs. Agents do not create accounts or accept DPAs.
- **Accepted — no unapproved plan upgrades/vendors from agents:** Agents may not buy plans, add services/vendors, or upgrade tiers; they escalate a need with options/costs/recommendation to the Oracle, who asks the owner. Plans, limits and caps are kept in the private knowledge repository; verify them before proposing a change.
- **PROPOSED — spend approval matrix (current and future):** Until delegated in a recorded decision, the owner approves all spend and new vendors. When a CFO/CEO/CTO or functional lead is hired, the owner records delegated limits (e.g. per-purchase/monthly caps, pre-approved budget lines, emergency cap) in a decision record and updates this page. No one may approve their own expense above a small de minimis except owner; agents never hold spending authority.
- **PROPOSED — purchase request:** Any non-trivial spend starts with a Linear issue/request containing purpose, vendor/tool, one-off vs recurring cost (EUR or USD with tax/VAT), budget line, alternatives considered (build/buy/free tier), data/security/privacy impact, contract/term/auto-renewal, exit/export plan and recommendation. Owner replies in writing (chat/board/Linear) and the approval is linked before purchase.
- **PROPOSED — emergency spend:** Only owner/incident owner may authorize urgent spend to restore service or prevent harm; record reason, amount, vendor and receipt within 1 business day and review in incident follow-up. No agent makes emergency purchases.

### 3.2 Budgets and financial planning

- **Accepted — finance function baseline:** CFO mandate is relentless cost cutting and comparing vendors such as DigitalOcean and Hetzner; CFO values Epsilon quarterly and prepares a 10-Q each quarter and 10-K each year; fiscal year starts 1 January (owner-approved `finance.md`, PR #8). Payment and tax arrangements are kept in the private knowledge repository.
- **PROPOSED — annual/quarterly budget:** Owner/CFO prepares an annual operating budget broken down by product/function and major vendor (hosting, databases, model/LLM usage, analytics/email, domains/certs, dev tools, accounting/legal, contractors, marketing, equipment, contingency reserve). Quarterly reforecast aligned with valuation/10-Q; monthly actual vs budget review; at least one emergency reserve for owner-approved urgent work.
- **PROPOSED — cost ownership and reporting:** Each significant vendor has a named owner/budget line; monthly report shows actual spend, forecast, renewals, anomalies and unit economics (e.g. cost per product/customer/job where measurable). AI/model token costs tracked against per-agent/provider budgets ([ai-usage.md](ai-usage.md)). Alert at 80%/100% of budget; no automatic overage; owner approves variance/reallocation. Cancel unused subscriptions and review low-usage tools at least quarterly.
- **PROPOSED — cost-cutting discipline:** Follow CFO mandate: compare alternatives for new/increasing costs, prefer free/usage-based tiers, right-size instances/storage, use batching/caching/watch paths, avoid duplicate tools, renegotiate/review renewals. Cost-cutting must not weaken required security, backups or legal compliance; do not silently drop backups/monitoring to save money.

### 3.3 Procurement and vendor management

- **Accepted — vendor onboarding includes privacy/security:** New vendors/processors require owner approval and privacy review; privacy notices updated before first processing; Data Processing Agreements/terms are owner-approved. **Accepted:** No new vendor/account creation by agents.
- **PROPOSED — procurement process:**
  1. Request with problem/requirements and budget; check existing tools first.
  2. Evaluate options against cost, security, privacy/data location/DPA, training/data-use terms, reliability/SLA, integration/exit, accessibility, environmental impact, support; verify claims.
  3. Owner approves vendor/contract/spend/DPA; legal/CFO/accountant review for material contracts, auto-renewals, liability, governing law, data transfers.
  4. Onboard: create vendor register entry (owner, purpose, data class, cost, renewal date, DPA/privacy link, security contact, exit plan); configure SSO/MFA/least privilege, billing alerts/usage caps, no personal accounts; update ROPA/privacy notices if personal data.
  5. Offboard/cancel: at renewal or termination, export data, delete according to retention, revoke access, confirm in writing, update register; watch auto-renewal deadlines.
- **PROPOSED — vendor register fields:** Vendor, product, purpose, owner, budget line, monthly/annual cost, contract term/auto-renewal date, notice period, data categories/personal data (yes/no), DPA/terms link, subprocessors/transfers, security review date, status, exit/export plan, last renewal decision.
- **PROPOSED — vendor categories:** Approved standard vendors vs trial (bounded time/spend/data, owner approval) vs prohibited/shadow SaaS (not permitted for company/customer data). No personal credit cards/accounts for company tools; no agent-provided payment info.

### 3.4 Expense policy

- **PROPOSED — reimbursable expenses:** Pre-approved business expenses necessary for work: travel/transport, accommodation (reasonable, economy class for flights), meals during business travel (reasonable daily cap), co-working/office membership if approved, equipment/hardware (owned by company, returned at offboarding), professional development/conferences within budget, home-office allowance only if formally approved, client/partner hospitality within limits. Submit receipts within 30 days of purchase (or per tax year deadline) with business purpose and approval link.
- **PROPOSED — not reimbursable:** Personal purchases, fines/penalties from policy breach, alcohol/tobacco beyond reasonable approved hospitality, luxury/upgrades without approval, subscriptions in personal accounts without transfer/approval, gifts/bribes, expenses without receipt unless statutory exception, expenses that violate [conduct.md](conduct.md).
- **PROPOSED — process and limits:** Get pre-approval for expected expenses above a threshold (**PROPOSED:** e.g. €100/€250 or any travel/equipment) from owner/budget owner; book through company tool/account where possible; keep correctly addressed invoices; submit in expense system with receipt; owner approves; accountant reimburses in EUR net of VAT/tax. Reimbursement timelines target 14 days after approval. Currency conversion uses provider/card rate; retain documentation for tax retention period (7 years for bookkeeping records or accountant advice).
- **PROPOSED — corporate cards:** Only owner/authorized humans, low limits, no agent cards; reconcile monthly; receipts mandatory; lost card reported immediately. Agents never have payment credentials.

### 3.5 Revenue, billing and financial controls

- **Accepted:** Billing, tax and refund handling follow the published product terms and the owner's recorded decisions. Account and tax details are kept in the private knowledge repository.
- **PROPOSED — financial controls:** Use business bank/payment accounts; owner/CFO approve payments; dual control for large payments where staffing allows; reconcile payouts monthly with accountant; maintain invoices/expenses/receipts; never store full card numbers; use provider-hosted payment methods; maintain books in accounting system; annual financial review/valuation per `finance.md`; tax filings on time; document any related-party payments.
- **PROPOSED — approvals for pricing/discounts:** Product pricing changes, discounts, refunds outside policy, credits, and artist pay are owner decisions; agents may model options but not commit price/refund/payment to customers.

## 4. Roles and responsibilities

| Role                                    | Responsibilities                                                                                                                     |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Owner / CEO                             | Final approval of all spend, vendors/contracts/DPAs, budgets, pricing/payment; owns financial accounts; emergency spend              |
| Future CFO (per `hiring.md`)            | Cost cutting, budget/forecast, vendor comparisons, accounting/tax coordination, valuation/10-Q/10-K, spend reporting                 |
| Budget owners (future functional leads) | Monitor their budget line, forecast, request changes, verify invoices/ROI                                                            |
| Expense submitter                       | Obtain pre-approval, keep receipts, submit accurate claim in time, follow policy                                                     |
| Accountant / bookkeeper (external)      | Records, payroll/tax/VAT filings, questions/audit support; reports to owner/CFO                                                      |
| Oracle                                  | Relays spending/vendor requests to owner, records decisions, ensures agents don't spend/create accounts; may draft comparisons       |
| All agents                              | Never spend, create accounts, accept terms/DPAs, hold payment details; flag cost/usage anomalies; stay within model/provider budgets |
| Vendor owner                            | Maintains vendor register entry, renewal review, usage/security/privacy review, offboarding                                          |

## 5. Procedures

### 5.1 Purchase request and approval

1. Check existing tools/budget; draft request with problem, options, total cost/tax, vendor terms, data/security/privacy notes, auto-renewal/exit, recommendation.
2. Open Linear issue/board ask for owner (via Oracle if agent). Owner responds with approval/denial/conditions; record link.
3. For material/new vendors: complete security/privacy review; owner signs contract/DPA; accountant confirms tax/VAT treatment.
4. Owner or authorized human creates account/payment method; configure SSO/MFA, least privilege, spend caps/alerts, no personal account; update vendor register/ROPA/privacy notice if needed.
5. Link invoice/receipt and approval in accounting; review usage and renewals per cadence.

### 5.2 Monthly budget review

1. Export actuals from providers/cards/accounting; categorize per budget lines; compare to plan/forecast.
2. Investigate variances, duplicate/unused subscriptions, overages, suspicious charges; verify budget alerts.
3. Report to owner/CFO with actions (cancel, renegotiate, reallocate, freeze new spend); record decisions.
4. Review model/agent token costs vs budgets with Oracle ([ai-usage.md](ai-usage.md)); adjust budgets only with owner approval.

### 5.3 Expense reimbursement

1. Get pre-approval if required; pay with a valid receipt.
2. Submit expense claim with date, amount, currency, business purpose, approval, receipt within 30 days.
3. Owner/budget owner reviews; accountant verifies; payment made; record retained.
4. Disputes/escalations go to owner; policy violations may be denied/disciplined.

### 5.4 Vendor renewal/cancellation

1. Track renewal dates in register; notify owner/budget owner at least 30 days before auto-renewal.
2. Review usage, cost, alternatives, security/privacy changes; decide renew/change/cancel; owner approves.
3. If changing/cancelling: confirm notice period, export data, delete/retain per [data-privacy.md](data-privacy.md), revoke access, update register/ROPA, verify final invoice.

### 5.5 Invoice/payment and fraud check

1. Verify vendor identity and bank details through known contact; treat urgent payment/bank-detail change requests as potential fraud (call/verify independently); owner approves.
2. Match invoice to approval/contract/receipt; check VAT/tax; pay via approved method; file records.
3. Report suspected fraud/duplicate charge as security/finance incident to owner; do not pay until verified.

## 6. Enforcement

- **Accepted:** Unauthorized spend, vendor addition, account creation or contract commitment is a violation of owner authority; transaction may be cancelled/reverted where possible, access removed, owner notified.
- **PROPOSED:** Expense falsification, submitting personal expenses, accepting vendor gifts/kickbacks or bribes, or approving own spending without delegation is a conduct violation under [conduct.md](conduct.md), potentially leading to discipline/termination and legal recovery. Agents violating spend rules are paused/decommissioned.
- **PROPOSED:** Repeated budget overruns or ignoring renewal deadlines triggers budget freeze and management review; CFO/owner may reduce delegated limits.
- **PROPOSED:** Failure to obtain DPA/privacy review for a vendor processing personal data is a privacy violation; vendor use may be suspended until approved/compliant.

## 7. Review cadence

**PROPOSED:** Review this policy annually and when a CFO/finance lead is hired or spend authority changes. Monthly budget vs actual review; quarterly vendor/renewal and cost-cutting review; annual budget/insurance/contracts review aligned with `finance.md` quarterly valuation/10-Q and annual 10-K. Review vendor register/DPAs annually with privacy/security.

## 8. Related pages and decisions

- [company-manual.md](company-manual.md), [org-and-roles.md](org-and-roles.md), [legal.md](legal.md), [data-privacy.md](data-privacy.md), [security.md](security.md), [ai-usage.md](ai-usage.md), [onboarding-offboarding.md](onboarding-offboarding.md)
- `epsilon-records/epsilonkit` PR #8: [finance.md](finance.md) (CFO cost cutting, valuation, 10-Q/10-K, fiscal year), [hiring.md](hiring.md), [hr.md](hr.md)
- Supporting decisions and runbooks: the private knowledge repository

## 9. Open decisions for the owner

- **PROPOSED:** Approve spend approval matrix, delegated limits for future roles, pre-approval thresholds, emergency-spend rule and whether agents have any pre-approved zero-human spend (e.g. existing stack within cap).
- **PROPOSED:** Approve annual/quarterly budget categories, reporting cadence, reserve amount, cost-alert thresholds, accounting/banking/tooling and expense limits/reimbursement process.
- **PROPOSED:** Approve vendor register template/owner, standard vendor list, trial criteria, auto-renewal notice period and vendor offboarding/export requirements.
- **OPEN:** Some open items are not published here.
