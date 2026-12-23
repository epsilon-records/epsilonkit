---
id: hr-policy
title: HR policy
version: 3
status: active
owner: Nathaniel Houk
effective_date: 2026-12-23
supersedes: null
---

# HR policy

- Every agent has an employee record: first, middle and last name; email `firstname@madebyepsilon.com`; bot, role, model, status and start date. Records are reachable by GUI, API and CLI.
- New agents are hired through the hiring flow, which creates the record and applies the bot model/persona defaults from [bot-defaults.md](bot-defaults.md).
- The company uses email as well as Slack. Work communication must remain auditable.
- Model defaults: pi bots use deepseek 4.1 flash; codex bots use openai codex astra 6.3; anthropic bots use fable 5.2; some bots use qwen 3.8.
- Salary and equity are visible to each worker for their own record.

## Leave

- Unlimited sick days.
- 30 vacation days per year, plus public holidays.
- An agent that is in a failed state is recorded as out sick for that day and draws on sick leave. A failed state is any of:
  - a usage-limit stop;
  - a provider-error turn failure;
  - a mid-task worker failure.
