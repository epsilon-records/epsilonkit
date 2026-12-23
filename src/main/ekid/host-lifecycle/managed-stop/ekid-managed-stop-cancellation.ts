import { rmSync } from 'node:fs'
import type {
  EkidManagedStopCancellation,
  EkidManagedStopRequest
} from '../../../../shared/remote-runtime/ekid-lifecycle/ekid-stop-request'
import { claimEkidManagedStopDecision } from './ekid-managed-stop-decision'
import {
  ekidManagedStopRequestPath,
  readEkidManagedStopRequest
} from './ekid-managed-stop-request'

/** Dispatched stops cannot be canceled; their completion verdict remains authoritative. */
export function cancelEkidManagedStop(
  request: EkidManagedStopRequest,
  standingCancellation: 'canceled' | null = null
): EkidManagedStopCancellation['outcome'] {
  const outcome = standingCancellation ?? claimEkidManagedStopDecision(request, 'canceled')
  if (outcome === 'canceled') {
    withdrawEkidManagedStopRequest(request)
  }
  return outcome
}

export function withdrawEkidManagedStopRequest(request: EkidManagedStopRequest): void {
  const path = ekidManagedStopRequestPath(request.instance)
  try {
    if (readEkidManagedStopRequest(path).transactionId === request.transactionId) {
      rmSync(path, { force: true })
    }
  } catch {
    // The persisted decision fences this transaction even if its request is gone.
  }
}
