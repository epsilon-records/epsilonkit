// Reconcile interrupted transactions to the recorded slot and state; retain the fence whenever ownership remains unproven.
import type { ServeReadiness } from '../../server/serve-readiness'
import {
  ekidActivationTransactionRoot,
  planEkidTransactionRecovery,
  type EkidActivationTransaction
} from './ekid-activation-transaction'
import { readEkidActivationTransaction } from './ekid-activation-transaction-store'
import {
  readEkidActivationRecord,
  writeEkidActivationRecord
} from './ekid-activation-record-store'
import {
  ekidActivationFenceExists,
  withStaleEkidActivationRecoveryLock
} from './ekid-activation-lock'
import { RemoteInstallLockBusyError } from '../install/remote-install-lock'
import {
  dataRootOwnerAdmission,
  ensureEkidSlotServing,
  ekidSlotDir,
  resolveEkidSlotIdentity
} from './ekid-recovery-slot'
import { reconcileEkidDecommission } from '../lifecycle/ekid-decommission-recovery'
import { recoverFencedEkidStop } from '../lifecycle/ekid-decommission-stop'
import {
  recoverEkidIncumbent,
  type EkidIncumbentRecoveryOptions
} from './ekid-incumbent-recovery'
import type { EkidManagedRefusal } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'
import { resumeInterruptedEkidCandidate } from './ekid-interrupted-candidate-resume'
import { errorMessage } from '../../../shared/errors/error-message'
import { isEkidLaunchFailure } from './ekid-launch-failure'
import {
  clearEkidActivationFailure,
  lastEkidActivationFailure
} from './ekid-activation-failure-note'
import {
  EKID_RECOVERY_LAUNCH_BLOCKED_CODE,
  endEkidLaunchBlockStreak,
  EkidLaunchBlockedError,
  ekidLaunchBlockStreakKey,
  retryEkidLaunchBlock,
  ekidLaunchBlockedReason
} from './ekid-launch-blocked'

export type EkidActivationRecoveryResult =
  | { outcome: 'none' }
  | { outcome: 'pending'; code: string; reason: string }
  | {
      outcome: 'recovered'
      resolution: 'committed' | 'restored-incumbent'
      activeVersion: string | null
      readiness: ServeReadiness | null
    }
  /** A launch failure behind an unverifiable refusal still ended a run. */
  | (EkidManagedRefusal & {
      launchFailure?: Error
      /** The slot guard's refusal, so callers' retry ladders read its verdict instead of retrying it. */
      launchBlocked?: EkidLaunchBlockedError
    })

type EkidActivationRecoveryOptions = EkidIncumbentRecoveryOptions

export const EKID_RECOVERY_UNVERIFIABLE_CODE = 'ekid_recovery_unverifiable'

/** Both pre-fence answers, read moments ago on this connect; they only skip the same two reads. */
export type EkidActivationIdlePreRead = { transactionAbsent: boolean; fenceOpen: boolean }

export async function recoverInterruptedEkidActivation(
  options: EkidActivationRecoveryOptions,
  preRead?: EkidActivationIdlePreRead
): Promise<EkidActivationRecoveryResult> {
  const result = await recoverOnce(options, preRead)
  // Only a finished recovery is a settled start. 'none' precedes every launch, so ending the streak
  // there would keep a refusal that never clears looking self-clearing forever; pending and other
  // unverifiable answers leave the host as fenced as before. A ready launch ends it on its own.
  if (result.outcome === 'recovered') {
    endEkidLaunchBlockStreak(launchBlockStreakKey(options))
  }
  return result
}

/** The same streak the relaunch's own refusals count on (launchEkidAndAwaitReadiness). */
function launchBlockStreakKey(options: EkidActivationRecoveryOptions): string {
  return ekidLaunchBlockStreakKey(
    options.conn,
    ekidActivationTransactionRoot(options.host, options.remoteHome)
  )
}

async function recoverOnce(
  options: EkidActivationRecoveryOptions,
  preRead?: EkidActivationIdlePreRead
): Promise<EkidActivationRecoveryResult> {
  if (preRead?.transactionAbsent && preRead.fenceOpen) {
    return { outcome: 'none' }
  }
  try {
    if (
      !(await readEkidActivationTransaction(options)) &&
      !(await ekidActivationFenceExists(options))
    ) {
      return { outcome: 'none' }
    }
    return await withStaleEkidActivationRecoveryLock(options, async (lock) => {
      const transaction = await readEkidActivationTransaction(options)
      if (!transaction) {
        // Interrupted release can remove the journal before the fence; finishing release is enough.
        return { outcome: 'none' }
      }
      const result = await reconcileEkidTransaction(options, transaction)
      if (result.outcome !== 'recovered') {
        lock.retain()
      } else {
        clearEkidActivationFailure(options)
      }
      return result
    })
  } catch (error) {
    if (error instanceof RemoteInstallLockBusyError) {
      // The fence may be the one this desktop's failed run left: its cause is the real error.
      const lastFailure = lastEkidActivationFailure(options)
      const failed = lastFailure
        ? `The last activation from this desktop failed: ${lastFailure} `
        : ''
      return {
        outcome: 'pending',
        code: 'ekid_recovery_transaction_still_fresh',
        reason: `The activation fence is held by a run that may still be working. ${failed}Retry after the install lock recovery window.`
      }
    }
    const blocked = ekidLaunchBlockedReason(error)
    if (blocked !== null) {
      // Retried unverifiable work would hit the same refusal on every connect; surface a lasting one,
      // and a self-clearing one once it repeats, so no caller retries it silently without end.
      // The relaunch already counted its refusal; a raw one (no such path today) counts here.
      const retry =
        error instanceof EkidLaunchBlockedError
          ? error.retry
          : retryEkidLaunchBlock(launchBlockStreakKey(options), blocked, options.host.os)
      const launchBlocked = new EkidLaunchBlockedError(blocked, retry, {
        cause: error,
        context: 'recovery',
        os: options.host.os
      })
      return {
        outcome: 'refused',
        verdict: 'unverifiable',
        code: retry ? EKID_RECOVERY_UNVERIFIABLE_CODE : EKID_RECOVERY_LAUNCH_BLOCKED_CODE,
        reason: launchBlocked.message,
        launchBlocked
      }
    }
    return {
      outcome: 'refused',
      verdict: 'unverifiable',
      code: EKID_RECOVERY_UNVERIFIABLE_CODE,
      reason:
        `The interrupted activation could not be reconciled safely: ${errorMessage(error)} ` +
        'The host remains fenced.',
      ...(isEkidLaunchFailure(error) ? { launchFailure: error } : {})
    }
  }
}

