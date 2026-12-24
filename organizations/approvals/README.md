# Shared approval gate (RSI item 897)

One shared gate API for gated approval of risky changes, key rotations,
legal/contract actions and strategic decisions. This is a contract plus tests,
not a store and not a UI: the append-only system of record is the audit archive
(items 749/796/797) and the approval channel is the Orca `needs-you --ask` item
plus the orchestration `decision_gate`. EpsilonKit callers use this API behind
both.

- Owner: Octavia Sterling (CEO), RSI programme item 897.
- Status: API contract and tests only. Production enablement waits on item 797.

## Files

| File | What it is |
| --- | --- |
| `gate.mjs` | The shared gate API: request types, evidence, reviewers, expiry, transition rules, the gate, and the two ports (archive and channel). No persistence. |
| `archive-client.mjs` | The one file that talks to the audit archive. Write path is the settled `POST /api/archive/v1/ingest` contract; read-back is a marked stub. Swapping it is a one-file change. |
| `maintenance.mjs` | Scheduled expiry + reminder job. Loads the archive adapter from `EPSILONKIT_ARCHIVE_MODULE`; it refuses to invent an archive. |
| `schema.json` | Wire shape of a request, a decision and the archive ingest event. |
| `gate.test.mjs` | The four acceptance conditions plus the Orca end-to-end path. |
| `archive-client.test.mjs` | The mapping onto the settled archive ingest event. |

## Request types

`destructive-change`, `key-rotation`, `legal-contract`, `strategic-decision`,
`standard`.

Every gated request carries the same evidence and review fields:

- `requestId`, `requestType`, `title`, optional `summary`/`ticket`;
- `change` `{ kind, description, target, amountUsd? }` and a derived
  `changeFingerprint` (sha256 of kind + target + description + amount);
- `why`, `whatChanges`, `blastRadius`, `rollback` (required text);
- `evidenceLinks` (one or more absolute http(s) URLs);
- `requestedBy`, `reviewers` (one or more named reviewers);
- `createdAt`, `expiresAt` (default TTL 72h), optional `supersedes`;
- derived `risk` (`low|medium|high|critical`).

## Transition rules

```
pending --approve--> approved   (terminal)
pending --reject---> rejected   (terminal)
pending --expiry---> expired    (terminal)
```

- Only a `pending` request may be decided.
- An expired or past-expiry request can never be approved.
- The deciding reviewer must be one of the named reviewers.
- `approved`, `rejected` and `expired` are terminal. A rejection or an expiry
  cannot be overridden in place; the replacement is a **new request** that sets
  `supersedes` to the old id. The old record is never touched.
- Approve/reject are append-only records in the archive. There is no update or
  delete path in the API, and the archive contract has none either.

## The gate

`evaluateGate(archive, change, { approvalRequestId, now })`:

- a non-destructive change is allowed;
- a destructive change (deletion, force-push, data-drop, production-migration,
  key-rotation, spend above `DEFAULT_SPEND_LIMIT_USD` = 10000, or `spend-above-limit`)
  is refused unless an **approved** request exists whose `changeFingerprint`
  matches this change exactly and which has not expired.

`assertGateAllowed` is the throwing form for callers before they execute.

## Expiry and reminders

`runMaintenance(archive, { now, leadHours, notify, channel })` appends one
`expiry` record per past-expiry pending request and one `reminder` record per
pending request inside the lead window (default 24h), idempotently. Point the
scheduled job at the archive adapter:

```sh
EPSILONKIT_ARCHIVE_MODULE=./my-archive-adapter.mjs \
  node organizations/approvals/maintenance.mjs --lead-hours 24
```

## Archive mapping (item 749)

