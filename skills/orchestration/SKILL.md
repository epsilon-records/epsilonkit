---
name: orchestration
description: >-
  Run work in separate EpsilonKit worker agents and get their results back. Use when
  the user invokes /orchestration, asks for EpsilonKit workers or supervision
  (monitor, task DAGs, ask/reply, decision gates), or asks to split,
  parallelize or fan out code changes across agents, worktrees or branches;
  use EpsilonKit workers for those. Also use when the work needs a different agent
  (such as Codex from Claude) or its own EpsilonKit workspace: "Have Codex (or
  Claude) review this and report back" means an EpsilonKit worker of that agent.
  Also use when you are a dispatched worker (a prompt with Task and Dispatch
  IDs: ask, worker_done). Unless the user asks for EpsilonKit workers or a named
  agent, searches, reads and research in your workspace stay with your own
  subagents, even in parallel. Use `eki-cli` to hand work off
  with nothing expected back ("hand off", "handover", "give this to another
  agent", "another worktree"), and for terminal control, shell commands,
  worktree management, and reading or waiting on terminals.
---

# EpsilonKit Orchestration

This discovery stub loads the version-matched guide from the EpsilonKit executable used for this session.

Never substitute a non-EpsilonKit subagent tool when the user asked for EpsilonKit orchestration.

## Resolve the CLI for this session

Choose the executable once and reuse it for every later command:

- If the `ORCA_CLI_COMMAND` environment variable is set, use its value. EpsilonKit exports it
  in sessions it starts when it knows their executable, such as WSL terminals and agent
  chats.
- Otherwise, in a dev checkout whose session exposes `ORCA_DEV_REPO_ROOT`, use `eki-dev`.
- Otherwise, on Linux outside an EpsilonKit-managed terminal, use `epsilonkit-ide`. Never run bare
  `eki` there — outside EpsilonKit's terminals it normally resolves to the
  GNOME EpsilonKit screen reader (`/usr/bin/eki`) and starts speech on the user's machine.
- Otherwise, use `eki`.

Below, `eki` is a placeholder for the executable you resolved. Substitute it before
running anything; do not create a shell variable or run `eki` literally. This works the
same way in POSIX shells, PowerShell, and cmd.exe.

If the selected executable cannot run, report its exact error and stop. Do not fall through
to another executable, which could silently target a different EpsilonKit build. Exception: on
Windows, when `ORCA_CLI_COMMAND` or `ORCA_TERMINAL_HANDLE` is set (EpsilonKit supplied the
executable), a sandboxed shell that reports it as not recognized or access denied before
EpsilonKit itself runs cannot read EpsilonKit's install. Re-run that command, and later EpsilonKit commands,
with escalated permissions before giving up.

## Load the version-matched guide before running EpsilonKit commands

```text
eki skills get orchestration
```

That prints the compact, version-matched guide for the exact binary that will handle your
next commands. It covers the normal local coordinator loop and dispatched-worker
obligations. For a conditional action gate such as remote placement, uncertain release
recovery, or expanded DAG work, load only the reference that gate names with
`eki skills get orchestration --reference references/<file>.md`
(`--references` lists the names). If that binary rejects `--reference`, run
`eki skills get orchestration --full` and read the named bundled reference before acting.

Use the selected executable's `--help` for commands or flags the guide does not cover. A
`runtime_unavailable` error is usually transient while EpsilonKit is busy or restarting: wait a few
seconds and retry the command. Before retrying a command that changes something, check whether
it already took effect, and reuse any request ID the error names. `eki open` can bring EpsilonKit's
window to the front over the user's work, so never run it to retry a failed command. Run it only
when the user asks, or when EpsilonKit is really not running: `eki status --json` reports
`result.app.running: false` and no `result.app.restarting`, or every command, `eki status` included, still cannot connect
after about 30 seconds of retries. If a command fails with `runtime_access_denied`, your
sandbox blocked the connection: re-run it with escalated permissions, and do not run
`eki open` or restart EpsilonKit. If `skills get` is unknown,
explain that updating EpsilonKit restores the guide; use `--help` for read-only discovery and do not
guess unsupported commands.
