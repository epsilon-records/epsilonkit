/** Capture before EpsilonKit inserts its managed-script shell. */
export const HOOK_PARENT_CAPTURE = 'ORCA_HOOK_AGENT_PID="${PPID:-}"; export ORCA_HOOK_AGENT_PID; '

const DARWIN_PS_CAPTURE = [
  '    epsilonkit_agent_cmdline=$(exec /bin/ps -p "$epsilonkit_agent_pid" -o ppid=,args= 2>/dev/null)',
  '    epsilonkit_agent_cmdline=${epsilonkit_agent_cmdline#"${epsilonkit_agent_cmdline%%[! ]*}"}',
  '    epsilonkit_agent_ppid=${epsilonkit_agent_cmdline%% *}',
  '    epsilonkit_agent_cmdline=${epsilonkit_agent_cmdline#* }',
  '    epsilonkit_agent_cmdline=${epsilonkit_agent_cmdline#"${epsilonkit_agent_cmdline%%[! ]*}"}',
  // Match the shell on argv[0] only: an agent's prompt in its args can quote this wrapper.
  '    case "${epsilonkit_agent_cmdline%% *}" in sh|*/sh|dash|*/dash|bash|*/bash|zsh|*/zsh)',
  '      case "$epsilonkit_agent_cmdline" in *ORCA_HOOK_AGENT_PID=*)',
  '        case "$epsilonkit_agent_ppid" in ""|0|1|*[!0-9]*) ;; *) epsilonkit_agent_pid=$epsilonkit_agent_ppid ;; esac ;; esac ;; esac',
  // Match the host probe's timezone when comparing local-time lstart strings.
  '    epsilonkit_agent_start=$(TZ=UTC0 LC_ALL=C exec /bin/ps -p "$epsilonkit_agent_pid" -o lstart= 2>/dev/null)',
  '    epsilonkit_agent_start=${epsilonkit_agent_start#"${epsilonkit_agent_start%%[! ]*}"}',
  '    epsilonkit_agent_start=${epsilonkit_agent_start%"${epsilonkit_agent_start##*[! ]}"}',
  '    [ -z "$epsilonkit_agent_start" ] || epsilonkit_agent_process="{\\"pid\\":$epsilonkit_agent_pid,\\"platform\\":\\"darwin\\",\\"startTime\\":\\"$epsilonkit_agent_start\\"}"'
]

/** Linux reads /proc; macOS needs ps. With `reuseOnToolEvents`, a tool event (`epsilonkit_hook_tool_event`, set by
 *  the hook script) takes the pane's last ps answer for the same PID and launch; every other event asks ps
 *  again (Claude sends SessionStart first and Antigravity sends PreInvocation first), so a reused PID never
 *  inherits an old answer. Needs `buildPosixHookMetadataCacheLines` first. */