The audit archive is the system of record. Its write path is settled and
merged in `epsilon-infrastructure` `audit_archive/openapi.json` (items 749/796;
PR #19 merged at `dc4e784`, security code sign-off at `6ec97a5`):

- base path `/api/archive/v1`; the only writer is the append-only ingest
  service credential (role `ingest`, <= 5 min token, write-only);
- `POST /ingest` body `{ events: [event], health }` returns
  `{ accepted, duplicates, rejected }`; records get server seq +
  `record_hash`/`prev_hash`; no PUT/PATCH/DELETE;
- event requires `source`, `source_ref`, `channel`, `kind`, `occurred_at`,
  `dedupe` (sha256), `class`, `position`, and `blocks`.

Gate records map to `kind`s `approval_request`, `approval_decision`,
`approval_reminder`, `approval_expiry` on `channel: approval`, source
`epsilonkit-approval-gate`. Our `requestId` is the record's `source_ref`; the
`kind` carries the action. Approvals are ordinary message records (`class:
standard`), never sensitive-reasoning, so a decision is readable without an
owner/auditor step-up. The evidence is in an `event` block and
`item_id`/`items` link back to the Orca item.

### Read-back (still stubbed until item 797 enables the console)

The gate holds **no archive read token and no viewer or auditor grant**. Ingest
stays write-only. Read-back goes through the EpsilonKit audit console surface
(or the approved server-side proxy), which holds the scoped viewer session
server-side; `archive-client.mjs` only calls that surface (`readSurface`).

There is **no dedicated approval read endpoint and no `source_ref` filter** in
the published OpenAPI yet. Infrastructure is documenting an additive
`source_ref` filter before the console freeze. Until it exists the stub:

- calls `GET /api/archive/v1/messages/search` with `channel=approval` and
  `kind=approval_<action>` as the base;
- over a **bounded `since` window** (default 30 days) and a bounded page cap;
- then matches `source_ref` **client-side** (never free-text `q`, which is for
  human search and is not an exact-key contract).

This is explicitly **not a complete scan**: a record older than the window or
past the page cap is not returned. The returned array carries a non-enumerable
`readBack` object with `complete: false`, `exactSourceRefFilter: false`,
`truncated`, and the window, so no caller can mistake it for a full scan.

### Integrity, not coverage

`head` comes from `integrity.seq` in our own ingest response and the
search/envelope `integrity {seq, record_hash, prev_hash}` — **not `/coverage`**,
which is a capture-coverage and health check. `GET /integrity/verify` is how a
window gets proven when proof is needed; the client exposes
`verifyIntegrity({fromSeq, toSeq})` through the console surface.

### Remaining assumptions (flagged, not invented)

1. **`source_ref` filter.** Assumed additive, to be documented in the OpenAPI
   before the console freeze; until then the bounded window plus client-side
   matching above, never presented as complete.
2. **Console read path.** Assumed the EpsilonKit audit console (or approved
   server-side proxy) exposes a scoped viewer search and an integrity verify;
   the exact surface shape is the stub in `archive-client.mjs`.
3. **Append-only writes.** Assumes `POST /ingest` is append-only and idempotent
   by `dedupe`; the archive is authoritative, so a decision not in the archive
   does not count.
4. **Ids.** The archive assigns `rec_*` ids; the gate keys on its own
   `requestId` in `source_ref`, not the archive id.

Production deployment, retention, KMS/WORM and separate Unix users are item
797 and are **not** done; the client is written but not enabled.

## What is wired end to end

The smallest caller: the Orca channel. `createOrcaChannel({ run })` maps the
channel port onto `orca item needs-you --ask` and reads the decision from
`orca orchestration check --json`; `approveViaChannel` reads that decision and
records it through the gate. `gate.test.mjs` proves submit -> ask -> read
decision -> append decision -> gate allows, with an injected runner.

Not built here (adapters, by design):

- the EpsilonKit GUI control plane inbox (item 746) consumes the same API;
- the remediation path approval gates (items 736/887) call the same API;
- key rotation (item 737) is accepted only as a request type and gated, not
  implemented.

## Test

```sh
node --test organizations/approvals/gate.test.mjs
node --test organizations/approvals/archive-client.test.mjs
```
