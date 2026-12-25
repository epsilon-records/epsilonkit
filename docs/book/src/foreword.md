---
title: 'Foreword'
description: 'Why this book exists, who wrote it and for whom, and the short story of Epsilon: a desktop workspace for AI agents whose side effect was a method for shipping without losing the specification.'
---

# Foreword

Every era of software gets the books its economics demands. When coding was
slow, we wrote books about managing large teams over long schedules. When
hardware got cheap, we wrote books about lightweight teams and short
iterations. This book exists because the next cost collapsed: writing code is
now nearly free, and it turned out that was the _wrong_ bottleneck to remove.

When code is free, three things happen at once. Design decisions get made by
accident, in whatever the machine suggested. The amount of code in a system
outgrows anyone's ability to hold it in their head. And the thing people are
actually scarce at — knowing what they want and proving what they got —
becomes the whole game.

## The Epsilon story, briefly

Epsilon is, in mathematics, the small quantity: the distance you refuse to
call zero. We took the name for the number that kept showing up in our
postmortems — ε, the gap between what the team meant and what the software now
does.

The setting: **EpsilonKit**, our open-source desktop workspace for building
software with AI agents — every task in its own git worktree, its own agent
terminal, its own review lane, on desktop, mobile, and remote hosts alike.
The method in this book is a side effect of running that product on itself.
EpsilonKit is built almost entirely with the loop described here, by a small
group of humans who stopped typing most of the code and did not stop owning
every line of it. The first drafts of most chapters of this book were
generated the way the book says to generate things — from a spec, in a
one-shot, then iterated under review — and the failures we hit while doing it
are cited in Part V with the same honesty we demand of pull requests.

We watched the same three accidents recur in team after team: the confident
PR implementing a different feature than the ticket, the test suite that
passes everything and proves nothing, the module nobody — human or model —
can justify. This book is the discipline that stops them, named and written
down so it survives the people who learned it the expensive way. Nate Houk
owns Epsilon and asked for this book via Pepper Quill; it is the operating
manual, not the survey.

## Why we wrote it now

You will notice we disagree with some fashionable advice. We think "vibe
coding" is iteration without a spec, which is just drift with extra steps. We
also think classic waterfall failed for reasons agents quietly remove, and
that saying "never plan" in 2026 is as superstitious as saying "never test"
was in 1996. Both fights are older than the models, and the models changed
the cost structure, not the physics. The book is deliberately opinionated
about the middle: agents inverted who does the work, not who does the
thinking.

Who it's for is spelled out in the next section; the short form is — if you
ship software with agents and have felt it go wrong, this was written about
your Tuesday. If everything always goes right, read it anyway: Chapter 3
will tell you which rung you're on before the slide starts.

— The editors, December 2026 · preprint v0.1.0, open for comment against
EPSILON-879
