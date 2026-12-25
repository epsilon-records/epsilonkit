# Changelog — The Epsilon Book

All notable changes to the book source in `docs/book/`. Versions are the
book's, not the app's; preprint tags are `epsilon-book-vX.Y.Z`.

## v0.1.0-preprint — 2026-12-25

First complete preprint. Open for comment against EPSILON-879; final edition
to follow.

- Full structure: front matter (title, foreword, audience & conventions),
  Part I The Case (3 chapters), Part II The Epsilon Method (5 chapters),
  Part III EXP (6 chapters), Part IV Epsilon Patterns (16 patterns across 4
  chapters, ids reserved in the EPSILON-900 band), Part V Case studies
  (3 chapters), Conclusion, Appendices A–D.
- Mermaid diagrams throughout, rendered in mdBook HTML via `mermaid-init.js`
  and on the docs site via the `Mermaid` MDX component.
- mdBook build (`book.toml`), docs-site sync
  (`config/scripts/book/sync-book-to-site.mjs`, `pnpm book:sync`), and export
  tooling (`pnpm book:export` → PDF via headless Chromium, EPUB via pandoc).
- Preprint release path: dated/citable title page, this changelog, and the
  `book-preprint.yml` workflow that publishes versioned PDF/EPUB/HTML GitHub
  release artifacts from `epsilon-book-*` tags.
- Pattern ids shifted from the 880–895 range to the reserved 900 band after a
  live collision with ticket numbering (Chapter 20 records the incident).

### Known gaps (honesty ledger)

- Diff Coverage Gate and Mutation Canary are **Adopting**, not Gated, in the
  `epsilonkit` CI today; Chapters 11–12 and 19 say so explicitly.
- EPUB export embeds Mermaid sources, not rendered diagrams (see Appendix D).
