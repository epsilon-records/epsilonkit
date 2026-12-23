import type { AgentHookSource } from '../../../../shared/agent-hook-listener/transport/agent-hook-relay'
import { ORCA_HOOK_RAW_JSON_TRANSPORT } from '../../../../shared/agent-hook-listener/configuration/agent-hook-types'
import { AGENT_HOOK_METADATA_CACHE_DIR } from '../../../../shared/agent-hook-listener/transport/agent-hook-spool'
import {
  escapeCurlConfigValueLines,
  posixCurlCommand,
  resolveCurlFdLine,
  resolveEndpointCurlConfigLines
} from './posix-hook-curl-config'

export {
  buildPosixFormHookPostCommand,
  posixCurlCommand,
  type PosixFormHookPostOptions
} from './posix-hook-curl-config'

const PACK_HOOK_METADATA = `printf '%s\\037%s\\037%s\\037%s\\037%s\\037%s' "$ORCA_PANE_KEY" "$ORCA_TAB_ID" "$ORCA_AGENT_LAUNCH_TOKEN" "$ORCA_WORKTREE_ID" "$ORCA_AGENT_HOOK_ENV" "$ORCA_AGENT_HOOK_VERSION" | base64 | tr -d '\\n'`

/** Defines the pane's file in the endpoint's metadata cache: `epsilonkit_hook_cache_file` names it,
 *  `epsilonkit_hook_cache_read` reads its two lines (packed header, agent process) and `epsilonkit_hook_cache_write`
 *  replaces it; and `epsilonkit_hook_pack_metadata`, which reuses the packed header and sibling `.curl` config
 *  while every input matches. */
