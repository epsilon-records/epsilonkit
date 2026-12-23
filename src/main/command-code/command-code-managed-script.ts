import { buildPosixFormHookPostCommand } from '../agent-hooks/installation/scripts/hook-post-command'
import { ORCA_AGENT_HOOKS_DISABLED_ENV } from '../../shared/agent-hook-listener/transport/agent-hook-suppression-env'
import { buildPosixScrubSafeEnvRestoreLines } from '../../shared/agent-hook-listener/transport/agent-hook-scrub-safe-env'
import { buildWindowsAgentHookPostCommand } from '../agent-hooks/installation/commands/windows-agent-hook-post-command'
import {
  WINDOWS_HOOK_ENDPOINT_LOAD_COMMAND,
  buildPosixHookPayloadCapture,
  buildPosixHookSpoolLines,
  buildWindowsHookEnvironmentGuardLines
} from '../agent-hooks/installation/scripts/hook-stdin-contract'

export type CommandCodeManagedScriptTarget = 'local' | 'posix'

export function buildCommandCodeManagedScript(
  target: CommandCodeManagedScriptTarget = 'local'
): string {
  if (target === 'local' && process.platform === 'win32') {
    return [
      '@echo off',
      'setlocal DisableDelayedExpansion',
      `if "%${ORCA_AGENT_HOOKS_DISABLED_ENV}%"=="1" exit /b 0`,
      // The pane may still carry a port and token from before EpsilonKit restarted.
      WINDOWS_HOOK_ENDPOINT_LOAD_COMMAND,
      'if "%ORCA_AGENT_HOOK_TOKEN%"=="" if not "%ORCA_AGENT_HOOK_PORT%"=="" call :sourceEndpointByPort',
      ...buildWindowsHookEnvironmentGuardLines(),
      buildWindowsAgentHookPostCommand('command-code'),
      'exit /b 0',
      ':sourceEndpointByPort',
      'if not defined APPDATA exit /b 0',
      // CALL reparses arguments, so pass paths through variables and read the port without a child cmd.
      'set "ORCA_COMMAND_CODE_ENDPOINT_DIR=%APPDATA%\\eki-dev\\agent-hooks"',
      'call :scanEndpointDir',
      // Per-worktree profiles live one level down; FOR /R needs a literal root.
      'if not defined ORCA_AGENT_HOOK_TOKEN if exist "%APPDATA%\\eki-dev-wt" for /d %%D in ("%APPDATA%\\eki-dev-wt\\*") do (',
      '  set "ORCA_COMMAND_CODE_ENDPOINT_DIR=%%~fD\\agent-hooks"',
      '  call :scanEndpointDir',
      ')',
      'set "ORCA_COMMAND_CODE_ENDPOINT_DIR=%APPDATA%\\epsilonkit\\agent-hooks"',
      'call :scanEndpointDir',
      'exit /b 0',
      ':scanEndpointDir',
      'if defined ORCA_AGENT_HOOK_TOKEN exit /b 0',
      'if exist "%ORCA_COMMAND_CODE_ENDPOINT_DIR%" for /r "%ORCA_COMMAND_CODE_ENDPOINT_DIR%" %%F in (endpoint.cmd) do if exist "%%~fF" (',
      '  set "ORCA_COMMAND_CODE_ENDPOINT_FILE=%%~fF"',
      // A candidate can be locked or disappear between enumeration and FOR /F.
      '  call :maybeSourceEndpoint 2>nul',
      ')',
      'exit /b 0',
      ':maybeSourceEndpoint',
      'if defined ORCA_AGENT_HOOK_TOKEN exit /b 0',
      'for /f "usebackq tokens=1,* delims==" %%K in ("%ORCA_COMMAND_CODE_ENDPOINT_FILE%") do if "%%K"=="set ORCA_AGENT_HOOK_PORT" if "%%L"=="%ORCA_AGENT_HOOK_PORT%" call "%%ORCA_COMMAND_CODE_ENDPOINT_FILE%%" 2>nul',
      'exit /b 0',
      ''
    ].join('\r\n')
  }

  return [
    '#!/bin/sh',
    // Command Code strips TOKEN-named variables from hook env; pane identity survives.
    ...buildPosixScrubSafeEnvRestoreLines(),
    ...buildPosixHookPayloadCapture(),
    `if [ "\${${ORCA_AGENT_HOOKS_DISABLED_ENV}:-}" = 1 ]; then exit 0; fi`,
    ...buildPosixHookSpoolLines('command-code'),
    '__epsilonkit_read_ancestor_var() {',
    '  __epsilonkit_name="$1"',
    '  __epsilonkit_pid="${PPID:-}"',
    '  while [ -n "$__epsilonkit_pid" ] && [ "$__epsilonkit_pid" != "0" ] && [ "$__epsilonkit_pid" != "1" ]; do',
    '    __epsilonkit_env=""',
    '    if [ -r "/proc/$__epsilonkit_pid/environ" ]; then',
    '      __epsilonkit_env=$(tr "\\000" "\\n" < "/proc/$__epsilonkit_pid/environ" 2>/dev/null)',
    '    fi',
    '    if [ -z "$__epsilonkit_env" ]; then',
    '      __epsilonkit_env=$(ps eww -p "$__epsilonkit_pid" -o command= 2>/dev/null | tr " " "\\n")',
    '    fi',
    // A scrubbed hook may recover identity, but must never cross a background launch.
    `    if printf '%s\\n' "$__epsilonkit_env" | grep -qx '${ORCA_AGENT_HOOKS_DISABLED_ENV}=1'; then return 1; fi`,
    '    __epsilonkit_value=$(printf "%s\\n" "$__epsilonkit_env" | sed -n "s/^${__epsilonkit_name}=//p" | head -n 1)',
    '    if [ -n "$__epsilonkit_value" ]; then',
    '      printf "%s\\n" "$__epsilonkit_value"',
    '      return 0',
    '    fi',
    '    __epsilonkit_pid=$(ps -o ppid= -p "$__epsilonkit_pid" 2>/dev/null | tr -d " ")',
    '  done',
    '  return 1',
    '}',
    '__epsilonkit_fill_token_from_ancestor() {',
    '  __epsilonkit_value=$(__epsilonkit_read_ancestor_var ORCA_AGENT_HOOK_TOKEN) || return 0',
    '  [ -n "$__epsilonkit_value" ] && export "ORCA_AGENT_HOOK_TOKEN=$__epsilonkit_value"',
    '}',
    '__epsilonkit_endpoint_value() {',
    '  __epsilonkit_endpoint_name="$1"',
    '  __epsilonkit_endpoint_path="$2"',
    '  sed -n "s/^${__epsilonkit_endpoint_name}=//p" "$__epsilonkit_endpoint_path" 2>/dev/null | head -n 1',
    '}',
    '__epsilonkit_fill_from_endpoint_file() {',
    '  __epsilonkit_endpoint_path="$1"',
    '  [ -r "$__epsilonkit_endpoint_path" ] || return 0',
    '  __epsilonkit_endpoint_port=$(__epsilonkit_endpoint_value ORCA_AGENT_HOOK_PORT "$__epsilonkit_endpoint_path")',
    '  if [ -n "${ORCA_AGENT_HOOK_PORT:-}" ] && [ -n "$__epsilonkit_endpoint_port" ] && [ "$__epsilonkit_endpoint_port" != "$ORCA_AGENT_HOOK_PORT" ]; then',
    '    if [ "$__epsilonkit_endpoint_path" = "${ORCA_AGENT_HOOK_ENDPOINT:-}" ]; then ORCA_AGENT_HOOK_ENDPOINT=; fi',
    '    return 0',
    '  fi',
    '  for __epsilonkit_endpoint_name in ORCA_AGENT_HOOK_PORT ORCA_AGENT_HOOK_TOKEN ORCA_AGENT_HOOK_ENV ORCA_AGENT_HOOK_VERSION; do',
    '    eval "__epsilonkit_current=\\${$__epsilonkit_endpoint_name:-}"',
    '    [ -z "$__epsilonkit_current" ] || continue',
    '    __epsilonkit_endpoint_value=$(__epsilonkit_endpoint_value "$__epsilonkit_endpoint_name" "$__epsilonkit_endpoint_path")',
    '    [ -n "$__epsilonkit_endpoint_value" ] && export "$__epsilonkit_endpoint_name=$__epsilonkit_endpoint_value"',
    '  done',
    '}',
    'if [ -n "$ORCA_AGENT_HOOK_ENDPOINT" ] && [ -r "$ORCA_AGENT_HOOK_ENDPOINT" ]; then',
    '  __epsilonkit_fill_from_endpoint_file "$ORCA_AGENT_HOOK_ENDPOINT"',
    'fi',
    '# Recover stripped token metadata by matching the preserved loopback port.',
    'if [ -z "$ORCA_AGENT_HOOK_TOKEN" ] && [ -n "$ORCA_AGENT_HOOK_PORT" ]; then',
    '  for endpoint in \\',
    '    "$HOME/Library/Application Support/orca-dev/agent-hooks"/*/endpoint.env \\',
    '    "$HOME/Library/Application Support/orca-dev/agent-hooks/endpoint.env" \\',
    '    "${XDG_CONFIG_HOME:-$HOME/.config}/eki-dev/agent-hooks"/*/endpoint.env \\',
    '    "${XDG_CONFIG_HOME:-$HOME/.config}/eki-dev/agent-hooks/endpoint.env" \\',
    '    "$HOME/Library/Application Support/orca-dev-wt"/*/agent-hooks/*/endpoint.env \\',
    '    "${XDG_CONFIG_HOME:-$HOME/.config}/eki-dev-wt"/*/agent-hooks/*/endpoint.env \\',
    '    "$HOME/Library/Application Support/orca/agent-hooks/endpoint.env" \\',
    '    "${XDG_CONFIG_HOME:-$HOME/.config}/epsilonkit/agent-hooks/endpoint.env"; do',
    '    [ -r "$endpoint" ] || continue',
    '    endpoint_port=$(sed -n "s/^ORCA_AGENT_HOOK_PORT=//p" "$endpoint" | head -n 1)',
    '    if [ "$endpoint_port" = "$ORCA_AGENT_HOOK_PORT" ]; then',
    '      __epsilonkit_fill_from_endpoint_file "$endpoint"',
    '      ORCA_AGENT_HOOK_ENDPOINT="$endpoint"',
    '      break',
    '    fi',
    '  done',
    'fi',
    // Last resort for hosts without an endpoint file: read only the token from the parent TUI.
    'if [ -z "$ORCA_AGENT_HOOK_TOKEN" ] && [ -n "$ORCA_PANE_KEY" ] && [ -n "$ORCA_AGENT_HOOK_PORT" ]; then',
    '  ORCA_AGENT_HOOK_ENDPOINT=',
    '  __epsilonkit_fill_token_from_ancestor',
    'fi',
    'if [ -z "$ORCA_AGENT_HOOK_PORT" ] || [ -z "$ORCA_AGENT_HOOK_TOKEN" ] || [ -z "$ORCA_PANE_KEY" ]; then',
    '  spool_hook_event',
    '  exit 0',
    'fi',
    // Bound stalled posts and keep payloads and tokens off curl argv.
    ...buildPosixFormHookPostCommand({
      pathname: '/hook/command-code',
      includeLaunchToken: true,
      dataUrlencodeFields: [
        'paneKey=${ORCA_PANE_KEY}',
        'tabId=${ORCA_TAB_ID}',
        'worktreeId=${ORCA_WORKTREE_ID}',
        'env=${ORCA_AGENT_HOOK_ENV}',
        'version=${ORCA_AGENT_HOOK_VERSION}'
      ],
      suffix: ' >/dev/null 2>&1 || spool_hook_event'
    }),
    'exit 0',
    ''
  ].join('\n')
}
