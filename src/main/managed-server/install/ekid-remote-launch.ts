// Redirect detached candidate stdout to its version directory so readiness does not hold SSH open.
import type { EkidLaunchEnvEntry } from './ekid-host-transport'
import {
  EKID_LAUNCHER_FILENAME,
  EKID_SERVER_ENTRY_FILENAME
} from '../../../shared/remote-runtime/ekid-distribution/ekid-artifacts'
import { EKID_STANDALONE_POSIX_EXECUTABLE } from '../../../shared/remote-runtime/ekid-distribution/ekid-standalone-executable'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  isWindowsRemoteHost,
  joinRemotePath,
  remoteBasename,
  remoteDirname,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'
import { RELAY_REMOTE_DIR } from './remote-install-root'
import { EKID_WSL_HOST_ENV } from '../../../shared/remote-runtime/serve-supervisor/ekid-server-launch-env'
import {
  assertPosixEkidHost as assertPosixHost,
  EKID_LOG_FILENAME,
  EKID_PID_FILENAME,
  EKID_LAUNCH_MACHINE_COMMAND,
  EKID_PID_MACHINE_FILENAME,
  EKID_READINESS_FILENAME,
  EKID_READINESS_MAX_BYTES,
  posixProcessAliveShellFunction,
  posixProcessArgsShellFunction
} from './ekid-remote-host-support'
import {
  EKID_LAUNCH_SPAWNED_MARKER,
  posixSlotProcessScanShellFunction,
  posixWaitForSlotExecCommand,
  writeEkidPidAtomicallyCommand
} from './ekid-remote-pid-marker'
import { buildCompactSlotLaunchGuard } from './ekid-cross-ns-probe'
import type { ServeReadiness } from '../../server/serve-readiness'
import { selectEkidSlotRuntimeCommand } from './ekid-remote-runtime'
import { EKID_STOP_REQUEST_FILENAME } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-stop-request'
import { ekidWindowsSlotOpCommand } from './ekid-remote-windows-node'
import {
  captureEkidLaunchSshSessionCommand,
  recordsEkidLaunchSshSession,
  writeEkidLaunchSshSessionCommand
} from './ekid-launch-ssh-session'
import { ekidLaunchSshAuthSockParts, type PreparedLaunchSshAuthSock } from './ekid-ssh-auth-sock'
import {
  EKID_E2E_IDLE_TIMEOUT_ENV,
  readEkidE2EIdleTimeoutMs
} from '../../../shared/remote-runtime/ekid-lifecycle/ekid-idle-exit'
import { EKID_MANAGED_ACTIVATION_ROOT_ENV } from '../../../shared/remote-runtime/serve-supervisor/ekid-managed-launch-env'

export type EkidLaunchSpec = {
  remoteInstallDir: string
  nodePath: string
  fullVersion: string
  /** Shared across versions; rollback requires a snapshot. */
  userDataDir: string
  bindHost: string
  port: number
  /** Shared activation fence; managed SSH launches may idle out. */
  activationRoot: string
}

/** Older ekid versions ignore these launch variables. */
export function ekidManagedLaunchEnv(
  spec: EkidLaunchSpec,
  env: NodeJS.ProcessEnv = process.env
): [string, string][] {
  const e2eTimeout = readEkidE2EIdleTimeoutMs(env)
  return [
    [EKID_MANAGED_ACTIVATION_ROOT_ENV, spec.activationRoot],
    ...(e2eTimeout === null
      ? []
      : [[EKID_E2E_IDLE_TIMEOUT_ENV, String(e2eTimeout)] satisfies [string, string]])
  ]
}

/** WSL without systemd kills nohup children with wsl.exe --exec; use a separate session. */
export type EkidLaunchDetach = 'nohup' | 'setsid'

/** Halving V8's 16 MB semi-spaces saves ~30 MB idle RSS; a CLI flag because the heap cannot be resized later. */
export const EKID_RUNTIME_V8_FLAGS = '--max-semi-space-size=8'