/** Requires a held fence; unverifiable steps throw to preserve it. */
async function reconcileEkidTransaction(
  options: EkidActivationRecoveryOptions,
  transaction: EkidActivationTransaction
): Promise<EkidActivationRecoveryResult> {
  // Whatever the journal decides next, the child of the lost supervisor must not keep the profile.
  const candidateStop =
    transaction.operation === 'activate' && transaction.candidateProcess
      ? await options.stopForegroundCandidate?.(transaction.candidateProcess)
      : undefined
  const plan = planEkidTransactionRecovery(transaction, await readEkidActivationRecord(options))
  if (plan.action === 'refuse') {
    return { outcome: 'refused', verdict: 'unverifiable', code: plan.code, reason: plan.reason }
  }
  if (plan.action === 'undo' && transaction.operation === 'rollback' && transaction.stopRequest) {
    const stop = await recoverFencedEkidStop(options, transaction.stopRequest)
    if (stop.state === 'unsettled') {
      return {
        outcome: 'refused',
        verdict: stop.verdict,
        code: 'ekid_recovery_rollback_stop_unsettled',
        reason: stop.reason
      }
    }
    // Recovery resumes the incumbent without applying the older snapshot.
    if (options.skipIncumbentLaunch) {
      return {
        outcome: 'recovered',
        resolution: 'restored-incumbent',
        activeVersion: transaction.incumbentVersion,
        readiness: null
      }
    }
    return reconcileEkidDecommission(options, {
      action: 'keep-serving',
      version: transaction.incumbentVersion
    })
  }
  if (
    plan.action === 'confirm-decommissioned' ||
    plan.action === 'resume-stop' ||
    plan.action === 'keep-serving'
  ) {
    return reconcileEkidDecommission(options, plan)
  }
  if (plan.action === 'stabilize-committed' || plan.action === 'finish-commit') {
    const activeVersion = plan.action === 'finish-commit' ? plan.record.active : plan.activeVersion
    if (!activeVersion) {
      throw new Error('The committed activation record has no active version.')
    }
    if (candidateStop && candidateStop !== 'exited') {
      // The undo path proves ownership when it quiesces; a committed slot must not be started on less.
      const owner = await dataRootOwnerAdmission(options, ekidSlotDir(options, activeVersion))
      if (owner.decision !== 'proceed') {
        return {
          outcome: 'refused',
          verdict: 'unverifiable',
          code: owner.code,
          reason:
            `The committed server ${activeVersion} was not started: its journaled process could ` +
            `not be confirmed stopped (${candidateStop}) and the profile still has an owner. ${owner.reason}`
        }
      }
    }
    if (plan.action === 'finish-commit') {
      await writeEkidActivationRecord(options, plan.record)
    }
    return {
      outcome: 'recovered',
      resolution: 'committed',
      activeVersion,
      readiness: options.skipIncumbentLaunch
        ? null
        : await ensureEkidSlotServing(
            options,
            await resolveEkidSlotIdentity(options, activeVersion)
          )
    }
  }
  let launchFailure: Error | undefined
  if (
    !options.skipIncumbentLaunch &&
    transaction.operation === 'activate' &&
    plan.launchedVersion
  ) {
    const readiness = await resumeInterruptedEkidCandidate(options, transaction)
    if (readiness && 'outcome' in readiness) {
      return readiness
    }
    if (readiness && 'launchFailure' in readiness) {
      launchFailure = readiness.launchFailure
    } else if (readiness) {
      return {
        outcome: 'recovered',
        resolution: 'committed',
        activeVersion: transaction.candidateVersion,
        readiness
      }
    }
  }
  const fallbackIncumbent = await options.fallbackIncumbent?.(transaction.recordBefore)
  const recovery = await recoverEkidIncumbent(options, {
    transactionStartedAt: transaction.startedAt,
    launchedVersion: plan.launchedVersion,
    incumbent:
      fallbackIncumbent ??
      (plan.activeVersion ? await resolveEkidSlotIdentity(options, plan.activeVersion) : null),
    restoreState: plan.restoreState,
    launchedFromState: plan.launchedFromState,
    candidateProcess:
      transaction.operation === 'activate' ? transaction.candidateProcess : undefined
  })
  return recovery.outcome === 'refused'
    ? { ...recovery, ...(launchFailure ? { launchFailure } : {}) }
    : {
        outcome: 'recovered',
        resolution: 'restored-incumbent',
        activeVersion: fallbackIncumbent ? null : plan.activeVersion,
        readiness: recovery.readiness
      }
}
