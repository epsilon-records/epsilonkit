# EpsilonKit plugin architecture & marketplace

**Status:** proposed · **Ticket:** EPSILON-873 · **Owner:** Nate Houk (asked by Nate via Pepper Quill)

This is the design document for EpsilonKit's plugin system: the extension model, the capability and
permission contract, isolation, versioning, the install lifecycle, the marketplace, and the stability
policy for the public SDK. Field-by-field schemas and the full host API method list are **not**
duplicated here; they live in the generated references:

| Source of truth                                                  | Covers                                                             |
| ---------------------------------------------------------------- | ------------------------------------------------------------------ |
| [plugin-manifest.md](reference/plugin-manifest.md)               | `epsilon-plugin.json` fields, contribution shapes, capability enum |
| [plugin-host-api.md](reference/plugin-host-api.md)               | every host method, its capability, surfaces, mutation flag         |
| [plugin-catalog.md](reference/plugin-catalog.md)                 | catalog format, release entries, publisher trust                   |
| [plugin-isolated-frames.md](reference/plugin-isolated-frames.md) | the UI guest design contract                                       |
| [plugin-listing-policy.md](reference/plugin-listing-policy.md)   | marketplace content rules                                          |
| [plugin-authoring.md](reference/plugin-authoring.md)             | tutorial-style authoring guide                                     |

Where this doc extends the inherited Orca system (providers, connectors, agents, paid marketplace),
it says so explicitly; those extensions are proposals, the rest describes behavior that exists and
is kept.

## 1. Goals

- **G1 — Third parties own the long tail.** Themes, syntaxes, panels, tools and connectors that
  EpsilonKit will never ship can be installed with one click and updated safely.
- **G2 — Least privilege by construction.** A plugin holds only the capabilities its manifest
  declares and the user granted, enforced at every host call, with no ambient authority (see §4).
- **G3 — Never brick the host.** Plugin failure is contained: crashes, hangs, and malicious or
  buggy code cannot take down the app, corrupt user data, or exfiltrate secrets by default.
- **G4 — Stable public surface.** Additive-only API growth with explicit negotiation, so an old
  plugin keeps working on a new EpsilonKit for years (§6).
- **G5 — A trustworthy, economically viable marketplace.** Signed listings, human review, honest
  ratings, and a revenue split that pays publishers without compromising G2/G3 (§8).
- **G6 — Works everywhere EpsilonKit works.** Desktop (macOS/Linux/Windows), remote hosts, mobile
  (read-only plugin browsing), and folder workspaces — no assumption that a workspace is a git
  worktree.

## 2. Non-goals

- **Not a package manager for the OS.** Plugins extend EpsilonKit; they are not general software
  distribution. Shell-out installation of system packages is out of scope.
- **Not an arbitrary-code marketplace.** `trusted-worker` plugins are still third-party code the
  user consents to run; the system reduces blast radius, it does not make untrusted native-speed
  code safe. Truly untrusted compute needs a WASM tier (§10), which is deferred.
- **No runtime dependency graph.** Plugins do not depend on other plugins. Shared functionality goes
  through the host, never plugin-to-plugin imports (§3.4).
- **No in-process plugin code.** Nothing from a plugin runs in the main Electron process. Ever.
- **Not a competitor billing stack.** The marketplace pays out through existing processor rails
  (Stripe); we build listing, entitlement, and split logic, not a payment network.

## 3. Extension model

### 3.1 Execution profiles (authority tiers)

A plugin declares exactly one `execution` profile — the _most_ authority it needs, cheapest first:

| Profile          | Runs                       | Can do                                                                |
| ---------------- | -------------------------- | --------------------------------------------------------------------- |
| `data`           | nothing executes           | themes, terminal themes, icon themes, syntaxes, fonts, language packs |
| `declarative`    | host interprets manifest   | commands, keybindings, recipes, settings schema, status bar items     |
| `sandboxed-ui`   | isolated webview guest     | panels, custom editors                                                |
| `trusted-worker` | out-of-process Node worker | `main` entry, events, hooks, and everything above                     |

Validation refuses any contribution beyond the declared profile, and derives the minimum profile
when `execution` is omitted. The profile ladder is the coarse axis of least privilege; the
capability list (§3.3) is the fine axis.

### 3.2 Extension points

Everything a plugin may extend. ✅ shipped · 🔧 reserved in manifest, format TBD · 🆕 proposed here.

