// Lost stop answers are unverifiable; only confirmed exit or cancellation releases the fence.
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import {
  cancelRemoteEkidManagedStop,
  completeRemoteEkidManagedStop,
  EkidManagedStopDispatchExpiredError
} from './ekid-managed-remote-stop'
import type { EkidSlotOptions } from '../activation/ekid-recovery-slot'
import type {
  EkidDaemonRetirementVerdict,
  EkidManagedStopRequest
} from '../../../shared/remote-runtime/ekid-lifecycle/ekid-stop-request'
import { errorMessage } from '../../../shared/errors/error-message'

type EkidDecommissionStopSettlement =
  | { state: 'exited'; retirement: EkidDaemonRetirementVerdict }
  /** Confirmed cancellation leaves the incumbent serving. */
  | { state: 'withdrawn'; verdict: 'live' | 'unverifiable'; reason: string }
  /** Stop underway or unconfirmed; retain the fence. */
  | { state: 'unsettled'; verdict: 'live' | 'unverifiable'; reason: string }

export async function settleEkidDecommissionStop(
  options: EkidSlotOptions,
  request: EkidManagedStopRequest,
  stillFenced?: () => boolean
): Promise<EkidDecommissionStopSettlement> {
  let verdict: 'live' | 'unverifiable'
  let reason: string
  try {
    const completion = await completeRemoteEkidManagedStop(options, request, stillFenced)
    if (completion.verdict === 'exited') {
      // A completion without a recorded outcome proves exit but not retirement.
      return { state: 'exited', retirement: completion.retirement ?? 'unverifiable' }
    }
    verdict = completion.verdict
    reason = `ekid ${request.version} did not exit (${completion.verdict}).`
  } catch (error) {
    if (error instanceof EkidManagedStopDispatchExpiredError) {
      return { state: 'withdrawn', verdict: 'unverifiable', reason: error.message }
    }
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    verdict = 'unverifiable'
    reason = `The host gave no verifiable stop verdict: ${errorMessage(error)}`
  }
  try {
    const cancellation = await cancelRemoteEkidManagedStop(options, request)
    if (cancellation.outcome === 'canceled') {
      return {
        state: 'withdrawn',
        verdict,
        reason: `${reason} The stop request was withdrawn; ekid keeps serving.`
      }
    }
    return {
      state: 'unsettled',
      verdict: 'live',
      reason: `${reason} ekid already acted on the request and is still stopping.`
    }
  } catch (error) {
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    return {
      state: 'unsettled',
      verdict: 'unverifiable',
      reason: `${reason} Withdrawing the request gave no verifiable answer: ${errorMessage(error)}`
    }
  }
}

/** Completion can publish. Recovery first arbitrates with the listener over an unclaimed intent. */
export async function recoverFencedEkidStop(
  options: EkidSlotOptions,
  request: EkidManagedStopRequest
): Promise<EkidDecommissionStopSettlement> {
  const cancellation = await cancelRemoteEkidManagedStop(options, request)
  return cancellation.outcome === 'canceled'
    ? { state: 'withdrawn', verdict: 'live', reason: 'The unclaimed stop was withdrawn.' }
    : settleEkidDecommissionStop(options, request)
}
