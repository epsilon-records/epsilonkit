---
name: epsilonkit-plugin-authoring
description: >-
  Build, debug, test, and publish EpsilonKit plugins end to end: app, terminal, and icon themes,
  syntaxes, language packs, custom editors, HTML or TSX components sidebar panels, palette
  commands and shortcuts, and Node worker commands that react to workspace and agent events.
  Use when the user asks to make, change, fix, or ship an EpsilonKit plugin, to add a panel,
  command, theme, editor, or language to EpsilonKit, or works in a folder with an epsilonkit-plugin.json.
  Use `eki-cli` only to list, enable, or disable plugins that are already installed.
---

# EpsilonKit Plugin Authoring

This discovery stub loads the version-matched guide from the EpsilonKit executable used for this session.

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
eki skills get epsilonkit-plugin-authoring
```

Run `skills get` as shown, without `--json`: `--json` packs the guide into one escaped line.
If your tool cuts the middle out of the guide, read only the missing line range rather than
loading the whole guide again. Prefer `--json` for other commands. Use the selected
executable's `--help` for commands or flags the guide does not cover. A
`runtime_unavailable` error is usually transient while EpsilonKit is busy or restarting: wait a
few seconds and retry the command. Before retrying a command that changes something, check
whether it already took effect, and reuse any request ID the error names. `eki open` can
bring EpsilonKit's window to the front over the user's work, so never run it to retry a failed
command. Run it only when the user asks, or when EpsilonKit is really not running:
`eki status --json` reports `result.app.running: false` and no `result.app.restarting`, or every command, `eki status`
included, still cannot connect after about 30 seconds of retries. If a command fails with
`runtime_access_denied`, your sandbox blocked the connection: re-run it with escalated
permissions, and do not run `eki open` or restart EpsilonKit. If `skills get` is unknown, explain
that updating EpsilonKit restores the guide; use `--help` for read-only discovery and do not guess
unsupported commands.
