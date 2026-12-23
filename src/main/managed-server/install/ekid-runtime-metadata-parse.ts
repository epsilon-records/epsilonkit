import {
  findTransport,
  PRIMARY_RUNTIME_METADATA_FILE,
  type RuntimeMetadata
} from '../../../shared/remote-runtime/bootstrap/runtime-bootstrap'
import {
  EKID_LAUNCHER_FILENAME,
  EKID_SERVER_ENTRY_FILENAME
} from '../../../shared/remote-runtime/ekid-distribution/ekid-artifacts'
import { EKID_STANDALONE_POSIX_EXECUTABLE } from '../../../shared/remote-runtime/ekid-distribution/ekid-standalone-executable'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { EKID_LOCK_FILE_NAME } from '../../ekid/instance-lock/ekid-instance-lock'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import {
  EKID_PID_FILENAME,
  posixProcessAliveShellFunction,
  posixProcessArgsShellFunction
} from './ekid-remote-host-support'
import {
  EKID_LAUNCH_REUSED_MARKER,
  posixLaunchBootIdentityAssignment,
  posixMachineIdAssignment,
  posixSlotServerArgsMatchShellFunction,
  writeEkidPidAtomicallyCommand
} from './ekid-remote-pid-marker'

export const EKID_RUNTIME_METADATA_MAX_BYTES = 64 * 1024

export function parseEndpointPort(
  endpoint: string | null | undefined,
  options: { websocketOnly?: boolean } = {}
): number | null {
  if (!endpoint) {
    return null
  }
  try {
    const url = new URL(endpoint)
    const isWs = url.protocol === 'ws:' || url.protocol === 'wss:'
    const isHttp = url.protocol === 'http:' || url.protocol === 'https:'
    if (!isWs && (options.websocketOnly || !isHttp)) {
      return null
    }
    const port = url.port
      ? Number(url.port)
      : url.protocol === 'ws:' || url.protocol === 'http:'
        ? 80
        : 443
    return Number.isInteger(port) && port > 0 && port <= 65_535 ? port : null
  } catch {
    return null
  }
}

function isTransportEntry(value: unknown): value is RuntimeMetadata['transports'][number] {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    'kind' in value &&
    typeof value.kind === 'string' &&
    'endpoint' in value &&
    typeof value.endpoint === 'string'
  )
}

function isRuntimeMetadataRecord(value: unknown): value is RuntimeMetadata {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false
  }
  if (!('pid' in value) || typeof value.pid !== 'number') {
    return false
  }
  if ('transports' in value && value.transports !== undefined) {
    return Array.isArray(value.transports) && value.transports.every(isTransportEntry)
  }
  return 'transport' in value && isTransportEntry(value.transport)
}

/** Extracts a runtime's pid, runtimeId, and websocket port from `epsilonkit-runtime.json`. */
export function parseEkidRuntimeMetadataEndpoint(
  raw: string,
  expectedRuntimeId?: string | null
): { pid: number; port: number; runtimeId: string | null } | null {
  if (!raw.trim() || Buffer.byteLength(raw, 'utf8') > EKID_RUNTIME_METADATA_MAX_BYTES) {
    return null
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return null
  }
  if (!isRuntimeMetadataRecord(parsed) || !Number.isSafeInteger(parsed.pid) || parsed.pid <= 0) {
    return null
  }
  const runtimeId =
    typeof parsed.runtimeId === 'string' && parsed.runtimeId ? parsed.runtimeId : null
  if (expectedRuntimeId && runtimeId !== expectedRuntimeId) {
    return null
  }
  const ws = findTransport(parsed, 'websocket')
  const port = parseEndpointPort(ws?.endpoint, { websocketOnly: true })
  return port === null ? null : { pid: parsed.pid, port, runtimeId }
}

export function parseLaunchMarkerPid(output: string, marker: string): number | null {
  const lines = output.split(/\r?\n/u).map((line) => line.trim())
  const idx = lines.lastIndexOf(marker)
  if (idx === -1) {
    return null
  }
  const next = lines[idx + 1] ?? ''
  if (!/^[1-9]\d*$/u.test(next)) {
    return null
  }
  const pid = Number(next)
  return Number.isSafeInteger(pid) ? pid : null
}

export function parseReusedIncumbentPid(output: string): number | null {
  return parseLaunchMarkerPid(output, EKID_LAUNCH_REUSED_MARKER)
}

