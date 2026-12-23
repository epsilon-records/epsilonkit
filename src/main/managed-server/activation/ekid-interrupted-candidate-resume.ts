/** Resume through the original readiness gate before undoing: the candidate may already serve changed state, and stopping it could require operator consent before anything can serve again. */
import type { ServeReadiness } from '../../server/serve-readiness'
import { withActivatedVersion } from './ekid-activation-record'
import { writeEkidActivationRecord } from './ekid-activation-record-store'
import type { EkidActivateTransaction } from './ekid-activation-transaction'
import { writeEkidActivationTransaction } from './ekid-activation-transaction-store'
import { withEkidActivationCandidateReady } from './ekid-activation-transaction-transitions'
import { EkidActiveReadinessError } from './ekid-active-readiness'
import { ekidLivenessProvenExited } from '../install/ekid-remote-launch'
import {
  EKID_RECOVERY_CHANGED_STATE_CODE,
  type EkidManagedRefusal
} from '../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'
import {
  ensureEkidSlotServing,
  ekidSlotDir,
  resolveEkidSlotIdentity,
  slotLiveness
} from './ekid-recovery-slot'
import type { EkidIncumbentRecoveryOptions } from './ekid-incumbent-recovery'
import { isEkidLaunchFailure } from './ekid-launch-failure'

/** Under the held fence, return null (or the candidate's launch failure) for undo; a refusal leaves the host untouched for an operator. */
export async function resumeInterruptedEkidCandidate(
  options: EkidIncumbentRecoveryOptions,
  transaction: EkidActivateTransaction
): Promise<ServeReadiness | EkidManagedRefusal | { launchFailure: Error } | null> {
  const snapshotState = transaction.snapshot.state
  const incumbent = transaction.recordBefore.active
  if (
    transaction.phase !== 'snapshot-captured' ||
    snapshotState === 'pending' ||
    // A serving incumbent holds the port and instance lock; undo keeps it.
    (incumbent !== null &&
      !ekidLivenessProvenExited(await slotLiveness(options, ekidSlotDir(options, incumbent))))
  ) {
    return null
  }
  const candidate = await resolveEkidSlotIdentity(options, transaction.candidateVersion)
  const candidateLiveness = await slotLiveness(options, candidate.remoteDir)
  // Old journals lack candidate app version, so commit would drop downgrade protection; undo a possibly serving candidate only with consent.
  if (transaction.candidateAppVersion === undefined) {
    if (ekidLivenessProvenExited(candidateLiveness) || options.acceptChangedState) {
      return null
    }
    if (candidateLiveness === 'UNKNOWN') {
      throw new Error(`Could not tell whether ekid ${transaction.candidateVersion} is running.`)
    }
    return {
      outcome: 'refused',
      verdict: 'live',
      code: EKID_RECOVERY_CHANGED_STATE_CODE,
      reason:
        `An older EpsilonKit left version ${transaction.candidateVersion} running without finishing ` +
        'its update, and did not record which app started it, so it was neither committed nor ' +
        'stopped. Recover to stop it, restore the prelaunch snapshot and restart the previous ' +
        'build; what it changed is discarded.'
    }
  }
  // Undo must rule out an unprovable candidate before starting another slot.
  if (candidateLiveness === 'UNKNOWN') {
    return null
  }
  let readiness: ServeReadiness
  try {
    readiness = await ensureEkidSlotServing(options, candidate)
  } catch (error) {
    // Only candidate evidence permits undo; unanswered hosts retain the fence.
    if (error instanceof EkidActiveReadinessError && error.verdict !== 'unverifiable') {
      // Undo still follows; the failed candidate launch is a failed run all the same.
      return isEkidLaunchFailure(error) ? { launchFailure: error } : null
    }
    throw error
  }
  const now = new Date()
  const recordAfter = withActivatedVersion(
    transaction.recordBefore,
    transaction.candidateVersion,
    snapshotState === 'captured'
      ? {
          dirName: transaction.snapshot.dirName,
          takenBeforeVersion: transaction.candidateVersion,
          readableByVersion: incumbent,
          takenAt: transaction.startedAt
        }
      : null,
    now,
    transaction.candidateAppVersion ?? undefined
  )
  await writeEkidActivationTransaction(
    options,
    withEkidActivationCandidateReady(transaction, recordAfter, now)
  )
  await writeEkidActivationRecord(options, recordAfter)
  return readiness
}
