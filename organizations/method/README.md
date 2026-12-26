# Epsilon Method v0.1

`organizations/epsilon.method` describes the Epsilon organization: who holds which role, who each role reports to, and which interfaces route work to a role. It is the one source for reporting lines. The specification is [RFC 0001](rfc-0001-epsilon-method.md), still a draft for review (EPSILON-1068).

A title never grants access. This file holds no permissions, secrets, bot IDs or contact details, and nothing here changes a live system.

## Commands

Every command is offline and read-only: it reads the files it is given and prints to stdout.

```sh
node organizations/method/cli.mjs validate organizations/epsilon.method
node organizations/method/cli.mjs diff OLD.method NEW.method
node organizations/method/cli.mjs render organizations/epsilon.method
node organizations/method/cli.mjs render organizations/epsilon.method --format mermaid
node organizations/method/cli.mjs render organizations/epsilon.method --public --allowlist ALLOWLIST.json
node organizations/method/cli.mjs route organizations/epsilon.method --escalate-from ceo
node organizations/method/cli.mjs check-employees organizations/epsilon.method organizations/employees/employees.json organizations/method/migration.json
node organizations/method/cli.mjs from-employees organizations/employees/employees.json organizations/method/migration.json
node --test organizations/method/method.test.mjs
```

Exit codes: `0` success, `1` invalid document (or, for `check-employees`, records out of step), `2` usage or input error. Add `--json` to `validate`, `diff` and `check-employees` for machine-readable output.

The RFC proposes `ceo org validate|diff|render`. Those names belong to the CEO product, which has no command line yet; these are the same three commands in the place where EpsilonKit validates the file.

## Errors

An error is `{ code, pointer }`, with `member` or `offset` where a pointer cannot say enough. A pointer segment is only a known field name or an ID that matched the ID pattern. Anything else is reported as the zero-based position of the member in its parent, so an error never repeats text from the document.

| Code                                             | Meaning                                                         |
| ------------------------------------------------ | --------------------------------------------------------------- |
| `E_ENCODING`, `E_TOO_LARGE`                      | Not valid UTF-8, or larger than 1 MiB                           |
| `E_JSON_SYNTAX`, `E_JSON_DEPTH`                  | Not a single JSON value (a byte order mark counts), or too deep |
| `E_JSON_DUPLICATE_KEY`                           | A key appears twice in one object, compared after unescaping    |
| `E_ROOT_TYPE`, `E_TYPE`, `E_NULL`, `E_BLANK`     | Wrong type, a null, or a blank name or title                    |
| `E_UNKNOWN_FIELD`, `E_MISSING_FIELD`             | A field the version does not define, or a required one missing  |
| `E_VERSION_UNSUPPORTED`                          | `version` is not exactly `"0.1"`; nothing else is judged        |
| `E_ID_FORMAT`, `E_ID_COLLISION`                  | An ID that does not match, or one used by a role and interface  |
| `E_ROLES_EMPTY`, `E_ESCALATION_VALUE`            | No roles, or an escalation other than the two defined           |
| `E_REF_UNKNOWN`, `E_REF_NOT_ROLE`, `E_SELF_LINK` | A link to nothing, to an interface, or to itself                |
| `E_CYCLE`, `E_ROOT_COUNT`                        | A reporting loop, or not exactly one role without a manager     |
| `E_ALLOWLIST_FORMAT`, `_ORG`, `_UNKNOWN`, `_GAP` | Public render: a malformed list, or one that would hide a link  |
| `E_MIGRATE_*`, `E_SYNC_*`                        | Employee records that cannot be mapped, or that disagree        |

Reference, loop and root rules are checked once every entry is well formed, so a document with a field error reports that first.

## How it fits the existing employee records

Employee records v1 (`organizations/employees/employees.json`) stay. They keep everything the method file does not carry, and they keep their IDs.

| Employee record v1                                                     | Epsilon Method 0.1         | Note                                                                 |
| ---------------------------------------------------------------------- | -------------------------- | -------------------------------------------------------------------- |
| `id`                                                                   | role ID                    | Kept as is. All 35 IDs already match the stricter method pattern     |
| `firstName` + `lastName`                                               | `name`                     | `middleName` stays in the record                                     |
| `role`                                                                 | `title`                    |                                                                      |
| `reportsTo`, as `Name (Title)`                                         | `reportsTo`, as a role ID  | Resolved once, by `from-employees`. Now derived from the method file |
| the founder, named only inside `reportsTo` text                        | role `owner`               | Supplied by `migration.json`; `important-only`                       |
| `email`, `bot`, `orcaBotId`, `orcaName`, `legacyBot`, `orcaSessionIds` | none                       | Stay in the record: identity bindings, untouched                     |
| `model`, `status`, `startedAt`, `owns`, `leave`, `notes`               | none                       | Stay in the record                                                   |
| none                                                                   | `interfaces`, `escalation` | New                                                                  |

Three differences matter:

1. **Display text is no longer identity.** v1 names a manager as `Name (Title)`, so a title change silently broke every report's link. The method file links by ID. `reportsTo` and `role` in the employee records are now derived, and `check-employees` (run by the tests) fails when they drift.
2. **IDs are stricter.** v1 allows an ID to start with a digit and needs two characters; 0.1 needs a leading letter. No current ID is affected. `from-employees` blocks on one that is.
3. **Unknown data blocks migration.** `employees-bridge.mjs` lists every v1 field as mapped or retained. A field in neither list stops `from-employees`, so nothing is dropped without a decision.

## Changing the organization

1. Edit `organizations/epsilon.method`.
2. `validate` it, then `diff` it against the version on `main` and read the routing section: it lists every role whose path to the root changes.
3. Run `check-employees` and apply the `role` and `reportsTo` lines it prints to `employees.json`. Nothing else in a record changes.
4. Run the tests and open a pull request with the diff and the render.

To go back, revert the commit: the previous revision of both files is the previous validated state.

## The baseline

`fixtures/epsilon.baseline.method` is the output of `from-employees` on the employee records at `main` commit `6baebff`, before EPSILON-1068. A test pins the difference between it and the canonical file to the approved change and nothing else.

## Where the draft and the records disagreed

- The RFC example uses role IDs `octavia` and `pepper` and interface ID `ceo`. The records already use `ceo` for Octavia Sterling and `personal-assistant` for Pepper Quill. IDs are kept, as the RFC requires, so the interface is `ceo-by-epsilon`.
- The RFC example gives the owner the title "Owner". The records say "Founder" everywhere, so that is kept.
- "Missing evidence holds the request for review" does not say what counts as evidence. The code holds a request to an `important-only` role unless it carries explicit importance and a rationale, and reads nothing more into it.
