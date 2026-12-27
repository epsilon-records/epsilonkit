---
id: delivery-time
title: RSI delivery time
version: 1
status: draft
owner: Nathaniel Houk
effective_date: 2026-12-27
supersedes: null
---

# RSI delivery time

RSI aims for zero seconds from original ticket creation to verified production publication. Report real elapsed time, including review and release windows. Keep fractions of a second. Never reset a clock on reassignment, reopening, splitting or retrying. Group related work under the original ticket. Measure the final required change, once per outcome.

Keep human oversight, independent review, required checks, deployment holds, spending limits and the release train intact. No score authorizes a release. Prepare changes before the train, route ready reviews promptly, cancel redundant runs, cache locked dependencies and measure each change against a comparable baseline. Revert an experiment if reliability, cost or safety worsens.

## Reward

Use [deliveryReward](../delivery-reward.mjs) for engineering process experiments. One hour earns 50 points, one minute about 98.36, and only zero seconds earns 100. The proposed scale is 100 divided by (1 + elapsed seconds / 3600). A score is never pay, a personnel rating or a substitute for service health.

A trusted evaluator must verify original timestamps, complete ticket scope, matching merge and production revisions, independent review, passing checks, authorization, a production smoke test and 24 hours without regression or rollback. The observation window delays the award but does not inflate delivery time. Missing evidence, incomplete work and failed gates earn zero. Withdraw the award if a later incident invalidates it. Preserve evidence and corrections in the audit trail. No self-certification.

Report the mean over the entire fixed intake cohort including zero scores for unfinished work. Show open age, verified coverage, median and P90, failure and rollback rates, spend and runner minutes alongside it. Compare like work. Never use a sample of only successful releases to award points. The engineering dashboard shows first observed deployment as a diagnostic only. It cannot certify full delivery.
