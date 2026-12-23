// Win32-OpenSSH kills session jobs; require native breakaway without WMI/PowerShell, then record PID plus creation time.
import {
  EKID_WINDOWS_BREAKAWAY_CONTRACT,
  parseWindowsBreakawayLaunchReport,
  WINDOWS_BREAKAWAY_ENV_FLAG,
  WINDOWS_BREAKAWAY_LAUNCH_FLAG,
  WINDOWS_BREAKAWAY_PROCESS_FILE_FLAG,
  WINDOWS_BREAKAWAY_STDERR_FLAG,
  WINDOWS_BREAKAWAY_STDERR_KEEP_PREVIOUS_FLAG,
  WINDOWS_BREAKAWAY_STDOUT_FLAG
} from '../../../shared/remote-runtime/ekid-lifecycle/windows-breakaway-launch'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import {
  ekidWindowsNodeCommandLine,
  ekidWindowsSlotOpCommand,
  readEkidWindowsEncodedAnswer
} from './ekid-remote-windows-node'
import {
  EKID_WINDOWS_ENTRY_MARKER,
  EKID_WINDOWS_RUNTIME_MARKER
} from '../host-state/ekid-windows-host-script'
import {
  EKID_LOG_FILENAME,
  EKID_READINESS_FILENAME,
  EKID_WINDOWS_PROCESS_FILENAME
} from './ekid-remote-host-support'
import { ekidManagedLaunchEnv, type EkidLaunchSpec } from './ekid-remote-launch'
import { EKID_WINDOWS_LAUNCH_REFUSED_CODE } from '../../ekid/diagnostics/ekid-host-unavailable'

export class EkidWindowsLaunchRefusedError extends Error {
  readonly code = EKID_WINDOWS_LAUNCH_REFUSED_CODE
  constructor(reason: string) {
    super(
      `The Windows host refused to start ekid outside the SSH session (${reason}). ekid needs ` +
        'a job that allows breakaway and a slot with the process-tree launcher; it never falls ' +
        'back to WMI.'
    )
    this.name = 'EkidWindowsLaunchRefusedError'
  }
}

/** The launcher reported that it could not start ekid. */
export class EkidWindowsLaunchFailedError extends Error {
  constructor(detail: string) {
    super(`ekid's Windows launcher did not start the candidate: ${detail}.`)
    this.name = 'EkidWindowsLaunchFailedError'
  }
}

/** Resolve pinned slot runtime and remove stale instance-stop intent before launch. */
export function windowsEkidLaunchRuntimeCommand(
  host: RemoteHostPlatform,
  slotDir: string
): string {
  return ekidWindowsSlotOpCommand(host, slotDir, 'slot-runtime', [slotDir, 'clear-stop-request'])
}

export function readWindowsEkidSlotRuntime(output: string): string {
  const runtime = readEkidWindowsEncodedAnswer(output, EKID_WINDOWS_RUNTIME_MARKER)
  if (!runtime) {
    throw new Error('The Windows host did not name the runtime this ekid slot needs.')
  }
  return runtime
}

/** Older host scripts omit entry, implying the legacy single-file launcher. */
export function readWindowsEkidSlotEntry(
  output: string,
  host: RemoteHostPlatform,
  slotDir: string
): string {
  return (
    readEkidWindowsEncodedAnswer(output, EKID_WINDOWS_ENTRY_MARKER) ??
    joinRemotePath(host, slotDir, 'ekid.js')
  )
}

export function windowsEkidLaunchCommand(
  host: RemoteHostPlatform,
  spec: EkidLaunchSpec,
  slotRuntime: string,
  slotEntry = joinRemotePath(host, spec.remoteInstallDir, 'ekid.js')
): string {
  const dir = spec.remoteInstallDir
  return ekidWindowsNodeCommandLine(slotRuntime, [
    ...(slotEntry ? [slotEntry] : []),
    WINDOWS_BREAKAWAY_LAUNCH_FLAG,
    // CREATE_ALWAYS removes stale readiness before the launcher returns.
    WINDOWS_BREAKAWAY_STDOUT_FLAG,
    joinRemotePath(host, dir, EKID_READINESS_FILENAME),
    WINDOWS_BREAKAWAY_STDERR_FLAG,
    joinRemotePath(host, dir, EKID_LOG_FILENAME),
    // Preserve previous stderr for crash diagnosis across restart.
    WINDOWS_BREAKAWAY_STDERR_KEEP_PREVIOUS_FLAG,
    WINDOWS_BREAKAWAY_PROCESS_FILE_FLAG,
    joinRemotePath(host, dir, EKID_WINDOWS_PROCESS_FILENAME),
    WINDOWS_BREAKAWAY_ENV_FLAG,
    `ORCA_VERSION=${spec.fullVersion}`,
    WINDOWS_BREAKAWAY_ENV_FLAG,
    `ORCA_USER_DATA=${spec.userDataDir}`,
    ...ekidManagedLaunchEnv(spec).flatMap(([name, value]) => [
      WINDOWS_BREAKAWAY_ENV_FLAG,
      `${name}=${value}`
    ]),
    EKID_WINDOWS_BREAKAWAY_CONTRACT.argsFlag,
    '--json',
    '--bind',
    spec.bindHost,
    '--port',
    String(spec.port)
  ])
}

export function hasWindowsEkidLaunchReport(output: string): boolean {
  return parseWindowsBreakawayLaunchReport(EKID_WINDOWS_BREAKAWAY_CONTRACT, output) !== null
}

/** Return launched PID or surface native-breakaway refusal/failure. */
export function readWindowsEkidLaunchReport(output: string): number {
  const report = parseWindowsBreakawayLaunchReport(EKID_WINDOWS_BREAKAWAY_CONTRACT, output)
  if (report?.method === 'breakaway') {
    return report.pid
  }
  if (report?.method === 'unavailable') {
    throw new EkidWindowsLaunchRefusedError(
      report.step ? `${report.reason} at ${report.step}` : report.reason
    )
  }
  if (report?.method === 'failed') {
    throw new EkidWindowsLaunchFailedError(
      `${report.reason}${report.step ? ` at ${report.step}` : ''} (code ${String(report.code ?? 0)})`
    )
  }
  throw new Error("ekid's Windows launcher did not start the candidate: no launch report.")
}
