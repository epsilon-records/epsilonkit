---
id: change-approval
title: Risky change approval
version: 1
status: active
owner: Octavia Sterling
effective_date: 2026-12-24
supersedes: null
---

# Risky change approval

- Risky changes, key rotations, legal or contract actions and strategic
  decisions go through the shared approval gate before they proceed. There is
  one gate and one approval channel: an Orca `needs-you --ask` item resolved
  through the orchestration `decision_gate`, backed by the shared EpsilonKit
  gate API (`organizations/approvals`).
- Every gated request states why, what changes, the blast radius, the rollback
  and evidence links, and names one or more reviewers. A request has an expiry;
  reminders fire before it and a request past expiry is expired.
- Approve and reject are explicit and append-only. The audit archive is the
  system of record. A decision can never be edited or deleted, and a rejection
  or an expiry is replaced only by a new request that supersedes it, never
  overridden in place.
- Destructive changes (deletions, key rotations, force-pushes, data drops,
  production migrations and spend above the approved limit) are refused unless
  an approved request for that exact change exists and has not expired.
- No secrets belong in a request, its evidence or its decision.
