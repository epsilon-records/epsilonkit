# Ecosystem Organization-as-Code registry

`organizations/rsi.json` is the canonical registry for EpsilonKit organizations and their properties. It is validated by `organizations/schema.json` and the dependency-free validator in `organizations/registry.mjs`.

## Current seed

- Organization `rsi` (kind `organization`) with optional `home_url` set to `https://madebyepsilon.com/`.
- Properties for the Epsilon products, including repo, URL, domain and status.

## CLI

```sh
node organizations/registry.mjs validate
node organizations/registry.mjs list
node organizations/registry.mjs show rsi
node organizations/registry.mjs create acme-labs --name 'Acme Labs' --kind team --home-url https://acme.example/
node organizations/registry.mjs update rsi --home-url https://madebyepsilon.com/
node organizations/registry.mjs add-property rsi acme-kit --name AcmeKit --type api --url https://acme.example/ --repo acme/acme-kit --domain acme.example --status active
node organizations/registry.mjs update-property rsi acme-kit --status prelaunch
node organizations/registry.mjs export > ecosystem.json
```

Set `EPSILONKIT_ORGANIZATIONS_FILE` to use another registry file. Every mutation validates the whole registry, writes atomically, and appends an auditable event to `organizations/sync-events.jsonl` (ignored by git or reviewable before commit).

## Adding a new organization, repo or property

1. Add/edit the entry in `organizations/rsi.json` directly or through the CLI commands above.
2. Run `node --test organizations/registry.test.mjs` and `node organizations/registry.mjs validate`.
3. Commit the registry change in a PR. The `Organization registry` workflow validates PRs and, on `main`, dispatches `ecosystem-registry-updated` to the website repo when the `ECOSYSTEM_SYNC_TOKEN` secret is configured.
4. For a manual sync, run `node organizations/registry.mjs export > ecosystem.json` and copy/PR that generated file into the website repo (or trigger its Netlify rebuild after merge).

## EpsilonKit API/hook path

EpsilonKit integrations that create an organization, repo or property should call the same `createOrganization`, `addProperty` and `updateOrganization` functions from `organizations/registry.mjs` (or invoke the CLI), then publish the resulting registry change. Do not write secrets or arbitrary files; the registry validates ids, URLs, duplicates and unknown fields before saving.

## Required secrets / permissions

- `ECOSYSTEM_SYNC_TOKEN`: optional GitHub token (fine-grained PAT or GitHub App token) with contents:read and actions:write/dispatch permission on the target website repo. Without it, the workflow validates only and the change stays auditable in the PR.
- Netlify deploys from the website repo's default branch; no deploy token is stored in EpsilonKit.

## Policies

Bot setup policies live in `organizations/policies/` and are indexed from [BOT_POLICIES.md](../BOT_POLICIES.md).

## Approvals

The shared approval gate for risky changes, key rotations, legal/contract actions and strategic decisions lives in [organizations/approvals](approvals/README.md). It is an API contract: the append-only system of record is the audit archive (items 749/796/797) and the approval channel is the Orca `needs-you --ask` item plus orchestration `decision_gate`. See the approvals README for the request types, transition rules and archive assumptions.
