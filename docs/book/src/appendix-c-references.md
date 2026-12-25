---
title: 'C. References'
description: 'Annotated sources behind the book: waterfall and its critiques, the XP corpus, pattern-language tradition, mutation and coverage research, continuous delivery, plus tool docs for mdBook and Mermaid.'
---

# Appendix C. References

Annotated, grouped by which part leans on them. These are the arguments the
book stands on; none require the models to have existed, which is the point
of Chapter 7.

## The waterfall argument (Parts I–II)

- **Royce, W. W. (1970). "Managing the Development of Large Software
  Systems." _Proc. IEEE WESCON_.** The famous figure was drawn to be
  argued against; Royce's own text endorses iteration _with_ feedback
  stages. Chapter 7's "epitaph was misread" rests on this distinction.
- **Boehm, B. & Turner, R. (2004). _Balancing Agility and Discipline._
  Addison-Wesley.** The plan-driven/agile reconciliation by the person who
  named plan-driven; source of the "when does structure want a big
  upfront decision" economics used in Chapter 2.
- **Parnas, D. L. (1972). "On the Criteria To Be Used in Decomposing
  Systems into Modules." _CACM_ 15(11).** Hide _secrets_, not steps: the
  intellectual parent of L2 module specs and "judge the exported surface
  first" (Chapter 5).
- **Brooks, F. (1987). "No Silver Bullet." _ICSE_.** Essential vs.
  accidental complexity, restated in Chapter 1: agents collapse the
  accidental cost of typing; the essential work — deciding what must be
  true — is untouched, which is the whole thesis.

## The XP lineage (Part III)

- **Beck, K. (1996). "Instructions for Programming in the Extreme."** The
  two-page C3 list — still the best argument that this is a practice, not a
  theory (Chapter 9's exercise cites it).
- **Beck, K. (2000, 2nd ed. 2004). _Extreme Programming Explained._
  Addison-Wesley.** The practice-by-practice ancestor of the audit table in
  Chapter 9.
- **Beck, K. (2002). _Test-Driven Development: By Example._** Red-green as
  an epistemic act, not a coverage act: Chapter 10's "the failure is the
  ticket" is a paraphrase of the book's opening argument.
- **Fowler, M. (2018, 2nd ed.). _Refactoring._ Addison-Wesley.** The
  small-reversible-steps mechanics that iteration turns into a cadence;
  Fowler's own later essays on CI are the bridge to the next group.

## Verification machinery (Part III)

- **DeMillo, R., Lipton, R., & Sayward, F. (1978). "Hints on Test Data
  Selection: Help for the Practicing Programmer." _IEEE Computer_.** The
  mutation-testing idea older than most CI systems; Chapter 12.
- **Jia, Y. & Harman, M. (2011). "An Analysis and Survey of the
  Development of Mutation Testing." _IEEE TSE_ 37(5).** The survey that
  made "mutation on the whole repo is expensive, scope it" the standard
  advice; our diff-scoping follows it.
- **Stuckman, L. et al. (2018). "Mutation Testing at Google."** Evidence
  that industrial cost curves can be bent with engineering, not luck.
- **Humble, J. & Farley, D. (2010). _Continuous Delivery._ Addison-Wesley.**
  Every gate that lets you _not_ look is infrastructure, not laziness: the
  book's ratchet/admission layer is their pipeline idea with agents as the
  workload.

## The pattern tradition (Part IV)

- **Alexander, C. (1977). _A Pattern Language._ Oxford UP.** The form
  this catalogue imitates: problem, forces, solution, consequences — and
  the insistence that a pattern without a named force is a preference.
- **Gamma, E., Helm, R., Johnson, R., Vlissides, J. (1994). _Design
  Patterns._ Addison-Wesley.** Catalogue mechanics, stable ids by name, and
  the two-audience discipline (reader and citable reference).
- **Beck, M. & Cunningham, W. (1987). "A Pattern Language for Program
  Design." _OOPSLA '87._** Where patterns entered software; also the
  argument that naming _is_ abstraction, cited in the Conclusion.

## This book's own toolchain (Appendix D)

- **mdBook** — https://rust-lang.github.io/mdBook/ (the `book.toml`
  contract, SUMMARY semantics, `additional-js`).
- **Mermaid** — https://mermaid.js.org/ (fence syntax; version pinned via
  CDN `+esm` in `mermaid-init.js`).
- **pandoc** — https://pandoc.org/ (EPUB generation from Markdown;
  `--toc`, `--epub-chapter-level`).
- **Chromium `--print-to-pdf`** — headless printing for the PDF export
  (https://developer.chrome.com/docs/chromium/headless).

## Repos the method dogfoods against

- `https://github.com/epsilon-records/epsilonkit` — everything marked
  `Repo:` in this book, including `AGENTS.md`, the ratchet fleet under
  `config/scripts/static-analysis/`, golden journeys under
  `tests/e2e/golden-journeys/`, and the docs site in `docs/site/`.

## Exercises

1. Read Royce's 1970 text (six pages). Mark every sentence that still
   describes how _your_ team discovers problems. That residue is why Part
   I needed writing in 2026.
2. Pick one practice from Chapter 14 you adopted and find its ancestor in
   the XP or CD literature above. Write the one-sentence difference agents
   forced (it exists; we couldn't find a practice that didn't have one).
3. Your team's own "references list" is your incident history with
   citations. Start one: three entries, each an incident link, a doc link,
   and the check that now stands between you and a repeat.
