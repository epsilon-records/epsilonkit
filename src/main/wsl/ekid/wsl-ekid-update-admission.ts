/** Reuse SSH update admission: keep newer, rolled-back or launch-rejected incumbents serving; fenced activation replans before committing. */
import {
  EKID_HOST_NEWER_DEFERRAL_CODE,
  EKID_UPDATE_WSL_MOVE_RUNNING_CODE,
  type WslHostDeferredUpdate,
  type WslHostPastLiveTerminals
} from '../../../shared/remote-runtime/wsl-hosts/wsl-host-types'
import { refuseEkidHostDowngrade } from '../../managed-server/activation/ekid-host-version-admission'
import type { ServeReadiness } from '../../server/serve-readiness'
import type { EkidActivationRecord } from '../../managed-server/activation/ekid-activation-record'
import { readEkidActivationRecord } from '../../managed-server/activation/ekid-activation-record-store'
import { readEkidActivationTransaction } from '../../managed-server/activation/ekid-activation-transaction-store'
import { isWaitingEkidUpdateDeferral } from '../../managed-server/lifecycle/ekid-managed-auto-update'
import {
  managedEkidUpdateForce,
  ekidUpdateSkipRefusal,
  planEkidUpdateForIntent,
  type ManagedEkidAutoUpdatePlan,
  type EkidUpdateIntent
} from '../../managed-server/lifecycle/ekid-managed-update-decision'
import {
  ekidUpdateFailureThisLaunch,
  recordEkidUpdateFailedThisLaunch,
  type EkidUpdateFailure,
  type EkidUpdateFailureHost
} from '../../managed-server/lifecycle/ekid-managed-update-failure-memory'
import { EKID_ACTIVATION_POLICY_REFUSED_CODE } from '../../managed-server/activation/ekid-installed-activation'
import {
  ekidSlotDir,
  slotProvenStopped,
  type EkidSlotOptions
} from '../../managed-server/activation/ekid-recovery-slot'
import { adoptRunningEkidVersion } from '../../managed-server/activation/ekid-running-version-adoption'
import type { WslEkidLaunch } from './wsl-ekid-launch-contract'
import type { EkidUpdateForce } from '../../managed-server/activation/ekid-update-plan'
import {
  isForceableEkidDeferral,
  managedEkidDeployPolicy
} from '../../managed-server/lifecycle/ekid-managed-runtime-context'
import type { EkidTerminalCensus } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-terminal-census'

type WslEkidReadyLaunch = Extract<WslEkidLaunch, { outcome: 'ready' }>

export type WslEkidUpdateAdmission =
  | {
      action: 'serve'
      version: string
      readiness: ServeReadiness
      deferredUpdate: WslHostDeferredUpdate | null
    }
  /** Another run holds the host fence; a later connect adopts or deploys. */
  | { action: 'defer'; deferredUpdate: WslHostDeferredUpdate }
  /** Deploy this app's build on this record. */
  | { action: 'deploy'; record: EkidActivationRecord }

export async function admitWslEkidUpdate(args: {
  slot: EkidSlotOptions
  record: EkidActivationRecord
  candidateVersion: string
  appVersion: string
  host: EkidUpdateFailureHost
  intent: EkidUpdateIntent
  /** A project move to this distro runs here: a redeploy would cut it off, even when forced. */
  moveRunning?: boolean
}): Promise<WslEkidUpdateAdmission> {
  const { record, candidateVersion, appVersion } = args
  const incumbent = record.active
  if (!incumbent) {
    return { action: 'deploy', record }
  }
  const failure = ekidUpdateFailureThisLaunch(args.host)
  const plan = planEkidUpdateForIntent(args.intent, {
    record,
    candidateVersion,
    appVersion,
    failedBefore: failure !== null
  })
  const heldForMove = args.moveRunning === true && plan.action === 'update'
  if (!heldForMove && (plan.action !== 'skip' || plan.reason === 'current')) {
    return { action: 'deploy', record }
  }
  const adopted = await adoptRunningEkidVersion(args.slot, record, candidateVersion).catch(
    async (error: unknown) => {
      // An incumbent proven dead and unable to start has nothing to keep serving; deploy re-plans (#52171).
      const dir = (version: string): string => ekidSlotDir(args.slot, version)
      const stopped = await slotProvenStopped(args.slot, dir(incumbent), [
        dir(candidateVersion)
      ]).catch(() => false)
      if (!stopped) {
        throw error
      }
      return null
    }
  )
  if (!adopted) {
    // Nothing active any more: deploy on the record the wake read; its fenced admission re-plans.
    return { action: 'deploy', record: await readEkidActivationRecord(args.slot) }
  }
  if ('outcome' in adopted) {
    const { candidateVersion: version, code, reason, forceable } = adopted
    return {
      action: 'defer',
      deferredUpdate: { candidateVersion: version, code, reason, forceable: forceable === true }
    }
  }
  return {
    action: 'serve',
    version: adopted.version,
    readiness: adopted.readiness,
    deferredUpdate:
      adopted.version === candidateVersion
        ? null
        : heldForMove
          ? {
              candidateVersion,
              code: EKID_UPDATE_WSL_MOVE_RUNNING_CODE,
              reason:
                'A project is moving to this WSL host; its server updates once the move finishes.',
              forceable: false
            }
          : skippedUpdateHint(plan, failure, record, candidateVersion, appVersion)
  }
}

