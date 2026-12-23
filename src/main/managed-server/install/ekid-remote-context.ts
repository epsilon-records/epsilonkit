import type { NodeRuntimeTarget } from '../../../shared/node-runtime/node-runtime-pin'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import type { EkidActivationRecord } from '../activation/ekid-activation-record'
import { readEkidActivationRecord } from '../activation/ekid-activation-record-store'
import { resolveEkidRuntimeTarget } from '../lifecycle/ekid-runtime-target'
import { LINUX_LIBC_FIRST_PROBE } from '../../node-runtime/linux-libc-probe'
import { execCommand } from '../../ssh/remote-exec/remote-exec-command'
import { prepareWindowsEkidHost } from '../host-state/ekid-windows-host-preparation'
import {
  isWslEkidHostTarget,
  type EkidHostTarget,
  type EkidHostTransport
} from './ekid-host-transport'
import {
  decideEkidMachineHome,
  ekidMachineDataRoot,
  ekidMachineHomeDir,
  ekidMachineHomeProbeCommand,
  ekidMachineOwnershipUnresolvedMessage,
  parseEkidMachineHomeProbe
} from '../host-state/ekid-machine-home'
import {
  ekidMachineClaimCommand,
  readEkidMachineClaimAnswer
} from '../host-state/ekid-machine-claim-command'
import { execEkidRemote, type EkidRemoteExecTarget } from './ekid-remote-runtime-control'
import { readRemoteHomeCommand } from '../../ssh/remote-exec/ssh-remote-commands'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  isWindowsRemoteHost,
  joinRemotePath,
  normalizeRemoteHome,
  validateRemoteHome,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'
import { detectRemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform-detection'
import { EkidHostUnsupportedError } from '../../ekid/diagnostics/ekid-host-unavailable'
import { rememberSshHostPlatform } from '../../ssh/remote-host/ssh-host-platform-memo'

/** Default SSH generic retains compatibility with lifecycle consumers requiring SSH-only fields. */
export type EkidRemoteContext<Target extends EkidHostTarget = SshTarget> = {
  activationRecord: EkidActivationRecord
  /** Select a compatible runtime when host glibc is below the default pin's floor. */
  serverTarget: NodeRuntimeTarget
  connection: EkidHostTransport
  host: RemoteHostPlatform
  /** Login or machine-specific home for shared-home isolation; userDataDir must follow the same owner. */
  remoteHome: string
  target: Target
  userDataDir: string
}

export async function resolveEkidRemoteContext<Target extends EkidHostTarget = SshTarget>(
  target: Target,
  connection: EkidHostTransport,
  signal?: AbortSignal,
  detectedHost?: RemoteHostPlatform,
  /**
   * Facts the caller already read on this host. `loginHome` serves only login-home placement;
   * `firstLibcProbeOutput` answers the libc probe's first command, whose fallbacks still run.
   */
  known: {
    loginHome?: string
    firstLibcProbeOutput?: string
    /** Replaces the plain activation record read; WSL reads its connect snapshot here. */
    readActivationRecord?: (
      target: EkidRemoteExecTarget & { remoteHome: string; userDataDir: string }
    ) => Promise<EkidActivationRecord>
  } = {}
): Promise<EkidRemoteContext<Target>> {
  const host = detectedHost ?? (await detectRemoteHostPlatform(connection, { signal }))
  if (!host) {
    throw new EkidHostUnsupportedError(
      isWslEkidHostTarget(target)
        ? 'EpsilonKit’s server doesn’t support this WSL distro’s platform. Use an x64 or arm64 Linux distro.'
        : 'EpsilonKit’s server doesn’t support this SSH host’s platform.'
    )
  }
  const remote = { conn: connection, host, signal }
  const { ekidHome: remoteHome, userDataDir } = await resolveEkidMachineHome(
    remote,
    !isWslEkidHostTarget(target),
    known.loginHome
  )
  let firstLibcProbeOutput = known.firstLibcProbeOutput
  const serverTarget = await resolveEkidRuntimeTarget({
    conn: connection,
    host,
    signal,
    ...(firstLibcProbeOutput === undefined
      ? {}
      : {
          exec: async (command: string) => {
            if (command === LINUX_LIBC_FIRST_PROBE && firstLibcProbeOutput !== undefined) {
              const output = firstLibcProbeOutput
              firstLibcProbeOutput = undefined
              return output
            }
            // The fallbacks run exactly as the default exec would.
            return execCommand(connection, command, { signal })
          }
        })
  })
  if (!isWslEkidHostTarget(target)) {
    rememberSshHostPlatform(target.id, host, serverTarget)
  }
  if (isWindowsRemoteHost(host)) {
    // Prepare pinned Node before even reading activation state on Windows.
    await prepareWindowsEkidHost({
      conn: connection,
      host,
      remoteHome,
      serverTarget,
      signal
    })
  }
  const activationRecord = await (known.readActivationRecord ?? readEkidActivationRecord)({
    ...remote,
    remoteHome,
    userDataDir
  })
  return {
    activationRecord,
    serverTarget,
    connection,
    host,
    remoteHome,
    target,
    userDataDir
  }
}

/** Resolve per-machine state for shared POSIX homes; Windows and WSL retain login-home placement. */
export async function resolveEkidMachineHome(
  remote: EkidRemoteExecTarget,
  keyByMachine: boolean,
  knownLoginHome?: string
): Promise<{ loginHome: string; ekidHome: string; userDataDir: string }> {
  const { host } = remote
  if (!keyByMachine || isWindowsRemoteHost(host)) {
    const loginHome = normalizeRemoteHome(
      knownLoginHome ?? (await execEkidRemote(remote, readRemoteHomeCommand(host))),
      host
    )
    if (!validateRemoteHome(loginHome, host)) {
      throw new Error(`Remote home is not a valid path: ${loginHome.slice(0, 100)}`)
    }
    return {
      loginHome,
      ekidHome: loginHome,
      userDataDir: joinRemotePath(host, loginHome, '.orca')
    }
  }
  const probe = parseEkidMachineHomeProbe(
    await execEkidRemote(remote, ekidMachineHomeProbeCommand(host)),
    host
  )
  const { loginHome } = probe
  let decision = decideEkidMachineHome(probe, host)
  if (decision.kind === 'unresolved') {
    throw new Error(
      ekidMachineOwnershipUnresolvedMessage(
        decision.machineKey,
        probe.identity?.hostname ?? null,
        decision.cause
      )
    )
  }
  if (decision.kind === 'claim') {
    const won = readEkidMachineClaimAnswer(
      await execEkidRemote(remote, ekidMachineClaimCommand(host, loginHome, decision.machineKey))
    )
    if (won.state !== 'present') {
      throw new Error(won.message)
    }
    decision =
      won.machineKey === decision.machineKey
        ? { kind: 'login-home' }
        : { kind: 'machine-home', machineKey: decision.machineKey }
  }
  if (decision.kind === 'login-home') {
    return {
      loginHome,
      ekidHome: loginHome,
      userDataDir: joinRemotePath(host, loginHome, '.orca')
    }
  }
  const ekidHome = ekidMachineHomeDir(host, loginHome, decision.machineKey)
  await execEkidRemote(remote, `umask 077; mkdir -p ${quotePosixShell(ekidHome)}`)
  return {
    loginHome,
    ekidHome,
    userDataDir: ekidMachineDataRoot(host, loginHome, decision.machineKey)
  }
}
