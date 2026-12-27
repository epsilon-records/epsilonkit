---
id: lean-staff
title: Lean Staff Policy
version: 1
status: active
owner: Nathaniel Houk
effective_date: 2026-12-27
supersedes: null
---

# Lean Staff Policy

Owner decision, 2026-12-27: Epsilon starts again with a small canonical staff and stays small on purpose.

## 1. Goal

Build a company worth a billion dollars with very few people. WhatsApp served about 450 million users with roughly 55 employees when it was bought for 19 billion dollars in 2014. That ratio is the model: value per person, not number of people.

## 2. Rules

- **The roster is the staff.** `organizations/employees/employees.json` is the only list of who works here. If a name is not on it, that person or agent is not staff, and live documents do not name them.
- **Headcount is a cost, not a score.** Nobody reports team size as progress. We report users, revenue, shipped work and reliability.
- **The default answer to a new role is no.** A role is added only when all of these are true: the work recurs, it cannot be automated, no current staff member can take it, it has one named outcome, and the owner approves it.
- **Automate before hiring.** Try a script, a scheduled job or a temporary worker first. A temporary worker ends when its task ends and is never added to the roster.
- **One owner per product.** Every product has exactly one owner on the roster. A product without an owner belongs to the founder until one is named.
- **Broad roles, few layers.** Each staff member owns outcomes end to end. No role exists only to coordinate other roles.
- **Roles are retired, not kept.** When a role's work ends or is absorbed, the record is removed from the roster the same day. History stays in git.

## 3. Review

Every quarter the owner and the CEO go through the roster. Each role must name the outcome it owns and the evidence for it. A role that cannot is merged into another or retired.

## 4. Measures

- Staff count, from the roster.
- Products per staff member.
- Users and revenue per staff member, once revenue exists.

## Related pages

- [Hiring and team roles](hiring.md)
- [HR policy](hr.md)
- [Performance, Feedback, Promotion and Recognition Policy](performance.md)
- [Epsilon Company Manual](company-manual.md)
