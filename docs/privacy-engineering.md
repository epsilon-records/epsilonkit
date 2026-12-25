# Privacy engineering standard

The enforcement points for the [privacy policy](../organizations/policies/privacy.md). "Must" is a release gate. The org-policy version is [organizations/policies/privacy.md](../organizations/policies/privacy.md).

## Zero-knowledge surfaces

A surface is E2EE-class if it carries user-owned content: Afterhour DMs, private notes, file storage, and agent-to-agent payloads crossing tenants.

- Crypto runs in the client. The server routes and stores ciphertext plus only what it needs to deliver (sizes, hints, opaque envelopes).
- Reviewers of an E2EE surface must be able to answer: which byte of user plaintext crosses our server? The answer must be none. Features needing server-side plaintext (search, previews, moderation) move into the client or the surface is not E2EE-class and says so.
- Push notifications and unfurling carry nothing, or client-generated consented payloads. No content in push.
- New surfaces default to E2EE-class. Declaring a surface non-E2EE requires a documented exception approved by the policy owner.

## Crypto baseline

- X25519 key agreement, Ed25519 signatures, ChaCha20-Poly1305 or AES-256-GCM. TLS 1.3 externally (never below 1.2). No bespoke formats or hand-rolled primitives: documented envelopes with test vectors in the repo, versioned.
- Message streams use a double-ratchet or MLS-class protocol: forward secrecy, post-compromise security.
- Files: per-file random data keys, wrapped to the owner, rewrapped to collaborators without re-upload.
- Passphrase-derived keys use Argon2id; never bare hashes.
- Post-quantum follows EPSILON-804: hybrid KEM (X25519 + ML-KEM-768 class) negotiated for new long-lived protocols wherever builds exist.

## Keys and devices

One identity key pair per user per trust domain; devices hold subkeys; the server stores public material only. Device enrollment needs approval from an existing device or an explicit user ceremony; removal revokes and breaks decrypt for future writes. Key backup is off by default; when a user opts into recovery it is zero-knowledge (guardian shares or an encrypted blob we only store). Code that could reconstruct plaintext server-side fails review.

## Verifiable clients

E2EE claims are only as good as the client. Builds are reproducible with published checksums; release manifests are anchored (see OpenTimestamps below). Key fingerprints are user-checkable out of band, and a key change for a known peer interrupts with a visible warning — never silent re-trust.

## Metadata minimisation

- Loggers take an allowlist of fields, enforced at the boundary; CI greps for raw request/prompt/response objects reaching log calls. No contents, free-form user strings, filenames or search terms.
- Application logs are kept at most 30 days unless a security incident extends retention; abuse-defense records are an explicit, documented exception.
- IPs are truncated or hashed at ingestion for analytics and never joined to content tables.
- Analytics follow the cookieless pattern: pseudonymous usage facts, no personal data to third parties. No ad SDKs, no trackers, no fingerprinting, no tracking pixels in email.

## Residency and GDPR mechanics

- Data-plane resources (databases, buckets, queues, backups, indices) are provisioned EU-only; IaC defaults to the Netherlands and CI rejects plans creating personal-data stores outside the EU allowlist.
- Each feature handling personal data carries a short design note: lawful basis, purpose, retention, sub-processors.
- Export: authenticated one-click export, open formats, keys included when the user supplies their passphrase.
- Delete: a tested hard-delete pipeline covering content, ciphertext and derived records with a bounded SLA (target ≤ 30 days including backups); tombstones carry no plaintext.

## Self-host and federation

No feature may depend on a proprietary cloud call a self-hoster cannot redirect or disable; integration tests run against a self-hosted stack. Federation surfaces use open, versioned wire formats with trust resolvable without our server as root. Exit equals export plus documented format plus a tested import path into the self-hosted build.

## The observability line (EPSILON-891)

- Company-agent traces — reasoning, thoughts, comms of agents on Epsilon accounts and infrastructure — are recorded in full in the internal observability plane, under the retention and residency rules above.
- The tenant is the trust boundary. An agent running under a customer tenant's keys is customer-side software: its traces are E2EE customer data and never replicate to the internal plane. The runtime must fail to boot if a company-side trace exporter is enabled under customer tenant keys — a config assertion, not a convention.
- Non-content facts about customer work (job ids, durations, error classes) reach the internal plane only with the tenant's consent recorded in config.
- No admin tooling may exist that could decrypt customer content. If such a key exists anywhere, the architecture is wrong.

## OpenTimestamps audit anchors

Anchor, batch at least daily and on every release: this policy and standard (each version hash), release manifest checksums, and hash-chained audit logs of security-relevant events (key changes, permission grants, policy exceptions). Store `.ots` files next to the artifact and ship verification instructions (`ots-verify`) so a customer can check an anchor without our servers. An audit claim in the transparency report cites its anchor; unanchored claims are labelled promises.

## Review gates

- PRs touching E2EE-class surfaces include a privacy note stating which plaintext crosses which boundary (it must match the policy).
- Crypto changes need a second reviewer and committed test vectors.
- New web dependencies must be tracker-free and cookieless, with no personal-data subprocessor absent a documented basis.

---

Owner: Nathaniel Houk. Set 2026-12-25 (asked by Nate via Pepper Quill, EPSILON-920).
