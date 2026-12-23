import { ekidRemoteBaseDir } from '../install/ekid-remote-windows-node'
import { randomUUID } from 'node:crypto'
import type { EkidRollbackOptions, EkidRollbackResult } from '../install/ekid-remote-rollback'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import { withRolledBackVersion } from '../activation/ekid-activation-record'
import { writeEkidActivationRecord } from '../activation/ekid-activation-record-store'
import { launchAndJudgeEkidSlot } from '../activation/ekid-candidate-launch-verdict'
import { assessEkidRollback } from './ekid-rollback-safety'
import { EKID_LOG_FILENAME } from '../install/ekid-remote-host-support'
import {
  captureEkidStateSnapshotCommand,
  ekidRollbackRescueDirName,
  parseEkidSnapshotCapture,
  parseEkidSnapshotPresence,
  parseEkidSnapshotRestore,
  probeEkidStateSnapshotCommand,
  restoreEkidStateSnapshotCommand
} from '../host-state/ekid-state-snapshot'
import {
  newestStateMtimeCommand,
  parseNewestStateMtimeSeconds
} from '../host-state/ekid-state-newest-mtime'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import type { EkidActivationLockControl } from '../activation/ekid-activation-lock'
import {
  rollbackStartingState,
  type EkidRollbackTransaction
} from '../activation/ekid-activation-transaction'
import {
  createEkidRollbackTransaction,
  withEkidRollbackPhase,
  withEkidRollbackRescue
} from '../activation/ekid-activation-transaction-transitions'
import { writeEkidActivationTransaction } from '../activation/ekid-activation-transaction-store'
import {
  ROLLBACK_STALE_COUNT,
  rollbackLiveChatRefusal,
  rollbackRecountRefusal
} from './ekid-rollback-admission'
import { createEkidManagedStopRequest } from './ekid-managed-remote-stop'
import { runFencedStop } from '../activation/ekid-fenced-stop'
import { execEkidRemoteOr, withoutAbortSignal } from '../install/ekid-remote-runtime-control'
import { execEkidStateMutationOr } from '../host-state/ekid-state-mutation-exec'
import {
  ekidSlotDir,
  resolveEkidSlotIdentity,
  type EkidSlotIdentity
} from '../activation/ekid-recovery-slot'
import { ekidSnapshotPath } from '../activation/ekid-incumbent-recovery'
import {
  putTransactionIncumbentBack,
  restoreAfterRejectedCandidate
} from '../activation/ekid-transaction-incumbent'
import {
  readEkidRollbackBarrierTarget,
  rollbackBarrierRefusal,
  stopIncumbentBehindTerminalBarrier
} from './ekid-rollback-terminal-barrier'
import { withEkidLogTail } from '../install/ekid-remote-log-tail'
import { errorMessage } from '../../../shared/errors/error-message'

async function stateWritesSinceActivation(options: EkidRollbackOptions): Promise<boolean | null> {
  const activatedAtSeconds = Math.floor(Date.parse(options.record.activatedAt ?? '') / 1000)
  if (!Number.isFinite(activatedAtSeconds)) {
    return null
  }
  const newest = parseNewestStateMtimeSeconds(
    await execEkidRemoteOr(
      options,
      newestStateMtimeCommand(
        options.host,
        options.userDataDir,
        ekidRemoteBaseDir(options.host, options.remoteHome)
      )
    )
  )
  return newest === null ? null : newest >= activatedAtSeconds
}