/** Pass bind explicitly so launch policy cannot change with installed-version defaults. */
export function ekidLaunchCommand(
  host: RemoteHostPlatform,
  spec: EkidLaunchSpec,
  detach: EkidLaunchDetach = 'nohup',
  hostEnv: readonly EkidLaunchEnvEntry[] = [],
  options: { preparedSshAuthSock?: PreparedLaunchSshAuthSock | null } = {}
): string {
  assertPosixHost(host)
  const authSock = ekidLaunchSshAuthSockParts(options.preparedSshAuthSock)
  // Relative artifact paths + single shell variables ($ekid_sd/$ekid_ud) keep long paths O(1) inside WSL command budgets.
  const dir = '"$ekid_sd"'
  const readiness = quotePosixShell(EKID_READINESS_FILENAME)
  const log = quotePosixShell(EKID_LOG_FILENAME)
  const pidFile = '"$ekid_pid"'
  const entry = `"$ekid_sd/${EKID_LAUNCHER_FILENAME}"`
  const standalone = `"$ekid_sd/${EKID_STANDALONE_POSIX_EXECUTABLE}"`
  const baseDir = remoteDirname(spec.remoteInstallDir, host)
  // Tighten only the managed root, never an unrelated custom-slot parent.
  const privateDirs = [
    ...(remoteBasename(baseDir, host) === RELAY_REMOTE_DIR ? [quotePosixShell(baseDir)] : []),
    dir
  ]
  // Capture in the launching shell; detached subshell variables do not return here.
  const recordSession = detach === 'nohup' && recordsEkidLaunchSshSession(host)
  const launchEnv = [
    `ORCA_VERSION=${quotePosixShell(spec.fullVersion)}`,
    'ORCA_USER_DATA="$ekid_ud"',
    ...ekidManagedLaunchEnv(spec).map(([name, value]) => `${name}=${quotePosixShell(value)}`)
  ]
  const selectRt = selectEkidSlotRuntimeCommand(host, spec.remoteInstallDir, spec.nodePath, {
    dirVar: 'ekid_sd'
  })
  return [
    `ekid_sd=${quotePosixShell(spec.remoteInstallDir.replace(/\/+$/, '') || '/')}; ekid_ud=${quotePosixShell(spec.userDataDir.replace(/\/+$/, '') || '/')}; ekid_pid="$ekid_sd/${EKID_PID_FILENAME}"; ekid_pick_rt() { ${selectRt}; };`,
    buildCompactSlotLaunchGuard(host, spec),
    `ekid_wait_exec() { ${posixWaitForSlotExecCommand('"$1"')} }; { chmod 700 ${privateDirs.join(' ')} 2>/dev/null || :; } && cd ${dir} && ekid_pick_rt &&`,
    `if [ -x ${standalone} ]; then ekid_launch_entry=; ekid_launch_v8_flags=; else ekid_launch_entry=${entry}; ekid_launch_v8_flags=${quotePosixShell(EKID_RUNTIME_V8_FLAGS)}; fi &&`,
    '{ ekid_lock_claim "$ekid_ldir" || ekid_guard_abort M3; } &&',
    // Atomically stage and replace boot ownership markers before truncating readiness or spawning, restoring original data-root marker on failure.
    '{ if [ -n "$ekid_lboot" ]; then ekid_dbt="$ekid_data_boot.tmp.$$"; ekid_pbt="$ekid_pid-boot.tmp.$$"; ekid_dbb="$ekid_data_boot.bak.$$"; ' +
      'mkdir -p "$ekid_ud" 2>/dev/null && [ ! -d "$ekid_data_boot" ] && [ ! -d "$ekid_pid-boot" ] && { [ ! -e "$ekid_data_boot" ] || ln "$ekid_data_boot" "$ekid_dbb" 2>/dev/null || cp -p "$ekid_data_boot" "$ekid_dbb" 2>/dev/null; } && ' +
      'printf "%s\\n" "$ekid_lboot" > "$ekid_dbt" 2>/dev/null && printf "%s\\n%s\\n%s\\n" "$ekid_lboot" "$ekid_lmid" "${ekid_flk:+pre:$ekid_flk}" > "$ekid_pbt" 2>/dev/null && ' +
      'command mv -f "$ekid_dbt" "$ekid_data_boot" 2>/dev/null && ' +
      '{ { command mv -f "$ekid_pbt" "$ekid_pid-boot" 2>/dev/null && { rm -f "$ekid_dbb" 2>/dev/null || :; }; } || { if [ -e "$ekid_dbb" ]; then command mv -f "$ekid_dbb" "$ekid_data_boot" 2>/dev/null; else rm -f "$ekid_data_boot" 2>/dev/null; fi; false; }; }; ' +
      'else rm -f "$ekid_pid-boot" "$ekid_data_boot" 2>/dev/null; fi; } &&',
    `: > ${readiness} && chmod 600 ${readiness} && { chmod 600 ${pidFile} ${log} 2>/dev/null || :; } && rm -f ${quotePosixShell(EKID_STOP_REQUEST_FILENAME)} || exit 1;`,
    // Record the launching machine right before spawning; absent boot_id on macOS leaves it empty.
    `{ ${EKID_LAUNCH_MACHINE_COMMAND};}>"$ekid_pid${EKID_PID_MACHINE_FILENAME.slice(EKID_PID_FILENAME.length)}" 2>/dev/null;`,
    ...(recordSession ? [captureEkidLaunchSshSessionCommand()] : []),
    ...authSock.sync,
    // A failed write must not leave the previous run's PID to be judged instead (#51014). Not in the
    // && chain: nohup backgrounds that whole chain, where this would race the PID write below.
    `rm -f ${pidFile};`,
    ...(detach === 'setsid'
      ? setsidLaunchTail(spec, readiness, log, pidFile, launchEnv, hostEnv)
      : [
          // Open redirects under 077 before restoring daemon login umask; child clears pre:flock while holding FD 9, then closes FD 9 before exec.
          `{ trap - EXIT INT TERM && ekid_fin_boot && exec 9>&- && umask "$ekid_login_umask" && ${PRESERVE_STRIPPED_BUN_CA_POLICY_SH} && unset BUN_BE_BUN BUN_OPTIONS &&`,
          ...authSock.exportEnv,
          ...launchEnv,
          // exec keeps $! equal to runtime PID; in-place launcher loading also preserves older clients’ argv checks.
          'exec nohup "$ekid_runtime" $ekid_runtime_flags $ekid_launch_v8_flags ${ekid_launch_entry:+"$ekid_launch_entry"}',
          `--json --bind ${quotePosixShell(spec.bindHost)} --port ${String(spec.port)};`,
          `} > ${readiness} 2>> ${log} < /dev/null & ekid_bg=$!; printf "%s\\n%s\\n" ${EKID_LAUNCH_SPAWNED_MARKER} "$ekid_bg";`,
          `if ${writeEkidPidAtomicallyCommand('"$ekid_bg"', '$ekid_pid')}; then {`,
          'ekid_wait_exec "$ekid_bg";',
          ...(recordSession
            ? [`${writeEkidLaunchSshSessionCommand(host, spec.userDataDir)} &&`]
            : []),
          `cat ${pidFile}; }; else ekid_wait_exec "$ekid_bg"; false; fi`
        ])
  ].join(' ')
}

