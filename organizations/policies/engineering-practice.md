---
id: engineering-practice
title: Engineering practice
version: 4
status: active
owner: Nathaniel Houk
effective_date: 2026-12-23
supersedes: null
---

# Engineering practice

- Before closing a Linear ticket, paste into the ticket the commands you used to resolve the issue.
- Paste the commands together with enough of their output to show the fix was verified: a short excerpt showing the passing result. Bare commands cannot be checked by a reviewer, so a result is what makes the record useful.
- This applies to any ticket closed by an agent or employee, including small fixes.
- A new idea for an existing project goes onto that project's ticket as a checklist item, instead of becoming a new ticket. Bugs, and work with its own owner, still get their own ticket. When a project has no open ticket, file one ticket for the project and add the ideas to it.

## Storybook

This is a rule for engineering and design. It applies to every product and site that has a Storybook.

- A change that adds, changes or removes a component, a state, a prop or a visual variant updates Storybook in the same pull request. Removing a component also removes its stories.
- Storybook must build without errors on the final commit.
- If a UI change needs no Storybook update, the pull request says why in one line. An example is a fix that changes nothing people can see.
- The second agent who reviews the final commit checks this. A missing or outdated story means the change is not finished, so the review does not pass.

Approved by the owner on 2026-12-23. Storybook added by the owner on 2026-12-24 (EPSILON-824). Version 3 adds the rule for new ideas, set by the owner on 2026-12-25 (EPSILON-863). Version 4 covers projects with no open ticket (EPSILON-863).
