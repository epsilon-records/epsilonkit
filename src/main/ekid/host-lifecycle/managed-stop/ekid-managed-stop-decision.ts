// Exclusive hard links arbitrate stop versus cancel; cancel cannot succeed once dispatch wins.
import { linkSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { writeDurableSecureJsonFile } from '../../../../shared/secure-storage/secure-file'
import {
  EkidManagedStopDecisionSchema,
  EkidManagedStopRequestSchema,
  type EkidManagedStopDecision,
  type EkidManagedStopRequest
} from '../../../../shared/remote-runtime/ekid-lifecycle/ekid-stop-request'
import { ekidStopReceiptPath, readEkidStopReceipt } from './ekid-completed-stop-receipt'
import { hasErrorCode } from '../../../daemon/endpoint/identity/daemon-process-inspection'

type EkidManagedStopDecisionValue = EkidManagedStopDecision['decision']

export function readEkidManagedStopDecision(
  request: EkidManagedStopRequest
): EkidManagedStopDecisionValue | null {
  return readEkidStopReceipt(request, 'decision', EkidManagedStopDecisionSchema)?.decision ?? null
}

export function claimEkidManagedStopDecision(
  input: EkidManagedStopRequest,
  decision: EkidManagedStopDecisionValue
): EkidManagedStopDecisionValue
export function claimEkidManagedStopDecision(
  input: EkidManagedStopRequest,
  decision: EkidManagedStopDecisionValue,
  mayClaim: () => boolean
): EkidManagedStopDecisionValue | null
export function claimEkidManagedStopDecision(
  input: EkidManagedStopRequest,
  decision: EkidManagedStopDecisionValue,
  mayClaim?: () => boolean
): EkidManagedStopDecisionValue | null {
  const request = EkidManagedStopRequestSchema.parse(input)
  const path = ekidStopReceiptPath(request, 'decision')
  const staged = `${path}.${process.pid}.${randomUUID()}.staged`
  const record: EkidManagedStopDecision = {
    schemaVersion: 1,
    kind: 'ekid_managed_stop_decision',
    request,
    decision
  }
  if (!writeDurableSecureJsonFile(staged, record)) {
    rmSync(staged, { force: true })
    throw new Error('ekid_managed_stop_decision_permissions_unconfirmed')
  }
  try {
    const canClaim = mayClaim?.() ?? true
    if (canClaim) {
      try {
        linkSync(staged, path)
        return decision
      } catch (error) {
        if (!hasErrorCode(error, 'EEXIST')) {
          throw error
        }
      }
    }
    // Expiration prevents a new claim. A committed decision still owns the stop.
    const standing = readEkidManagedStopDecision(request)
    if (!standing && canClaim) {
      throw new Error('ekid_managed_stop_decision_unverifiable')
    }
    return standing
  } finally {
    try {
      rmSync(staged, { force: true })
    } catch (error) {
      console.warn('[ekid] could not remove staged managed-stop decision:', error)
    }
  }
}
