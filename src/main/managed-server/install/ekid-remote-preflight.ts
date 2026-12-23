import { randomUUID } from 'node:crypto'
import { EKID_NODE_RUNTIME_IDENTITY } from '../../../shared/remote-runtime/ekid-distribution/ekid-node-runtime-identity'
import { EKID_NODE_RUNTIME_MARKER_FILENAME } from '../../../shared/remote-runtime/ekid-distribution/ekid-artifacts'
import { EKID_STANDALONE_POSIX_EXECUTABLE } from '../../../shared/remote-runtime/ekid-distribution/ekid-standalone-executable'
import {
  EKID_PROFILE_PREFLIGHT_FLAG,
  EKID_PROFILE_PREFLIGHT_TIMEOUT_MS,
  EKID_RECORD_STARTUP_QUALIFICATION_ENV,
  parseEkidProfilePreflight,
  type EkidPreflightRuntimeIdentity,
  type EkidProfilePreflightResponse
} from '../../../shared/remote-runtime/ekid-distribution/ekid-profile-preflight'
import { assertPosixEkidHost } from './ekid-remote-host-support'
import {
  ekidWindowsNodeCommandLine,
  ekidWindowsSlotOpCommand,
  readEkidWindowsEncodedAnswer
} from './ekid-remote-windows-node'
import { readWindowsEkidSlotEntry } from './ekid-remote-launch-windows'
import { EKID_WINDOWS_RUNTIME_MARKER } from '../host-state/ekid-windows-host-script'
import { ekidNodeSlotRuntimeCommand, selectEkidSlotEntryCommand } from './ekid-remote-runtime'
import { execCommand, isSshCommandExitError } from '../../ssh/remote-exec/remote-exec-command'
import { SYSTEM_SSH_TRANSPORT_EXIT_CODE } from '../../ssh/system-transport/system-ssh-operation-lifecycle'
import { errorMessage } from '../../../shared/errors/error-message'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  isWindowsRemoteHost,
  joinRemotePath,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'
import type { EkidHostTransport } from './ekid-host-transport'

/** The preflight timed out or lost its channel before the host answered, so it proves nothing about the host. */
export class EkidPreflightUnansweredError extends Error {
  constructor(cause: unknown) {
    super(errorMessage(cause), { cause })
    this.name = 'EkidPreflightUnansweredError'
  }
}

export function ekidProfilePreflightCommand(
  host: RemoteHostPlatform,
  directory: string,
  nonce: string,
  probeDaemonsUnder?: string,
  recordStartupQualification = false
): string {
  assertPosixEkidHost(host)
  const standalone = quotePosixShell(
    joinRemotePath(host, directory, EKID_STANDALONE_POSIX_EXECUTABLE)
  )
  // New candidates use either a standalone binary or pinned Node; host Node fallback could mask an incomplete slot.
  const marker = quotePosixShell(
    joinRemotePath(host, directory, EKID_NODE_RUNTIME_MARKER_FILENAME)
  )
  const launch = [
    'ORCA_BACKGROUND_LAUNCH=1',
    ...(recordStartupQualification ? [`${EKID_RECORD_STARTUP_QUALIFICATION_ENV}=1`] : []),
    '"$ekid_runtime"',
    '${ekid_entry:+"$ekid_entry"}',
    EKID_PROFILE_PREFLIGHT_FLAG,
    quotePosixShell(nonce),
    ...(probeDaemonsUnder === undefined ? [] : [quotePosixShell(probeDaemonsUnder)])
  ].join(' ')
  return (
    `if [ -x ${standalone} ]; then ekid_runtime=${standalone}; ekid_entry=; ` +
    `elif [ -e ${marker} ]; then ${ekidNodeSlotRuntimeCommand(host, directory)}${selectEkidSlotEntryCommand(host, directory)}; ` +
    `else exit 78; fi; unset BUN_BE_BUN BUN_OPTIONS; ${launch}`
  )
}

/** Qualify the candidate; given the served data root, it also names the daemon generations alive there. */
export async function preflightInstalledEkid(options: {
  conn: EkidHostTransport
  host: RemoteHostPlatform
  remoteInstallDir: string
  probeDaemonsUnder?: string
  /** POSIX only: the candidate records its startup qualification once its full check passes. */
  recordStartupQualification?: boolean
  fullVersion: string
  /** Override for cross-version updates whose bundled Node differs from the running build's pin. */
  expectedRuntimeIdentity?: EkidPreflightRuntimeIdentity
  signal?: AbortSignal
}): Promise<EkidProfilePreflightResponse> {
  const nonce = randomUUID()
  const command = isWindowsRemoteHost(options.host)
    ? await windowsEkidProfilePreflightCommand(options, nonce)
    : ekidProfilePreflightCommand(
        options.host,
        options.remoteInstallDir,
        nonce,
        options.probeDaemonsUnder,
        options.recordStartupQualification
      )
  const output = await execPreflightCommand(options.conn, command, {
    signal: options.signal,
    timeoutMs: EKID_PROFILE_PREFLIGHT_TIMEOUT_MS,
    wrapCommand: !isWindowsRemoteHost(options.host)
  })
  return parseEkidProfilePreflight(
    output,
    nonce,
    options.expectedRuntimeIdentity ?? [
      EKID_NODE_RUNTIME_IDENTITY,
      { runtime: 'bun', runtimeVersion: '*' }
    ],
    options.fullVersion
  )
}

async function execPreflightCommand(
  conn: EkidHostTransport,
  command: string,
  options: NonNullable<Parameters<typeof execCommand>[2]>
): Promise<string> {
  const systemSsh = conn.usesSystemSshTransport?.() === true
  try {
    return await execCommand(conn, command, options)
  } catch (error) {
    // Only the remote command's own exit is the host's answer; OpenSSH exits 255 for itself.
    const hostExited =
      isSshCommandExitError(error) &&
      !(systemSsh && error.exitCode === SYSTEM_SSH_TRANSPORT_EXIT_CODE)
    if (hostExited || options.signal?.aborted) {
      throw error
    }
    throw new EkidPreflightUnansweredError(error)
  }
}

// Windows uses plain argv; ekid opens no window and needs no background-launch environment.
async function windowsEkidProfilePreflightCommand(
  options: {
    conn: EkidHostTransport
    host: RemoteHostPlatform
    remoteInstallDir: string
    probeDaemonsUnder?: string
    signal?: AbortSignal
  },
  nonce: string
): Promise<string> {
  const { host, remoteInstallDir } = options
  const slotAnswer = await execPreflightCommand(
    options.conn,
    ekidWindowsSlotOpCommand(host, remoteInstallDir, 'slot-runtime', [remoteInstallDir]),
    { signal: options.signal, wrapCommand: false }
  )
  const runtime = readEkidWindowsEncodedAnswer(slotAnswer, EKID_WINDOWS_RUNTIME_MARKER)
  if (!runtime) {
    throw new Error('The Windows host did not name the runtime this ekid slot needs.')
  }
  const slotEntry = readWindowsEkidSlotEntry(slotAnswer, host, remoteInstallDir)
  return ekidWindowsNodeCommandLine(runtime, [
    ...(slotEntry ? [slotEntry] : []),
    EKID_PROFILE_PREFLIGHT_FLAG,
    nonce,
    ...(options.probeDaemonsUnder === undefined ? [] : [options.probeDaemonsUnder])
  ])
}