// Any stripped BUN_OPTIONS sets the boolean skip signal without shell flag matching.
const PRESERVE_STRIPPED_BUN_CA_POLICY_SH =
  '{ [ -z "${BUN_OPTIONS:-}" ] || export ORCA_OS_CA_POLICY_SET=1; }'

/** setsid -f exits its parent, so the exec child records $$; BusyBox uses background setsid without -f. */
function setsidLaunchTail(
  spec: EkidLaunchSpec,
  readiness: string,
  log: string,
  pidFile: string,
  launchEnv: readonly string[],
  hostEnv: readonly EkidLaunchEnvEntry[]
): string[] {
  return [
    'ekid_attempt="$(date +%s).$$"; ekid_ticket="$ekid_llock.ticket.$ekid_attempt"; ekid_spid="$ekid_llock.spid.$ekid_attempt"; rm -f "$ekid_spid" "$ekid_spid.tmp" 2>/dev/null; : > "$ekid_ticket" || exit 1;',
    ...launchEnv,
    // Only WSL setsid launches receive this marker.
    `${EKID_WSL_HOST_ENV}=1`,
    ...hostEnv.map(launchEnvAssignment),
    'sh -c \'ekid_detach() { if setsid -f true >/dev/null 2>&1; then setsid -f "$@"; ' +
      'else setsid "$@" & fi; }; ekid_detach "$@"\' ekid-detach',
    // Detached child writes its PID, finalizes .ekid-pid-boot while still holding FD 9, then closes FD 9 before exec.
    'sh -c \'[ -e "$3" ] || exit 1; echo $$ > "$1.tmp" && mv -f "$1.tmp" "$1" && [ -e "$3" ] && ' +
      '{ [ -z "$4" ] || [ "$6" != flock ] || { printf "%s\\n%s\\n" "$4" "$5" > "$7.tmp.$$" 2>/dev/null && command mv -f "$7.tmp.$$" "$7" 2>/dev/null || { rm -f "$7.tmp.$$" 2>/dev/null; false; }; }; } && ' +
      'exec 9>&- && umask "$2" && shift 7 && ' +
      `${PRESERVE_STRIPPED_BUN_CA_POLICY_SH} && unset BUN_BE_BUN BUN_OPTIONS && exec "$@"' ekid-launch "$ekid_spid"`,
    '"$ekid_login_umask" "$ekid_ticket" "$ekid_lboot" "$ekid_lmid" "$ekid_flk" "$ekid_pid-boot" "$ekid_runtime" $ekid_runtime_flags $ekid_launch_v8_flags ${ekid_launch_entry:+"$ekid_launch_entry"}',
    `--json --bind ${quotePosixShell(spec.bindHost)} --port ${String(spec.port)} > ${readiness} 2>> ${log} < /dev/null && { printf "%s\\n" ${EKID_LAUNCH_SPAWNED_MARKER};`,
    'ekid_send=$(($(date +%s) + 5)); while [ ! -s "$ekid_spid" ] && [ "$(date +%s)" -lt "$ekid_send" ]; do ekid_wstep; done; ' +
      'if [ ! -s "$ekid_spid" ]; then rm -f "$ekid_ticket" 2>/dev/null; sleep 0.05 2>/dev/null || :; ' +
      'ekid_bg=$(cat "$ekid_spid" 2>/dev/null); rm -f "$ekid_spid" 2>/dev/null; ' +
      `case "$ekid_bg" in "" | *[!0-9]* ) ;; * ) printf "%s\\n%s\\n" ${EKID_LAUNCH_SPAWNED_MARKER} "$ekid_bg"; ekid_wait_exec "$ekid_bg" ;; esac; false; ` +
      'else ekid_bg=$(cat "$ekid_spid" 2>/dev/null); rm -f "$ekid_spid" 2>/dev/null; ' +
      `case "$ekid_bg" in "" | *[!0-9]* ) rm -f "$ekid_ticket" 2>/dev/null; false;; ` +
      `* ) printf "%s\\n%s\\n" ${EKID_LAUNCH_SPAWNED_MARKER} "$ekid_bg"; if ${writeEkidPidAtomicallyCommand('"$ekid_bg"', '$ekid_pid')}; then ekid_wait_exec "$ekid_bg" && { rm -f "$ekid_ticket" 2>/dev/null; cat ${pidFile}; }; ` +
      'else ekid_wait_exec "$ekid_bg"; rm -f "$ekid_ticket" 2>/dev/null; false; fi;; esac; fi; }'
  ]
}

