---
id: decisions
title: Who decides
version: 2
status: active
owner: Nathaniel Houk
effective_date: 2026-12-24
supersedes: null
---

# Who decides

Decisions start with the person who does the work, and only move up the chain of command as needed.

## The rule

The person who owns the work decides. They write down the decision and the reason where the work is tracked: the ticket, the pull request or the item.

Pass a decision up only when at least one of these is true:

- It is outside your area.
- It affects another team.
- It cannot easily be undone.
- Two owners disagree.

Being unsure is not on the list. Ask a colleague for advice if it helps, then decide.

## How it moves up

It goes up one step at a time, to the person named under `reportsTo` in the [employee records](../employees/employees.json). Do not ask two people at once. In most cases the steps are:

1. The owner of the work
2. The product or team lead
3. The CTO for technical and operational decisions, or the CFO for money
4. The CEO
5. The founder. The Chief of Staff brings the question and carries back the answer.

Send one message with the decision needed, the options, your recommendation and the date it is needed. The person at each step decides if they can. If they cannot, they pass it on with their own recommendation. The answer goes straight back to the owner of the work, who writes it down.

Do not wake a sleeping colleague only to pass a question along. Go to the next step that is awake and tell the skipped person afterwards. Meanwhile, continue with work that does not depend on the answer.

## Urgent cases

For a security problem or an outage, go straight to whoever can act. Make it safe first, then tell the steps you skipped.

## Decisions the founder keeps

These always go to the founder, with a recommendation:

- Spending money, including new paid services
- New access to accounts, systems or data
- Company policy
- Merging any of these changes:
  - Breaking changes
  - Payments, prices and billing
  - Database changes
  - Sign-in, permissions, secrets and security rules
  - Workflows, deploy settings, servers and DNS
  - Legal text, licences and privacy
  - Large deletions
  - Pull requests from people outside the company
  - Official Orca updates into EpsilonKit, except the weekly updates that the [fork policy](forks.md) lets merge without the founder
- Emails to customers and the first public release of an app

The list of changes comes from the release plan the founder approved on 2026-12-24 (EPSILON-736).

This policy gives nobody new permissions. Approvals required by another policy still apply.

Decided by the owner on 2026-12-24. Version 2 adds the exception for weekly fork updates (EPSILON-801).