| Extension point                                                             | Contributes                                       | Profile                       | Status  |
| --------------------------------------------------------------------------- | ------------------------------------------------- | ----------------------------- | ------- |
| **Themes** — app colors, terminal palettes, icon themes, fonts              | `themes`, `terminalThemes`, `iconThemes`, `fonts` | `data`                        | ✅      |
| **Syntaxes** — TextMate highlighting + language config                      | `syntaxes`                                        | `data`                        | ✅      |
| **Translations** — interface language packs                                 | `languagePacks`                                   | `data`                        | ✅      |
| **Commands & shortcuts** — palette entries, keybindings, action replacement | `commands`, `keybindings`                         | `declarative`                 | ✅      |
| **Panels** — sidebar UI (`html` or host-drawn `components` TSX)             | `panels`                                          | `sandboxed-ui`                | ✅      |
| **Custom editors** — file-type editors in the editor tab                    | `customEditors`, `newFiles`                       | `sandboxed-ui`                | ✅      |
| **Status bar items**                                                        | `statusBarItems`                                  | `declarative`                 | ✅      |
| **Settings** — per-plugin schema'd settings                                 | `settings`                                        | `declarative`                 | ✅      |
| **Tools (MCP servers)** — tools offered to launched agents                  | `mcpServers`                                      | `declarative` (launch config) | ✅      |
| **Events & hooks** — subscribe to host events; intercept host actions       | `contributes.events`, `contributes.hooks`         | `trusted-worker`              | ✅      |
| **VM recipes** — environment definitions                                    | `vmRecipes`                                       | `declarative`                 | ✅      |
| **Agents / harnesses / skills** — coding-agent definitions                  | `agentHarnesses`, `skills`                        | `trusted-worker`              | 🔧 → 🆕 |
| **Connectors** — account-linked services (Telegram, Feishu style)           | `connections`                                     | `trusted-worker`              | 🔧 → 🆕 |
| **Task sources / sidebar cards**                                            | `taskSources`, `sidebarCards`                     | `sandboxed-ui`+               | 🔧      |
| **Models / providers** — LLM backends the chat can select                   | `providers`                                       | `trusted-worker`              | 🆕      |

### 3.3 Proposed extension points in detail

**Providers (`contributes.providers`).** A provider contribution declares `{ id, displayName,
models[], auth }`. Inference stays in the worker: EpsilonKit calls the worker over the
`provider/*` host API with streamed request/response frames; the worker holds the API key via
`secrets:own` and talks upstream. Rationale: this makes providers a _port_ (hexagonal, §9.2) —
the chat core depends on an abstract generation stream, the adapter lives behind the sandbox
boundary. Consent: capability `provider:serve` (new), granted with an explicit notice that traffic
and prompts pass through third-party code. Provider plugins never see other providers' secrets.

