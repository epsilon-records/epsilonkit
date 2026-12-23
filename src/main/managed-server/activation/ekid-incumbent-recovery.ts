/** Restore changed state only after proven slot exit and operator consent: a launched RPC server may have created terminals the stopped host cannot census, making the snapshot stale. Use the same rule for failure and crash recovery. */
import { execEkidStateMutation } from '../host-state/ekid-state-mutation-exec'
import { ekidRemoteBaseDir } from '../install/ekid-remote-windows-node'
import type { ServeReadiness } from '../../server/serve-readiness'
import { RELAY_REMOTE_DIR } from '../install/remote-install-root'
import { EKID_STATE_SNAPSHOT_DIR, type EkidActivationRecord } from './ekid-activation-record'
import type { EkidSnapshotVerdict } from './ekid-activation-transaction'
import type {
  EkidCandidateProcess,
  EkidCandidateStop
} from './ekid-foreground-candidate-process'
import {
  clearEkidStateSnapshotMembersCommand,
  compareEkidStateSnapshotCommand,
  ekidSnapshotIsUnchanged,
  parseEkidSnapshotRestore,
  restoreEkidStateSnapshotCommand
} from '../host-state/ekid-state-snapshot'
import { execEkidRemote } from '../install/ekid-remote-runtime-control'
import {
  dataRootOwnerAdmission,
  ensureEkidSlotServing,
  launchEkidSlot,
  quiesceInterruptedEkidSlot,
  type EkidSlotIdentity,
  type EkidSlotOptions
} from './ekid-recovery-slot'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import { EKID_RECOVERY_CHANGED_STATE_CODE } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'

export type EkidIncumbentRecoveryOptions = EkidSlotOptions & {
  /** The operator accepted restoring the snapshot over state a launched build changed. */
  acceptChangedState?: boolean
  /** A foreground supervisor starts the recovered slot itself. */
  skipIncumbentLaunch?: boolean
  /** The base tarball a standalone cutover started from (including a newer manual base over an older record); resolved only when an undo needs it. */
  fallbackIncumbent?: (recordBefore: EkidActivationRecord) => Promise<EkidSlotIdentity | null>
  /** Stops the journaled foreground candidate, and only that process, before a transaction is reconciled. */
  stopForegroundCandidate?: (candidate: EkidCandidateProcess) => Promise<EkidCandidateStop>
  /** True only while that journaled foreground candidate is the last owner the state had: nothing but its start can have changed it. */
  changedOnlyByCandidate?: (candidate: EkidCandidateProcess) => Promise<boolean>
  /** Excludes every other reader and writer of the state while it is checked and replaced. */
  holdExclusiveState?: <T>(run: () => Promise<T>) => Promise<T>
}

type EkidIncumbentRecovery =
  | { outcome: 'restored'; readiness: ServeReadiness | null }
  | { outcome: 'refused'; verdict: 'live' | 'unverifiable'; code: string; reason: string }

export function ekidSnapshotPath(options: EkidSlotOptions, dirName: string): string {
  return joinRemotePath(
    options.host,
    options.remoteHome,
    RELAY_REMOTE_DIR,
    EKID_STATE_SNAPSHOT_DIR,
    dirName
  )
}

