// Only process-exited may commit; dispatched phases nest under prepared for released readers.
import {
  serializeEkidActivationRecord,
  withDeactivatedVersion,
  withDeactivatedVersionCommitted,
  type EkidActivationRecord
} from '../activation/ekid-activation-record'
import { EKID_ACTIVATION_TRANSACTION_SCHEMA_VERSION } from '../activation/ekid-activation-transaction-schema'
import type { EkidManagedStopRequest } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-stop-request'

export type EkidDecommissionTransaction = {
  schemaVersion: typeof EKID_ACTIVATION_TRANSACTION_SCHEMA_VERSION
  transactionId: string
  operation: 'decommission'
  phase: 'prepared' | 'stop-dispatched' | 'process-exited'
  startedAt: string
  updatedAt: string
  activeVersion: string
  recordBefore: EkidActivationRecord
  recordAfter: EkidActivationRecord
  request: EkidManagedStopRequest | null
}

/** Released desktops drop this field. */
type EkidDecommissionDispatch = {
  phase: 'stop-dispatched' | 'process-exited'
  request: EkidManagedStopRequest
}

type EkidDecommissionJournal = Omit<EkidDecommissionTransaction, 'phase' | 'request'> & {
  phase: 'prepared'
  request: null
  dispatched?: EkidDecommissionDispatch
}

export type EkidDecommissionRecoveryPlan =
  | { action: 'confirm-decommissioned'; version: string; record: EkidActivationRecord | null }
  /** Completion or cancellation must settle a possibly delivered request. */
  | { action: 'resume-stop'; request: EkidManagedStopRequest; record: EkidActivationRecord }
  | { action: 'keep-serving'; version: string }

export function createEkidDecommissionTransaction(options: {
  transactionId: string
  recordBefore: EkidActivationRecord & { active: string }
  now: Date
}): EkidDecommissionTransaction {
  const timestamp = options.now.toISOString()
  return {
    schemaVersion: EKID_ACTIVATION_TRANSACTION_SCHEMA_VERSION,
    transactionId: options.transactionId,
    operation: 'decommission',
    phase: 'prepared',
    startedAt: timestamp,
    updatedAt: timestamp,
    activeVersion: options.recordBefore.active,
    recordBefore: options.recordBefore,
    recordAfter: withDeactivatedVersion(options.recordBefore),
    request: null
  }
}

export function withEkidDecommissionStopDispatched(
  transaction: EkidDecommissionTransaction,
  request: EkidManagedStopRequest,
  now: Date
): EkidDecommissionTransaction {
  return { ...transaction, phase: 'stop-dispatched', updatedAt: now.toISOString(), request }
}

export function withEkidDecommissionProcessExited(
  transaction: EkidDecommissionTransaction,
  now: Date
): EkidDecommissionTransaction {
  return { ...transaction, phase: 'process-exited', updatedAt: now.toISOString() }
}

/** Keep top-level prepared so released readers relaunch the recorded build instead of downgrading.
 * Their parser drops dispatched; their completed-stop path loses activeAppVersion protection. */
export function ekidDecommissionJournal(
  transaction: EkidDecommissionTransaction
): EkidDecommissionJournal {
  const { phase, request, ...rest } = transaction
  return phase === 'prepared' || !request
    ? { ...rest, phase: 'prepared', request: null }
    : { ...rest, phase: 'prepared', request: null, dispatched: { phase, request } }
}

export function ekidDecommissionTransactionDefect(
  transaction: EkidDecommissionTransaction
): string | null {
  if (transaction.recordBefore.active !== transaction.activeVersion) {
    return 'decommission version does not match recordBefore'
  }
  if (
    serializeEkidActivationRecord(transaction.recordAfter) !==
    serializeEkidActivationRecord(withDeactivatedVersion(transaction.recordBefore))
  ) {
    return 'recordAfter is not the deactivated recordBefore'
  }
  if (transaction.request && transaction.request.version !== transaction.activeVersion) {
    return 'stop request names another version'
  }
  return null
}

export function planEkidDecommissionRecovery(
  transaction: EkidDecommissionTransaction,
  committed: boolean
): EkidDecommissionRecoveryPlan {
  if (committed) {
    return { action: 'confirm-decommissioned', version: transaction.activeVersion, record: null }
  }
  if (transaction.phase === 'process-exited') {
    return {
      action: 'confirm-decommissioned',
      version: transaction.activeVersion,
      record: committedEkidDecommissionRecord(transaction)
    }
  }
  if (transaction.phase === 'stop-dispatched' && transaction.request) {
    return {
      action: 'resume-stop',
      request: transaction.request,
      record: committedEkidDecommissionRecord(transaction)
    }
  }
  return { action: 'keep-serving', version: transaction.activeVersion }
}

/** Preserve advisory fields alongside the journaled recordAfter. */
export function committedEkidDecommissionRecord(
  transaction: EkidDecommissionTransaction
): EkidActivationRecord {
  return withDeactivatedVersionCommitted(transaction.recordBefore)
}