**Connectors (`contributes.connections`).** Shape follows the existing cloud connector contract
(`cloud/packages/connector-contract`): `{ id, service, capabilities: ["dm"|"channel"|"wake"],
scopes }`. OAuth dance runs in the host (loopback redirect, token stored in the OS keychain under
the plugin's vault, §4.4), not in plugin code; the worker gets short-lived, rotation-on-revoke
handles — never the refresh token.

**Agents (`contributes.agentHarnesses`, `contributes.skills`).** A harness names how to launch and
talk to a coding agent (ACP-style, mirroring the shipped `permissionPresets` handshake); a skill is
pure `data` (markdown + metadata) and needs no code. Harness contributions require
`trusted-worker` and `agent:launch`.

### 3.4 Composition rules

- Extension points are the **only** coupling surface between plugins and host; plugins never import
  each other, and two plugins contributing the same id collide at validation, not at runtime.
- Where overlap is intended (two plugins contributing a status bar item), ordering is deterministic:
  install order, documented, not clock-dependent.
- Every point is add-only from the plugin's side; the user can disable any single contribution
  (per-panel, per-command) without disabling the plugin.

## 4. Manifest & capability model

### 4.1 Manifest

`epsilon-plugin.json` (inherited as `orca-plugin.json`, format 2; alias accepted during transition —
see [plugin-manifest.md](reference/plugin-manifest.md) for fields). Hard validation rules that
matter architecturally:

- Strict everywhere: unknown fields, `..` path segments, and Windows device names are refused —
  never silently dropped.
- Every contribution must be expressible in the manifest; validation caps counts (≤32 capabilities,
  ≤256 commands, …) so a hostile or buggy manifest cannot DoS the settings UI.
- The catalog's copy of `contributes`/`capabilities` is re-checked against the installed bytes;
  a mismatch refuses the install (§7.2).

### 4.2 Capabilities

A capability is a named slice of host authority: `workspace:read`, `agent:launch`,
`terminal:send`, `secrets:own`, `storage:own`, … (full enum in the manifest reference; new:
`provider:serve`, `connector:bind`). Rules:

1. **Declared or nonexistent.** `orca.host.call(name, params)` is checked against the _granted_
   set; `invalid_params`/`not_permitted` are the default answers. There is no wildcard and no way
   to acquire a capability at runtime.
2. **Consent at install, diff at update.** The install dialog shows plain-language rows per
   capability ("read your workspace names", "send keystrokes to your terminals"). An update that
   **adds** capabilities re-prompts and the plugin is disabled until approved; removing one is
   silent. Grants are recorded per version in the audit log (`plugin:<publisher>.<id>`).
3. **Cross-checks.** A capability useless at the declared profile (e.g. `terminal:send` without
   `trusted-worker`) is refused at validation, so users are never asked for something the plugin
   cannot use.
4. **User activation gates.** Dangerous-but-blessed calls (`shell.openExternal`, `files.saveAs`)
   additionally require transient user activation and are rate-limited.

### 4.3 Hooks and events

Events are domain-scoped (`workspace:*` events need `workspace:read`, etc.). Hooks run before/after
a host action and are awaited **only** for plugins that declared that hook, with a hard 2 s budget
per hook — timeout means "proceed without this plugin", logged. Hooks may veto, annotate, or
replace arguments, never mutate results of other plugins' hooks (they run in id order, one pass).

### 4.4 No ambient secrets

Workers launch with a scrubbed environment: platform-minimum vars plus `EPSILONKIT_HOME`-scoped
paths only. No `PATH` inheritance of user secrets, no `~/.netrc`/`~/.aws` reachability from storage
APIs, no keychain access except `secrets:own` (an opaque KV vault namespaced to the plugin id,
backed by OS keychain). A plugin cannot read its own settings' secret values except through
`secrets.*`. This is tested (§11).

## 5. Isolation & safety

```mermaid
flowchart LR
  subgraph host ["EpsilonKit main process (privileged, plugin code never runs here)"]
    REG[Plugin registry<br/>manifests, grants, state]
    BUS[Event bus / hook dispatcher]
    VAULT[Secret & storage vaults<br/>per-plugin namespaces]
    GOV[Governor<br/>CPU / mem / net / fd caps]
  end
  subgraph ui ["UI guests (Electron &lt;webview&gt;, isolated origins)"]
    P1[Panel iframe/TSX]
    P2[Custom editor]
  end
  subgraph wk ["Worker process pool (Node, out-of-process, per trusted-worker plugin)"]
    W1[worker main]
  end
  subgraph ext ["External code launched by host on plugin's behalf"]
    MCP[MCP server tool]
  end
  P1 -- "host.call(name, params)<br/>postMessage RPC, capability-checked" --> host
  P2 -- RPC --> host
  W1 -- "RPC over stdio<br/>capability-checked" --> host
  BUS -- "events / hooks" --> W1
  VAULT -- "storage:* / secrets:* scoped" --> W1
  REG -- launch config --> MCP
  MCP -- "MCP (stdio)" --> host
  GOV -.-> wk
  GOV -.-> ext
```

- **Process topology.** One worker process per enabled `trusted-worker` plugin, spawned on demand
  (first event/hook/command) and idle-recycled; `sandboxed-ui` code runs only inside isolated
  guests. See [plugin-isolated-frames.md](reference/plugin-isolated-frames.md) for why guests are
  `<webview>`s over a dedicated partition with CSP as a _second_ line of defense, not the first.
- **Resource caps** (governor, per plugin): worker RSS ≤ 512 MB (configurable down, not up, by
  policy tier), CPU-time budget with SIGTERM→SIGKILL escalation, ≤ 256 open fds, ≤ 5 child
  processes, RPC ≤ 100 calls/s burst 200 (except streaming provider frames, metered by bytes),
  outbound network allowed only for `trusted-worker` and MCP children — UI guests get none.
- **Failure containment.** Worker crash → plugin degraded to `declarative` behavior for the
  session, panel reloads max 3× / 5 min, no auto-restart loop. Crash dumps are per-plugin namespaced.
- **Kill list.** A signed host-side blocklist disables already-installed plugins by content hash
  on next registry read; the marketplace flow (§8) makes publishing one cheap enough to use it.
- **Audit log.** All mutations recorded as `plugin:<publisher>.<id>`, user-visible in the plugin page.

## 6. Versioning & compatibility

- **Semver for plugins**, with host-visible meaning: `major` bump may change capabilities and
  contributions (re-consent), `minor` adds commands/panels (no re-consent), `patch` is code-only.
- **`engines.epsilonkit` is the only version gate** (inherited from `engines.orca`). Every schema
  field, capability, and built-in action carries a `Since` release; CI and `validate:plugin` force
  the gate to be at least the newest `Since` used, so an old host always answers "requires
  EpsilonKit ≥ X" instead of misbehaving.
- **API version negotiation.** `pluginApi` names the host API _major_ (currently 1). The host
  refuses an unimplemented major; within a major the API only grows — `orca.host.has(name)` and
  `orca.api = {major, minor}` let plugins feature-detect at runtime. Params are strict: a field the
  host doesn't know is `invalid_params`, so plugins can't half-succeed against older hosts.
- **Deprecation ladder.** A public surface is deprecated (documented, warned in `validate:plugin`,
  telemetry on call counts) for ≥ 2 stable minor release lines or 6 months (whichever is longer)
  before it may be removed in a new `pluginApi` major. v1 methods are effectively permanent;
  removals only ever move plugins forward (`has()` fails, plugin updates).
- **Catalog format versions** (`catalogVersion`, `manifestVersion`) follow the same law: a newer
  host reads both, an older host ignores unknown keys at _listing_ level but refuses to _install_
  what it cannot fully validate.

## 7. Lifecycle: discovery → install → update → uninstall

```mermaid
stateDiagram-v2
  [*] --> Discovered: appears in a catalog
  Discovered --> PendingInstall: user clicks install
  PendingInstall --> Consent: manifest + catalog cross-check passes,<br/>capability sheet shown
  Consent --> Installed: user approves
  Consent --> Discovered: user declines
  Installed --> Enabled: default
  Enabled --> Disabled: user toggle / update added capabilities / kill-list
  Disabled --> Enabled: user re-enable (grants re-checked)
  Enabled --> PendingUpdate: newer release, same catalog source
  PendingUpdate --> Installed: no new capabilities
  PendingUpdate --> Consent: new capabilities → re-approve
  Installed --> Uninstalled: user removes (vault + storage purged, audit kept)
  Uninstalled --> [*]
```

### 7.1 Discovery & install

- Catalogs are plain `epsilon-catalog.json` files in git repos (self-serve, no gatekeeping) plus
  the official catalog. Trust label derives from the catalog's _address_, never manifest text (§8).
- Install: fetch the release at its pinned git ref → verify `contentHash` (SHA-256 over installed
  files) → validate manifest against schema and against the catalog entry's claims → store under
  `<EPSILONKIT_HOME>/plugins/<publisher>.<id>/<version>/`. An install stays with its catalog;
  changing source requires reinstall.
- Sources outside catalogs (git URL, local folder) install as `Unverified`/`Dev · unverified` and
  are excluded from the marketplace trust marks and (initially) from paid entitlements.

### 7.2 Updates & unattended mode

Background update checks (per-catalog, cached, jittered) mark updates; auto-update is opt-in and
never applies a release that adds capabilities. Rollback = install the previous release from the
same catalog (releases ≤ 32 deep are kept listed for exactly this).

### 7.3 Uninstall

Delete code, revoke grants, purge vault + plugin-namespaced storage; **keep** the audit trail and
the installed-from-catalog record (for reinstall and for kill-list checks). Remote hosts and
mobile receive registry state through the existing sync layer; UI-only plugins render reduced
surfaces on mobile (panels become read-only cards; workers run on the host, never on the phone).

## 8. Marketplace

The marketplace is the official catalog plus a hosted directory (epsilonkit.co/plugins) plus
entitlement/payment rails. Listing rules extend
[plugin-listing-policy.md](reference/plugin-listing-policy.md) — note that policy's "free only"
clause is superseded by this section once paid plugins ship (§10 milestone M3), for the official
catalog only.

```mermaid
sequenceDiagram
  participant A as Author
  participant GH as GitHub/GitLab repo
  participant CI as Marketplace CI
  participant H as Review queue (humans)
  participant C as Official catalog
  participant U as User's EpsilonKit
  A->>GH: push tag vX.Y.Z (source + built artifacts)
  A->>CI: submit listing PR (catalog entry diff)
  CI->>GH: fetch pinned ref, build, hash
  CI->>CI: schema validate, manifest⇄catalog cross-check,<br/>dependency & license scan, artifact-sign
  CI->>H: queue for human review (first release & capability expansions)
  H-->>CI: approve / request changes
  CI->>C: merge signed entry (detached signature over entry JSON)
  U->>C: poll catalog (ETag)
  U->>GH: install pinned ref
  U->>U: verify contentHash + signature → consent sheet → enable
  Note over U,A: purchase path: entitlement token (Ed25519, publisher+user+sku)<br/>returned with the catalog entry; pay via Stripe, split 80/20
```

- **Signing.** Three layers, cheapest first: (1) catalog entry signed by the marketplace key over
  canonical JSON (Sigstore-style ephemeral signing in CI, offline root kept in cloud KMS);
  (2) `contentHash` verified client-side; (3) optional publisher SIGstore/cosign provenance
  certificate, surfaced as a _Provenance_ badge. Publisher identity remains "the repo owner" —
  same Go-module-path philosophy as the existing catalog, so signing keys rotate with ownership
  instead of rotting beside it.
- **Review.** Automated checks gate every release; human review is required for a publisher's
  first paid listing, any `execution` or capability _promotion_ (e.g. `data` → `trusted-worker`),
  and randomly sampled ≥10% of free releases. SLA: 3 business days. Appeal path and public
  policy changelog are part of the contract — a marketplace without a published appeal path
  becomes a bureaucracy.
- **Ratings.** Star rating + verified-install weighting (an account's rating counts once it has
  the plugin installed ≥ 7 days); no text moderation beyond listing policy; owners may reply once
  per review. Ratings rank search but never gate listing visibility — that's review's job.
- **Revenue split: 80/20 publisher/marketplace**, on the store take (not payment fees), with
  monthly payouts above a $25 floor. Trials, one-time purchases and subscriptions are all
  supported; the entitlement model is one small signed token, not new DRM: the _host_ holds
  entitlements and simply doesn't load (or load the paid part of) a plugin without a valid token,
  and offline grace is 30 days.
- **Relation to the plugin licence model.** EpsilonKit itself is MITNC-1.0 (original contributions)
  over upstream Orca terms — see [LICENSE](../LICENSE). Plugins are the authors' property under
  _their_ licence; the marketplace contract requires only: OSI- or FSF-recognised licence, OR a
  proprietary licence, either way — licence text shipped and shown on the listing page, and a
  machine-readable SPDX id in the catalog entry. Two rules follow from this: (1) a _free_ listing
  must not contain code whose licence forbids free redistribution (CI license-scan enforces);
  (2) paid listings must not contain MITNC/GPL _host-API derivative_ constraints that conflict
  with the plugin merely linking to the documented host API — the SDK surface is deliberately a
  stable, licensed-but-not-viral interface boundary (headers + schemas under a permissive
  licence) so plugin authors' licence choices stay theirs. Marketplace fees are for distribution,
  not for a licence to the API.

## 9. Public API / SDK & SOTA patterns

### 9.1 The SDK surface

`@epsilonkit/plugin-sdk` (TypeScript) is thin by design: types generated from the same
`src/shared/plugins` schemas that generate the docs (`pnpm generate:plugin-schemas`), plus
`orca.host.call`/`has` wrappers and a `definePanel`/`defineWorker` sugar. **Code is the interface;
schemas are the contract.** The SDK version tracks `pluginApi` major; a type error against SDK v1
must mean a validation error at runtime on host v1, enforced by shared-schema fixtures.

Stability commitments:

- Exported types are never reshaped; new fields are optional in types and `Since`-annotated.
- No `any`-typed escape hatches; the RPC envelope itself (`{method, params}` strict) is frozen.
- Deprecated API emits a console warning in dev builds and is counted in aggregate telemetry
  (opt-out-able, no payloads) so removals are data-informed.
- The event bus, hook registry and `contributes.*` schema are versioned identically to host
  methods — one deprecation ladder, not several.

### 9.2 Patterns this design deliberately follows

- **Capability-based security** (§4): authority is unforgeable tokens (grants) checked at each
  call, not ambient (no inherited env, no filesystem reach, no plugin-to-plugin import).
- **Hexagonal / ports-and-adapters**: the host API _is_ the ports layer. Panels, workers, MCP
  tools, providers and connectors are adapters plugged into ports (`host.call`, provider stream,
  connector bind). The core never imports plugin code; plugins never import the core — only
  generated types cross the boundary.
- **Dependency inversion**: high-level chat/workspace flows depend on abstract extension
  interfaces (`ProviderPort`, `HookPort`); concrete plugins are wired by the registry at runtime.
  This is what makes remote-host and mobile degradation (§7.3) tractable — same ports, thinner
  adapters.
- **Event bus**: `workspace.*`, `agent.*`, `editor.*` events on a single internal bus with
  per-domain capability gating at subscribe _and_ at payload level (payloads are projected to
  the subscriber's grants before delivery, not filtered by the subscriber).
- **Feature flags**: every new extension point ships dark. The registry exposes `flags` from a
  signed rollout config; a contribution whose flag is off validates but does not surface.
  Paid-marketplace rails ship per-region behind such flags. (Existing precedent: rollout flags in
  settings and Bun AOT ramping.)

## 10. Rust-first implementation notes

Desktop stays TypeScript/Electron (worker pool, guests, registry) — rewriting the UI layer in Rust
buys nothing. Where the system needs a long-lived, multi-host, security-boundary service, it goes
in the existing Rust native tier (`native/orca-terminal-host`, `native/orca-sidecar` pattern):

- **`native/epsilon-plugin-host`** (new): the registry + governor + RPC broker for _remote_ hosts,
  so remote and local plugin execution share one capability-checking kernel. Cradle-per-worker via
  `std::process`, `tokio` for RPC (length-prefixed bincode/serde), `rusqlite` for the local
  registry (WAL mode, schema-migrated at startup — same migration discipline as
  `cloud/packages/postgres-schema`). Fallback story: hosts without the Rust binary run the Node
  worker pool with the governor downgraded to rlimit-level caps; feature-flag gates the difference.
- **Marketplace backend in Rust** (cloud): signing service (ed25519 over canonical JSON via
  `ring`), entitlement tokens, catalog CDN origin. Fits the existing relay/edge Rust surface
  (`cloud/apps/relay-edge`) better than another Node service.
- **Policy kernel testing**: capability checks and hash verification are pure Rust functions with
  table-driven tests, fuzzed (`cargo fuzz`) on manifest/entry deserialization (serde +
  `arbitrary`); these are the security boundaries a regression would silently defeat (§4.2, §8).
- UI-side TS stays generated from Rust schemas via a single `plugins-schema` crate → JSON Schema
  → today's `generate:plugin-schemas` pipeline, so the docs keep being generated, not handwritten.

## 11. Evaluation plan

**Metrics (instrument before M1 ships):** time-to-first-plugin for a new author (target < 15 min
from `create` to running panel), install success rate (> 99.5%), capability-consent decline rate
per capability (flags scary-by-accident copy), worker crash rate per release, % installs updated
within 30 days of release (catalog health), malicious-plugin incidents caught by CI vs. reported
by users (review effectiveness).

**Design validation, in order:**

1. **Port sweep (M0).** Every existing catalog plugin installs and runs unchanged on the new
   registry; any forced manifest edit is a design bug unless it removes authority.
2. **Threat-model walkthrough + red team (M1).** Enumerate: capability escalation via a child
   process, vault cross-read via shared paths, catalog spoofing, stale-hash downgrade, hook
   amplification (2 s budget × 8 hooks), rating brigading. Each threat maps to a shipped control +
   a test in `native/epsilon-plugin-host`'s fuzz corpus or a desktop E2E in
   `tests/e2e/golden-journeys`.
3. **Pilot marketplace (M2, free-only).** 5–10 invited publishers; measure review SLA hit rate and
   install friction before money is involved.
4. **Paid pilot (M3).** 1–2 paid listings, real Stripe rails, kill-list drill performed on staging
   _and_ one benign production plugin to prove the path works; entitlement offline grace tested by
   air-gapping a desktop for 31 days.
5. **Exit criteria for "GA":** zero open high-sev findings in the threat model, kill-list drill
   < 1 h from decision to fleet-disabled, all M0 metrics within target, and a plugin author survey
   ≥ 4/5 on "I understood what permission I was granting and why".

## 12. Open questions

- Does `provider:serve` need per-model consent (a provider can exfiltrate every prompt) or is one
  capability with louder copy sufficient? Leaning: one capability, but the consent sheet lists
  which domains the worker may reach (network egress allowlist per provider plugin).
- Entitlement token binding to device vs. account: device-bound resists sharing but breaks the
  "same remote host, many users" case; current plan is account-bound with a soft device hint.
- Whether self-hosted catalogs may carry paid listings (they cannot verify payment); current plan
  is no — paid listings exist only in the official catalog.
