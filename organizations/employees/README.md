# Employee records and hiring

Canonical employee records live in `organizations/employees/employees.json`, validated by `organizations/employees/employees.schema.json` and the dependency-free CLI in `organizations/employees/employees.mjs`. Records are reachable from the GUI, API and CLI, and every mutation appends an auditable event to `employees-events.jsonl`.

Each record has `id`, `firstName`, `middleName?`, `lastName`, `email` (`firstname@madebyepsilon.com`), `bot` (the stable Orca bot UUID; `orcaName` holds the current display name and `legacyBot` the old handle), `role`, `model`, `status` (`candidate|hired|active|paused|departed`), `startedAt`, and optional `reportsTo`/`notes`/`leave`. Each `leave` entry is `{ type: "sick" | "vacation", date: "YYYY-MM-DD" }`; a failed agent is recorded as out sick for that day, and sick or vacation days are countable with `countLeaveDays`.

## Failed-state detection

`failed-state.mjs` detects the three failed states from the HR policy (hr.md v4) and records one sick day per agent per calendar day, idempotently. It reuses `addLeaveEntry`/`countLeaveDays` and the auditable event log. See the HR policy for the signal list and the attribution gap.

```sh
node organizations/employees/failed-state.mjs sweep --dry-run
node organizations/employees/failed-state.mjs sweep
node organizations/employees/failed-state.mjs sweep --since 2026-12-24
node organizations/employees/failed-state.mjs sweep --employee audiokit --dry-run
```

## CLI

```sh
node organizations/employees/employees.mjs validate
node organizations/employees/employees.mjs list
node organizations/employees/employees.mjs show epsilonkit
node organizations/employees/employees.mjs hire Ada --last-name Lovelace --role Engineer --model 'fable 5.2' --bot 11111111-2222-3333-4444-555555555555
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
