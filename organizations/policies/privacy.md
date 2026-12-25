---
id: privacy
title: Privacy and end-to-end encryption
version: 1
status: active
owner: Nathaniel Houk
effective_date: 2026-12-25
supersedes: null
---

# Privacy and end-to-end encryption

We are living in 1984. Surveillance is normalised, "free" products pay for themselves with personal data, and most clouds hold the keys to their customers' content. Epsilon is the opposite. This policy binds every product, service and internal system we build. The engineering standard that enforces it is [docs/privacy-engineering.md](../../docs/privacy-engineering.md).

## End-to-end encryption wherever possible

Where content belongs to users, users hold the keys and we cannot read it. This covers, at minimum:

- **User-to-user messages**: Afterhour DMs and any messaging between users.
- **Private notes**: personal notes and drafts the user marks private.
- **File storage**: stored files, encrypted before upload.
- **Agent-to-agent traffic across tenants**: when an agent working for one customer talks to another tenant's agent or service, the payload travels end-to-end encrypted. Our relays route ciphertext only.

Zero-knowledge means the server is architecturally unable to decrypt: not "pledged not to", not "access is logged". If a feature needs us to hold plaintext or keys, redesign it so it doesn't, or the data does not go there. Everything else — content we originate or must process server-side — is encrypted in transit (TLS 1.3) and at rest.

## Key management

- Keys are generated on the user's devices and never leave them by default.
- Every user has their own key pair. No product-wide secrets, no master key.
- No escrow by default. Recovery exists only when a user explicitly chooses it, and it is itself zero-knowledge (user-chosen guardians or an encrypted backup blob we only store).
- Rotation, revocation and device removal are user-initiated and work without our cooperation.

## Metadata minimisation

- No unnecessary logs: no contents, filenames, search terms or conversation text; minimised, allowlisted fields; short retention.
- No third-party analytics with personal data. Analytics stay cookieless and pseudonymous, matching how Afterhour and our sites already count usage.
- No ads. No trackers. No fingerprinting.

## EU residency and GDPR

Customer personal data lives in the EU, primary region the Netherlands. GDPR is met by design, not paperwork: lawful basis, purpose limitation and minimisation are decided at architecture time. Users get a one-click export in open formats, including their own keys, and deletion that really deletes content, ciphertext and derived records in a bounded window.

## You can leave

Every core service stays self-hostable, and self-hosted installs are first-class. Afterhour and its successors are designed to federate, so a customer can run their own server and still talk to the ecosystem. Export formats are documented so a customer can migrate to a competitor or their own box without our help.

## Transparency and verifiable audit

We publish a transparency report (what requests we receive, what we could hand over, what is E2EE and therefore unreadable by us) and a current security page. Commitments customers must trust are made verifiable without trusting us: policy versions, release manifests and the hash-chained audit logs of security-relevant events are anchored with [OpenTimestamps](https://opentimestamps.org), so anyone can prove a record existed at a stated time and was never altered or backdated.

## The line: our agents in full, customer content never

Two commitments meet here and do not conflict, because they cover different ground:

- **We record our own company agents in full.** Agents acting under Epsilon accounts on Epsilon infrastructure have every reasoning trace, thought and communication captured and stored safely (EPSILON-891). Internal accountability demands it.
- **We can never read customers' E2E content.** Our systems do not hold the keys, so the internal record physically cannot contain customer plaintext. An agent running inside a customer's tenant belongs to that tenant: its traces are customer data, encrypted to the tenant, excluded from the internal record.

If an observability request would need customer E2EE content decrypted, the answer is no: the request is logged, the content is not. Full internal accountability, absolute external confidentiality.

---

Set by the owner, Nate Houk, on 2026-12-25 (asked by Nate via Pepper Quill, EPSILON-920). Enforcement points are in the [privacy engineering standard](../../docs/privacy-engineering.md).
