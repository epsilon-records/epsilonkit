// Wait on-host in one bounded exec; repeated SSH polling spawned process bursts and triggered Windows EDR.
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  isWindowsRemoteHost,
  joinRemotePath,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'
import {
  EKID_PID_FILENAME,
  EKID_PID_MACHINE_FILENAME,
  EKID_READINESS_FILENAME,
  EKID_READINESS_MAX_BYTES,
  EKID_LAUNCH_MACHINE_COMMAND,
  POSIX_NO_SUCH_PROCESS_CASE
} from './ekid-remote-host-support'
import {
  parseEkidReadinessOutput,
  readEkidReadinessCommand,
  type EkidReadinessParse
} from './ekid-remote-launch'
import {
  ekidWindowsSlotOpCommand,
  readEkidWindowsEncodedAnswer
} from './ekid-remote-windows-node'
import { EKID_WINDOWS_READINESS_MARKER } from '../host-state/ekid-windows-host-script'

// Stay below the 30-second exec timeout so waits can answer before channel expiry.
export const EKID_READINESS_WAIT_MAX_SECONDS = 20

const EKID_LAUNCH_EXITED_MARKER = 'EKID_LAUNCH_EXITED'

function posixReadinessWaitCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string,
  waitSeconds: number
): string {
  const file = quotePosixShell(joinRemotePath(host, remoteInstallDir, EKID_READINESS_FILENAME))
  const read = `head -c ${EKID_READINESS_MAX_BYTES + 1} ${file} 2>/dev/null`
  const pidFile = quotePosixShell(joinRemotePath(host, remoteInstallDir, EKID_PID_FILENAME))
  const pidMachine = quotePosixShell(
    joinRemotePath(host, remoteInstallDir, EKID_PID_MACHINE_FILENAME)
  )
  return [
    // Fail early only on proven exit from the launching machine; shared homes and unverified PIDs must keep waiting.
    `ekid_launch_here() { ekid_recorded=$(cat ${pidMachine} 2>/dev/null) && [ -n "$ekid_recorded" ] && [ "$ekid_recorded" = "$(${EKID_LAUNCH_MACHINE_COMMAND} 2>/dev/null)" ]; };`,
    `ekid_launch_exited() { ekid_launch_here || return 1; pid=$(cat ${pidFile} 2>/dev/null); case "$pid" in "" | *[!0-9]*) return 1;; esac;`,
    `probe_error=$(LC_ALL=C kill -0 "$pid" 2>&1) || { case "$probe_error" in ${POSIX_NO_SUCH_PROCESS_CASE}) return 0;; esac; return 1; };`,
    // A zombie has exited too. /proc first (minimal distros ship no ps, #65477); ps on macOS. State follows the last ") ".
    'if ekid_launch_stat=$(cat "/proc/$pid/stat" 2>/dev/null); then ekid_launch_stat=${ekid_launch_stat##*") "};',
    'else ekid_launch_stat=$(ps -o stat= -p "$pid" 2>/dev/null) || ekid_launch_stat=; fi;',
    'case "$ekid_launch_stat" in Z*) return 0;; esac; return 1; };',
    // Probe fractional sleep once; POSIX hosts may support only integer seconds.
    'if sleep 0.05 2>/dev/null; then ekid_readiness_wait_step=0.05; ekid_readiness_full_every=5;',
    'else ekid_readiness_wait_step=1; ekid_readiness_full_every=1; fi;',
    // Bound elapsed time, not iterations: slow filesystem reads otherwise overrun the client exec deadline.
    `ekid_readiness_wait_end=$(($(date +%s) + ${waitSeconds})); ekid_readiness_polls=0;`,
    // Between full checks (every 0.25 s) only a builtin test watches for the file, so polling spawns nothing.
    `while :; do if [ -s ${file} ] || [ $((ekid_readiness_polls % ekid_readiness_full_every)) -eq 0 ]; then`,
    '[ "$(date +%s)" -lt "$ekid_readiness_wait_end" ] || break;',
    `[ "$(${read} | wc -l)" -gt 0 ] && break;`,
    `[ "$(${read} | wc -c)" -gt ${EKID_READINESS_MAX_BYTES} ] && break;`,
    `ekid_launch_exited && { echo ${EKID_LAUNCH_EXITED_MARKER}; break; };`,
    'fi; ekid_readiness_polls=$((ekid_readiness_polls + 1)); sleep "$ekid_readiness_wait_step"; done;',
    `${read} || true`
  ].join(' ')
}

export function ekidReadinessWaitCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string,
  waitSeconds: number
): string {
  const seconds = Math.max(0, Math.min(EKID_READINESS_WAIT_MAX_SECONDS, Math.ceil(waitSeconds)))
  if (!isWindowsRemoteHost(host)) {
    return posixReadinessWaitCommand(host, remoteInstallDir, seconds)
  }
  return ekidWindowsSlotOpCommand(host, remoteInstallDir, 'readiness-wait', [
    joinRemotePath(host, remoteInstallDir, EKID_READINESS_FILENAME),
    String(EKID_READINESS_MAX_BYTES),
    String(seconds)
  ])
}

export function parseEkidReadinessWaitOutput(
  host: RemoteHostPlatform,
  output: string
): EkidReadinessParse {
  return parseEkidReadinessOutput(
    isWindowsRemoteHost(host)
      ? (readEkidWindowsEncodedAnswer(output, EKID_WINDOWS_READINESS_MARKER) ?? '')
      : withoutLaunchExitedMarker(output)
  )
}

export function ekidLaunchExitedDuringWait(host: RemoteHostPlatform, output: string): boolean {
  return !isWindowsRemoteHost(host) && output.startsWith(`${EKID_LAUNCH_EXITED_MARKER}\n`)
}

function withoutLaunchExitedMarker(output: string): string {
  return output.startsWith(`${EKID_LAUNCH_EXITED_MARKER}\n`)
    ? output.slice(EKID_LAUNCH_EXITED_MARKER.length + 1)
    : output
}

export function readEkidReadinessNowCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string
): string {
  // Windows host wait with zero delay substitutes for the unavailable head command.
  return isWindowsRemoteHost(host)
    ? ekidReadinessWaitCommand(host, remoteInstallDir, 0)
    : readEkidReadinessCommand(host, remoteInstallDir)
}