/** Shell fragment verifying that `ekid_mm` (metadata mtime) and `ekid.lock` match the current incarnation of `pidExpr`. */
export function posixMetadataIncarnationCheckShell(
  host: RemoteHostPlatform,
  pidExpr: string,
  lockPath: string
): string {
  return host.os === 'darwin'
    ? `ekid_ls=$(TZ=UTC LC_ALL=C ps -o lstart= -p ${pidExpr} 2>/dev/null | sed 's/^ *//; s/  */ /g'); ` +
        'ekid_psec=$(TZ=UTC LC_ALL=C date -j -f "%a %b %e %T %Y" "$ekid_ls" +%s 2>/dev/null); ' +
        'case "$ekid_mm:$ekid_psec" in [0-9]*:[0-9]*) [ "$ekid_mm" -ge "$((ekid_psec - 1))" ] || exit 0 ;; *) exit 0 ;; esac; ' +
        `if [ -e ${lockPath} ]; then ekid_lkp=$(sed -n 's/.*"pid"[[:space:]]*:[[:space:]]*\\([1-9][0-9]*\\).*/\\1/p' ${lockPath} 2>/dev/null | head -n 1); [ "$ekid_lkp" = ${pidExpr} ] || exit 0; fi;`
    : 'ekid_bt=$(while read -r ekid_k ekid_v _; do [ "$ekid_k" = "btime" ] && { printf "%s" "$ekid_v"; break; }; done < /proc/stat 2>/dev/null); ' +
        `ekid_pt=$(ekid_ps=$(cat "/proc/${pidExpr.replace(/^"|"$/gu, '')}/stat" 2>/dev/null) && printf "%s\\n" "\${ekid_ps##*") "}" | { read -r _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ ekid_p20 _ && printf "%s" "$ekid_p20"; }); ` +
        'ekid_hz=$(getconf CLK_TCK 2>/dev/null); case "$ekid_hz" in "" | 0* | *[!0-9]*) ekid_hz=100 ;; esac; ' +
        'case "$ekid_mm:$ekid_bt:$ekid_pt" in [0-9]*:[0-9]*:[0-9]*) ekid_psec=$((ekid_bt + ekid_pt / ekid_hz)); [ "$ekid_mm" -ge "$((ekid_psec - 1))" ] || exit 0 ;; *) exit 0 ;; esac; ' +
        `if [ -e ${lockPath} ]; then ` +
        `ekid_lkp=$(sed -n 's/.*"pid"[[:space:]]*:[[:space:]]*\\([1-9][0-9]*\\).*/\\1/p' ${lockPath} 2>/dev/null | head -n 1); [ "$ekid_lkp" = ${pidExpr} ] || exit 0; ` +
        `ekid_lkt=$(sed -n 's/.*"linuxStartTicks"[[:space:]]*:[[:space:]]*"\\([0-9]*\\)".*/\\1/p' ${lockPath} 2>/dev/null | head -n 1); [ -z "$ekid_lkt" ] || [ "$ekid_lkt" = "$ekid_pt" ] || exit 0; ` +
        `ekid_lkb=$(sed -n 's/.*"bootId"[[:space:]]*:[[:space:]]*"\\([^"]*\\)".*/\\1/p' ${lockPath} 2>/dev/null | head -n 1); ekid_cb=$(cat /proc/sys/kernel/random/boot_id 2>/dev/null); [ -z "$ekid_lkb" ] || { [ -n "$ekid_cb" ] && [ "$ekid_lkb" = "$ekid_cb" ]; } || exit 0; ` +
        `ekid_lkn=$(sed -n 's/.*"linuxPidNs"[[:space:]]*:[[:space:]]*"\\([^"]*\\)".*/\\1/p' ${lockPath} 2>/dev/null | head -n 1); ekid_cn=$(readlink /proc/self/ns/pid 2>/dev/null); ekid_cn=\${ekid_cn#*:}; [ -z "$ekid_lkn" ] || { [ -n "$ekid_cn" ] && [ "$ekid_lkn" = "$ekid_cn" ]; } || exit 0; fi;`
}

