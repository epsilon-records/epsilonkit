# The Epsilon Book — sources and build

This directory is the single source of truth for _Epsilon: The Method, the
Discipline, and the Patterns_ (book epic EPSILON-879; pattern ids are
reserved in the EPSILON-900 band — the 8xx band stays free for tickets).
Everything is plain Markdown with Mermaid fences and front matter (`title`,
`description`) so the same files feed mdBook, the docs site, and the PDF and
EPUB exports.

````text
docs/book/
├── book.toml          # mdBook configuration
├── mermaid-init.js    # renders ```mermaid fences in the mdBook HTML output
├── export.mjs         # PDF (headless Chromium) + EPUB (pandoc) from the mdBook HTML
├── CHANGELOG.md       # book versions (preprint/editions), newest first
└── src/               # the book itself, in reading order (see SUMMARY.md)
````

## Reading it on the web

`pnpm book:sync` (repo root) mirrors `src/*.md` into
`docs/site/content/docs/book/` as MDX so the book renders at
`/docs/book/...` on the docs site. **Commit the sync output**: the site
deploy builds from `docs/site/` alone. The sync converts front matter to the
site schema, rewrites book-relative `.md` links to `/docs/book/...` routes,
turns each ` ```mermaid ` fence into a `<Mermaid />` MDX component
(`docs/site/src/components/docs/Mermaid.tsx`), and regenerates `meta.json`
navigation for the section.

Book pages are normal site pages: `check:seo` demands a unique title and a
40–220-character `description` per chapter, and rejects broken `/docs/...`
links. The sync script fails fast when a chapter violates this, so you find
out locally, not in CI.

## Building locally

```sh
# mdBook HTML (needs mdbook: cargo install --locked mdbook | brew install mdbook)
pnpm book:build           # or: cd docs/book && mdbook build
pnpm book:serve           # live preview while editing chapters

# PDF + EPUB
pnpm book:export          # both; needs mdbook + a headless Chromium; pandoc optional
pnpm book:export -- --pdf-only
```

The export script finds Chromium via `BOOK_CHROME=/path/to/chrome`, common
system names, or the Playwright browser cache (`~/.cache/ms-playwright`).
Artifacts land in `docs/book/dist/` (gitignored): `epsilon-book.pdf` (A4,
diagrams rendered via the CDN Mermaid build under a virtual-time budget) and
`epsilon-book.epub` (pandoc `--toc`, chapter-level splitting; Mermaid
sources embedded — diagram images for EPUB readers are the PDF path's job).

## CI and releases

`.github/workflows/book.yml` runs on PRs that touch the book and **uploads
the PDF, EPUB, and HTML build as workflow artifacts** — every pull request
carries its own rendered copy, which is why no binaries are committed.

Preprint and edition releases are tag-driven:

```sh
git tag epsilon-book-v0.1.0-preprint && git push origin epsilon-book-v0.1.0-preprint
```

The workflow's `release` job builds the artifacts and attaches them to a
GitHub release named after the tag — that release page is the stable, citable
URL for the version. Tags are annotated and the book's `CHANGELOG.md` section
for the version is written before tagging. A Zenodo DOI can be minted against
the release for citation-grade preprints; it is not required for the
preprint's citability (version + date + stable URL + licence are).

## Writing rules for chapters

- One `H1` per file; `title` front matter mirrors it. Front-matter
  `description`: 40–220 characters, unique, and honest about the chapter.
- End every chapter and appendix with an `## Exercises` section (3 items);
  front matter is exempt.
- Diagrams are Mermaid only — no binary images in `src/`. Mermaid syntax
  errors don't fail the build; they render as a visible "Syntax error" box
  in the PDF/HTML artifacts, so review the artifacts, don't just the diff.
- Case-study material must name something a reader can open in
  `epsilon-records/epsilonkit` (`Repo:` lines). Illustrative rather than
  literal anecdotes are labelled _composite_.
- Pattern ids are `EPSILON-9xx`, stable, retired never reused; catalogue
  changes go through EPSILON-879 review.
- After editing chapters: `pnpm book:sync`, commit both trees.
