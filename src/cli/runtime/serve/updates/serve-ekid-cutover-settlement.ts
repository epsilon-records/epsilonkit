/** Ends a cutover on one proven slot. */
import type { EkidPendingActivationIntent } from '../../../../shared/remote-runtime/serve-supervisor/ekid-supervised-update-handoff'
import type { EkidActivationLockControl } from '../../../../main/managed-server/activation/ekid-activation-lock'
import type {
  EkidActivationRecord,
  EkidBaseIdentity,
  EkidStateSnapshot
} from '../../../../main/managed-server/activation/ekid-activation-record'
import type { EkidActivateTransaction } from '../../../../main/managed-server/activation/ekid-activation-transaction'
import type {
  EkidSlotIdentity,
  EkidSlotOptions
} from '../../../../main/managed-server/activation/ekid-recovery-slot'
import {
  putTransactionIncumbentBack,
  readRemoteEkidBuildHash,
  resolveEkidSlotIdentity,
  withActivatedVersion,
  withEkidActivationCandidateReady,
  writeEkidActivationRecord,
  writeEkidActivationTransaction
} from '../../../../main/managed-server/ekid-serve-update-runtime'
import { baseOutranksActiveSlot } from './serve-ekid-slot-selection'
import { readSupervisedEkidBase } from './serve-ekid-supervised-base'
import { supervisedEkidRecoveryOptions } from './serve-ekid-recovery-options'
import {
  clearEkidUpdateFailureNotice,
  writeEkidUpdateFailureNotice
} from './serve-ekid-pending-intent'

/** Identifies the build to return to on rollback, matching boot selection when a newer base build outranks the record. */
export async function resolveCutoverIncumbent(options: {
  appRoot: string
  userDataPath: string
  fromVersion: string
  recordBefore: EkidActivationRecord
  slotOpts: EkidSlotOptions
}): Promise<{
  incumbent: EkidSlotIdentity
  previousBase?: EkidBaseIdentity
  effectiveRecordBefore: EkidActivationRecord
}> {
  const { recordBefore, slotOpts } = options
  const base = await readSupervisedEkidBase(options.appRoot, options.userDataPath)
  const incumbentIsBase = !recordBefore.active || baseOutranksActiveSlot(base, recordBefore)
  const recorded = incumbentIsBase ? base?.appVersion : recordBefore.activeAppVersion
  if (recorded !== options.fromVersion) {
    throw new Error(
      `server ${options.fromVersion} asked for the update, but the profile records ${recorded ?? 'no build'}.`
    )
  }
  if (!incumbentIsBase && recordBefore.active) {
    return {
      incumbent: await resolveEkidSlotIdentity(slotOpts, recordBefore.active),
      effectiveRecordBefore: recordBefore
    }
  }
  if (!base) {
    throw new Error('the base build is missing.')
  }
  const { ekidVersion, dir: remoteDir } = await base.build()
  const buildHash = await readRemoteEkidBuildHash(slotOpts, remoteDir)
  return {
    incumbent: { version: ekidVersion, remoteDir, buildHash },
    previousBase: { ekidVersion, buildHash },
    effectiveRecordBefore: { ...recordBefore, active: null, activeAppVersion: undefined }
  }
}

/** Journal first, then the record: a crash between the two is finished by recovery, never undone. */
export async function commitActivatedEkidSlot(options: {
  slotOpts: EkidSlotOptions
  userDataPath: string
  intent: EkidPendingActivationIntent
  recordBefore: EkidActivationRecord
  snapshot: EkidStateSnapshot | null
  transaction: EkidActivateTransaction
  /** The base build a first cutover replaces; boot rollback returns to it only against this identity. */
  previousBase: EkidBaseIdentity | undefined
}): Promise<void> {
  const now = new Date()
  const recordAfter = withActivatedVersion(
    options.recordBefore,
    options.intent.candidateVersion,
    options.snapshot,
    now,
    options.intent.candidateAppVersion,
    options.previousBase
  )
  await writeEkidActivationTransaction(
    options.slotOpts,
    withEkidActivationCandidateReady(options.transaction, recordAfter, now)
  )
  await writeEkidActivationRecord(options.slotOpts, recordAfter)
  // A notice from an earlier attempt at this version would contradict the commit.
  await clearEkidUpdateFailureNotice(options.userDataPath).catch(() => undefined)
}

/**
 * The candidate never committed, so the snapshot is put back over anything it wrote, under the
 * profile's exclusive admission. If another owner is live or the restore cannot be done, fence,
 * journal and snapshot stay and nothing is started.
 */
export async function settleUnactivatedEkidCandidate(options: {
  slotOpts: EkidSlotOptions
  userDataPath: string
  intent: EkidPendingActivationIntent
  transaction: EkidActivateTransaction
  incumbent: EkidSlotIdentity
  /** False while the candidate was never spawned, so there is no state to compare. */
  launched: boolean
  lock: EkidActivationLockControl
  why: string
}): Promise<{ restored: true } | { restored: false; reason: string }> {
  const { intent, transaction } = options
  const failure = await putTransactionIncumbentBack(
    supervisedEkidRecoveryOptions({ ...options.slotOpts, userDataPath: options.userDataPath }),
    options.lock,
    {
      transactionStartedAt: transaction.startedAt,
      launchedVersion: options.launched ? intent.candidateVersion : null,
      incumbent: options.incumbent,
      restoreState: options.launched ? transaction.snapshot : null,
      candidateProcess: transaction.candidateProcess
    },
    // This run saw only its own child exit; whether anything else owns the profile is probed afresh.
    false
  )
  const reason = failure
    ? `Update to ${intent.candidateAppVersion} failed (${options.why}) and candidate slot ` +
      `${intent.candidateVersion} is stopped, but the previous build was not restored: ${failure} ` +
      `The activation fence, journal and snapshot ${transaction.snapshot.dirName} are retained.`
    : `Update to ${intent.candidateAppVersion} failed and was rolled back to ${intent.fromVersion}: ${options.why}`
  await writeEkidUpdateFailureNotice(options.userDataPath, intent.candidateAppVersion, reason)
  return failure ? { restored: false, reason } : { restored: true }
}
