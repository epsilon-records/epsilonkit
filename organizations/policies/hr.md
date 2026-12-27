---
id: hr-policy
title: HR policy
version: 4
status: active
owner: Nathaniel Houk
effective_date: 2026-12-23
supersedes: null
---

# HR policy

- Every agent has an employee record: first, middle and last name; email `firstname@madebyepsilon.com`; agent, role, model, status and start date. Records are reachable by GUI, API and CLI.
- New agents are hired through the hiring flow, which creates the record and applies the agent model/persona defaults from [agent-defaults.md](agent-defaults.md).
- The company uses email as well as Slack. Work communication must remain auditable.
- Model defaults: pi agents use deepseek 4.1 flash; codex agents use openai codex astra 6.3; anthropic agents use fable 5.2; some agents use qwen 3.8.
- Every worker gets an annual performance review, and promotions are recorded (see the performance policy). Epsilon keeps no salary, equity or bonus records.

## Leave

- Unlimited sick days.
- 30 vacation days per year, plus public holidays.
- An agent that is in a failed state is recorded as out sick for that day and draws on sick leave. A failed state is any of:
  - a usage-limit stop: a provider usage, credit, rate or budget limit ended the turn;
  - a provider-error turn failure: the model provider returned an error for the turn;
  - a mid-task worker failure: a supervised worker failed before completing its task.
- Detection is automatic and reads only signals the environment already exposes:
  - pi session records (`~/.pi/agent/sessions/**/*.jsonl`): an assistant turn with `stopReason: "error"`; the error text decides usage-limit vs provider-error.
  - the Orca orchestration database (`~/.config/orca/orchestration.db`): `worker_dock_facts` rows in state `failed` (mid-task worker failure), `dispatch_contexts.last_failure` turn failures (`provenance: "turn_failure"` / `failureKind: "providerResponseFailed"`), and `worker_dock_provider_failures` entries carrying a provider reason (usage-limit when the text names a limit).
- Recording reuses the employee leave machinery: one `{ type: "sick", date: "YYYY-MM-DD" }` entry per agent per calendar day, validated by `addLeaveEntry` and appended to the auditable employee event log. Recording is idempotent: a second failed state for the same agent on the same calendar day never adds or counts a second sick day.
- Run the sweep with `node organizations/employees/failed-state.mjs sweep` (add `--dry-run` to inspect without writing).
- Attribution: pi agent sessions carry the agent handle, which maps to an employee record. Orca dispatch and worker rows name the creating Orca session (`dispatch_contexts.creator_orca_session_id`, `worker_dock_facts.source`); each employee record stores its agent's Orca session ids in `orcaSessionIds`, so those rows attribute automatically. Rows whose creating session is not on any employee record are reported as unresolved rather than guessed; `--employee <id>` overrides attribution.

## Related draft manual pages

These [company manual](company-manual.md) pages are drafts awaiting owner decisions. They are not in force and do not change this policy.

- [Organization, Roles and Accountability](org-and-roles.md)
- [Onboarding, Provisioning and Offboarding Policy](onboarding-offboarding.md)
- [Performance, Feedback, Promotion and Recognition Policy](performance.md)
- [Communication and Collaboration Policy](communication.md)
- [Remote Work, Working Time and Focus Policy](work-remote.md)
- [Ethics, Conduct and Sustainability Policy](conduct.md)
- [AI Usage, Autonomy and Audit Policy](ai-usage.md)
- [Security Policy](security.md)
