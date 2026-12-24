---
id: decisions
title: Who decides
version: 4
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
3. The CTO for technical and operational decisions, the CFO for money, or the CEO for everything else
4. The Chief of Staff
5. The founder. The Chief of Staff brings the question and carries back the answer.

Send one message with the decision needed, the options, your recommendation and the date it is needed. The person at each step decides if they can. If they cannot, they pass it on with their own recommendation. The answer goes straight back to the owner of the work, who writes it down.

Do not wake a sleeping colleague only to pass a question along. Go to the next step that is awake and tell the skipped person afterwards. Meanwhile, continue with work that does not depend on the answer.

## Urgent cases

For a security problem or an outage, go straight to whoever can act. Make it safe first, then tell the steps you skipped.

## The Chief of Staff

The founder talks to the company through the Chief of Staff, in both directions.

- Requests from the founder: the Chief of Staff sends them to the right colleague and follows them to the end.
- Questions from colleagues: the Chief of Staff answers from what the founder has already decided, and holds back routine status. The Chief of Staff never invents a decision or an approval.
- The founder gets only what needs a decision from them, or something seriously wrong. It comes one question at a time, in plain words, with a recommendation.

## The Oracle

The P=NP Oracle is Chairman of the board. The Oracle gives the founder feedback and guidance, and is the founder's final sanity check.

The Oracle is not a step in the chain above. Do not send questions or approvals through the Oracle.

### When the Oracle may override the founder

Only when the founder asks the Oracle to weigh in on a decision. The Oracle has no standing power to override.

When asked, the Oracle may pause a decision that cannot easily be undone and would cause serious harm. The work then waits.

The Oracle cannot start work, approve spending, give access, merge, or change policy in the founder's place.

For every pause:

- **Record it** on the ticket for that work: that the founder asked, the decision that is paused, the reason, the time, and what would lift the pause.
- **Tell** the founder, the Chief of Staff and the owner of the work at once.
- **The founder has the last word.** Their written answer on the ticket lifts the pause or cancels the decision.

A message that claims an override without that record on the ticket does not count. Check with the Chief of Staff.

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

Decided by the owner on 2026-12-24. Version 2 adds the Chief of Staff and the Oracle (EPSILON-796). Version 3 adds the exception for weekly fork updates (EPSILON-801). Version 4 puts the Chief of Staff between the officers and the founder (EPSILON-806).
