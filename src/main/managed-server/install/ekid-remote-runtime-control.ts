import { EKID_STARTUP_READINESS_TIMEOUT_MS } from '../../../shared/remote-runtime/ekid-distribution/ekid-profile-preflight'
import { EKID_LAUNCH_REUSED_MARKER, EKID_LAUNCH_SPAWNED_MARKER } from './ekid-remote-pid-marker'
import {
  parseLaunchMarkerPid,
  parseReusedIncumbentPid,
  posixRepairVerifiedSlotPidCommand
} from './ekid-runtime-metadata-parse'
import {
  ekidLaunchCommand,
  parseEkidReadinessOutput,
  type EkidLaunchSpec,
  type EkidReadinessParse
} from './ekid-remote-launch'
import {
  hasWindowsEkidLaunchReport,
  readWindowsEkidLaunchReport,
  readWindowsEkidSlotRuntime,
  readWindowsEkidSlotEntry,
  windowsEkidLaunchCommand,
  windowsEkidLaunchRuntimeCommand
} from './ekid-remote-launch-windows'
import {
  EKID_READINESS_WAIT_MAX_SECONDS,
  ekidLaunchExitedDuringWait,
  ekidReadinessWaitCommand,
  parseEkidReadinessWaitOutput
} from './ekid-remote-readiness-wait'
import type { EkidHostTransport } from './ekid-host-transport'
import { ekidLaunchBlockTracker } from '../activation/ekid-launch-blocked'
import { readinessMatchesReusedIncumbent } from './ekid-reused-incumbent-readiness'
import { isRemoteTransportRefusal } from './remote-install-transport'
import { prepareEkidLaunchSshAuth } from './ekid-ssh-auth-sock'
import { errorMessage } from '../../../shared/errors/error-message'
import {
  execCommand,
  isSshCommandExitError,
  isUnconfirmedSshCommandTermination
} from '../../ssh/remote-exec/remote-exec-command'
import {
  currentEkidFence,
  isEkidFenceLost,
  EkidFenceLostError,
  posixEkidFenceGuard
} from '../activation/ekid-activation-fence-scope'
import { ekidWindowsHomeOpCommand } from './ekid-remote-windows-node'
import { EKID_WINDOWS_FENCE_ARG } from '../host-state/ekid-windows-host-fence-ops'
import {
  isWindowsRemoteHost,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'

// Pause even after early host answers to avoid a tight retry loop.
const READINESS_RETRY_PAUSE_MS = 1_000

export type EkidRemoteExecTarget = {
  conn: EkidHostTransport
  host: RemoteHostPlatform
  signal?: AbortSignal
  /** Locates the runtime store for host-record scripts; required on Windows, unused elsewhere. */
  remoteHome?: string
}

/** A held activation fence must still name this run before any host step. */
export async function execEkidRemote(
  target: EkidRemoteExecTarget,
  command: string,
  signal = target.signal,
  beforeDispatch?: () => void
): Promise<string> {
  const fence = currentEkidFence()
  const run = (line: string): Promise<string> =>
    execCommand(target.conn, line, {
      wrapCommand: target.host.commandDialect !== 'powershell',
      signal
    })
  try {
    if (!fence) {
      beforeDispatch?.()
      return await run(command)
    }
    if (!isWindowsRemoteHost(target.host)) {
      beforeDispatch?.()
      return await run(`${posixEkidFenceGuard(fence)} ${command}`)
    }
    // Host ops check ownership internally; other commands need a preceding check.
    if (!command.includes(EKID_WINDOWS_FENCE_ARG) && target.remoteHome) {
      await run(ekidWindowsHomeOpCommand(target.host, target.remoteHome, 'fence-check', []))
    }
    beforeDispatch?.()
    return await run(command)
  } catch (error) {
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    throw isEkidFenceLost(error) ? new EkidFenceLostError() : error
  }
}

/** Only confirmed failures use fallback; unconfirmed failures and lost fences propagate. */
export function execEkidRemoteOr(
  target: EkidRemoteExecTarget,
  command: string,
  fallback = ''
): Promise<string> {
  return execEkidRemote(target, command).catch((error: unknown) => {
    if (isUnconfirmedSshCommandTermination(error) || error instanceof EkidFenceLostError) {
      throw error
    }
    return fallback
  })
}

/** Recovery paths must finish even when the request that started them was cancelled. */
export function withoutAbortSignal<T extends { signal?: AbortSignal }>(
  options: T
): Omit<T, 'signal'> {
  const { signal: _signal, ...rest } = options
  return rest
}

/**
 * A readiness read that failed this way will fail the same way on every retry, so the wait ends.
 * A refused transport (a WSL no-boot connect whose distro stopped) starts nothing more; retrying
 * it until the startup deadline only holds up the user connect queued behind it.
 */
function endsReadinessWait(error: unknown): boolean {
  return (
    isRemoteTransportRefusal(error) ||
    isUnconfirmedSshCommandTermination(error) ||
    error instanceof EkidFenceLostError
  )
}

export type EkidLaunchOwnership = 'launched' | 'reused' | 'blocked'
export type EkidLaunchReadinessResult = EkidReadinessParse & { reusedIncumbent?: boolean }

export async function launchEkidAndAwaitReadiness(
  target: EkidRemoteExecTarget & {
    readinessTimeoutMs?: number
    sleep?: (ms: number) => Promise<void>
    onLaunchOwnership?: (ownership: EkidLaunchOwnership, spawnedPid?: number | null) => void
  },
  spec: EkidLaunchSpec
): Promise<EkidLaunchReadinessResult> {
  let reusedIncumbent = false
  let reusedPid: number | null = null
  const launchBlocks = ekidLaunchBlockTracker(target.conn, spec.activationRoot, target.host.os)
  if (isWindowsRemoteHost(target.host)) {
    const slotAnswer = await execEkidRemote(
      target,
      windowsEkidLaunchRuntimeCommand(target.host, spec.remoteInstallDir)
    )
    const slotRuntime = readWindowsEkidSlotRuntime(slotAnswer)
    const slotEntry = readWindowsEkidSlotEntry(slotAnswer, target.host, spec.remoteInstallDir)
    target.onLaunchOwnership?.('launched')
    readWindowsEkidLaunchReport(
      await windowsLaunchReportOutput(
        target,
        windowsEkidLaunchCommand(target.host, spec, slotRuntime, slotEntry)
      )
    )
  } else {
    const launchDetach = target.conn.ekidLaunchDetach ?? 'nohup'
    const authSock = await prepareEkidLaunchSshAuth(target, spec.userDataDir)
    const launchCommand = ekidLaunchCommand(
      target.host,
      spec,
      launchDetach,
      (await target.conn.ekidLaunchEnv?.({ fullVersion: spec.fullVersion })) ?? [],
      authSock.options
    )
    let launchOutput: string
    try {
      launchOutput = await execEkidRemote(target, launchCommand)
    } catch (error) {
      if (
        isSshCommandExitError(error) &&
        error.stdout.split(/\r?\n/u).some((line) => line.trim() === EKID_LAUNCH_SPAWNED_MARKER)
      ) {
        target.onLaunchOwnership?.(
          'launched',
          parseLaunchMarkerPid(error.stdout, EKID_LAUNCH_SPAWNED_MARKER)
        )
      } else {
        await authSock.handleLaunchError(error, target)
      }
      throw launchBlocks.refusal(error)
    }
    const outputLines = launchOutput.split(/\r?\n/u).map((line) => line.trim())
    if (outputLines.includes(EKID_LAUNCH_REUSED_MARKER)) {
      reusedIncumbent = true
      reusedPid = parseReusedIncumbentPid(launchOutput)
      target.onLaunchOwnership?.('reused')
    } else if (outputLines.includes(EKID_LAUNCH_SPAWNED_MARKER)) {
      target.onLaunchOwnership?.(
        'launched',
        parseLaunchMarkerPid(launchOutput, EKID_LAUNCH_SPAWNED_MARKER)
      )
    }
    await authSock.handleDeferred(outputLines, target, spec.userDataDir)
  }
  const deadline = Date.now() + (target.readinessTimeoutMs ?? EKID_STARTUP_READINESS_TIMEOUT_MS)
  const sleep = target.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)))
  let last = parseEkidReadinessOutput('')
  let lastWaitError: unknown
  // Always read once, even if client scheduling outlasted the deadline.
  for (let first = true; first || Date.now() < deadline; first = false) {
    target.signal?.throwIfAborted()
    const waitSeconds = Math.min(
      EKID_READINESS_WAIT_MAX_SECONDS,
      Math.ceil((deadline - Date.now()) / 1000)
    )
    let output: string
    try {
      output = await execEkidRemote(
        target,
        ekidReadinessWaitCommand(target.host, spec.remoteInstallDir, waitSeconds)
      )
    } catch (error) {
      if (endsReadinessWait(error)) {
        throw error
      }
      // Failed reads do not prove launch failure; stopping here could kill a healthy candidate.
      lastWaitError = error
      console.warn(`[ekid] readiness wait failed; retrying: ${errorMessage(error)}`)
      await sleep(READINESS_RETRY_PAUSE_MS)
      continue
    }
    target.signal?.throwIfAborted()
    last = parseEkidReadinessWaitOutput(target.host, output)
    if (last.state === 'ready' && reusedIncumbent) {
      let matched = false
      if (reusedPid !== null) {
        try {
          matched = await readinessMatchesReusedIncumbent(
            (command) => execEkidRemote(target, command),
            { host: target.host, spec, pid: reusedPid },
            last.readiness
          )
        } catch (error) {
          if (endsReadinessWait(error)) {
            throw error
          }
          lastWaitError = error
          console.warn(
            `[ekid] readiness metadata validation failed; retrying: ${errorMessage(error)}`
          )
          await sleep(READINESS_RETRY_PAUSE_MS)
          continue
        }
      }
      if (!matched) {
        last = { state: 'pending' }
      } else if (reusedPid !== null) {
        await execEkidRemoteOr(
          target,
          posixRepairVerifiedSlotPidCommand({
            host: target.host,
            userDataDir: spec.userDataDir,
            remoteInstallDir: spec.remoteInstallDir,
            pid: reusedPid,
            runtimeId: last.readiness.runtimeId,
            legacyNodePath: spec.nodePath
          })
        )
      }
    }
    lastWaitError = undefined
    // An exited launch answers as the deadline would, so callers attach the same log tail.
    const launchExited = !reusedIncumbent && ekidLaunchExitedDuringWait(target.host, output)
    if (last.state !== 'pending' || launchExited) {
      launchBlocks.settle(last.state)
      return reusedIncumbent ? { ...last, reusedIncumbent: true } : last
    }
    await sleep(READINESS_RETRY_PAUSE_MS)
  }
  if (lastWaitError !== undefined) {
    throw lastWaitError
  }
  return reusedIncumbent ? { ...last, reusedIncumbent: true } : last
}

/** The launcher writes its report before exiting nonzero, so a failed launch still names its cause. */
async function windowsLaunchReportOutput(
  target: EkidRemoteExecTarget,
  command: string
): Promise<string> {
  try {
    return await execEkidRemote(target, command)
  } catch (error) {
    // Without a report the command error carries the better diagnostic.
    if (isSshCommandExitError(error) && hasWindowsEkidLaunchReport(error.stdout)) {
      return error.stdout
    }
    throw error
  }
}
