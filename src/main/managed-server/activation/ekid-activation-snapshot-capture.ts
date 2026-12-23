/** Capture runs only after the incumbent's confirmed exit: a live SQLite WAL is not a backup boundary. */
import { execEkidStateMutationOr } from '../host-state/ekid-state-mutation-exec'
import { ekidSnapshotsRoot } from '../host-state/ekid-snapshot-room'
import {
  captureEkidStateSnapshotCommand,
  parseEkidSnapshotCapture
} from '../host-state/ekid-state-snapshot'
import { ekidSnapshotFailureReason } from '../host-state/ekid-state-snapshot-space'
import { ekidRemoteBaseDir } from '../install/ekid-remote-windows-node'
import type { EkidActivationRecord, EkidStateSnapshot } from './ekid-activation-record'
import type { EkidActivateTransaction } from './ekid-activation-transaction'
import { ekidSnapshotPath } from './ekid-incumbent-recovery'
import type { EkidSlotOptions } from './ekid-recovery-slot'

export type EkidActivationSnapshotCapture =
  | { state: 'captured' | 'empty'; snapshot: EkidStateSnapshot | null }
  | { state: 'failed'; reason: string | null }

export async function captureEkidActivationSnapshot(
  options: EkidSlotOptions,
  transaction: Pick<EkidActivateTransaction, 'snapshot' | 'candidateVersion' | 'startedAt'>,
  recordBefore: EkidActivationRecord
): Promise<EkidActivationSnapshotCapture> {
  const { dirName } = transaction.snapshot
  const output = await execEkidStateMutationOr(
    options,
    captureEkidStateSnapshotCommand(
      options.host,
      options.userDataDir,
      ekidSnapshotPath(options, dirName),
      ekidRemoteBaseDir(options.host, options.remoteHome),
      {
        snapshotsRoot: ekidSnapshotsRoot(options),
        keep: [dirName, ...(recordBefore.snapshot ? [recordBefore.snapshot.dirName] : [])]
      }
    ),
    'FAILED'
  )
  const state = parseEkidSnapshotCapture(output)
  if (state === 'failed') {
    return { state, reason: ekidSnapshotFailureReason(output) }
  }
  return {
    state,
    snapshot:
      state === 'captured'
        ? {
            dirName,
            takenBeforeVersion: transaction.candidateVersion,
            readableByVersion: recordBefore.active,
            takenAt: transaction.startedAt
          }
        : null
  }
}
