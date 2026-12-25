# OpenAPI specs

One spec file per public EpsilonKit HTTP API, YAML or JSON:

- `gateway.<yaml|yml|json>` — the EpsilonKit gateway API
- `epsilokit-id.<yaml|yml|json>` — EpsilonKit ID (sign-in / OAuth) API

The docs site (`docs/site`) renders these at `https://docs.epsilonkit.co/docs/reference/...`
with a self-hosted Scalar viewer. Registered API ids live in
`docs/site/src/lib/openapi-apis.ts`; adding an entry there and dropping the
spec file in this directory is all it takes — pages for registered APIs without
a spec render a placeholder until the file lands.

`pnpm check:openapi` (in `docs/site`) validates every file here as OpenAPI 3.x
and fails on malformed specs.