/** Unverifiable steps throw so the caller retains the fence. */
export async function recoverEkidIncumbent(
  options: EkidIncumbentRecoveryOptions,
  input: {
    transactionStartedAt: string
    launchedVersion: string | null
    incumbent: EkidSlotIdentity | null
    restoreState: EkidSnapshotVerdict | null
    /** Rollback may restore a different snapshot from the launched slot's starting state. */
    launchedFromState?: EkidSnapshotVerdict | null
    /** This run itself proved both slots exited, so no fresh liveness probe is needed. */
    slotsProvenExited?: boolean
    candidateProcess?: EkidCandidateProcess
  }
): Promise<EkidIncumbentRecovery> {
  // With no state to check or replace there is nothing to exclude anyone from.
  const hold = (input.restoreState && options.holdExclusiveState) || ((run) => run())
  // The ownership probe and the replacement share one hold, so no owner can arrive between them.
  const refusal = await hold(async () => {
    const quiescence =
      input.slotsProvenExited || !input.restoreState
        ? 'exited'
        : await quiesceInterruptedEkidSlot(options, input.launchedVersion, input.incumbent)
    // With no incumbent there is no older reader to protect; the record names nothing to serve.
    if (quiescence === 'exited' && input.restoreState && input.incumbent) {
      // Slot PID files say nothing about a foreground server, so the profile's own owner records must be clear.
      const owner = options.holdExclusiveState
        ? await dataRootOwnerAdmission(options, input.incumbent.remoteDir)
        : null
      if (owner && owner.decision !== 'proceed') {
        return {
          outcome: 'refused',
          verdict: 'live',
          code: owner.code,
          reason: owner.reason
        } as const
      }
      const decision = input.launchedVersion
        ? await decideChangedStateRestore(
            options,
            input.launchedFromState ?? input.restoreState,
            input.candidateProcess
          )
        : 'restore'
      if (decision !== 'restore' && decision !== 'unchanged') {
        return decision
      }
      // A launched slot that left its starting state untouched still sits on a root to replace.
      if (decision === 'restore' || input.launchedFromState) {
        await restoreState(options, input.restoreState)
      }
    }
    return null
  })
  if (refusal) {
    return refusal
  }
  if (!input.incumbent || options.skipIncumbentLaunch) {
    return { outcome: 'restored', readiness: null }
  }
  return {
    outcome: 'restored',
    readiness: input.slotsProvenExited
      ? await launchEkidSlot(options, input.incumbent)
      : await ensureEkidSlotServing(options, input.incumbent)
  }
}

async function decideChangedStateRestore(
  options: EkidIncumbentRecoveryOptions,
  state: EkidSnapshotVerdict,
  candidate: EkidCandidateProcess | undefined
): Promise<'unchanged' | 'restore' | Extract<EkidIncumbentRecovery, { outcome: 'refused' }>> {
  if (state.state === 'captured') {
    const snapshotDir = ekidSnapshotPath(options, state.dirName)
    // A lost read-only comparison can conservatively mean changed.
    const comparison = await execEkidRemote(
      options,
      compareEkidStateSnapshotCommand(
        options.host,
        options.userDataDir,
        snapshotDir,
        ekidRemoteBaseDir(options.host, options.remoteHome)
      )
    ).catch(() => '')
    if (ekidSnapshotIsUnchanged(comparison)) {
      return 'unchanged'
    }
  }
  // An uncommitted foreground candidate served nobody, so what it alone wrote needs no consent to discard.
  if (
    options.acceptChangedState ||
    (candidate && (await options.changedOnlyByCandidate?.(candidate)))
  ) {
    return 'restore'
  }
  const retained =
    state.state === 'captured' ? ` at ${ekidSnapshotPath(options, state.dirName)}` : ''
  return {
    outcome: 'refused',
    verdict: 'unverifiable',
    code: EKID_RECOVERY_CHANGED_STATE_CODE,
    reason:
      'The launched build is stopped, but it changed profile state (or the change could not be ' +
      'checked), so the previous build was not restarted against it and this host serves ' +
      'nothing. Recover to restore the prelaunch snapshot' +
      `${retained} and restart the previous build; terminals the launched build started keep ` +
      'running but drop out of the restored state.'
  }
}

async function restoreState(options: EkidSlotOptions, state: EkidSnapshotVerdict): Promise<void> {
  if (state.state === 'pending') {
    throw new Error('The interrupted transaction has no durable snapshot verdict.')
  }
  const command =
    state.state === 'captured'
      ? restoreEkidStateSnapshotCommand(
          options.host,
          options.userDataDir,
          ekidSnapshotPath(options, state.dirName),
          ekidRemoteBaseDir(options.host, options.remoteHome)
        )
      : clearEkidStateSnapshotMembersCommand(
          options.host,
          options.userDataDir,
          ekidRemoteBaseDir(options.host, options.remoteHome)
        )
  const restored = parseEkidSnapshotRestore(await execEkidStateMutation(options, command))
  if (restored !== 'restored') {
    throw new Error(`The prelaunch state could not be restored (${restored}).`)
  }
}