/** The launch an admission ends in, or the record to deploy on. */
export async function admitWslEkidLaunch(
  args: Parameters<typeof admitWslEkidUpdate>[0],
  distro: string,
  readyLaunch: (serving: {
    fullVersion: string
    readiness: ServeReadiness
  }) => Promise<WslEkidReadyLaunch>
): Promise<WslEkidLaunch | EkidActivationRecord> {
  const admission = await admitWslEkidUpdate(args)
  if (admission.action === 'deploy') {
    return admission.record
  }
  if (admission.action === 'defer') {
    return { outcome: 'deferred', distro, ...admission.deferredUpdate }
  }
  const ready = await readyLaunch({
    fullVersion: admission.version,
    readiness: admission.readiness
  })
  return admission.deferredUpdate ? { ...ready, deferredUpdate: admission.deferredUpdate } : ready
}

/** Offer Update/Force for retriable host deferrals; newer hosts get no hint because Update cannot change that refusal. */
function skippedUpdateHint(
  plan: ManagedEkidAutoUpdatePlan,
  failure: EkidUpdateFailure | null,
  record: EkidActivationRecord,
  candidateVersion: string,
  appVersion: string
): WslHostDeferredUpdate | null {
  if (plan.action !== 'skip') {
    return null
  }
  if (plan.reason === 'failed-before' && failure) {
    return { candidateVersion, ...failure, forceable: true }
  }
  const refusal =
    plan.reason === 'rolled-back'
      ? ekidUpdateSkipRefusal(plan, record, candidateVersion, appVersion)
      : null
  return refusal
    ? {
        candidateVersion,
        code: EKID_ACTIVATION_POLICY_REFUSED_CODE,
        reason: refusal,
        forceable: true
      }
    : null
}

/** Do not retry rejected/thrown incumbent updates this launch, matching SSH. Waits/policy refusals never attempted activation and record no failure. */
export function recordWslEkidUpdateFailure(
  host: EkidUpdateFailureHost,
  incumbentVersion: string | null,
  failure: EkidUpdateFailure | null
): void {
  if (incumbentVersion && failure) {
    recordEkidUpdateFailedThisLaunch(host, failure)
  }
}

export function wslEkidDeferralFailure(deployed: {
  code: string
  reason: string
}): EkidUpdateFailure | null {
  return isWaitingEkidUpdateDeferral(deployed.code) ||
    deployed.code === EKID_ACTIVATION_POLICY_REFUSED_CODE
    ? null
    : { code: deployed.code, reason: deployed.reason }
}

/** A policy refusal over a host a newer EpsilonKit runs gets its own code: an Update cannot pass it. */
export async function wslEkidDeferralCode(
  slot: EkidSlotOptions,
  deployed: { code: string; fullVersion: string },
  appVersion: string
): Promise<string> {
  if (deployed.code !== EKID_ACTIVATION_POLICY_REFUSED_CODE) {
    return deployed.code
  }
  const record = await readEkidActivationRecord(slot).catch(() => null)
  return record && refuseEkidHostDowngrade(record, deployed.fullVersion, appVersion)
    ? EKID_HOST_NEWER_DEFERRAL_CODE
    : deployed.code
}

/** The record only once the incumbent is back and no journal awaits recovery; else null. */
export async function readRestoredWslEkidRecord(
  slot: EkidSlotOptions,
  incumbent: string
): Promise<EkidActivationRecord | null> {
  // Unreadable transaction state proves no restoration; preserve the rejection.
  if (await readEkidActivationTransaction(slot).catch(() => true)) {
    return null
  }
  const record = await readEkidActivationRecord(slot).catch(() => null)
  return record?.active === incumbent ? record : null
}

/**
 * Passing live terminals stays an Update (its admission keeps refusing a newer EpsilonKit's host) and
 * passes only a counted census; only a confirmed Update anyway passes an uncounted one, and plain
 * Force defers that back to the confirm.
 */
export function wslEkidDeployForce(
  intent: EkidUpdateIntent,
  pastLiveTerminals: WslHostPastLiveTerminals | undefined
): EkidUpdateForce | undefined {
  if (pastLiveTerminals) {
    return managedEkidUpdateForce({ pastLiveTerminals })
  }
  return intent === 'force' ? 'live-terminals' : undefined
}

/** SSH's deploy policy for this intent, with the force passing live terminals implies. */
export function wslEkidDeployPolicy(
  ...[context, appVersion, intent, pastLiveTerminals]: Parameters<typeof managedEkidDeployPolicy>
): ReturnType<typeof managedEkidDeployPolicy> & { force: EkidUpdateForce | undefined } {
  return {
    ...managedEkidDeployPolicy(context, appVersion, intent, pastLiveTerminals),
    force: wslEkidDeployForce(intent, pastLiveTerminals)
  }
}

/** A deferred deploy as the host row shows it, with whether its census counted no chats. */
export async function wslEkidDeferredUpdate(
  slot: EkidSlotOptions,
  deployed: { code: string; reason: string; fullVersion: string; forceable?: true },
  appVersion: string,
  incumbent: { version: string | null; census: EkidTerminalCensus | undefined }
): Promise<WslHostDeferredUpdate> {
  return {
    candidateVersion: deployed.fullVersion,
    code: await wslEkidDeferralCode(slot, deployed, appVersion),
    reason: deployed.reason,
    incumbentVersion: incumbent.version,
    forceable:
      isForceableEkidDeferral(deployed) || deployed.code === EKID_ACTIVATION_POLICY_REFUSED_CODE,
    // Only a counted zero lets passing live terminals proceed; older servers report no chat count.
    ...(incumbent.census?.chatSessions === 0 ? { countedNoChats: true as const } : {}),
    ...(incumbent.census?.incumbentStopped ? { incumbentStopped: true as const } : {})
  }
}