export function buildPosixHookMetadataCacheLines(): string[] {
  return [
    'epsilonkit_hook_cache_file() {',
    '  epsilonkit_hook_cache_path=',
    // A stale variable must not create state for an absent EpsilonKit installation.
    '  [ -r "${ORCA_AGENT_HOOK_ENDPOINT:-}" ] || return 1',
    '  epsilonkit_hook_cache_id=$ORCA_PANE_KEY',
    // Name it like the spool file, which may sit on a Windows drive under WSL.
    '  while :; do case "$epsilonkit_hook_cache_id" in *[/:]*) epsilonkit_hook_cache_id="${epsilonkit_hook_cache_id%%[/:]*}_${epsilonkit_hook_cache_id#*[/:]}" ;; *) break ;; esac; done',
    `  epsilonkit_hook_cache_path="\${ORCA_AGENT_HOOK_ENDPOINT%/*}/${AGENT_HOOK_METADATA_CACHE_DIR}/pane-$epsilonkit_hook_cache_id"`,
    '}',
    // Older scripts read only the first line, and rewrite the file without the second.
    'epsilonkit_hook_cache_read() {',
    '  epsilonkit_hook_cache_line= epsilonkit_hook_cache_agent=',
    '  [ -r "$epsilonkit_hook_cache_path" ] || return 0',
    '  { IFS= read -r epsilonkit_hook_cache_line; IFS= read -r epsilonkit_hook_cache_agent; } 2>/dev/null < "$epsilonkit_hook_cache_path"',
    '}',
    'epsilonkit_hook_cache_write() {',
    '  [ -d "${1%/*}" ] || mkdir -m 700 "${1%/*}" 2>/dev/null || return 0',
    '  umask 077',
    // Rename so a concurrent event never reads half a line; a failed write must not leave the old lines.
    // `true`, not `:`: a failed redirect on a special builtin exits a POSIX shell.
    `  printf '%s\\n' "$2" \${3:+"$3"} 2>/dev/null > "$1.$$" && mv -f "$1.$$" "$1" 2>/dev/null || { true 2>/dev/null > "$1"; [ ! -e "$1.$$" ] || rm -f "$1.$$" 2>/dev/null; }`,
    '}',
    'epsilonkit_hook_meta_curl_write() {',
    '  [ -d "${1%/*}" ] || mkdir -m 700 "${1%/*}" 2>/dev/null || return 1',
    '  umask 077',
    // Keep packed metadata (which embeds launchToken) in an owner-only curl config off argv.
    `  printf 'header = "X-EpsilonKit-Agent-Hook-Meta: %s"\\n' "$2" 2>/dev/null > "$1.curl.$$" && mv -f "$1.curl.$$" "$1.curl" 2>/dev/null || { rm -f "$1.curl" "$1.curl.$$" 2>/dev/null; return 1; }`,
    '}',
    'epsilonkit_hook_pack_metadata() {',
    // Length prefixes keep different inputs from forming the same key.
    '  epsilonkit_hook_meta_key="${#ORCA_PANE_KEY}:$ORCA_PANE_KEY ${#ORCA_TAB_ID}:$ORCA_TAB_ID ${#ORCA_AGENT_LAUNCH_TOKEN}:$ORCA_AGENT_LAUNCH_TOKEN ${#ORCA_WORKTREE_ID}:$ORCA_WORKTREE_ID ${#ORCA_AGENT_HOOK_ENV}:$ORCA_AGENT_HOOK_ENV ${#ORCA_AGENT_HOOK_VERSION}:$ORCA_AGENT_HOOK_VERSION"',
    '  epsilonkit_hook_meta_file= epsilonkit_hook_meta_curl= epsilonkit_hook_cache_agent=',
    '  if epsilonkit_hook_cache_file; then',
    '    epsilonkit_hook_meta_file=$epsilonkit_hook_cache_path',
    '    epsilonkit_hook_cache_read',
    '    epsilonkit_hook_metadata=${epsilonkit_hook_cache_line%% *}',
    '    if [ -n "$epsilonkit_hook_metadata" ] && [ "${epsilonkit_hook_cache_line#* }" = "$epsilonkit_hook_meta_key" ]; then',
    '      epsilonkit_hook_meta_curl_line=',
    '      [ ! -r "$epsilonkit_hook_meta_file.curl" ] || { IFS= read -r epsilonkit_hook_meta_curl_line; } 2>/dev/null < "$epsilonkit_hook_meta_file.curl"',
    '      if [ "$epsilonkit_hook_meta_curl_line" = "header = \\"X-EpsilonKit-Agent-Hook-Meta: $epsilonkit_hook_metadata\\"" ] || epsilonkit_hook_meta_curl_write "$epsilonkit_hook_meta_file" "$epsilonkit_hook_metadata"; then',
    '        epsilonkit_hook_meta_curl="$epsilonkit_hook_meta_file.curl"',
    '      fi',
    '      return 0',
    '    fi',
    '  fi',
    `  epsilonkit_hook_metadata=$(${PACK_HOOK_METADATA}) && [ -n "$epsilonkit_hook_metadata" ] || return 1`,
    '  if [ -n "$epsilonkit_hook_meta_file" ]; then',
    // Write .curl before the cache key so a concurrent hit on the new key never observes an older .curl.
    '    if epsilonkit_hook_meta_curl_write "$epsilonkit_hook_meta_file" "$epsilonkit_hook_metadata"; then',
    '      epsilonkit_hook_meta_curl="$epsilonkit_hook_meta_file.curl"',
    '    fi',
    '    epsilonkit_hook_cache_write "$epsilonkit_hook_meta_file" "$epsilonkit_hook_metadata $epsilonkit_hook_meta_key" "$epsilonkit_hook_cache_agent"',
    '  fi',
    '  return 0',
    '}'
  ]
}

type PosixAgentHookPostOptions = {
  curlCommand?: string
  indent?: string
  decisionHeaderVar?: string
  /** Take the header from `buildPosixHookMetadataCacheLines` instead of packing it every event. */
  cachedMetadata?: boolean
  /** Convert -K config paths via wslpath when curlCommand may resolve to Windows curl.exe under WSL. */
  windowsCurlFallback?: boolean
}

