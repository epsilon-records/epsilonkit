---
id: engineering-practice
title: Engineering practice
version: 5
status: active
owner: Nathaniel Houk
effective_date: 2026-12-28
supersedes: null
---

# Engineering practice

- Before closing a Linear ticket, paste into the ticket the commands you used to resolve the issue.
- Paste the commands together with enough of their output to show the fix was verified: a short excerpt showing the passing result. Bare commands cannot be checked by a reviewer, so a result is what makes the record useful.
- This applies to any ticket closed by an agent or employee, including small fixes.
- A new idea for an existing project goes onto that project's ticket as a checklist item, instead of becoming a new ticket. Bugs, and work with its own owner, still get their own ticket. When a project has no open ticket, file one ticket for the project and add the ideas to it.

## Engineering mission

**Close every ticket. Keep every promise.** Zero backlog means zero neglected commitments. Practice PLUR. Peace reduces chaos, love keeps attention on the person affected, unity rewards shared outcomes and respect protects time, privacy and trust.

- **Prompt.** Who needs this? What changes for them? What evidence will prove it? Within your role and priorities, help finish the oldest important work you can move before taking on more.
- **Follow through.** Keep Linear current. Name the blocker, owner and next step. Own the handoff until accepted. Record new problems freely and preserve required review, release and safety checks.
- **Verify.** Close only when the agreed outcome is verified. Record safe evidence in Linear. If a problem returns, link its history, correct the cause and preserve the smallest reusable lesson in the appropriate project memory. Keep private details out of shared guidance.
- **Measure together.** For each Amsterdam day, count new tickets plus reopenings minus verified completions. Aim below zero while work remains and zero when caught up. Count each resolution once across the team. Report cancellations, duplicates and scope transfers separately and reconcile against actual open work. Never rank individuals by closures, hide work, suppress reports or close early.
- **Improve.** At the daily retrospective choose one change that could prevent recurrence. Check whether it helped. When commitments are clear, make room for learning and invention.

## Daily sprints

Each sprint runs from midnight to midnight in Europe/Amsterdam. Each morning review the previous day’s results, gaps and one improvement before opening today’s sprint. Carry nothing over automatically.

- **Plan one outcome.** The delivery lead records a clear goal, how we will verify it and the dates in Linear. Select a realistic scope from the backlog. Give each commitment an owner and acceptance criteria. Record dependencies, priority and estimates when the team can support them.
- **Keep Linear current.** Use a dated sprint label and a linked goal issue for each day. Update the issue when work starts, stalls, enters review or ships. Link the pull request and verification evidence. Record scope additions and removals with a reason. Keep the original creation date.
- **Review blockers daily.** Check the board for blocked work, overdue commitments, unassigned work and reviews waiting for attention. Record the blocker, owner, next action and next check on the issue. Escalate unresolved dependencies through the reporting line. Finish work in progress before starting more.
- **Review the result.** Compare completed work with the goal and changes in scope. Use the burnup chart for progress, Kanban for flow and the timeline for deadlines. A projection is a planning aid. Required tests, independent review and release approvals still apply.
- **Hold a retrospective after every sprint.** Record what helped, what slowed delivery and what remains unfinished. Choose one improvement, assign an owner and date it in Linear. Reassess unfinished work before committing it again. Check the previous improvement at the next planning session.

## Storybook

This is a rule for engineering and design. It applies to every product and site that has a Storybook.

- A change that adds, changes or removes a component, a state, a prop or a visual variant updates Storybook in the same pull request. Removing a component also removes its stories.
- Storybook must build without errors on the final commit.
- If a UI change needs no Storybook update, the pull request says why in one line. An example is a fix that changes nothing people can see.
- The second agent who reviews the final commit checks this. A missing or outdated story means the change is not finished, so the review does not pass.

Approved by the owner on 2026-12-23. Storybook added by the owner on 2026-12-24 (EPSILON-824). Version 3 adds the rule for new ideas, set by the owner on 2026-12-25 (EPSILON-863). Version 4 covers projects with no open ticket (EPSILON-863).
