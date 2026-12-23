import { lstatSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { z } from 'zod'
import { readNodeFileSyncWithinLimit } from '../../../../shared/file-content/node-bounded-file-reader'
import { writeDurableSecureJsonFile } from '../../../../shared/secure-storage/secure-file'
import { hasErrorCode } from '../../../daemon/endpoint/identity/daemon-process-inspection'
import {
  EKID_STOP_RECEIPTS_DIRNAME,
  EkidCompletedStopReceiptSchema,
  EkidManagedStopRequestSchema,
  EkidDaemonRetirementRecordSchema,
  ekidManagedStopRequestKey,
  type EkidCompletedStopReceipt,
  type EkidDaemonRetirementRecord,
  type EkidManagedStopRequest
} from '../../../../shared/remote-runtime/ekid-lifecycle/ekid-stop-request'

const RECEIPT_MAX_BYTES = 64 * 1024

type ReceiptKind = 'completed' | 'retirement' | 'decision'

export function ekidStopReceiptPath(request: EkidManagedStopRequest, kind: ReceiptKind): string {
  const { transactionId, instance } = EkidManagedStopRequestSchema.parse(request)
  const suffix = kind === 'completed' ? '' : `.${kind}`
  return join(
    dirname(instance.lockPath),
    EKID_STOP_RECEIPTS_DIRNAME,
    `${transactionId}${suffix}.json`
  )
}

/** Absent returns null; mismatched request receipts throw. */
export function readEkidStopReceipt<T extends { request: EkidManagedStopRequest }>(
  request: EkidManagedStopRequest,
  kind: ReceiptKind,
  schema: z.ZodType<T>
): T | null {
  const path = ekidStopReceiptPath(request, kind)
  try {
    if (!lstatSync(path).isFile()) {
      throw new Error('ekid_stop_receipt_unverifiable')
    }
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) {
      return null
    }
    throw error
  }
  const receipt = schema.parse(
    JSON.parse(readNodeFileSyncWithinLimit(path, RECEIPT_MAX_BYTES).buffer.toString('utf8'))
  )
  if (ekidManagedStopRequestKey(receipt.request) !== ekidManagedStopRequestKey(request)) {
    throw new Error('ekid_stop_receipt_mismatch')
  }
  return receipt
}

function writeReceipt(request: EkidManagedStopRequest, kind: ReceiptKind, receipt: unknown): void {
  if (!writeDurableSecureJsonFile(ekidStopReceiptPath(request, kind), receipt)) {
    throw new Error('ekid_stop_receipt_permissions_unconfirmed')
  }
}

export function readEkidCompletedStopReceipt(
  request: EkidManagedStopRequest
): EkidCompletedStopReceipt | null {
  return readEkidStopReceipt(request, 'completed', EkidCompletedStopReceiptSchema)
}

/** Persist only after proven exit and fsync even existing receipts.
 * Missing retirement records remain unverifiable. */
export function persistEkidCompletedStopReceipt(
  request: EkidManagedStopRequest,
  exitedAt: Date
): EkidCompletedStopReceipt {
  const parsed = EkidManagedStopRequestSchema.parse(request)
  const retirement = parsed.retireIdleDaemon
    ? (readEkidDaemonRetirementRecord(parsed)?.retirement ?? 'unverifiable')
    : undefined
  const receipt = readEkidCompletedStopReceipt(parsed) ?? {
    schemaVersion: 1 as const,
    kind: 'ekid_managed_stop_completed' as const,
    request: parsed,
    exitedAt: exitedAt.toISOString(),
    ...(retirement ? { retirement } : {})
  }
  writeReceipt(parsed, 'completed', receipt)
  return receipt
}

export function readEkidDaemonRetirementRecord(
  request: EkidManagedStopRequest
): EkidDaemonRetirementRecord | null {
  return readEkidStopReceipt(request, 'retirement', EkidDaemonRetirementRecordSchema)
}

export function persistEkidDaemonRetirementRecord(
  request: EkidManagedStopRequest,
  outcome: Pick<EkidDaemonRetirementRecord, 'retirement' | 'liveSessions' | 'reason'>
): void {
  writeReceipt(request, 'retirement', {
    schemaVersion: 1,
    kind: 'ekid_managed_stop_retirement',
    request: EkidManagedStopRequestSchema.parse(request),
    // Name fields explicitly; extra in-process fields would fail the strict schema.
    retirement: outcome.retirement,
    liveSessions: outcome.liveSessions,
    reason: outcome.reason
  })
}
