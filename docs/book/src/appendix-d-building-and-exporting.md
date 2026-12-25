---
title: 'D. Building and Exporting This Book'
description: 'The book as an artifact: mdBook and docs-site sync commands, the headless-Chromium PDF pipeline, pandoc EPUB, versioned preprint releases with stable URLs, licensing, and how to file corrections.'
---

# Appendix D. Building and Exporting This Book

The book dogfoods the machine: its sources live in `docs/book/` of
`epsilon-records/epsilonkit`, its web edition is a gated section of the docs
site, and its PDF and EPUB are built per pull request and published per
version tag. This appendix is the README that would be boring in a docs tree
and is load-bearing here.

## The pipeline

```mermaid
flowchart LR
    M[Markdown sources docs/book/src] --> S[pnpm book:sync] --> X[MDX in docs/site content /docs/book]
    M --> B[mdbook build] --> H[HTML edition]
    H --> E[pnpm book:export] --> P[PDF via headless Chromium]
    M --> E2[EPUB via pandoc from markdown]
    P --> R[epsilon-book-vX.Y.Z tag → GitHub release artifacts]
    E2 --> R
    H --> R
```

Everything is reproducible from a checkout; nothing requires the maintainers'
machines.

| What              | Command                              | Notes                                                                                                                                                                |
| ----------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Read the source   | any editor                           | front matter is `title` + `description` (40–220 chars — the SEO gate)                                                                                                |
| Web edition       | `pnpm book:sync`                     | regenerates MDX + section nav into `docs/site/content/docs/book`; commit the output                                                                                  |
| Standalone HTML   | `pnpm book:build` / `book:serve`     | needs `mdbook`; Mermaid renders via `mermaid-init.js` (CDN; offline readers see sources)                                                                             |
| PDF               | `pnpm book:export` (or `--pdf-only`) | mdbook build → stitched `print.html` → `chrome --headless=new --print-to-pdf`; Chromium found via `BOOK_CHROME` or the Playwright cache; fails if any diagram errors |
| EPUB              | same run, `--epub-only` available    | pandoc `-s --toc --split-level=1`; diagram sources embedded; images come from the PDF path                                                                           |
| Artifacts on a PR | automatic                            | `.github/workflows/book.yml` uploads PDF/EPUB/HTML per pull request; CI also fails if the site sync isn't committed                                                  |

## Versions, preprints, and citing the book

Book versions are tags named `epsilon-book-vX.Y.Z` (preprints carry a suffix:
`epsilon-book-v0.1.0-preprint`). Pushing the tag runs the workflow's release
job, which attaches the PDF, EPUB, and zipped HTML to a GitHub release titled
after the version — **that release page is the stable URL**, and the release's
assets are the citable files. The prose licence is CC BY 4.0; code in the
repository keeps its MITNC-1.0 terms.

The preprint is deliberate: Part V's honesty ledger (what is Gated versus
Reviewed versus Adopting) is a snapshot that needs correction from the wider
audience before the edition hardens. Cite it as:

> Nate Houk (owner). _Epsilon: The Method, the Discipline, and the
> Patterns._ Preprint v0.1.0, epsilon-records, 2026-12-25.
> `https://github.com/epsilon-records/epsilonkit/releases/tag/epsilon-book-v0.1.0-preprint`

and file defects, drift, and pattern-catalogue arguments against **EPSILON-879**
with the chapter path in the first line — a book about fold-back that won't
take fold-back is exactly the thing Chapters 3 and 20 describe.

## Export notes for the format-picky

- **PDF:** A4, 18/16 mm margins, chapter-start page breaks via
  `@page`/`page-break` rules in the print stylesheet; mdBook's navigation
  chrome is stripped; Mermaid diagrams are rasterised by Chromium during
  print, so a diagram syntax error becomes a visible error _and_ a failed
  export (the pipeline checks rendered state).
- **EPUB:** pandoc keeps internal links working; `--split-level=1` makes
  chapters the spine units. Diagram images are the one honest gap — the EPUB
  embeds the Mermaid source blocks, not SVGs, because a raster pipeline in
  CI would trade reproducible for pretty; the HTML edition is the
  diagram-faithful EPUB surrogate.
- **Typography upgrades** (trade-print): a typst-based renderer is the
  intended second path when someone needs it; nothing in the sources is
  mdBook-specific beyond front matter.
- **Attribution block** (title page + colophon): owner Nate Houk; asked by
  Nate via Pepper Quill; drafted by dispatched agent workers under Orca
  orchestration, per Chapter 20.

## Exercises

1. Build the artifacts yourself and diff one chapter's rendered PDF page
   against its Markdown. Notice which abstractions (tables, callouts,
   diagrams) survive export honestly — that's your own prose gate.
2. Tag your own long-running doc set once: v0.1-preprint with a changelog and
   a licence line. Notice how much more seriously review comments arrive at
   _citable_ text.
3. Find one thing in this book that is wrong about _your_ stack, and write it
   up as the book would want: chapter path, claim, counterexample, proposed
   amendment. That's an EPSILON-879-shaped comment, and it works on most
   engineering books too.
