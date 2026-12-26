# RFC 0001 — Epsilon Method

Draft for review · 26 December 2026 · Language version 0.1 · EPSILON-1068

## Decision

Describe an organization in a versioned .method file. CEO reads it to route work. EpsilonKit validates it. The org chart and handbook derive their reporting lines from the same validated revision. A title never grants access.

## Why

A change of title should preserve identity, history and permissions. A product can provide a conversational interface without becoming a person in the reporting tree. Independent copies of that tree invite drift. A declarative format allows review before any changes take effect.

## v0.1 specification

MUST means required for conformance. The document MUST be a single UTF-8 JSON object. Reject duplicate keys, unknown fields, unsupported versions and nulls. No templates, includes, executable expressions or secrets. Whitespace and object order are insignificant.

Required root fields

- version — exact string "0.1".
- org — stable identifier.
- roles — nonempty object keyed by stable role ID. Each value MUST contain name and title (nonblank strings). Optional reportsTo names one role ID. Optional escalation is either "routine" (default) or "important-only" and governs direct contact with that role.
- interfaces — object keyed by stable interface ID. Each value MUST contain name (nonblank string) and routesTo (role ID). Interfaces cannot hold authority or appear as managers.

All identifiers match ^[a-z][a-z0-9-]{0,62}$. Role and interface IDs MUST be disjoint. Exactly one role has no manager. Every reporting chain MUST terminate there. Reject unknown references, self-links and cycles. Never resolve identity by display name. Keep canonical IDs during migration.

## Execution and safety

Route an interface request to routesTo. Escalate unresolved decisions one manager at a time. An important-only recipient requires explicit importance and rationale. Missing evidence holds the request for review. Existing approval rules remain authoritative, including Nate’s approval of each outgoing email. A routing rule cannot authorize sending or spending.

Proposed CLI

- ceo org validate FILE checks the full document offline. Exit 0 on success, 1 for invalid documents and 2 for invocation or I/O errors. Return stable error codes and JSON pointers without raw values.
- ceo org diff OLD NEW validates both and lists added, removed and modified IDs in lexical order. A title edit is a modification. Changed IDs appear as removal plus addition. No network writes.
- ceo org render FILE emits the reporting tree and separate interface links. Public output requires an explicit reviewed allowlist. No automatic publication.

## Illustrative reduced organization

The IDs below are examples. This is not a replacement for the production roster.

```json
{
  "version": "0.1",
  "org": "epsilon",
  "roles": {
    "owner": { "name": "Nate Houk", "title": "Owner", "escalation": "important-only" },
    "octavia": {
      "name": "Octavia Sterling",
      "title": "President of Epsilon",
      "reportsTo": "owner"
    },
    "pepper": { "name": "Pepper Quill", "title": "Chief of Staff", "reportsTo": "octavia" }
  },
  "interfaces": {
    "ceo": { "name": "CEO by Epsilon", "routesTo": "octavia" }
  }
}
```

## Migration and acceptance

Inventory existing fields and IDs. Block migration on unmapped data. Preserve unrelated roles, bindings and approvals. Compare old and new routing in a read-only trial. Review the diff, generated chart and handbook together. Revert to the prior validated revision if routing differs unexpectedly. No live mutation in v0.1.

Required tests include the example, reordered keys producing an empty diff, title-only change preserving identity, duplicate keys, broken references, cycles, second root, unknown version, interface as manager and routine escalation blocked at the owner. Validate these before adoption. Scheduling, budgets, permission grants and deployment are separate future RFCs.
