import {
  compareAppVersions,
  isValidAppVersion
} from '../../../shared/app-lifecycle/identity/app-version'
import type { EkidManagedPastLiveTerminals } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'
import type { EkidActivationRecord } from '../activation/ekid-activation-record'
import type { EkidUpdateForce } from '../activation/ekid-update-plan'
import {
  refuseEkidHostDowngrade,
  type EkidHostVersionRefusal
} from '../activation/ekid-host-version-admission'

export type ManagedEkidAutoUpdateSkip =
  | 'current'
  | 'no-template'
  | 'rolled-back'
  | 'failed-before'
  | 'migrating'
  | EkidHostVersionRefusal

/** Connect honors all skips; Update retries local failures/rollbacks; Force also lifts version skips. */
export type EkidUpdateIntent = 'connect' | 'update' | 'force'

export type ManagedEkidAutoUpdatePlan =
  | { action: 'update' }
  | { action: 'skip'; reason: ManagedEkidAutoUpdateSkip }

export function planManagedEkidAutoUpdate(input: {
  record: EkidActivationRecord
  candidateVersion: string | null
  appVersion: string
  failedBefore: boolean
}): ManagedEkidAutoUpdatePlan {
  const { record, candidateVersion } = input
  if (!candidateVersion) {
    return { action: 'skip', reason: 'no-template' }
  }
  if (record.active === candidateVersion) {
    return { action: 'skip', reason: 'current' }
  }
  if (record.rolledBackFrom === candidateVersion) {
    return { action: 'skip', reason: 'rolled-back' }
  }
  const refusal = refuseEkidHostDowngrade(record, candidateVersion, input.appVersion)
  if (refusal) {
    return { action: 'skip', reason: refusal }
  }
  // A stopped host has no serving fallback; retry even after a prior failed attempt.
  if (record.active === null && record.previous !== null) {
    return { action: 'update' }
  }
  return input.failedBefore ? { action: 'skip', reason: 'failed-before' } : { action: 'update' }
}

export function planEkidUpdateForIntent(
  intent: EkidUpdateIntent,
  input: Parameters<typeof planManagedEkidAutoUpdate>[0]
): ManagedEkidAutoUpdatePlan {
  if (intent === 'force') {
    return { action: 'update' }
  }
  if (intent === 'connect') {
    return planManagedEkidAutoUpdate(input)
  }
  const { rolledBackFrom: _retried, ...record } = input.record
  return planManagedEkidAutoUpdate({ ...input, record, failedBefore: false })
}

/** Full force over an uncounted census ends terminals ekid runs itself, so it needs a confirmation, never a bare force. */
export function managedEkidUpdateForce(input: {
  force?: boolean
  pastLiveTerminals?: EkidManagedPastLiveTerminals
  /** The caller confirmed terminals ekid runs itself end, as CLI `--force --yes` does. */
  endInProcessTerminals?: boolean
}): EkidUpdateForce | undefined {
  if (input.pastLiveTerminals) {
    return input.pastLiveTerminals.uncounted ? true : 'live-terminals'
  }
  if (!input.force) {
    return input.force
  }
  return input.endInProcessTerminals === true ? true : 'live-terminals'
}

export function admitEkidRecordForIntent(
  intent: EkidUpdateIntent,
  appVersion: string
): (record: EkidActivationRecord, candidateVersion: string) => string | null {
  return (record, candidateVersion) =>
    ekidUpdateSkipRefusal(
      planEkidUpdateForIntent(intent, {
        record,
        candidateVersion,
        appVersion,
        failedBefore: false
      }),
      record,
      candidateVersion,
      appVersion
    )
}

export function ekidUpdateSkipRefusal(
  plan: ManagedEkidAutoUpdatePlan,
  record: EkidActivationRecord,
  candidateVersion: string,
  appVersion: string
): string | null {
  if (plan.action !== 'skip' || plan.reason === 'current') {
    return null
  }
  return plan.reason === 'rolled-back'
    ? `This host's server rolled back from ${candidateVersion}, so a connect does not activate ` +
        'it again; choose Update or Force to retry it.'
    : `EpsilonKit ${record.activeAppVersion} last ran this host's server, newer than this ` +
        `EpsilonKit (${appVersion}). Update EpsilonKit to start it.`
}

/** Content hashes cannot order updates: compare EpsilonKit versions, or for legacy hosts offer only this desktop's previously deferred build. */
export function availableManagedEkidUpdate(input: {
  record: EkidActivationRecord
  candidateVersion: string | null
  appVersion: string
  /** The build this desktop's last Update or connect deferred on this host. */
  deferredCandidateVersion: string | null
}): string | null {
  const { record, candidateVersion, appVersion } = input
  const hostAppVersion = record.activeAppVersion
  if (!candidateVersion || record.active === null || !isValidAppVersion(appVersion)) {
    return null
  }
  const ordered = hostAppVersion
    ? isValidAppVersion(hostAppVersion) && compareAppVersions(appVersion, hostAppVersion) >= 0
    : input.deferredCandidateVersion === candidateVersion
  if (!ordered) {
    return null
  }
  // Connect rules: a build the user rolled back from is not advertised again.
  const plan = planManagedEkidAutoUpdate({
    record,
    candidateVersion,
    appVersion,
    failedBefore: false
  })
  return plan.action === 'update' ? candidateVersion : null
}

/** Update anyway was confirmed over one incumbent build; a build activated since then voids it. */
export function admitConfirmedIncumbent(
  admit: (record: EkidActivationRecord, candidateVersion: string) => string | null,
  incumbentVersion: string | null
): (record: EkidActivationRecord, candidateVersion: string) => string | null {
  return (record, candidateVersion) =>
    record.active !== incumbentVersion
      ? "This host's server changed since the update was confirmed. Review it and update again."
      : admit(record, candidateVersion)
}