function launchEnvAssignment([name, value, mode]: EkidLaunchEnvEntry): string {
  if (mode !== 'keep-existing') {
    return `${assertEnvName(name)}=${quotePosixShell(value)}`
  }
  // Inside "${NAME:-default}" quotes are literal, so only quote-free defaults are expressible.
  if (!/^[A-Za-z0-9._=:,/-]+$/.test(value)) {
    throw new Error(`ekid_launch_env_default_invalid:${name}`)
  }
  return `${assertEnvName(name)}="\${${name}:-${value}}"`
}

function assertEnvName(name: string): string {
  if (!/^[A-Z_][A-Z0-9_]*$/.test(name)) {
    throw new Error(`ekid_launch_env_name_invalid:${name}`)
  }
  return name
}

export function readEkidReadinessCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string
): string {
  assertPosixHost(host)
  const readiness = quotePosixShell(
    joinRemotePath(host, remoteInstallDir, EKID_READINESS_FILENAME)
  )
  return `head -c ${EKID_READINESS_MAX_BYTES + 1} ${readiness} 2>/dev/null || true`
}

/** LIVE/DEAD/UNKNOWN distinguish proven state from missing/denied identity probes.
 * No PID or readiness file means NEVER_LAUNCHED, which also proves this slot has no process. */
