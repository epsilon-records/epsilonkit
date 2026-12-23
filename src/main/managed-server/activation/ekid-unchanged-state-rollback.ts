/** Unchanged state makes restoring the snapshot a no-op, so rollback is one atomic record write. Any doubt keeps record and snapshot. */
import { execEkidRemote } from '../install/ekid-remote-runtime-control'
import { ekidRemoteBaseDir } from '../install/ekid-remote-windows-node'
import {
  compareEkidStateSnapshotCommand,
  ekidSnapshotIsUnchanged
} from '../host-state/ekid-state-snapshot'
import { EKID_RECOVERY_CHANGED_STATE_CODE } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'
import { errorMessage } from '../../../shared/errors/error-message'
import { withEkidActivationLock } from './ekid-activation-lock'
import { withRolledBackVersion, type EkidActivationRecord } from './ekid-activation-record'
import {
  readEkidActivationRecordStrict,
  writeEkidActivationRecord
} from './ekid-activation-record-store'
import { readEkidActivationTransaction } from './ekid-activation-transaction-store'
import {
  initialEkidActivationAdmissionCommand,
  parseInitialEkidActivationAdmission
} from './ekid-initial-activation-admission'
import { ekidSnapshotPath } from './ekid-incumbent-recovery'
import type { EkidSlotOptions } from './ekid-recovery-slot'

export type EkidUnchangedStateRollback =
  | { outcome: 'rolled-back'; record: EkidActivationRecord }
  /** `retry` marks a refusal another run or a later boot may clear by itself. */
  | { outcome: 'refused'; code: string; retry: boolean; reason: string }

export async function rollBackUnchangedEkidActivation(
  options: EkidSlotOptions,
  input: {
    /** The unusable active slot; a record that moved on is not this caller's to roll back. */
    activeVersion: string
    /** Proves the exact predecessor and names a slot dir whose runtime can run the owner probe. */
    provePredecessor: (
      record: EkidActivationRecord
    ) => Promise<{ runtimeDir: string } | { refusal: string }>
    now?: () => Date
  }
): Promise<EkidUnchangedStateRollback> {
  const refuse = (code: string, reason: string, retry = false): EkidUnchangedStateRollback => ({
    outcome: 'refused',
    code,
    retry,
    reason
  })
  try {
    return await withEkidActivationLock<EkidUnchangedStateRollback>(
      options,
      async () => {
        if (await readEkidActivationTransaction(options)) {
          return refuse(
            'ekid_boot_rollback_transaction_pending',
            'An interrupted activation must be reconciled first.',
            true
          )
        }
        const record = await readEkidActivationRecordStrict(options)
        if (record.active !== input.activeVersion) {
          return refuse(
            'ekid_boot_rollback_record_changed',
            'Another run changed the activation record.',
            true
          )
        }
        if (!record.snapshot) {
          return refuse(
            'ekid_boot_rollback_snapshot_missing',
            'The activation record names no pre-activation snapshot.'
          )
        }
        const predecessor = await input.provePredecessor(record)
        if ('refusal' in predecessor) {
          return refuse('ekid_boot_rollback_no_safe_predecessor', predecessor.refusal)
        }
        const owner = parseInitialEkidActivationAdmission(
          await execEkidRemote(
            options,
            initialEkidActivationAdmissionCommand(
              options.host,
              options.userDataDir,
              predecessor.runtimeDir,
              options.nodePath
            )
          )
        )
        if (owner.decision !== 'proceed') {
          return refuse(owner.code, owner.reason, true)
        }
        const snapshotDir = ekidSnapshotPath(options, record.snapshot.dirName)
        const comparison = await execEkidRemote(
          options,
          compareEkidStateSnapshotCommand(
            options.host,
            options.userDataDir,
            snapshotDir,
            ekidRemoteBaseDir(options.host, options.remoteHome)
          )
        ).catch(() => '')
        if (!ekidSnapshotIsUnchanged(comparison)) {
          return refuse(
            EKID_RECOVERY_CHANGED_STATE_CODE,
            `Profile state changed since the snapshot at ${snapshotDir} (or the comparison ` +
              'could not be made), so the previous build was not started against it. The ' +
              'snapshot is retained.'
          )
        }
        const rolledBack = withRolledBackVersion(record, (input.now ?? (() => new Date()))())
        await writeEkidActivationRecord(options, rolledBack)
        return { outcome: 'rolled-back', record: rolledBack }
      },
      () =>
        refuse('ekid_boot_rollback_fence_held', 'Another run holds the activation fence.', true)
    )
  } catch (error) {
    return refuse(
      'ekid_boot_rollback_unverifiable',
      `The rollback preconditions could not be verified: ${errorMessage(error)}`
    )
  }
}
