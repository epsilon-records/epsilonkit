import type { EkidActivationLockControl } from './ekid-activation-lock'
import type { EkidSnapshotVerdict } from './ekid-activation-transaction'
import type { EkidCandidateProcess } from './ekid-foreground-candidate-process'
import { ekidStopFreedTheHost } from '../install/ekid-remote-process-control'
import {
  EKID_LAUNCHER_FILENAME,
  EKID_SERVER_ENTRY_FILENAME
} from '../../../shared/remote-runtime/ekid-distribution/ekid-artifacts'
import { EKID_STANDALONE_POSIX_EXECUTABLE } from '../../../shared/remote-runtime/ekid-distribution/ekid-standalone-executable'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { isWindowsRemoteHost, joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import {
  EKID_PID_FILENAME,
  POSIX_NO_SUCH_PROCESS_CASE,
  posixProcessArgsShellFunction
} from '../install/ekid-remote-host-support'
import {
  ekidLivenessProbeCommand,
  ekidLivenessProvenExited,
  parseEkidLiveness
} from '../install/ekid-remote-launch'
import {
  posixSlotLivePidShellFunction,
  posixSlotServerArgsMatchShellFunction
} from '../install/ekid-remote-pid-marker'
import {
  execEkidRemote,
  withoutAbortSignal,
  type EkidLaunchOwnership
} from '../install/ekid-remote-runtime-control'
import {
  launchEkidSlot,
  ekidSlotDir,
  resolveEkidSlotIdentity,
  slotProvenStopped,
  stopEkidSlot,
  EKID_SLOT_STOP_WAIT_SECONDS,
  type EkidSlotIdentity,
  type EkidSlotOptions
} from './ekid-recovery-slot'
import {
  recoverEkidIncumbent,
  type EkidIncumbentRecoveryOptions
} from './ekid-incumbent-recovery'
import { errorMessage } from '../../../shared/errors/error-message'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'

/** A stopped incumbent this update never relaunches needs no build hash; an unreadable one must not block it (#52171). */
export async function resolveTransactionIncumbent(
  options: EkidSlotOptions,
  version: string,
  leaveStopped: boolean
): Promise<EkidSlotIdentity | { unverified: string }> {
  try {
    return await resolveEkidSlotIdentity(options, version)
  } catch (error) {
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    return leaveStopped
      ? { version, remoteDir: ekidSlotDir(options, version), buildHash: '' }
      : { unverified: errorMessage(error) }
  }
}

const LEFT_STOPPED = (version: string): string =>
  `ekid ${version} was not running before this update and could not start, so it was left ` +
  'stopped. EpsilonKit will try the update again.'

/** Return null on proven exit; otherwise retain the fence when a delivered stop may still change the host. */
export async function stopTransactionIncumbent(
  options: EkidSlotOptions,
  incumbent: EkidSlotIdentity,
  lock: EkidActivationLockControl,
  /** Called when the stop signalled a live process: that incumbent was serving and must be relaunched on rollback. */
  onSignalled?: () => void,
  /** The candidate slot, whose runtime can read owner records if the incumbent's broke. */
  candidateDir?: string
): Promise<{ reason: string; stopMayBeUnderway: boolean } | null> {
  const stopped = await stopEkidSlot(options, incumbent.remoteDir, false)
  if (stopped === 'stopped') {
    onSignalled?.()
  }
  if (ekidStopFreedTheHost(stopped)) {
    return null
  }
  // No stop was sent: a slot that died before readiness (or exec) has no PID to agree with (#52171).
  if (
    (stopped === 'unknown' || stopped === 'no-pid') &&
    (await slotProvenStopped(options, incumbent.remoteDir, candidateDir ? [candidateDir] : []))
  ) {
    return null
  }
  // Only a stop that may have been delivered can still change the host; otherwise nothing happened.
  const stopMayBeUnderway = stopped === 'still-running' || stopped === 'unconfirmed'
  if (stopMayBeUnderway) {
    lock.retain()
  }
  return {
    reason:
      `Could not verify that ekid ${incumbent.version} exited within ` +
      `${EKID_SLOT_STOP_WAIT_SECONDS}s (${stopped}).`,
    stopMayBeUnderway
  }
}

export async function restartAfterSnapshotFailure(
  options: EkidSlotOptions,
  incumbent: EkidSlotIdentity,
  lock: EkidActivationLockControl,
  /** The incumbent was proven not running and could not start before this update (#52171). */
  leaveStopped = false
): Promise<string> {
  if (leaveStopped) {
    // Nothing changed the state and nothing ran before; relaunching a known-failing slot would only retain the fence.
    lock.recovered()
    return LEFT_STOPPED(incumbent.version)
  }
  try {
    await launchEkidSlot(withoutAbortSignal(options), incumbent)
    lock.recovered()
    return `ekid ${incumbent.version} was restarted and is serving again.`
  } catch (error) {
    lock.retain()
    return `restarting ekid ${incumbent.version} failed: ${errorMessage(error)} This host requires recovery.`
  }
}

/** Restore changed state and incumbent only after both slots prove exit; refusal retains the fence. */
export async function putTransactionIncumbentBack(
  options: EkidIncumbentRecoveryOptions,
  lock: EkidActivationLockControl,
  input: {
    transactionStartedAt: string
    launchedVersion: string | null
    incumbent: EkidSlotIdentity | null
    restoreState: EkidSnapshotVerdict | null
    launchedFromState?: EkidSnapshotVerdict | null
    candidateProcess?: EkidCandidateProcess
  },
  /** False when the caller saw only its own child exit: the slots are then probed again. */
  slotsProvenExited = true
): Promise<string | null> {
  try {
    const recovery = await recoverEkidIncumbent(withoutAbortSignal(options), {
      ...input,
      slotsProvenExited
    })
    if (recovery.outcome === 'refused') {
      lock.retain()
      return recovery.reason
    }
    lock.recovered()
    return null
  } catch (error) {
    lock.retain()
    return `Restoring the previous version failed: ${errorMessage(error)} This host requires recovery.`
  }
}

/** Stop the rejected candidate before safely restoring incumbent state. */
export async function restoreAfterRejectedCandidate(
  options: EkidSlotOptions,
  lock: EkidActivationLockControl,
  input: {
    launchedDir: string
    launchedVersion: string
    transactionStartedAt: string
    incumbent: EkidSlotIdentity | null
    restoreState: EkidSnapshotVerdict | null
    launchedFromState?: EkidSnapshotVerdict | null
    /** See restartAfterSnapshotFailure: restore state, but do not relaunch an unstartable incumbent. */
    leaveIncumbentStopped?: boolean
    /** Distinguishes whether this attempt spawned, reused, or was blocked before spawning. */
    launchOwnership?: EkidLaunchOwnership
    /** Spawned POSIX PID so rejection cleanup never stops a later launch in the same slot. */
    launchSpawnedPid?: number | null
  }
): Promise<string> {
  const { launchedDir, leaveIncumbentStopped, launchOwnership, launchSpawnedPid, ...restore } =
    input
  if (launchOwnership === 'reused') {
    lock.retain()
    return (
      `ekid ${input.launchedVersion} was already running before this launch attempt, so it was ` +
      'not stopped and nothing was restored over state it may own. This host requires recovery.'
    )
  }
  const blockedProbeCommand = isWindowsRemoteHost(options.host)
    ? ekidLivenessProbeCommand(options.host, launchedDir)
    : (() => {
        const lockDir = quotePosixShell(
          joinRemotePath(options.host, launchedDir, '.ekid-launch.lock.d')
        )
        const launcher = quotePosixShell(
          joinRemotePath(options.host, launchedDir, EKID_LAUNCHER_FILENAME)
        )
        const server = quotePosixShell(
          joinRemotePath(options.host, launchedDir, EKID_SERVER_ENTRY_FILENAME)
        )
        const standalone = quotePosixShell(
          joinRemotePath(options.host, launchedDir, EKID_STANDALONE_POSIX_EXECUTABLE)
        )
        const pidFile = quotePosixShell(
          joinRemotePath(options.host, launchedDir, EKID_PID_FILENAME)
        )
        const slotDir = quotePosixShell(launchedDir)
        // Require a UID-scoped slot-wide scan (safe under hidepid=1, without a self-matching subshell) plus PID marker check.
        return (
          `if [ -e ${lockDir} ]; then echo UNKNOWN; exit 0; fi; ` +
          `ekid_ldir=${slotDir}; ekid_pid=${pidFile}; ekid_launcher=${launcher}; ekid_server=${server}; ekid_standalone=${standalone}; ekid_legacy_rt=${quotePosixShell(options.nodePath ?? '')}; ` +
          `${posixProcessArgsShellFunction()} ` +
          `ekid_pid_state() { ekid_pe=$(LC_ALL=C kill -0 "$1" 2>&1) || { case "$ekid_pe" in ${POSIX_NO_SUCH_PROCESS_CASE}) return 1;; *) return 2;; esac; }; ekid_st=$(ps -o stat= -p "$1" 2>/dev/null) && [ -n "$ekid_st" ] || ekid_st=$(cat "/proc/$1/stat" 2>/dev/null) && ekid_st=\${ekid_st##*") "}; case "$ekid_st" in Z*) return 1;; esac; return 0; }; ` +
          `${posixSlotServerArgsMatchShellFunction()} ${posixSlotLivePidShellFunction()} ` +
          'ekid_slot_live_pid; case $? in 1) ;; 0) echo LIVE; exit 0 ;; *) echo UNKNOWN; exit 0 ;; esac; ' +
          'ekid_bp=$(cat "$ekid_pid" 2>/dev/null); ' +
          'case "$ekid_bp" in "" | 0* | *[!0-9]* ) echo DEAD ;; * ) ' +
          'ekid_pid_state "$ekid_bp"; case $? in 1) echo DEAD ;; 0) ekid_ma=$(ekid_args "$ekid_bp") && { ekid_matches_args "$ekid_ma" && echo LIVE || echo DEAD; } || echo UNKNOWN ;; *) echo UNKNOWN ;; esac ;; esac; ' +
          `if [ -e ${lockDir} ]; then echo UNKNOWN; fi`
        )
      })()
  const blockedSlotCleared = async (): Promise<string> => {
    const cleanOptions = withoutAbortSignal(options)
    const liveness = parseEkidLiveness(await execEkidRemote(cleanOptions, blockedProbeCommand))
    if (!ekidLivenessProvenExited(liveness)) {
      return liveness.toLowerCase()
    }
    const fallbackDirs = input.incumbent ? [input.incumbent.remoteDir] : []
    const cleared = await slotProvenStopped(cleanOptions, launchedDir, fallbackDirs)
    if (!cleared) {
      return 'data-root-held'
    }
    const finalLiveness = parseEkidLiveness(
      await execEkidRemote(cleanOptions, blockedProbeCommand)
    )
    return ekidLivenessProvenExited(finalLiveness) ? 'already-exited' : finalLiveness.toLowerCase()
  }
  const canStopVerifiedCandidate =
    launchOwnership === 'launched' &&
    (isWindowsRemoteHost(options.host) || launchSpawnedPid != null)
  const rawStopped = !canStopVerifiedCandidate
    ? await blockedSlotCleared().catch((error: unknown) => `unverifiable: ${errorMessage(error)}`)
    : await stopEkidSlot(
        withoutAbortSignal(options),
        launchedDir,
        true,
        launchSpawnedPid ?? undefined
      ).catch((error: unknown) => `unverifiable: ${errorMessage(error)}`)
  const stopped =
    canStopVerifiedCandidate &&
    (rawStopped === 'stopped' || rawStopped === 'no-pid' || rawStopped === 'already-exited')
      ? await blockedSlotCleared().catch((error: unknown) => `unverifiable: ${errorMessage(error)}`)
      : rawStopped
  if (stopped !== 'stopped' && stopped !== 'already-exited') {
    lock.retain()
    return (
      `ekid ${input.launchedVersion} could not be confirmed stopped (${stopped}), so nothing ` +
      'was restored over state it may still own. This host requires recovery.'
    )
  }
  const failure = await putTransactionIncumbentBack(
    leaveIncumbentStopped ? { ...options, skipIncumbentLaunch: true } : options,
    lock,
    restore
  )
  return (
    failure ??
    (input.incumbent && leaveIncumbentStopped
      ? LEFT_STOPPED(input.incumbent.version)
      : input.incumbent
        ? `ekid ${input.incumbent.version} was restarted and is serving again.`
        : 'No previous version was active, so this host is now serving nothing.')
  )
}