export function ekidLivenessProbeCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string
): string {
  if (isWindowsRemoteHost(host)) {
    return ekidWindowsSlotOpCommand(host, remoteInstallDir, 'liveness', [remoteInstallDir])
  }
  const pidFile = quotePosixShell(joinRemotePath(host, remoteInstallDir, EKID_PID_FILENAME))
  const readiness = quotePosixShell(
    joinRemotePath(host, remoteInstallDir, EKID_READINESS_FILENAME)
  )
  const launcher = quotePosixShell(joinRemotePath(host, remoteInstallDir, EKID_LAUNCHER_FILENAME))
  const server = quotePosixShell(
    joinRemotePath(host, remoteInstallDir, EKID_SERVER_ENTRY_FILENAME)
  )
  const standalone = quotePosixShell(
    joinRemotePath(host, remoteInstallDir, EKID_STANDALONE_POSIX_EXECUTABLE)
  )
  return [
    posixProcessAliveShellFunction({ refuseUnverifiable: true }),
    posixProcessArgsShellFunction(),
    // PID reuse needs argv identity; absent ps leaves conservative liveness checks to decide.
    `ekid_launcher=${launcher}; ekid_server=${server}; ekid_standalone=${standalone};`,
    // The probe's own shell, or the shell wrapping it, carries the slot paths in its argv; after a
    // restart either can hold the old PID. A shell elsewhere may be an older launcher's live parent.
    // Match standalone server flag `--json` so BUN_BE_BUN child workers (detached daemon/CLI) never mimic server liveness.
    'ekid_reused() { { [ "$1" = "$$" ] || [ "$1" = "$PPID" ]; } && return 0; ' +
      'args=$(ekid_args "$1") && [ -n "$args" ] && ' +
      'case "$args" in *"$ekid_launcher"* | *"$ekid_server"* | *"$ekid_standalone --json"*) return 1;; *) return 0;; esac; };',
    posixSlotProcessScanShellFunction(),
    `pid=$(cat ${pidFile} 2>/dev/null);`,
    'case "$pid" in',
    `"" ) if [ -e ${pidFile} ] || [ -e ${readiness} ]; then ekid_unnamed; else echo ${EKID_NEVER_LAUNCHED}; fi;;`,
    '*[!0-9]* ) ekid_unnamed;;',
    '* ) if ekid_reused "$pid"; then echo DEAD; elif ekid_alive "$pid"; then echo LIVE; else echo DEAD; fi;;',
    'esac'
  ].join(' ')
}

export const EKID_NEVER_LAUNCHED = 'NEVER_LAUNCHED'

export type EkidLiveness = 'LIVE' | 'DEAD' | 'UNKNOWN' | typeof EKID_NEVER_LAUNCHED

export function parseEkidLiveness(output: string): EkidLiveness {
  const value = output.trim().split('\n').pop()?.trim()
  return value === 'LIVE' || value === 'DEAD' || value === EKID_NEVER_LAUNCHED ? value : 'UNKNOWN'
}

/** Only DEAD/NEVER_LAUNCHED permit lifecycle changes; UNKNOWN proves nothing. */
export function ekidLivenessProvenExited(liveness: EkidLiveness): boolean {
  return liveness === 'DEAD' || liveness === EKID_NEVER_LAUNCHED
}

export function ekidLivenessAnswerBlocksGc(output: string): boolean {
  return ekidLivenessBlocksGc(parseEkidLiveness(output))
}

export function ekidLivenessBlocksGc(liveness: EkidLiveness): boolean {
  return !ekidLivenessProvenExited(liveness)
}

export type EkidReadinessParse =
  | { state: 'ready'; readiness: ServeReadiness }
  | { state: 'pending' }
  | { state: 'malformed'; reason: string }

/** Treat an unfinished last line as pending; polling can race a candidate stdout append. */
export function parseEkidReadinessOutput(raw: string): EkidReadinessParse {
  if (Buffer.byteLength(raw, 'utf8') > EKID_READINESS_MAX_BYTES) {
    return { state: 'malformed', reason: 'readiness payload exceeds the 256 KiB limit' }
  }
  const lines = raw.split('\n')
  for (const [index, line] of lines.entries()) {
    const trimmed = line.trim()
    if (!trimmed.startsWith('{')) {
      continue
    }
    let parsed: unknown
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      // Only an unterminated last line can recover from a partial write.
      return index === lines.length - 1
        ? { state: 'pending' }
        : { state: 'malformed', reason: 'readiness line is not valid JSON' }
    }
    if (typeof parsed !== 'object' || parsed === null) {
      continue
    }
    const payload = parsed as { type?: unknown }
    if (payload.type !== 'epsilonkit_server_ready') {
      return {
        state: 'malformed',
        reason: `expected an epsilonkit_server_ready line, got type=${JSON.stringify(payload.type)}`
      }
    }
    return { state: 'ready', readiness: toServeReadiness(payload as Record<string, unknown>) }
  }
  return { state: 'pending' }
}

function toServeReadiness(payload: Record<string, unknown>): ServeReadiness {
  return {
    runtimeId: typeof payload.runtimeId === 'string' ? payload.runtimeId : '',
    boundEndpoint: typeof payload.boundEndpoint === 'string' ? payload.boundEndpoint : null,
    advertisedEndpoint:
      typeof payload.advertisedEndpoint === 'string' ? payload.advertisedEndpoint : null,
    managedWslCliReconciliation:
      payload.managedWslCliReconciliation === 'pending' ||
      payload.managedWslCliReconciliation === 'failed'
        ? payload.managedWslCliReconciliation
        : 'settled',
    pairing: payload.pairing as ServeReadiness['pairing'],
    ...(payload.health ? { health: payload.health as ServeReadiness['health'] } : {})
  }
}
