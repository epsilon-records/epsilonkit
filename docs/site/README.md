# @epsilonkit/docs

This package contains the product documentation and public media intended to
ship alongside EpsilonKit's source code.

Open-source product documentation for [EpsilonKit](https://epsilonkit.co), served at `/docs` on `https://docs.epsilonkit.co`.

This package is a **self-contained Next.js app**. It is intentionally **not** a root monorepo workspace member, so installing Electron app dependencies does not pull Next/fumadocs.

> Note: the product docs under `content/docs/` still describe the shipped
> `orca` CLI because the binary is still named `orca` on macOS/Windows. The CLI
> rename to `eki` is tracked separately (EPSILON-882); docs content will be
> rebranded in that ticket, not here.

## Local development

Use Node.js 24 and the pnpm version pinned in `package.json`. CI reads the
Node.js version from this package's `engines.node` field.

```bash
cd docs/site
pnpm install
pnpm dev
```

Open [http://localhost:3004/docs](http://localhost:3004/docs).

## Linting

Run `pnpm lint` inside this directory. The isolated Oxlint
configuration keeps the native equivalents of the previous Next.js, React,
React hooks and accessibility checks at their existing severities, including
alt text on Next.js `Image` components. Generated Next.js and MDX output is
excluded. Oxlint also reports its default correctness warnings.

## Production build

```bash
cd docs/site
pnpm install
pnpm build
pnpm start
```

`pnpm start` serves the production build on port 3004. Paths:

| Path                      | Purpose                                                                                                   |
| ------------------------- | --------------------------------------------------------------------------------------------------------- |
| `/`                       | Redirects to `/docs`                                                                                      |
| `/robots.txt`             | Blocks crawling on standalone deployment origins (`epsilonkit.co/robots.txt` stays on the marketing zone) |
| `/docs`                   | Docs index                                                                                                |
| `/docs/...`               | Nested doc pages from `content/docs`                                                                      |
| `/docs/reference/...`     | API reference: self-hosted OpenAPI (Scalar) viewer per API, specs live in `docs/openapi/` at repo root    |
| `/docs/search-index.json` | Static index for the in-browser docs search                                                               |
| `/docs/og/...`            | Per-page Open Graph PNG image route (1200×630)                                                            |
| `/docs/sitemap.xml`       | XML sitemap with per-page `lastModified` timestamps                                                       |
| `/docs/llms.txt`          | Structured AI/LLM documentation index                                                                     |
| `/docs/<page>.md`         | Clean Markdown per page (`X-Robots-Tag: noindex, follow`); the docs home is `/docs/index.md`              |
| `/docs/raw/...`           | Backing route for the `.md` URLs                                                                          |

## Layout

- `content/docs/` — MDX pages + `meta.json` navigation
- `brand/` — the EpsilonKit brand kit (`tokens.css` copied from `organizations/brand/` on `main`, `tokens.lock.json`, `check-tokens.mjs`); `pnpm check:brand` verifies the copy
- `docs/openapi/` (repo root) — OpenAPI specs, one file per API (`gateway`, `epsilokit-id`, …); `pnpm check:openapi` validates them and `prebuild` syncs them into this package
- `public/docs/` — docs-only media, logo, and favicon (GIFs, posters, screenshots)
- `src/app/docs/` — fumadocs routes, OG images
- `src/components/` — docs-scoped chrome (header/footer/search), not marketing site

## Media budget & large assets

To prevent binary bloat in the public repository, `pnpm check:media` (enforced in `.github/workflows/docs.yml`) enforces:

- **No video or GIF binaries in `docs/site/public/`** (`.gif`, `.mp4`, `.mov`, `.webm`, etc.). Animated demo clips resolve via `src/lib/demoMedia.mjs` from `NEXT_PUBLIC_DOCS_MEDIA_BASE` (defaulting to the legacy Cloudflare R2 bucket at `https://media.orca.dev/docs` until EpsilonKit mirrors them).
- **250 KB max per static image** under `docs/site/public/` (prefer compressed WebP/AVIF screenshots) and **3 MB total budget** for `docs/site/public/`.
- **Reference integrity**: every `/docs/...` image referenced in `content/docs/**/*.mdx` must exist on disk, and `/whats-new/` or legacy site links are rejected.

## SEO checks & structured data

`pnpm check:seo` (also enforced in CI) verifies every MDX page has a unique `title`, a unique meta `description` (40–220 chars), and zero broken internal `/docs/...` links.

- Every page emits canonical `https://docs.epsilonkit.co/docs/...` URLs, `openGraph` / `twitter` metadata with per-page 1200×630 OG PNGs, `googleBot` large-preview directives, and JSON-LD structured data (`BreadcrumbList`, `TechArticle`, `SoftwareApplication` on `/docs`, and `FAQPage` on `/docs/troubleshooting`).
- `src/app/robots.ts` returns `Disallow: /` on the standalone deployment origin so search engines never duplicate-index the preview host; the canonical `docs.epsilonkit.co` origin is indexed.

## OpenAPI reference

`/docs/reference` hosts self-hosted API references rendered with Scalar
(`@scalar/api-reference-react`, bundled — no CDN or external service). Spec
files live in `docs/openapi/` at the repository root, one file per API
(`gateway.*`, `epsilokit-id.*`, YAML or JSON). `pnpm sync:openapi` (run in
`prebuild`) copies them into `content/openapi/`; pages for registered APIs
without a spec yet render a clear placeholder instead of an empty reference.
`pnpm check:openapi` fails the build when any spec file is not valid OpenAPI
3.x. To register a new API, add a spec file and an entry in
`src/lib/openapi-apis.ts`.

## Updating content

Treat the documentation tree as a deliberate publication boundary. Before
importing source material, review the diff for internal references, credentials,
third-party media rights, and feature/version claims, then copy only approved
pages and assets. Keep the app shell and deployment configuration in this
repository so a docs-only pull request can be reviewed and built independently.

## Same-domain routing

The docs app is a separate Netlify site (`epsilonkit-docs`) served on its own
subdomain `docs.epsilonkit.co`; the marketing site owns `epsilonkit.co`. Because
the docs zone serves the `/docs` path namespace itself, no cross-zone rewrites
are needed. Do not add `basePath: '/docs'` to this app: its route tree and
Fumadocs `baseUrl` already include `/docs`, so doing so would publish
`/docs/docs/...` URLs. If a future deployment needs `basePath`, first move the
route tree to an unprefixed `src/app/[[...slug]]` shape and update every
generated/link URL together.

## Deploy (Netlify)

The site deploys to the Netlify site `epsilonkit-docs` (id
`207f7924-c114-4cb0-a409-efd1a786c41`); the intended production domain is
`docs.epsilonkit.co` (DNS via dnscontrol, owned by Rune). `netlify.toml` pins
install/build and the Netlify Next.js runtime (`@netlify/plugin-nextjs`) so the
search, OG, raw-markdown and llms.txt routes run as server functions.

```bash
cd docs/site
pnpm install
netlify link --id 207f7924-c114-4cb0-a409-efd1a786c41   # once
netlify build
netlify deploy --no-build --prod \
  --dir .netlify/static \
  --functions .netlify/functions-internal
```

`netlify build` runs `pnpm build` and the Next.js runtime plugin, which emits
the deployable bundle: static files in `.netlify/static`, the server handler
function in `.netlify/functions-internal`, and prerendered page/route blobs in
`.netlify/deploy/v1/blobs/deploy`. The deploy command uploads all three (the
CLI picks the blobs up automatically). Do **not** rely on `netlify deploy
--build` alone: its upload step runs after the plugin's `onEnd` swap and ships
the raw `.next` directory without the runtime bundle, which 404s every page.

`.github/workflows/docs.yml` does not run on pull requests. Run the checks
above locally before merging. It intentionally does not deploy PR previews: a
PR-controlled build must not receive hosting credentials. Production deploys
are cut from a stable release tag; see the workflow for the gating rules.

Before redeploying an older tag, or cutting a stable release from an older
branch, check that it contains `public/docs/oauth/client-metadata.json`. The
desktop app signs in to some MCP servers with that address as its identity, so
the document is intentionally **not** rebranded: it must keep being served at
`https://orca.dev/docs/oauth/client-metadata.json` (mirrored to the EpsilonKit
origin) until the app-side identity changes.

## Versioning

`versioning.config.ts` keeps the current unversioned `/docs` URLs stable whilereserving `content/versions/<id>` for future snapshots. Versioned routes are not
live yet; when they are needed, add the corresponding loader/routes and a
version entry. The release workflow can then deploy them without a trigger
change.

## Isolation from the desktop app

- Own `package.json` + `pnpm-lock.yaml` under `docs/site/`
- Not listed in the root `pnpm-workspace.yaml`; its own `pnpm-workspace.yaml` makes it a separate workspace root and holds its pnpm settings, which pnpm 12 ignores under `--ignore-workspace`
- Engineering notes remain in repo-root `docs/` — do not confuse with this package
