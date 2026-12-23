import type { EkidActivationRecord } from './ekid-activation-record'
import { EKID_ACTIVATION_TRANSACTION_SCHEMA_VERSION } from './ekid-activation-transaction-schema'
import type { EkidCandidateProcess } from './ekid-foreground-candidate-process'
import type {
  EkidActivateTransaction,
  EkidRollbackTransaction
} from './ekid-activation-transaction'

export function createEkidActivationTransaction(options: {
  transactionId: string
  candidateVersion: string
  appVersion?: string
  recordBefore: EkidActivationRecord
  snapshotDirName: string
  now: Date
}): EkidActivateTransaction {
  const timestamp = options.now.toISOString()
  return {
    schemaVersion: EKID_ACTIVATION_TRANSACTION_SCHEMA_VERSION,
    transactionId: options.transactionId,
    operation: 'activate',
    phase: 'prepared',
    startedAt: timestamp,
    updatedAt: timestamp,
    candidateVersion: options.candidateVersion,
    candidateAppVersion: options.appVersion ?? null,
    recordBefore: options.recordBefore,
    recordAfter: null,
    snapshot: { dirName: options.snapshotDirName, state: 'pending' }
  }
}

export function withEkidActivationIncumbentStopped(
  transaction: EkidActivateTransaction,
  now: Date
): EkidActivateTransaction {
  return {
    ...transaction,
    phase: 'incumbent-stopped',
    updatedAt: now.toISOString()
  }
}

export function withEkidActivationSnapshot(
  transaction: EkidActivateTransaction,
  state: 'captured' | 'empty',
  now: Date
): EkidActivateTransaction {
  return {
    ...transaction,
    phase: 'snapshot-captured',
    updatedAt: now.toISOString(),
    snapshot: { dirName: transaction.snapshot.dirName, state }
  }
}

export function withEkidActivationCandidateProcess(
  transaction: EkidActivateTransaction,
  candidateProcess: EkidCandidateProcess,
  now: Date
): EkidActivateTransaction {
  return { ...transaction, updatedAt: now.toISOString(), candidateProcess }
}

export function withEkidActivationCandidateReady(
  transaction: EkidActivateTransaction,
  recordAfter: EkidActivationRecord,
  now: Date
): EkidActivateTransaction {
  return {
    ...transaction,
    phase: 'candidate-ready',
    updatedAt: now.toISOString(),
    recordAfter
  }
}

export function createEkidRollbackTransaction(options: {
  transactionId: string
  incumbentVersion: string
  targetVersion: string
  recordBefore: EkidActivationRecord
  recordAfter: EkidActivationRecord
  rescueDirName: string
  now: Date
}): EkidRollbackTransaction {
  const timestamp = options.now.toISOString()
  return {
    schemaVersion: EKID_ACTIVATION_TRANSACTION_SCHEMA_VERSION,
    transactionId: options.transactionId,
    operation: 'rollback',
    phase: 'prepared',
    startedAt: timestamp,
    updatedAt: timestamp,
    incumbentVersion: options.incumbentVersion,
    targetVersion: options.targetVersion,
    recordBefore: options.recordBefore,
    recordAfter: options.recordAfter,
    rescue: { dirName: options.rescueDirName, state: 'pending' }
  }
}

export function withEkidRollbackPhase(
  { stopRequest: _stopRequest, ...transaction }: EkidRollbackTransaction,
  phase: 'incumbent-stopped' | 'rollback-state-restored' | 'target-ready',
  now: Date
): EkidRollbackTransaction {
  return { ...transaction, phase, updatedAt: now.toISOString() }
}

export function withEkidRollbackRescue(
  transaction: EkidRollbackTransaction,
  state: 'captured' | 'empty',
  now: Date
): EkidRollbackTransaction {
  return {
    ...transaction,
    phase: 'rescue-captured',
    updatedAt: now.toISOString(),
    rescue: { dirName: transaction.rescue.dirName, state }
  }
}