export function buildPosixAgentHookPostCommand(
  source: AgentHookSource,
  options: PosixAgentHookPostOptions = {}
): string[] {
  const rawCurlCommand = options.curlCommand ?? 'curl'
  const curlCommand = posixCurlCommand(rawCurlCommand)
  const indent = options.indent ?? '  '
  // Only Claude's and Codex's scripts capture this; the host checks the attachment before trusting it.
  const tmux = source === 'claude' || source === 'codex'
  // Names the decision format the script prints; absent, EpsilonKit never waits on plugins.
  const decisionLine = options.decisionHeaderVar
    ? `-H "X-EpsilonKit-Hook-Decision: \${${options.decisionHeaderVar}:-}" \\`
    : null
  const url = `"http://127.0.0.1:\${ORCA_AGENT_HOOK_PORT}/hook/${source}"`
  const packMetadata = options.cachedMetadata
    ? ['  epsilonkit_hook_pack_metadata && {']
    : [
        `  epsilonkit_hook_metadata=$(${PACK_HOOK_METADATA}) &&`,
        '  [ -n "$epsilonkit_hook_metadata" ] && {'
      ]

  const rawJsonInvoke = (
    cfgFlags: readonly string[],
    lineIndent: string,
    prefix = '',
    suffix = ''
  ): string[] => [
    `${lineIndent}${prefix}printf '%s' "$payload" | ${curlCommand} -sS -X POST ${url} \\`,
    `${lineIndent}${indent}--connect-timeout "\${connect_timeout:-0.5}" --max-time "\${max_time:-1.5}" \\`,
    `${lineIndent}${indent}--noproxy "127.0.0.1" \\`,
    ...cfgFlags.map((flag) => `${lineIndent}${indent}${flag} \\`),
    `${lineIndent}${indent}-H "Content-Type: application/json" \\`,
    `${lineIndent}${indent}-H "X-EpsilonKit-Agent-Hook-Meta-Encoding: base64" \\`,
    `${lineIndent}${indent}-H "X-EpsilonKit-Agent-Process: \${epsilonkit_agent_process:-}" \\`,
    ...(tmux
      ? [`${lineIndent}${indent}-H "X-EpsilonKit-Tmux-Pane: \${epsilonkit_tmux_pane:-}" \\`]
      : []),
    ...(decisionLine ? [`${lineIndent}${indent}${decisionLine}`] : []),
    `${lineIndent}${indent}--data-binary @-${suffix}`
  ]

  const formInvoke = (
    cfgFlags: readonly string[],
    lineIndent: string,
    prefix = '',
    suffix = ''
  ): string[] => [
    `${lineIndent}${prefix}printf '%s' "$payload" | ${curlCommand} -sS -X POST ${url} \\`,
    `${lineIndent}${indent}--connect-timeout "\${connect_timeout:-0.5}" --max-time "\${max_time:-1.5}" \\`,
    `${lineIndent}${indent}--noproxy "127.0.0.1" \\`,
    ...cfgFlags.map((flag) => `${lineIndent}${indent}${flag} \\`),
    `${lineIndent}${indent}-H "Content-Type: application/x-www-form-urlencoded" \\`,
    ...(decisionLine ? [`${lineIndent}${indent}${decisionLine}`] : []),
    `${lineIndent}${indent}--data-urlencode "paneKey=\${ORCA_PANE_KEY}" \\`,
    `${lineIndent}${indent}--data-urlencode "tabId=\${ORCA_TAB_ID}" \\`,
    `${lineIndent}${indent}--data-urlencode "worktreeId=\${ORCA_WORKTREE_ID}" \\`,
    `${lineIndent}${indent}--data-urlencode "env=\${ORCA_AGENT_HOOK_ENV}" \\`,
    `${lineIndent}${indent}--data-urlencode "version=\${ORCA_AGENT_HOOK_VERSION}" \\`,
    `${lineIndent}${indent}--data-urlencode "agentProcess=\${epsilonkit_agent_process:-}" \\`,
    ...(tmux
      ? [`${lineIndent}${indent}--data-urlencode "tmuxPane=\${epsilonkit_tmux_pane:-}" \\`]
      : []),
    `${lineIndent}${indent}--data-urlencode "payload@-"${suffix}`
  ]

  const rawJsonWindowsBranch = options.windowsCurlFallback
    ? [
        `    case ${rawCurlCommand} in`,
        '      (*.exe)',
        '        epsilonkit_win_tok_cfg= epsilonkit_win_meta_cfg= epsilonkit_win_tmp_cfg=',
        '        [ -z "$epsilonkit_hook_token_cfg" ] || epsilonkit_win_tok_cfg=$(wslpath -w "$epsilonkit_hook_token_cfg" 2>/dev/null || true)',
        '        [ -z "${epsilonkit_hook_meta_curl:-}" ] || [ ! -r "$epsilonkit_hook_meta_curl" ] || epsilonkit_win_meta_cfg=$(wslpath -w "$epsilonkit_hook_meta_curl" 2>/dev/null || true)',
        '        if [ -n "$epsilonkit_win_tok_cfg" ] && [ -n "$epsilonkit_win_meta_cfg" ]; then',
        ...rawJsonInvoke(
          ['-K "$epsilonkit_win_tok_cfg"', '-K "$epsilonkit_win_meta_cfg"'],
          '          '
        ),
        '        else',
        ...escapeCurlConfigValueLines(
          'epsilonkit_curl_tok',
          '"$ORCA_AGENT_HOOK_TOKEN"',
          '          '
        ),
        '          umask 077',
        '          epsilonkit_win_tmp_cfg=$(mktemp "${TMPDIR:-/tmp}/.orca-hook-curl.XXXXXX" 2>/dev/null) &&',
        `          printf 'header = "X-EpsilonKit-Agent-Hook-Token: %s"\\nheader = "X-EpsilonKit-Agent-Hook-Meta: %s"\\n' "$epsilonkit_curl_tok" "$epsilonkit_hook_metadata" > "$epsilonkit_win_tmp_cfg" 2>/dev/null &&`,
        '          epsilonkit_win_tmp_path=$(wslpath -w "$epsilonkit_win_tmp_cfg" 2>/dev/null) &&',
        ...rawJsonInvoke(['-K "$epsilonkit_win_tmp_path"'], '          '),
        '          epsilonkit_win_rc=$?',
        '          [ -z "$epsilonkit_win_tmp_cfg" ] || rm -f "$epsilonkit_win_tmp_cfg" 2>/dev/null || :',
        '          (exit "$epsilonkit_win_rc")',
        '        fi',
        '        ;;',
        '      (*)'
      ]
    : []

  const rawJsonPosixIndent = options.windowsCurlFallback ? '        ' : '    '
  const rawJsonPosixBody = options.cachedMetadata
    ? [
        `${rawJsonPosixIndent}if [ -n "$epsilonkit_hook_token_cfg" ] && [ -n "\${epsilonkit_hook_meta_curl:-}" ] && [ -r "$epsilonkit_hook_meta_curl" ]; then`,
        ...rawJsonInvoke(
          ['-K "$epsilonkit_hook_token_cfg"', '-K "$epsilonkit_hook_meta_curl"'],
          `${rawJsonPosixIndent}  `
        ),
        `${rawJsonPosixIndent}else`,
        resolveCurlFdLine(`${rawJsonPosixIndent}  `),
        ...escapeCurlConfigValueLines(
          'epsilonkit_curl_tok',
          '"$ORCA_AGENT_HOOK_TOKEN"',
          `${rawJsonPosixIndent}  `
        ),
        ...rawJsonInvoke(
          ['-K "$epsilonkit_curl_fd"'],
          `${rawJsonPosixIndent}  `,
          `printf 'header = "X-EpsilonKit-Agent-Hook-Token: %s"\\nheader = "X-EpsilonKit-Agent-Hook-Meta: %s"\\n' "$epsilonkit_curl_tok" "$epsilonkit_hook_metadata" | { `,
          '; } 3<&0'
        ),
        `${rawJsonPosixIndent}fi`
      ]
    : [
        resolveCurlFdLine(rawJsonPosixIndent),
        ...escapeCurlConfigValueLines(
          'epsilonkit_curl_tok',
          '"$ORCA_AGENT_HOOK_TOKEN"',
          rawJsonPosixIndent
        ),
        ...rawJsonInvoke(
          ['-K "$epsilonkit_curl_fd"'],
          rawJsonPosixIndent,
          `printf 'header = "X-EpsilonKit-Agent-Hook-Token: %s"\\nheader = "X-EpsilonKit-Agent-Hook-Meta: %s"\\n' "$epsilonkit_curl_tok" "$epsilonkit_hook_metadata" | { `,
          '; } 3<&0'
        )
      ]

  const formWindowsBranch = options.windowsCurlFallback
    ? [
        `  case ${rawCurlCommand} in`,
        '    (*.exe)',
        ...escapeCurlConfigValueLines('epsilonkit_curl_tok', '"$ORCA_AGENT_HOOK_TOKEN"', '      '),
        ...escapeCurlConfigValueLines(
          'epsilonkit_curl_launch',
          '"${ORCA_AGENT_LAUNCH_TOKEN:-}"',
          '      '
        ),
        '      umask 077',
        '      epsilonkit_win_tmp_cfg=$(mktemp "${TMPDIR:-/tmp}/.orca-hook-curl.XXXXXX" 2>/dev/null) &&',
        `      printf 'header = "X-EpsilonKit-Agent-Hook-Token: %s"\\ndata-urlencode = "launchToken=%s"\\n' "$epsilonkit_curl_tok" "$epsilonkit_curl_launch" > "$epsilonkit_win_tmp_cfg" 2>/dev/null &&`,
        '      epsilonkit_win_tmp_path=$(wslpath -w "$epsilonkit_win_tmp_cfg" 2>/dev/null) &&',
        ...formInvoke(['-K "$epsilonkit_win_tmp_path"'], '      '),
        '      epsilonkit_win_rc=$?',
        '      [ -z "$epsilonkit_win_tmp_cfg" ] || rm -f "$epsilonkit_win_tmp_cfg" 2>/dev/null || :',
        '      (exit "$epsilonkit_win_rc")',
        '      ;;',
        '    (*)'
      ]
    : []

  const formPosixIndent = options.windowsCurlFallback ? '      ' : '  '
  const formPosixBody = [
    resolveCurlFdLine(formPosixIndent),
    ...escapeCurlConfigValueLines(
      'epsilonkit_curl_tok',
      '"$ORCA_AGENT_HOOK_TOKEN"',
      formPosixIndent
    ),
    ...escapeCurlConfigValueLines(
      'epsilonkit_curl_launch',
      '"${ORCA_AGENT_LAUNCH_TOKEN:-}"',
      formPosixIndent
    ),
    ...formInvoke(
      ['-K "$epsilonkit_curl_fd"'],
      formPosixIndent,
      `printf 'header = "X-EpsilonKit-Agent-Hook-Token: %s"\\ndata-urlencode = "launchToken=%s"\\n' "$epsilonkit_curl_tok" "$epsilonkit_curl_launch" | { `,
      '; } 3<&0'
    )
  ]

  return [
    `if [ "\${ORCA_AGENT_HOOK_TRANSPORT:-}" = "${ORCA_HOOK_RAW_JSON_TRANSPORT}" ] && command -v base64 >/dev/null 2>&1 && command -v tr >/dev/null 2>&1; then`,
    ...packMetadata,
    ...(options.cachedMetadata || options.windowsCurlFallback
      ? resolveEndpointCurlConfigLines('    ')
      : []),
    ...rawJsonWindowsBranch,
    ...rawJsonPosixBody,
    ...(options.windowsCurlFallback ? ['        ;;', '    esac'] : []),
    '  }',
    'else',
    ...formWindowsBranch,
    ...formPosixBody,
    ...(options.windowsCurlFallback ? ['      ;;', '  esac'] : []),
    'fi'
  ]
}
