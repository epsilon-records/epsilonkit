import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

/**
 * `ekid_owner_gone`: 0 when the launch-mutex owner file being judged (`$ekid_of`, PID
 * `$ekid_lp`, lines `$ekid_oh` boot, `$ekid_os` start, `$ekid_omid` machine, `$ekid_oflk`
 * flock) provably has no live owner, so the guard may remove it.
 * - An owner of this instance (exact boot line) is judged by its PID and start time alone.
 * - An owner naming this boot and PID-namespace id under another PID 1 start (a restarted instance
 *   that got the ended namespace's id back) is judged by its PID first. If that proves nothing (the
 *   PID now names a process we can't signal, or no start time), the cross-instance rules still
 *   apply: a held flock, an ended namespace, an owner file older than this boot.
 * - Any other owner gets only the cross-instance rules.
 */
export function posixLaunchMutexOwnerGoneFunction(
  host: RemoteHostPlatform,
  fileMtimeExpr: (varName: string) => string
): string {
  const endedNamespace =
    host.os === 'darwin'
      ? []
      : ['ekid_owner_ns_ended "$ekid_of" "$ekid_oh" "$ekid_omid" && return 0;']
  return [
    'ekid_owner_gone() {',
    'ekid_omm=0; { { [ -n "$ekid_lid" ] && [ "$ekid_omid" = "$ekid_lid" ]; } || { [ -z "$ekid_lmid" ] && ekid_path_is_local "$ekid_of"; }; } && ekid_omm=1;',
    'ekid_oexact=0; { { [ -n "$ekid_lboot" ] && [ "$ekid_oh" = "$ekid_lboot" ] && [ "$ekid_omm" = 1 ]; } || { [ -z "$ekid_lboot" ] && [ -z "$ekid_oh" ] && ekid_path_is_local "$ekid_of"; }; } && ekid_oexact=1;',
    'if [ "$ekid_oexact" = 1 ] || { [ "$ekid_omm" = 1 ] && ekid_owner_here "$ekid_oh"; }; then',
    'ekid_pid_state "$ekid_lp"; ekid_lps=$?; [ "$ekid_lps" -eq 1 ] && return 0;',
    'if [ "$ekid_lps" -eq 0 ] && [ -n "$ekid_os" ]; then ekid_cs=$(ekid_pstart "$ekid_lp" 2>/dev/null); [ -n "$ekid_cs" ] && [ "$ekid_cs" != "$ekid_os" ] && return 0; fi;',
    '[ "$ekid_oexact" = 1 ] && return 1; fi;',
    // Kernel flock spans Linux PID namespaces: holding FD 9 proves a same-kernel local flock owner exited.
    '[ "$ekid_flk" = flock ] && [ "$ekid_oflk" = flock ] && [ -n "$ekid_lboot" ] && [ "${ekid_oh%:*}" = "${ekid_lboot%:*}" ] && ekid_path_is_local "$ekid_of" && return 0;',
    // Without flock on both sides, a same-kernel owner from an ended WSL PID namespace is still provably gone; otherwise require reboot.
    ...endedNamespace,
    `ekid_om=$(${fileMtimeExpr('ekid_of')});`,
    'case "$ekid_om:$ekid_bt" in [0-9]*:[0-9]*) [ "$ekid_om" -lt "$ekid_bt" ] && ekid_path_is_local "$ekid_of" && return 0 ;; esac; return 1; };'
  ].join(' ')
}
