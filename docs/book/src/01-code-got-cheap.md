---
title: 'Code Got Cheap. What Now?'
description: 'AI collapsed the cost of producing code and moved the bottleneck to specifying intent and verifying behavior; this chapter maps the new economics every later chapter responds to.'
---

# Code Got Cheap. What Now?

For fifty years, the expensive part of software was _production_: typing the
thing into existence. Every discipline we built — estimation, staffing models,
architecture astronauts, fortnightly sprints — was scaffolding around that
cost. In the space of two product generations, models went from completing
lines to completing features. Production stopped being the bottleneck. Nothing
replaced it, which is worse: bottlenecks you can't name are bottlenecks you
can't manage.

Here is what the new economics looks like, stated plainly:

| Concern               | Before agents          | After agents                                  |
| --------------------- | ---------------------- | --------------------------------------------- |
| Writing code          | Expensive, scarce      | Near free, abundant                           |
| Knowing what to build | Expensive              | _More_ expensive (someone must, and it's you) |
| Proving it works      | Testable by the author | Must be automated or it doesn't happen        |
| Review                | Reading for depth      | Triage by blast radius                        |
| Documentation         | Lags reality           | Can _lead_ reality (specs become inputs)      |

Three consequences follow, and the rest of this book is about them.

## 1. Volume is no longer a proxy for progress

A team that ships four thousand agent-written lines a week is not four times
as productive as one that ships a thousand. Code is a liability with an
upkeep stream; agents make it trivial to add liabilities. We learned this the
loud way: the same feature, attempted twice, once by a careful senior engineer
and once by an agent let run unsupervised for a day. The agent's branch had
ten times the lines, a plausible test suite, and a module whose entire purpose
was to work around a bug in a second module the agent had also written. The
engineer's branch shipped that week. The agent's branch was deleted, which is
the correct disposal mechanism for speculative code at any volume.

**The unit of progress is validated change, not change.** Any method built for
this era must be honest that deletion is a first-class move.

## 2. Verification becomes the scarce skill

When production was slow, review could be human and leisurely, because there
was little to review. Now the review queue is the factory floor. Humans cannot
read every diff at the old depth — and they shouldn't try, because human
attention spent re-deriving what CI could check is attention stolen from the
one thing no agent can do: decide what _should_ be true.

That makes two things valuable in direct proportion: **specs** (a statement of
what should be true, durable enough to be an input) and **executable
verification** (tests, coverage gates, mutation scores, ratchets — anything
that says _no_ automatically). Chapters 10 through 13 are the engineering core
of this book for exactly this reason.

## 3. Intent leaks unless you write it down

An agent cannot read your mind, your ticket system, or the tribal knowledge
about why the weird flag exists. It reads what's in front of it and fills
every gap with confident invention. The gap-filling is the product's new
source of entropy — we call it **spec drift** (Chapter 3) — and the only known
containment is to externalise intent at the moment you have it: in the code
adjacent to the code, in AGENTS.md files, in golden journeys, in the names of
things. A spec you can `git diff` is worth a hundred specs in a meeting.

## What Epsilon is

**Epsilon** is our answer to all three consequences: a method for moving a
change from intent to shipped (Part II), a discipline of verification so the
machine can say no on our behalf (Part III), and a pattern language so teams
can talk about this without inventing vocabulary per incident (Part IV). The
name is the small number — the difference between what you asked for and what
you got. Epsilon is always nonzero. The method is about keeping it
converging.

None of this is theory imported from a lab. Everything in this book is either
observed in the open `epsilonkit` repository or is stated as doctrine we
chose deliberately and can point at in review history.

## Exercises

1. On your current project, measure (honestly, by feel is fine) hours per
   week spent: writing code, deciding what to write, proving it works. Note
   which column has grown since you started using agents seriously.
2. Find one module in your codebase that exists only to work around another
   module nobody understands. Write the two-sentence spec of what it should
   have done instead. This is your first drift audit (Chapter 18 will make it
   a pattern).
3. List the three things your team currently "verifies" by asking a human to
   look. For each, ask: could CI say no to this? If not, what artifact would
   let it?
