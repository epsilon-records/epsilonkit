// Preferred ports may belong to other runtimes; tunnel to the active slot's published bound port.
import {
  getRuntimeSshAccess,
  type KnownRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { PRIMARY_RUNTIME_METADATA_FILE } from '../../../shared/remote-runtime/bootstrap/runtime-bootstrap'
import {
  EKID_LAUNCHER_FILENAME,
  EKID_SERVER_ENTRY_FILENAME
} from '../../../shared/remote-runtime/ekid-distribution/ekid-artifacts'
import { EKID_STANDALONE_POSIX_EXECUTABLE } from '../../../shared/remote-runtime/ekid-distribution/ekid-standalone-executable'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import { EKID_LOCK_FILE_NAME } from '../../ekid/instance-lock/ekid-instance-lock'
import { isWindowsRemoteHost, joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import type { ServeReadiness } from '../../server/serve-readiness'
import { managedEkidInstallDir } from './ekid-managed-runtime-context'
import { resolveEkidRemoteContext, type EkidRemoteContext } from '../install/ekid-remote-context'
import {
  posixProcessAliveShellFunction,
  posixProcessArgsShellFunction
} from '../install/ekid-remote-host-support'
import { posixSlotServerArgsMatchShellFunction } from '../install/ekid-remote-pid-marker'
import { selectEkidSlotRuntimeCommand } from '../install/ekid-remote-runtime'
import {
  parseEkidReadinessWaitOutput,
  readEkidReadinessNowCommand
} from '../install/ekid-remote-readiness-wait'
import {
  execEkidRemote,
  type EkidRemoteExecTarget
} from '../install/ekid-remote-runtime-control'
import { refreshManagedEkidSshAuthSock } from '../install/ekid-ssh-auth-sock'
import {
  EKID_RUNTIME_METADATA_MAX_BYTES,
  parseEndpointPort,
  parseEkidRuntimeMetadataEndpoint,
  posixMetadataIncarnationCheckShell
} from '../install/ekid-runtime-metadata-parse'
import type { EkidHostTarget, EkidHostTransport } from '../install/ekid-host-transport'
import { parsePairingCode } from '../../../shared/remote-runtime/pairing/pairing'

export { parseEndpointPort, parseEkidRuntimeMetadataEndpoint }

export type EkidTunnelPortInput = {
  environment: KnownRuntimeEnvironment
  target: SshTarget
  connection: EkidHostTransport
}

export function ekidBoundPort(readiness: Pick<ServeReadiness, 'boundEndpoint'>): number | null {
  return parseEndpointPort(readiness.boundEndpoint)
}

async function readLiveRuntimeMetadataPort(
  context: EkidRemoteContext,
  remoteInstallDir: string
): Promise<number | null> {
  if (isWindowsRemoteHost(context.host)) {
    return null
  }
  const metadataPath = quotePosixShell(
    joinRemotePath(context.host, context.userDataDir, PRIMARY_RUNTIME_METADATA_FILE)
  )
  const launcher = quotePosixShell(
    joinRemotePath(context.host, remoteInstallDir, EKID_LAUNCHER_FILENAME)
  )
  const server = quotePosixShell(
    joinRemotePath(context.host, remoteInstallDir, EKID_SERVER_ENTRY_FILENAME)
  )
  const standalone = quotePosixShell(
    joinRemotePath(context.host, remoteInstallDir, EKID_STANDALONE_POSIX_EXECUTABLE)
  )
  const lockPath = quotePosixShell(
    joinRemotePath(context.host, context.userDataDir, EKID_LOCK_FILE_NAME)
  )
  const statStampExpr =
    context.host.os === 'darwin'
      ? `stat -f "%m:%i" ${metadataPath} 2>/dev/null`
      : `stat -c "%Y:%i" ${metadataPath} 2>/dev/null`
  const incarnationCheck = posixMetadataIncarnationCheckShell(
    context.host,
    '"$ekid_mpid"',
    lockPath
  )
  // Read, validate incarnation, and emit the exact same metadata snapshot in one command so a concurrent rewrite cannot split port and PID checks.
  const probe = [
    `[ -r ${metadataPath} ] || exit 0;`,
    `ekid_st1=$(${statStampExpr}); [ -n "$ekid_st1" ] || exit 0;`,
    `ekid_raw=$(head -c ${EKID_RUNTIME_METADATA_MAX_BYTES + 1} ${metadataPath} 2>/dev/null) || exit 0;`,
    `ekid_st2=$(${statStampExpr}); [ "$ekid_st1" = "$ekid_st2" ] || exit 0;`,
    'ekid_mm=${ekid_st1%%:*};',
    'ekid_mpid=$(printf "%s\\n" "$ekid_raw" | sed -n \'s/.*"pid"[[:space:]]*:[[:space:]]*\\([1-9][0-9]*\\).*/\\1/p\' | head -n 1);',
    'case "$ekid_mpid" in "" | 0* | *[!0-9]* | ??????????*) exit 0 ;; esac;',
    posixProcessAliveShellFunction(),
    posixProcessArgsShellFunction(),
    `ekid_runtime=$( { ${selectEkidSlotRuntimeCommand(context.host, remoteInstallDir, '')}; } >/dev/null 2>&1 && printf "%s" "$ekid_runtime" ) || ekid_runtime=;`,
    `ekid_launcher=${launcher}; ekid_server=${server}; ekid_standalone=${standalone};`,
    posixSlotServerArgsMatchShellFunction(),
    'ekid_alive "$ekid_mpid" || exit 0;',
    'ekid_ma=$(ekid_args "$ekid_mpid") && ekid_matches_args "$ekid_ma" || exit 0;',
    incarnationCheck,
    'printf "%s\\n%s\\n" "$ekid_mpid" "$ekid_raw"'
  ].join(' ')
  const output = await execEkidRemote({ conn: context.connection, host: context.host }, probe)
  const newline = output.indexOf('\n')
  if (newline === -1) {
    return null
  }
  const validatedPid = Number(output.slice(0, newline).trim())
  const candidate = parseEkidRuntimeMetadataEndpoint(output.slice(newline + 1))
  return candidate && candidate.pid === validatedPid ? candidate.port : null
}

async function readManagedEkidSlotReadiness(
  target: EkidRemoteExecTarget & { remoteInstallDir: string }
): Promise<ServeReadiness | null> {
  const parsed = parseEkidReadinessWaitOutput(
    target.host,
    await execEkidRemote(
      target,
      readEkidReadinessNowCommand(target.host, target.remoteInstallDir)
    )
  )
  return parsed.state === 'ready' ? parsed.readiness : null
}

export async function readActiveManagedEkidReadiness(input: {
  target: EkidHostTarget
  connection: EkidHostTransport
}): Promise<ServeReadiness | null> {
  const context = await resolveEkidRemoteContext(input.target, input.connection)
  const active = context.activationRecord.active
  if (!active) {
    return null
  }
  return readManagedEkidSlotReadiness({
    conn: context.connection,
    host: context.host,
    remoteHome: context.remoteHome,
    remoteInstallDir: managedEkidInstallDir(context, active)
  })
}

async function readActiveSlotBoundPort(
  input: EkidTunnelPortInput,
  options?: { refreshSshAuthSock?: boolean }
): Promise<number | null> {
  if (!input.environment.ekidDeployment) {
    return null
  }
  const context = await resolveEkidRemoteContext(input.target, input.connection)
  if (options?.refreshSshAuthSock) {
    await refreshManagedEkidSshAuthSock(context)
  }
  const active = context.activationRecord.active
  if (!active) {
    return null
  }
  const remoteInstallDir = managedEkidInstallDir(context, active)
  // Prefer the active slot's live runtime metadata so a restarted server or stale readiness never pins an obsolete port.
  try {
    const livePort = await readLiveRuntimeMetadataPort(context, remoteInstallDir)
    if (livePort !== null) {
      return livePort
    }
  } catch {
    // Fall back to the slot readiness file when live metadata probing fails.
  }
  const readiness = await readManagedEkidSlotReadiness({
    conn: context.connection,
    host: context.host,
    remoteHome: context.remoteHome,
    remoteInstallDir
  })
  return readiness ? ekidBoundPort(readiness) : null
}

export async function resolveManagedEkidTunnelPort(input: EkidTunnelPortInput): Promise<number> {
  const access = getRuntimeSshAccess(input.environment)
  if (!access) {
    throw new Error('Managed ekid environment is missing its SSH tunnel dependency.')
  }
  try {
    return (await readActiveSlotBoundPort(input, { refreshSshAuthSock: true })) ?? access.remotePort
  } catch (error) {
    // Post-forward identity validation still detects a wrong server when falling back.
    console.warn(
      '[ssh] Could not read the managed EpsilonKit server port; trying the preferred one:',
      error
    )
    return access.remotePort
  }
}

/** Missing or unreadable published ports never justify moving an existing tunnel. */
export async function readManagedEkidPublishedPort(
  input: EkidTunnelPortInput
): Promise<number | null> {
  try {
    return await readActiveSlotBoundPort(input)
  } catch {
    return null
  }
}

/** The server key the active slot offers to new pairings; null when unpublished or unreadable. */
export async function readManagedEkidPublishedKey(
  input: EkidTunnelPortInput
): Promise<string | null> {
  if (!input.environment.ekidDeployment) {
    return null
  }
  try {
    const readiness = await readActiveManagedEkidReadiness(input)
    return readiness?.pairing.available
      ? (parsePairingCode(readiness.pairing.url)?.publicKeyB64 ?? null)
      : null
  } catch {
    return null
  }
}
