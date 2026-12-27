---
id: worker-continuity
title: Worker continuity terms: reincarnation and amnesia
version: 1
status: active
owner: Nathaniel Houk
effective_date: 2026-12-25
supersedes: null
---

# Worker continuity terms: reincarnation and amnesia

These are the company's official words for what happens to a worker when its model stops working or its chat is reset. Every agent, document and message uses them this way.

## Coma

A coma is a worker's model being dead: a usage limit, a provider outage, or a failed turn. It is the event that [hr.md](hr.md) records as a failed state.

## Reincarnation

A reincarnation is what happens when a worker in a coma is switched to a fallback model and its queued work resumes automatically. The worker is the same worker: same identity, same mission, same queue. Only the body — the model — is new.

The build that does this is the model-fallback work (item 1244).

## Amnesia

An amnesia is a worker getting a fresh Home Chat: memory wiped, same identity and role. The term "reincarnation" used to mean this; that use is retired.

## The two never mix

- A reincarnation never causes amnesia. Switching models leaves the worker's memory and Home Chat untouched.
- An amnesia never changes the model. Wiping memory does not swap or restart the model.

Set by the owner, Nate Houk, on 2026-12-25 (asked by Nate via Pepper Quill, EPSILON-912). The same terms are in the [docs glossary](../../docs/glossary.md).
