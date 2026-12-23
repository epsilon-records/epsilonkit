import {
  ekidActivationTransactionPath,
  parseEkidActivationTransaction,
  serializeEkidActivationTransaction,
  type EkidActivationTransaction
} from './ekid-activation-transaction'
import {
  readBoundedEkidRemoteRecord,
  writeAtomicEkidRemoteRecord
} from '../install/ekid-remote-record-file'
import type { EkidRemoteExecTarget } from '../install/ekid-remote-runtime-control'
import { currentEkidFence } from './ekid-activation-fence-scope'

const EKID_ACTIVATION_TRANSACTION_MAX_BYTES = 64 * 1024

type EkidActivationTransactionStoreOptions = EkidRemoteExecTarget & { remoteHome: string }

/** Only verified absence returns null; unreadable journals retain the fence. */
export async function readEkidActivationTransaction(
  options: EkidActivationTransactionStoreOptions
): Promise<EkidActivationTransaction | null> {
  const read = await readBoundedEkidRemoteRecord(
    options,
    ekidActivationTransactionPath(options.host, options.remoteHome),
    EKID_ACTIVATION_TRANSACTION_MAX_BYTES
  )
  const parsed = parseEkidActivationTransaction(read.state === 'present' ? read.raw : null)
  if (parsed.state === 'unreadable') {
    throw new Error(`Cannot read this host's ekid activation transaction: ${parsed.reason}`)
  }
  return parsed.state === 'ok' ? parsed.transaction : null
}

/** Stamp each write with its fence generation so release cannot delete another holder's journal. */
export function writeEkidActivationTransaction(
  options: EkidActivationTransactionStoreOptions,
  transaction: EkidActivationTransaction
): Promise<void> {
  const fenceToken = currentEkidFence()?.token
  return writeAtomicEkidRemoteRecord(
    options,
    ekidActivationTransactionPath(options.host, options.remoteHome),
    serializeEkidActivationTransaction(fenceToken ? { ...transaction, fenceToken } : transaction)
  )
}
