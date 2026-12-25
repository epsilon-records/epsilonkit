---
title: 'Who This Book Is For'
description: 'Audience, prerequisites, and conventions: notation, pattern ids, exercise style, and the promises this book makes about what is doctrine versus what is observed in the epsilonkit repo.'
---

# Who This Book Is For

This book is for people who ship software with AI agents and have felt it go
wrong: the pull request that implements a different feature than you asked
for, the test suite that passes everything and proves nothing, the codebase
where nobody — including the models — can say why a module exists.

You should be comfortable with:

- **Reading a diff and a stack trace.** You don't need to write Electron apps,
  but you should have reviewed code someone else (human or machine) wrote.
- **Git and pull-request workflow.** Branches, rebases, CI status checks.
- **One real language deeply.** Our examples use TypeScript and a little
  Rust; the ideas don't care.

Prior knowledge of eXtreme Programming (XP) helps in Part III but is not
required — Chapter 9 rebuilds the lineage from first principles. No prior
knowledge of AI agents is assumed beyond having used one.

If you run a team, read Parts I and IV closely; the method is easy to adopt,
the culture is not. If you are an individual builder, you can start from
Chapter 2 and the checklists in Appendix A and work backwards.

## Conventions

- **The Method** (capital M) is Spec → One-shot → Iterate. **EXP** is the
  discipline in Part III. **Patterns** have stable ids like `EPSILON-906`; the
  catalogue epic is EPSILON-879. Ids are numbered, never renamed, never
  reused after retirement.
- **"We"** means the people building EpsilonKit at epsilon-records. Where a
  claim is doctrine rather than a description of that repository, the text
  says so.
- **Composite anecdotes** are labelled _composite_: they are honest
  composites of real incidents, not transcripts of one.
- **`Repo:` lines** point at paths in `epsilon-records/epsilonkit` you can
  open. They are load-bearing; when one drifts, fix the book.
- Diagrams are Mermaid. The printed edition renders them; the Markdown source
  is readable without rendering.
- Every chapter ends with **Exercises**. They are short, doable, and
  designed to be done on your own project, not imagined ones.

## What this book promises and refuses

It promises: a repeatable way to take intent to production with agents doing
most of the typing, and a vocabulary for the failure modes in between.

It refuses: to tell you agents replace engineering judgment; to pretend a
green CI is proof of correctness (see Chapter 12); and to hide which parts of
EXP are hard-gated in our CI today versus enforced by review — Appendix A
lists both kinds separately, because a checklist that mixes them is theatre.