/** Reads `epsilonkit-runtime.json` only after proving `pid` is a live server for this slot and its current incarnation owns the metadata snapshot. */
export function posixLiveSlotMetadataCommand(input: {
  host: RemoteHostPlatform
  userDataDir: string
  remoteInstallDir: string
  pid: number
  legacyNodePath?: string
}): string {
  const metadataPath = quotePosixShell(
    joinRemotePath(input.host, input.userDataDir, PRIMARY_RUNTIME_METADATA_FILE)
  )
  const lockPath = quotePosixShell(
    joinRemotePath(input.host, input.userDataDir, EKID_LOCK_FILE_NAME)
  )
  const launcher = quotePosixShell(
    joinRemotePath(input.host, input.remoteInstallDir, EKID_LAUNCHER_FILENAME)
  )
  const server = quotePosixShell(
    joinRemotePath(input.host, input.remoteInstallDir, EKID_SERVER_ENTRY_FILENAME)
  )
  const standalone = quotePosixShell(
    joinRemotePath(input.host, input.remoteInstallDir, EKID_STANDALONE_POSIX_EXECUTABLE)
  )
  const statStampExpr =
    input.host.os === 'darwin'
      ? `stat -f "%m:%i" ${metadataPath} 2>/dev/null`
      : `stat -c "%Y:%i" ${metadataPath} 2>/dev/null`
  const pid = String(input.pid)
  return [
    `[ -r ${metadataPath} ] || exit 0;`,
    `ekid_st1=$(${statStampExpr}); [ -n "$ekid_st1" ] || exit 0;`,
    `ekid_raw=$(head -c ${EKID_RUNTIME_METADATA_MAX_BYTES + 1} ${metadataPath} 2>/dev/null) || exit 0;`,
    `ekid_st2=$(${statStampExpr}); [ "$ekid_st1" = "$ekid_st2" ] || exit 0;`,
    'ekid_mm=${ekid_st1%%:*};',
    posixProcessAliveShellFunction(),
    posixProcessArgsShellFunction(),
    `ekid_launcher=${launcher}; ekid_server=${server}; ekid_standalone=${standalone}; ekid_legacy_rt=${quotePosixShell(input.legacyNodePath ?? '')};`,
    posixSlotServerArgsMatchShellFunction(),
    `ekid_alive ${pid} && ekid_ma=$(ekid_args ${pid}) && ekid_matches_args "$ekid_ma" || exit 0;`,
    posixMetadataIncarnationCheckShell(input.host, pid, lockPath),
    'printf "%s\\n" "$ekid_raw"'
  ].join(' ')
}

