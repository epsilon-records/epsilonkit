/** macOS pins Local Network attribution at spawn: SSH-launched terminals can lose LAN access after sshd-session exits (#25934; Apple TN3179). Record the nearest session plus start time and matching slot PID; preserve earlier attribution while a live terminal daemon survives ekid restarts. */
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import { EKID_PID_FILENAME } from './ekid-remote-host-support'

export const EKID_LAUNCH_SSH_SESSION_FILENAME = '.ekid-launch-ssh-session'

const LOCAL_NETWORK_PRIVACY_MAJOR = 15
// Bounds the ancestor walk; real chains are a few processes deep.
const MAX_ANCESTOR_DEPTH = 32

export function recordsEkidLaunchSshSession(host: RemoteHostPlatform): boolean {
  return host.os === 'darwin'
}

/** Choose the nearest sshd ancestor, which exits with this session; a listener farther up would remain alive. */
export function ekidSshSessionAncestorShellFunction(): string {
  return (
    'ekid_ssh_session() { ekid_sp=$1; ekid_si=0; ' +
    `while [ "$ekid_si" -lt ${MAX_ANCESTOR_DEPTH} ]; do ` +
    'case "$ekid_sp" in "" | *[!0-9]* | 0 | 1) return 1;; esac; ' +
    'ekid_sc=$(ps -o comm= -p "$ekid_sp" 2>/dev/null) || return 1; ' +
    'case "${ekid_sc##*/}" in sshd*) ' +
    'ekid_ss=$(ps -o lstart= -p "$ekid_sp" 2>/dev/null) || return 1; ' +
    // Why unquoted: normalizes lstart's padding so a later read compares equal.
    'echo "$ekid_sp" $ekid_ss; return 0;; esac; ' +
    'ekid_sp=$(ps -o ppid= -p "$ekid_sp" 2>/dev/null | tr -d " "); ' +
    'ekid_si=$((ekid_si + 1)); done; return 1; };'
  )
}

/** Capture before detach without failing launch. */
export function captureEkidLaunchSshSessionCommand(): string {
  return (
    `${ekidSshSessionAncestorShellFunction()} ` +
    'ekid_session=$(ekid_ssh_session "$$" 2>/dev/null) || ekid_session=;'
  )
}

function recordPath(host: RemoteHostPlatform, userDataDir: string): string {
  return quotePosixShell(joinRemotePath(host, userDataDir, EKID_LAUNCH_SSH_SESSION_FILENAME))
}

/** Return 0 for this root's live daemon, 1 for absence, 2 for unreadable argv; PID files alone may name recycled processes. */
function liveDaemonShellFunction(host: RemoteHostPlatform, userDataDir: string): string {
  const daemonDir = quotePosixShell(joinRemotePath(host, userDataDir, 'daemon'))
  return (
    `ekid_daemon_live() { ekid_ddir=${daemonDir}; for ekid_df in "$ekid_ddir"/daemon-v*.pid; do ` +
    '[ -f "$ekid_df" ] || continue; ' +
    'ekid_dp=$(sed -n \'s/.*"pid":\\([0-9][0-9]*\\).*/\\1/p\' "$ekid_df" | head -n 1); ' +
    '[ -n "$ekid_dp" ] || continue; ' +
    'kill -0 "$ekid_dp" 2>/dev/null || continue; ' +
    'ekid_da=$(ps -o args= -p "$ekid_dp" 2>/dev/null); [ -n "$ekid_da" ] || return 2; ' +
    'case "$ekid_da" in *daemon-entry*"$ekid_ddir"* | *"$ekid_ddir"*daemon-entry*) return 0;; esac; ' +
    'done; return 1; };'
  )
}

/** After recording $!, preserve the live daemon's earlier session; otherwise record this launch's session. */
export function writeEkidLaunchSshSessionCommand(
  host: RemoteHostPlatform,
  userDataDir: string
): string {
  const file = recordPath(host, userDataDir)
  return (
    // First-deploy detach may run before ekid creates its data root.
    `{ ekid_bg=$!; ( umask 077; mkdir -p ${quotePosixShell(userDataDir)} ); ` +
    `${liveDaemonShellFunction(host, userDataDir)} ` +
    'ekid_daemon_live; ekid_dl=$?; ' +
    'if [ "$ekid_dl" = 0 ]; then ' +
    `ekid_prev=$(cat ${file}); rm -f ${file}; set -- $ekid_prev; ` +
    `[ "$#" -lt 3 ] || { shift; ( umask 077; echo "$ekid_bg" "$@" > ${file} ); }; ` +
    // Unreadable daemon identity leaves attribution unknown, never assigned to this launch.
    `elif [ "$ekid_dl" = 2 ]; then rm -f ${file}; ` +
    `else rm -f ${file}; [ -z "$ekid_session" ] || ` +
    `( umask 077; echo "$ekid_bg" $ekid_session > ${file} ); fi; :; } 2>/dev/null`
  )
}

export function ekidLaunchSshSessionProbeCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string,
  userDataDir: string
): string {
  const file = recordPath(host, userDataDir)
  const pidFile = quotePosixShell(joinRemotePath(host, remoteInstallDir, EKID_PID_FILENAME))
  return [
    'ekid_mac=$(sw_vers -productVersion 2>/dev/null) || { echo NOT_APPLICABLE; exit 0; };',
    'ekid_major=${ekid_mac%%.*};',
    'case "$ekid_major" in "" | *[!0-9]*) echo UNVERIFIABLE; exit 0;; esac;',
    `[ "$ekid_major" -ge ${LOCAL_NETWORK_PRIVACY_MAJOR} ] || { echo NOT_APPLICABLE; exit 0; };`,
    `ekid_rec=$(cat ${file} 2>/dev/null) || { echo NOT_RECORDED; exit 0; };`,
    `ekid_pid=$(cat ${pidFile} 2>/dev/null);`,
    'set -- $ekid_rec;',
    'case "$1:$2" in *[!0-9:]* | :* | *:) echo NOT_RECORDED; exit 0;; esac;',
    '[ "$1" = "$ekid_pid" ] || { echo NOT_RECORDED; exit 0; };',
    'ekid_sshd=$2; shift 2; ekid_want=$*;',
    // A ps that can't list this shell can't prove another process absent.
    'ps -o pid= -p "$$" >/dev/null 2>&1 || { echo UNVERIFIABLE; exit 0; };',
    'ekid_now=$(ps -o lstart= -p "$ekid_sshd" 2>/dev/null); ekid_now=$(echo $ekid_now);',
    // A reused PID with another start time is a different process: the session is gone.
    'if [ -z "$ekid_now" ] || [ "$ekid_now" != "$ekid_want" ]; then echo EXITED; else echo LIVE; fi'
  ].join(' ')
}

/** `not-recorded` covers older launches and clients: the condition is unknown, never assumed. */
export type EkidLaunchSshSession =
  | 'live'
  | 'exited'
  | 'unverifiable'
  | 'not-recorded'
  | 'not-applicable'

export function parseEkidLaunchSshSession(output: string): EkidLaunchSshSession {
  switch (output.trim().split('\n').pop()?.trim() ?? '') {
    case 'LIVE':
      return 'live'
    case 'EXITED':
      return 'exited'
    case 'NOT_RECORDED':
      return 'not-recorded'
    case 'NOT_APPLICABLE':
      return 'not-applicable'
    default:
      return 'unverifiable'
  }
}
