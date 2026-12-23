import { writeEkidActivationRecord } from '../activation/ekid-activation-record-store'
import type { EkidActivationRecoveryResult } from '../activation/ekid-activation-recovery'
import type { EkidDecommissionRecoveryPlan } from './ekid-decommission-transaction'
import { recoverFencedEkidStop, settleEkidDecommissionStop } from './ekid-decommission-stop'
import {
  ekidLivenessProbeCommand,
  ekidLivenessProvenExited,
  parseEkidLiveness
} from '../install/ekid-remote-launch'
import { execEkidRemote } from '../install/ekid-remote-runtime-control'
import {
  ensureEkidSlotServing,
  ekidSlotDir,
  resolveEkidSlotIdentity,
  type EkidSlotOptions
} from '../activation/ekid-recovery-slot'

/** Only proven exit clears an interrupted decommission journal. */
export async function reconcileEkidDecommission(
  options: EkidSlotOptions,
  plan: EkidDecommissionRecoveryPlan
): Promise<EkidActivationRecoveryResult> {
  if (plan.action === 'keep-serving') {
    const identity = await resolveEkidSlotIdentity(options, plan.version)
    return {
      outcome: 'recovered',
      resolution: 'restored-incumbent',
      activeVersion: plan.version,
      readiness: await ensureEkidSlotServing(options, identity)
    }
  }
  if (plan.action === 'resume-stop') {
    const settlement = await (plan.request.schemaVersion === 2
      ? recoverFencedEkidStop(options, plan.request)
      : settleEkidDecommissionStop(options, plan.request))
    if (settlement.state === 'unsettled') {
      return {
        outcome: 'refused',
        verdict: settlement.verdict,
        code: 'ekid_recovery_decommission_unsettled',
        reason: settlement.reason
      }
    }
    if (settlement.state === 'withdrawn') {
      return reconcileEkidDecommission(options, {
        action: 'keep-serving',
        version: plan.request.version
      })
    }
    return reconcileEkidDecommission(options, {
      action: 'confirm-decommissioned',
      version: plan.request.version,
      record: plan.record
    })
  }
  // Live or unanswered slots retain the fence; only proven exit permits commit.
  const liveness = parseEkidLiveness(
    await execEkidRemote(
      options,
      ekidLivenessProbeCommand(options.host, ekidSlotDir(options, plan.version))
    )
  )
  if (!ekidLivenessProvenExited(liveness)) {
    return {
      outcome: 'refused',
      verdict: liveness === 'LIVE' ? 'live' : 'unverifiable',
      code: 'ekid_recovery_decommissioned_slot_not_exited',
      reason: `ekid ${plan.version} is recorded as stopped but is ${liveness.toLowerCase()}.`
    }
  }
  if (plan.record) {
    await writeEkidActivationRecord(options, plan.record)
  }
  return { outcome: 'recovered', resolution: 'committed', activeVersion: null, readiness: null }
}