export async function rollbackEkidLocked(
  options: EkidRollbackOptions,
  lock: EkidActivationLockControl
): Promise<EkidRollbackResult> {
  const liveChats = rollbackLiveChatRefusal(options.census)
  if (liveChats) {
    return liveChats
  }
  const now = options.now ?? ((): Date => new Date())
  const snapshot = options.record.snapshot
  const presence = snapshot
    ? parseEkidSnapshotPresence(
        await execEkidRemoteOr(
          options,
          probeEkidStateSnapshotCommand(
            options.host,
            ekidSnapshotPath(options, snapshot.dirName),
            ekidRemoteBaseDir(options.host, options.remoteHome)
          )
        )
      )
    : 'absent'
  const safety = assessEkidRollback({
    record: options.record,
    snapshotPresent: presence === 'unverifiable' ? null : presence === 'present',
    census: options.census,
    targetDaemonProtocol: options.targetDaemonProtocol,
    stateWritesSinceActivation: await stateWritesSinceActivation(options)
  })
  if (safety.safety === 'unsafe') {
    return { outcome: 'refused', code: safety.code, reason: safety.reason }
  }
  if (!snapshot || !options.record.active) {
    return {
      outcome: 'refused',
      code: 'ekid_rollback_no_active',
      reason: 'No ekid version is active on this host, so there is nothing to roll back from.'
    }
  }
  let incumbent: EkidSlotIdentity
  try {
    incumbent = await resolveEkidSlotIdentity(options, options.record.active)
  } catch (error) {
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    return {
      outcome: 'refused',
      code: 'ekid_rollback_active_identity_unverifiable',
      reason: `The active ekid identity could not be verified: ${errorMessage(error)} Nothing was changed.`
    }
  }

  const barrierTarget = await readEkidRollbackBarrierTarget(options, incumbent.version)
  if (barrierTarget.state === 'refused') {
    return { outcome: 'refused', code: barrierTarget.code, reason: barrierTarget.reason }
  }
  const startedAt = now()
  let transaction: EkidRollbackTransaction = createEkidRollbackTransaction({
    transactionId: randomUUID(),
    incumbentVersion: incumbent.version,
    targetVersion: safety.target,
    recordBefore: options.record,
    recordAfter: withRolledBackVersion(options.record, startedAt),
    rescueDirName: ekidRollbackRescueDirName(incumbent.version, startedAt.getTime()),
    now: startedAt
  })
  const fenced = await runFencedStop({
    admissionFenceId: barrierTarget.fencedManagedStop ? transaction.transactionId : undefined,
    recountCensus: options.recountCensus,
    releaseIncumbentAdmission: options.releaseIncumbentAdmission,
    now: () => now().getTime(),
    refuse: (census) => rollbackRecountRefusal(census, barrierTarget.fencedManagedStop),
    prepare: (deadline) => {
      if (deadline !== undefined) {
        lock.retainOnError()
        transaction = {
          ...transaction,
          stopRequest: createEkidManagedStopRequest(
            barrierTarget.context,
            transaction.transactionId,
            deadline
          )
        }
      }
      return writeEkidActivationTransaction(options, transaction)
    },
    stale: () => ROLLBACK_STALE_COUNT,
    stop: (stillFenced) => {
      lock.retainOnError()
      // Cancellation after mutation could strand a stopped host; finish or recover instead.
      options = withoutAbortSignal(options)
      // Pre-lock census can go stale; the fenced stop supplies the terminal-safety proof.
      return stopIncumbentBehindTerminalBarrier(
        options,
        transaction.stopRequest ??
          createEkidManagedStopRequest(barrierTarget.context, transaction.transactionId),
        stillFenced
      )
    },
    // Withdrawn stops leave the incumbent serving and needing admission reopened.
    stopMayHaveBeenSent: (barrier) => barrier.state !== 'withdrawn'
  })
  if ('refused' in fenced) {
    return fenced.refused
  }
  const blocked = rollbackBarrierRefusal(fenced.stopped)
  if (blocked) {
    if (blocked.retainFence) {
      lock.retain()
    }
    const recovered = blocked.restartIncumbent
      ? ` ${await putIncumbentBack(options, lock, transaction, incumbent)}`
      : ''
    return { outcome: blocked.outcome, code: blocked.code, reason: blocked.reason + recovered }
  }
  transaction = withEkidRollbackPhase(transaction, 'incumbent-stopped', now())
  await writeEkidActivationTransaction(options, transaction)

  const rescue = parseEkidSnapshotCapture(
    await execEkidStateMutationOr(
      options,
      captureEkidStateSnapshotCommand(
        options.host,
        options.userDataDir,
        ekidSnapshotPath(options, transaction.rescue.dirName),
        ekidRemoteBaseDir(options.host, options.remoteHome)
      )
    )
  )
  if (rescue === 'failed') {
    const recovered = await putIncumbentBack(options, lock, transaction, incumbent)
    return {
      outcome: 'failed',
      code: 'ekid_rollback_rescue_snapshot_failed',
      reason:
        'The current state could not be preserved in a rescue snapshot, so the data root was ' +
        `not replaced. ${recovered}`
    }
  }
  transaction = withEkidRollbackRescue(transaction, rescue, now())
  await writeEkidActivationTransaction(options, transaction)

  // Restore before launching: older builds must never load newer state.
  const restored = parseEkidSnapshotRestore(
    await execEkidStateMutationOr(
      options,
      restoreEkidStateSnapshotCommand(
        options.host,
        options.userDataDir,
        ekidSnapshotPath(options, snapshot.dirName),
        ekidRemoteBaseDir(options.host, options.remoteHome)
      )
    )
  )
  if (restored !== 'restored') {
    const recovered = await putIncumbentBack(options, lock, transaction, incumbent)
    return {
      outcome: 'failed',
      code: 'ekid_rollback_restore_failed',
      reason: `The pre-activation snapshot could not be restored (${restored}). ${recovered}`
    }
  }
  transaction = withEkidRollbackPhase(transaction, 'rollback-state-restored', now())
  await writeEkidActivationTransaction(options, transaction)

  const targetDir = ekidSlotDir(options, safety.target)
  const { verdict, launchError, launchOwnership, launchSpawnedPid } = await launchAndJudgeEkidSlot(
    options,
    {
      remoteInstallDir: targetDir,
      fullVersion: safety.target,
      buildHash: options.targetBuildHash
    }
  )
  if (verdict.decision === 'reject') {
    const reason =
      launchError === undefined
        ? verdict.reason
        : `It failed while starting: ${errorMessage(launchError)}`
    const recovered = await restoreAfterRejectedCandidate(options, lock, {
      launchedDir: targetDir,
      launchedVersion: safety.target,
      transactionStartedAt: transaction.startedAt,
      incumbent,
      restoreState: rescueVerdict(transaction),
      launchedFromState: rollbackStartingState(transaction),
      launchOwnership,
      launchSpawnedPid
    })
    return {
      outcome: 'failed',
      code: launchError === undefined ? verdict.code : 'ekid_rollback_target_launch_failed',
      reason: await withEkidLogTail(
        options,
        targetDir,
        `The rollback target ${safety.target} did not come up healthy: ${reason} ${recovered} ` +
          `Its stderr is at ${joinRemotePath(options.host, targetDir, EKID_LOG_FILENAME)}.`
      )
    }
  }

  // Until target readiness is proven, active must still identify the recoverable incumbent.
  transaction = withEkidRollbackPhase(transaction, 'target-ready', now())
  await writeEkidActivationTransaction(options, transaction)
  await writeEkidActivationRecord(options, transaction.recordAfter)
  return {
    outcome: 'rolled-back',
    target: safety.target,
    discarded: safety.safety === 'lossy' ? safety.discards : [],
    verdict
  }
}

type RestoreState = Parameters<typeof putTransactionIncumbentBack>[2]['restoreState']

function rescueVerdict(transaction: EkidRollbackTransaction): RestoreState {
  return transaction.rescue.state === 'pending' ? null : transaction.rescue
}

async function putIncumbentBack(
  options: EkidRollbackOptions,
  lock: EkidActivationLockControl,
  transaction: EkidRollbackTransaction,
  incumbent: EkidSlotIdentity
): Promise<string> {
  const failure = await putTransactionIncumbentBack(options, lock, {
    transactionStartedAt: transaction.startedAt,
    launchedVersion: null,
    incumbent,
    restoreState: rescueVerdict(transaction)
  })
  return failure ?? `ekid ${incumbent.version} was restored and is serving again.`
}