export function buildHookProcessCapture(
  options: { reuseOnToolEvents?: boolean; createCacheFile?: boolean } = {}
): string[] {
  const writeGuard = options.createCacheFile
    ? '[ -z "$epsilonkit_agent_cache" ] || { [ ! -f "$epsilonkit_agent_cache" ] && [ -z "$epsilonkit_agent_record" ]; }'
    : '[ ! -f "$epsilonkit_agent_cache" ]'
  const darwin = options.reuseOnToolEvents
    ? [
        '    epsilonkit_agent_cache= epsilonkit_agent_cached= epsilonkit_agent_header= epsilonkit_agent_key="$epsilonkit_agent_pid ${#ORCA_AGENT_LAUNCH_TOKEN}:${ORCA_AGENT_LAUNCH_TOKEN:-}"',
        // The pane's header cache file holds the record as its second line.
        '    if epsilonkit_hook_cache_file; then',
        '      epsilonkit_agent_cache=$epsilonkit_hook_cache_path',
        '      epsilonkit_hook_cache_read',
        '      epsilonkit_agent_header=$epsilonkit_hook_cache_line epsilonkit_agent_cached=$epsilonkit_hook_cache_agent',
        '    fi',
        `    case "\${epsilonkit_hook_tool_event:-}:$epsilonkit_agent_cached" in "1:$epsilonkit_agent_key {\\"pid\\":$epsilonkit_agent_pid,\\"platform\\":\\"darwin\\",\\"startTime\\":\\""?*'"}') epsilonkit_agent_process=\${epsilonkit_agent_cached#"$epsilonkit_agent_key "} ;; esac`,
        '    if [ -z "$epsilonkit_agent_process" ]; then',
        ...DARWIN_PS_CAPTURE.map((line) => `  ${line}`),
        // Only the hook's own caller (an unwrapped shell's PID is new on every run), and never over another
        // live agent sharing the pane, which would evict it on every switch.
        '      epsilonkit_agent_owner=${epsilonkit_agent_cached%% *}',
        '      case "$epsilonkit_agent_owner" in ""|*[!0-9]*|"$epsilonkit_agent_pid") ;; *) ! kill -0 "$epsilonkit_agent_owner" 2>/dev/null || epsilonkit_agent_cache= ;; esac',
        // A failed ps empties the record, so a later tool event can't reuse another process's answer.
        '      epsilonkit_agent_record=${epsilonkit_agent_process:+"$epsilonkit_agent_key $epsilonkit_agent_process"}',
        `      ${writeGuard} || [ "$epsilonkit_agent_pid" != "\${ORCA_HOOK_AGENT_PID:-}" ] || [ "$epsilonkit_agent_cached" = "$epsilonkit_agent_record" ] || epsilonkit_hook_cache_write "$epsilonkit_agent_cache" "$epsilonkit_agent_header" "$epsilonkit_agent_record"`,
        '    fi'
      ]
    : DARWIN_PS_CAPTURE
  return [
    'epsilonkit_agent_process= epsilonkit_agent_pid="${ORCA_HOOK_AGENT_PID:-}"',
    // Field 2 after the command name is ppid; field 20 is the start time in clock ticks since boot.
    'epsilonkit_agent_stat_fields() { epsilonkit_agent_ppid=${2-}; epsilonkit_agent_start=${20-}; }',
    '[ -z "${ORCA_PANE_KEY:-}" ] || case "$epsilonkit_agent_pid" in ""|*[!0-9]*) ;; *)',
    '  if [ -r "/proc/$epsilonkit_agent_pid/stat" ]; then',
    '    epsilonkit_agent_stat= epsilonkit_agent_line= epsilonkit_agent_boot= epsilonkit_agent_start= epsilonkit_agent_ppid= epsilonkit_agent_cmdline=',
    // Read to EOF: a command name may contain a newline, and the strip below takes the last ") ".
    '    while IFS= read -r epsilonkit_agent_line || [ -n "$epsilonkit_agent_line" ]; do epsilonkit_agent_stat="$epsilonkit_agent_stat$epsilonkit_agent_line "; epsilonkit_agent_line=; done 2>/dev/null < "/proc/$epsilonkit_agent_pid/stat"',
    '    epsilonkit_agent_stat_fields ${epsilonkit_agent_stat##*) }',
    // agy runs hooks via `sh -c`; a shell that forks for it leaves $PPID on that short-lived wrapper.
    '    case "${epsilonkit_agent_stat%%) *}" in *" (sh"|*" (dash"|*" (bash"|*" (zsh")',
    '      while IFS= read -r epsilonkit_agent_line || [ -n "$epsilonkit_agent_line" ]; do epsilonkit_agent_cmdline="$epsilonkit_agent_cmdline$epsilonkit_agent_line "; epsilonkit_agent_line=; done 2>/dev/null < "/proc/$epsilonkit_agent_pid/cmdline"',
    '      case "$epsilonkit_agent_cmdline" in *ORCA_HOOK_AGENT_PID=*)',
    '        case "$epsilonkit_agent_ppid" in ""|0|1|*[!0-9]*) ;; *)',
    '          if [ -r "/proc/$epsilonkit_agent_ppid/stat" ]; then',
    '            epsilonkit_agent_pid=$epsilonkit_agent_ppid epsilonkit_agent_stat= epsilonkit_agent_line= epsilonkit_agent_start=',
    '            while IFS= read -r epsilonkit_agent_line || [ -n "$epsilonkit_agent_line" ]; do epsilonkit_agent_stat="$epsilonkit_agent_stat$epsilonkit_agent_line "; epsilonkit_agent_line=; done 2>/dev/null < "/proc/$epsilonkit_agent_pid/stat"',
    '            epsilonkit_agent_stat_fields ${epsilonkit_agent_stat##*) }',
    '          fi ;; esac ;; esac ;; esac',
    '    IFS= read -r epsilonkit_agent_boot 2>/dev/null < /proc/sys/kernel/random/boot_id',
    '    case "$epsilonkit_agent_start" in ""|*[!0-9]*) ;; *)',
    '      [ -z "$epsilonkit_agent_boot" ] || epsilonkit_agent_process="{\\"pid\\":$epsilonkit_agent_pid,\\"platform\\":\\"linux\\",\\"startTime\\":\\"$epsilonkit_agent_boot:$epsilonkit_agent_start\\"}" ;; esac',
    // Bash sets OSTYPE on macOS; other shells still ask uname.
    '  elif case "${OSTYPE-}" in darwin*) ;; *) [ "$(uname -s 2>/dev/null)" = Darwin ] ;; esac; then',
    ...darwin,
    '  fi ;;',
    'esac',
    ...buildHookTmuxPaneCapture()
  ]
}

/** A tmux pane's own server, socket and pane id: a hook from inside tmux names a conversation its
 *  server, not the EpsilonKit pane, keeps alive; also a lookup hint for the host's attachment check. */
export function buildHookTmuxPaneCapture(): string[] {
  return [
    'epsilonkit_tmux_pane=',
    'case "${TMUX_PANE:-}" in %[0-9]*) [ -z "${TMUX:-}" ] || epsilonkit_tmux_pane="$TMUX_PANE ${TMUX%,*,*}" ;; esac',
    '[ "$epsilonkit_tmux_pane" != "${ORCA_INHERITED_TMUX:-}" ] || epsilonkit_tmux_pane='
  ]
}
