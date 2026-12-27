---
id: wording
title: Words we do not use
version: 1
status: active
owner: Nathaniel Houk
effective_date: 2026-12-27
supersedes: null
---

# Words we do not use

## Credits

Do not call money, usage, allowances or rewards "credits". Say the amount in dollars, or say "usage".

This covers everything we write: apps, sites, docs, emails, agent replies, new API names, code, comments and tickets. It covers translations too, such as "Guthaben" or "tegoed" used as a unit. It also covers other companies' products: our label says "Copilot usage", whatever Copilot calls it.

| Instead of               | Write                       |
| ------------------------ | --------------------------- |
| 9 credits                | $0.09                       |
| 100 free credits a month | $1.00 of free usage a month |
| Credit balance           | Balance                     |
| Out of credits           | Your balance is used up     |
| Copilot AI credits       | Copilot usage               |
| Rate-limit reset credit  | Rate-limit reset            |

These uses are fine:

- the people credited on music, film or artwork
- crediting a person or source, including "Made with ❤️ by Epsilon"
- credit cards, and "credit" in accounting, tax or law
- technical flow control, such as a send window

A name that customers or other systems already depend on, such as an API error code or a database column, stays until its replacement has shipped. Do not add new ones. Do not edit old decision records or past migrations.

## The check

`organizations/brand/check-wording.mjs` reads the lines a pull request adds and points out likely mistakes. It misses some, and it does not read translations, so reviewers still look. If a line is right as it is, add `wording-ok: <reason>` to it.
