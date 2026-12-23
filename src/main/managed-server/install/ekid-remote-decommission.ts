// Journal instance-bound stop under the activation fence; refuse live/unknown terminal census and deactivate only after proven exit.
import { randomUUID } from 'node:crypto'
import type { EkidActivationRecord } from '../activation/ekid-activation-record'
import {
  readEkidActivationRecord,
  writeEkidActivationRecord
} from '../activation/ekid-activation-record-store'
import { sameEkidActivationRecord } from '../activation/ekid-activation-transaction'
import { writeEkidActivationTransaction } from '../activation/ekid-activation-transaction-store'
import { withEkidActivationLock } from '../activation/ekid-activation-lock'
import { ekidActivationFenceRefusal } from '../activation/ekid-activation-fence-hold'
import { runFencedStop } from '../activation/ekid-fenced-stop'
import {
  committedEkidDecommissionRecord,
  createEkidDecommissionTransaction,
  withEkidDecommissionProcessExited,
  withEkidDecommissionStopDispatched
} from '../lifecycle/ekid-decommission-transaction'
import {
  createEkidManagedStopRequest,
  readRemoteEkidManagedStopTarget
} from '../lifecycle/ekid-managed-remote-stop'
import { settleEkidDecommissionStop } from '../lifecycle/ekid-decommission-stop'
import type { EkidSlotOptions } from '../activation/ekid-recovery-slot'
import type { EkidDecommissionResult } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-decommission'
import {
  describeEkidLiveWork,
  EKID_UPDATE_ADMISSION_FENCE_MS,
  type EkidTerminalCensus
} from '../../../shared/remote-runtime/ekid-lifecycle/ekid-terminal-census'
import type { EkidTerminalCensusRequestOptions } from '../lifecycle/ekid-terminal-census-client'

type EkidDecommissionOptions = EkidSlotOptions & {
  /** Refuse if the host record changed since caller review. */
  record: EkidActivationRecord
  /** Fresh census must prove no live or uncounted terminals. */
  census: EkidTerminalCensus
  fencedCensus?: (options: EkidTerminalCensusRequestOptions) => Promise<EkidTerminalCensus>
  now?: () => Date
}

type Refusal = Extract<EkidDecommissionResult, { outcome: 'refused' }>

function refuse(verdict: Refusal['verdict'], code: string, reason: string): Refusal {
  return { outcome: 'refused', verdict, code, reason }
}

function censusRefusal(census: EkidTerminalCensus): Refusal | null {
  if (census.liveSessions === null) {
    return refuse(
      'unverifiable',
      'ekid_decommission_census_unavailable',
      'The terminal daemon did not answer a session count, so decommissioning could end ' +
        'running work. Retry when the host answers.'
    )
  }
  if (census.liveSessions > 0) {
    return refuse(
      'live',
      'ekid_decommission_terminals_running',
      `This host still has ${describeEkidLiveWork(census.liveSessions, census.liveRelays)}. ` +
        'Close them before decommissioning the server.'
    )
  }
  return null
}

export async function decommissionRemoteEkid(
  options: EkidDecommissionOptions
): Promise<EkidDecommissionResult> {
  const now = options.now ?? ((): Date => new Date())
  return withEkidActivationLock(
    options,
    async (lock) => {
      const record = await readEkidActivationRecord(options)
      if (!sameEkidActivationRecord(record, options.record)) {
        return refuse(
          'unverifiable',
          'ekid_decommission_record_changed',
          'The host activation record changed since it was reviewed. Refresh and try again.'
        )
      }
      const activeVersion = record.active
      if (!activeVersion) {
        return refuse(
          'unverifiable',
          'ekid_decommission_nothing_active',
          'No ekid version is active on this host, so there is nothing to decommission.'
        )
      }
      const census = censusRefusal(options.census)
      if (census) {
        return census
      }
      const target = await readRemoteEkidManagedStopTarget(options, activeVersion)
      if (target.state === 'refused') {
        return refuse(target.verdict, target.code, target.reason)
      }

      let transaction = createEkidDecommissionTransaction({
        transactionId: randomUUID(),
        recordBefore: { ...record, active: activeVersion },
        now: now()
      })
      const prepared = transaction
      const prepare = () => writeEkidActivationTransaction(options, prepared)
      const stale = (): Refusal =>
        refuse(
          'unverifiable',
          'ekid_decommission_census_stale',
          'The terminal count may have gone stale before stopping the server. Retry when ready.'
        )
      const dispatch = async (admissionDeadline?: number, stillFenced?: () => boolean) => {
        lock.retainOnError()
        const stopRequest = createEkidManagedStopRequest(
          target.context,
          transaction.transactionId,
          admissionDeadline
        )
        // Persist the exact request before the command may deliver it.
        transaction = withEkidDecommissionStopDispatched(prepared, stopRequest, now())
        await writeEkidActivationTransaction(options, transaction)
        if (stillFenced && !stillFenced()) {
          await prepare()
          return { state: 'stale' as const }
        }
        return settleEkidDecommissionStop(options, stopRequest, stillFenced)
      }
      let settlement: Awaited<ReturnType<typeof dispatch>>
      const count = options.fencedCensus
      if (target.fencedManagedStop && count) {
        const fenced = await runFencedStop({
          admissionFenceId: transaction.transactionId,
          recountCensus: (admissionFenceId) =>
            count({ admissionFenceId, closeAdmissionForMs: EKID_UPDATE_ADMISSION_FENCE_MS }),
          releaseIncumbentAdmission: async (admissionFenceId) => {
            await count({ admissionFenceId, closeAdmissionForMs: 0 })
          },
          now: () => now().getTime(),
          refuse: (recount) => censusRefusal(recount) ?? fencedCensusRefusal(recount),
          prepare,
          stale,
          stop: (stillFenced, deadline) => dispatch(deadline, stillFenced),
          stopMayHaveBeenSent: (result) => result.state === 'unsettled' || result.state === 'exited'
        })
        if ('refused' in fenced) {
          return fenced.refused
        }
        settlement = fenced.stopped
      } else {
        await prepare()
        settlement = await dispatch()
      }
      if (settlement.state === 'stale') {
        return stale()
      }
      if (settlement.state === 'withdrawn') {
        return refuse(settlement.verdict, 'ekid_decommission_stop_withdrawn', settlement.reason)
      }
      if (settlement.state === 'unsettled') {
        lock.retain()
        return refuse(settlement.verdict, 'ekid_decommission_stop_unsettled', settlement.reason)
      }
      transaction = withEkidDecommissionProcessExited(transaction, now())
      await writeEkidActivationTransaction(options, transaction)
      await writeEkidActivationRecord(options, committedEkidDecommissionRecord(transaction))
      return {
        outcome: 'decommissioned',
        version: activeVersion,
        retirement: settlement.retirement
      }
    },
    async () => {
      const refusal = await ekidActivationFenceRefusal(options, 'stop')
      return refuse('unverifiable', refusal.code, refusal.reason)
    }
  )
}

function fencedCensusRefusal(census: EkidTerminalCensus): Refusal | null {
  if (!census.admissionClosedUntil || census.chatSessions == null) {
    return refuse(
      'unverifiable',
      'ekid_decommission_census_unavailable',
      'The server could not fence new launches and count live work. Retry when the host answers.'
    )
  }
  if (census.chatSessions > 0) {
    return refuse(
      'live',
      'ekid_decommission_chats_running',
      'Chats are still running on this host. Close them before decommissioning the server.'
    )
  }
  return null
}