/** Repairs a missing/stale `.ekid-pid` while holding the slot launch mutex and revalidating ownership. */
export function posixRepairVerifiedSlotPidCommand(input: {
  host: RemoteHostPlatform
  userDataDir: string
  remoteInstallDir: string
  pid: number
  runtimeId: string
  legacyNodePath?: string
}): string {
  const pidPath = quotePosixShell(
    joinRemotePath(input.host, input.remoteInstallDir, EKID_PID_FILENAME)
  )
  const metadataPath = quotePosixShell(
    joinRemotePath(input.host, input.userDataDir, PRIMARY_RUNTIME_METADATA_FILE)
  )
  const lockBase = quotePosixShell(
    joinRemotePath(input.host, input.remoteInstallDir, '.ekid-launch.lock')
  )
  const launcher = quotePosixShell(
    joinRemotePath(input.host, input.remoteInstallDir, EKID_LAUNCHER_FILENAME)
  )
  const server = quotePosixShell(
    joinRemotePath(input.host, input.remoteInstallDir, EKID_SERVER_ENTRY_FILENAME)
  )
  const standalone = quotePosixShell(
    joinRemotePath(input.host, input.remoteInstallDir, EKID_STANDALONE_POSIX_EXECUTABLE)
  )
  const pid = String(input.pid)
  return [
    `ekid_pid=${pidPath}; ekid_llock=${lockBase}; ekid_ldir="$ekid_llock.d";`,
    `[ "$(cat "$ekid_pid" 2>/dev/null)" = ${pid} ] && exit 0;`,
    posixProcessAliveShellFunction(),
    posixProcessArgsShellFunction(),
    `ekid_launcher=${launcher}; ekid_server=${server}; ekid_standalone=${standalone}; ekid_legacy_rt=${quotePosixShell(input.legacyNodePath ?? '')};`,
    posixSlotServerArgsMatchShellFunction(),
    `${posixLaunchBootIdentityAssignment(input.host)} ekid_lnode=$(uname -n 2>/dev/null || :);`,
    posixMachineIdAssignment(input.host),
    'ekid_lid=${ekid_lmid:-$ekid_lnode};',
    'ekid_self_start=$(if ekid_ps=$(cat "/proc/$$/stat" 2>/dev/null); then printf "%s\\n" "${ekid_ps##*") "}" | { read -r _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ ekid_p20 _ && printf "%s" "$ekid_p20"; }; else TZ=UTC LC_ALL=C ps -o lstart= -p "$$" 2>/dev/null; fi);',
    'ekid_otag=$(printf "%s" "${ekid_lid:-local}_${ekid_lboot:-noboot}" | tr -c "A-Za-z0-9_-" "_");',
    'ekid_ofile="owner.r_${ekid_otag}.$$"; ekid_ltmp="$ekid_llock.rtmp.${ekid_otag}.$$"; ekid_lheld=0; ekid_flk=;',
    'trap \'rm -f "$ekid_ltmp" 2>/dev/null; if [ "$ekid_lheld" = 1 ]; then rm -f "$ekid_ldir/$ekid_ofile" 2>/dev/null; rmdir "$ekid_ldir" 2>/dev/null; fi; exec 9>&- 2>/dev/null\' EXIT;',
    ...(input.host.os === 'darwin'
      ? []
      : [
          'if command -v flock >/dev/null 2>&1 && { command exec 9>>"$ekid_llock.flk"; } 2>/dev/null; then ekid_fe=$(LC_ALL=C flock -x -n 9 2>&1); ekid_fr=$?; if [ "$ekid_fr" -eq 0 ]; then ekid_flk=flock; elif [ "$ekid_fr" -eq 1 ] && [ -z "$ekid_fe" ]; then exit 0; else exec 9>&-; fi; fi;'
        ]),
    'if mkdir "$ekid_ldir" 2>/dev/null; then',
    'if ( umask 077; printf "%s\\n%s\\n%s\\n%s\\n" "$ekid_lboot" "$ekid_self_start" "$ekid_lid" "$ekid_flk" > "$ekid_ltmp" ) 2>/dev/null && { ln "$ekid_ltmp" "$ekid_ldir/$ekid_ofile" 2>/dev/null || { [ ! -e "$ekid_ldir/$ekid_ofile" ] && command mv "$ekid_ltmp" "$ekid_ldir/$ekid_ofile" 2>/dev/null; }; }; then',
    'rm -f "$ekid_ltmp" 2>/dev/null; ekid_oc=$(ls -1 "$ekid_ldir" 2>/dev/null | grep -c "^owner\\.");',
    'if [ "${ekid_oc:-0}" -eq 1 ] && [ -e "$ekid_ldir/$ekid_ofile" ]; then ekid_lheld=1;',
    `ekid_rpb=$(head -n 1 "$ekid_pid-boot" 2>/dev/null); ekid_rm=$(head -c ${EKID_RUNTIME_METADATA_MAX_BYTES + 1} ${metadataPath} 2>/dev/null);`,
    'ekid_rm_pid=$(printf "%s\\n" "$ekid_rm" | sed -n \'s/.*"pid"[[:space:]]*:[[:space:]]*\\([1-9][0-9]*\\).*/\\1/p\' | head -n 1);',
    `if [ "$(cat "$ekid_pid" 2>/dev/null)" != ${pid} ] && { [ -z "$ekid_rpb" ] || [ "$ekid_rpb" = "$ekid_lboot" ]; } && [ "$ekid_rm_pid" = ${pid} ] && printf "%s\\n" "$ekid_rm" | grep -qF ${quotePosixShell(`"${input.runtimeId}"`)} && ekid_alive ${pid} && ekid_ma=$(ekid_args ${pid}) && ekid_matches_args "$ekid_ma"; then`,
    `( umask 077; ${writeEkidPidAtomicallyCommand(pid, '$ekid_pid')} ); fi;`,
    'else rm -f "$ekid_ldir/$ekid_ofile" 2>/dev/null; rmdir "$ekid_ldir" 2>/dev/null; fi;',
    'else rm -f "$ekid_ltmp" 2>/dev/null; rmdir "$ekid_ldir" 2>/dev/null; fi; fi'
  ].join(' ')
}
