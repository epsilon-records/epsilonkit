---
id: scalable-services
title: Services that can run as several copies
version: 1
status: active
owner: Nathaniel Houk
effective_date: 2026-12-24
supersedes: null
---

# Services that can run as several copies

Every server product we make must be able to run as several identical copies behind a load balancer. A load balancer sends each request to a copy that works. Any copy can answer any request, and we can add, replace or lose a copy without users noticing.

This covers websites with server code, APIs, sign-in, billing, dashboards and background workers. Desktop apps, plugins and games are covered only for their server side.

It applies to new services from the start, and to the parts of an existing service that a change touches. We do not rewrite everything at once.

A service must be able to run as several copies. That does not mean it must do so today. How many copies run is a separate decision about need and cost.

## The rules

1. **Nothing important lives in one copy.** A copy may stop at any moment. Memory and local disk hold only temporary data that can be made again. A copy of a permission kept in memory has a short, stated maximum age. A disk attached to a service often means that only one copy can run.
2. **Shared data has a shared place.** Records go in the database, files in object storage, and waiting work in a queue. Sign-in sessions work the same on every copy. A limit that protects money, sign-in or a customer's allowance is shared too. A limit that only stops runaway traffic may be counted per copy, if the code says so.
3. **Any copy can answer.** Do not depend on a user returning to the same copy. A live connection, such as in an online game, may stay on one copy while it is open. If that copy stops, the user can reconnect to another one and continue.
4. **Scheduled and queued work is safe to repeat.** Two copies must not do the same job twice. If a job does run again, it must not charge, send or delete twice.
5. **Every copy reports its health.** One check says that the program is running. Another says that it is ready for requests. The load balancer uses the second one. It answers quickly, also when the database is slow or down. If the host restarts a copy that fails a check, that check must not depend on the database or another shared service. When a host has only one check for both, as Railway does, use the first one there and watch the second from outside. So that a release with wrong database settings still fails, that first check may fail until the copy has connected to the database once after it started. After that it never tests the database again. Neither shows secrets or internal details.
6. **Copies start and stop cleanly.** A stopping copy takes no new requests and finishes or hands back its current work.
7. **Old and new versions work side by side.** During a release both run at once, so a database change must work with both.
8. **Settings come from outside the program.** Every copy uses the same build. Secrets come from our secret manager.

Static sites, and functions on a host such as Netlify, already have a load balancer and need no health check of their own. The other rules still apply to their server code.

The shared database, storage and queue can fail too. Each needs an owner, a limit on connections and a tested backup.

## What a pull request must show

A pull request that adds or changes server code answers these questions in its description. One line is enough when nothing changes.

- Where does the data live, and what is lost if this copy stops now?
- What happens if two copies run this at the same time?
- For a new service, or a change to sessions, stored data, jobs or live connections: which test ran two copies, and stopped one while it was in use?

The second agent checks the answers. A new service that breaks a rule is not merged without an exception.

## Exceptions

An exception names the rule, the reason, the owner and the date it ends, in the pull request and in a Linear ticket. Tycho Brandt approves it. A change that touches an old gap without closing it needs a ticket for that gap, not an exception.

This policy approves no spending and no risky change to a live service. Those stay with the founder, as described in [who decides](decisions.md). Servers and load balancers at DigitalOcean are changed only through Terraform.

Rune Voss keeps the list of our services, showing which ones meet these rules and what stops the others.

Decided by the owner on 2026-12-24 (EPSILON-841).
