# Employee records and hiring

Canonical employee records live in `organizations/employees/employees.json`, validated by `organizations/employees/employees.schema.json` and the dependency-free CLI in `organizations/employees/employees.mjs`. Records are reachable from the GUI, API and CLI, and every mutation appends an auditable event to `employees-events.jsonl`.

Each record has `id`, `firstName`, `middleName?`, `lastName`, `email` (`firstname@madebyepsilon.com`), `bot` (the stable Orca bot UUID; `orcaName` holds the current display name and `legacyBot` the old handle), `role`, `model`, `status` (`candidate|hired|active|paused|departed`), `startedAt`, and optional `reportsTo`/`notes`/`owns`/`leave`/`orcaSessionIds`. `reportsTo` is `Name (Title)`. Each `owns` entry is `{ product, interim? }`, where `product` is the property id from `organizations/rsi.json` if the product is listed there; a product has one owner, and `interim: true` marks a temporary one. Owners are not in `rsi.json` because the website sync rejects unknown fields there. Each `leave` entry is `{ type: "sick" | "vacation", date: "YYYY-MM-DD" }`; a failed agent is recorded as out sick for that day, and sick or vacation days are countable with `countLeaveDays`.

This repository is public, so pay and personal/cast details (pronouns, gender, orientation, household, family, traits, bio) are not stored here. They live in the private `epsilon-organization` repository under `profiles/`, keyed by Orca bot id; validation rejects a `compensation` or `profile` field.

## Failed-state detection

`failed-state.mjs` detects the three failed states from the HR policy (hr.md v4) and records one sick day per agent per calendar day, idempotently. It reuses `addLeaveEntry`/`countLeaveDays` and the auditable event log. See the HR policy for the signal list.

```sh
node organizations/employees/failed-state.mjs sweep --dry-run
node organizations/employees/failed-state.mjs sweep
node organizations/employees/failed-state.mjs sweep --since 2026-12-24
node organizations/employees/failed-state.mjs sweep --employee audiokit --dry-run
```

### Orca identity mapping

Orca dispatch and worker rows identify a supervised worker by the Orca session that created it (`dispatch_contexts.creator_orca_session_id`, `worker_dock_facts.source`), not by the employee's bot UUID. Each employee carries the optional `orcaSessionIds` list of its bot's Orca chat sessions so the sweep attributes those rows to the right employee without `--employee`. `resolveEmployeeId` matches `orcaSessionIds` as well as `id`, `bot`, `orcaName` and `legacyBot`.

Populate the list from the live host, per employee:

```sh
# bot name -> UUID and its session (chat) ids, including closed chats
orca bot list --json
orca bot chats --all --bot '<bot name>' --json
```

Put every returned chat `id` in that employee's `orcaSessionIds`. The values are opaque session UUIDs, so a list is required: a bot can spawn workers from more than one chat. Do not invent ids; if a bot has no chats (or the bot is gone), leave `orcaSessionIds` off that record and the sweep will report those signals as unresolved. Terminal handles are per-worker and ephemeral, so they are not stored.

## CLI

```sh
node organizations/employees/employees.mjs validate
node organizations/employees/employees.mjs list
node organizations/employees/employees.mjs show epsilonkit
node organizations/employees/employees.mjs hire Ada --last-name Lovelace --role Engineer --model 'fable 5.2' --bot 11111111-2222-3333-4444-555555555555
node organizations/employees/employees.mjs update audiokit --orca-session-ids aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee,ffffffff-0000-0000-0000-000000000000
node organizations/employees/employees.mjs update epsilonkit --status active
node organizations/employees/employees.mjs leave epsilonkit --type sick --date 2026-12-24
```

Set `EPSILONKIT_EMPLOYEES_FILE` to use another file. `hire` derives the id and email, applies model defaults from `organizations/policies/bot-defaults.md` when `--model` is omitted, and validates the whole registry atomically.

## Hiring flow

1. Hire with `employees.mjs hire` or the GUI/API adapter.
2. The record is created with `status: hired` and the derived `firstname@madebyepsilon.com` email.
3. Set `status: active` when setup completes, and keep salary/equity visible only to that worker.

Emails are `firstname@madebyepsilon.com`. The owner may set an explicit exception (currently `personal-assistant` uses `quill@madebyepsilon.com`).

Records are keyed by the stable Orca bot UUID printed by `orca bot list` (`id address: bot:<uuid>`). `orcaName` holds the current display name and `legacyBot` the previous handle, so renames keep matching.
