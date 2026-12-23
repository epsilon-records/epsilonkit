import type { EkidManagedDeferral } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'
import type { EkidActivationRecord } from '../activation/ekid-activation-record'

type RecordedDeferral = EkidManagedDeferral & { deferredAt: string }

/** Which activation a host is on: a version alone repeats when a host moves away and back. */
export type EkidIncumbent = Pick<EkidActivationRecord, 'active' | 'activatedAt'>

type StoredDeferral = RecordedDeferral & {
  /** The host's activation when the deferral was recorded. */
  incumbentAtDeferral: EkidIncumbent
}

const deferrals = new Map<string, StoredDeferral>()

export function recordManagedEkidUpdateDeferral(
  environmentId: string,
  deferral: EkidManagedDeferral,
  incumbent: EkidIncumbent,
  now = new Date()
): void {
  deferrals.set(environmentId, {
    ...deferral,
    deferredAt: now.toISOString(),
    incumbentAtDeferral: { active: incumbent.active, activatedAt: incumbent.activatedAt }
  })
}

export function clearManagedEkidUpdateDeferral(environmentId: string): void {
  deferrals.delete(environmentId)
}

/** Forget a deferral once the host's activation moves, since it described a host state that is gone
 *  (builds of one release differ only by an unorderable content hash, #38400), or once its candidate
 *  is the build the host runs, since nothing is left to update. */
export function currentManagedEkidUpdateDeferral(
  environmentId: string,
  incumbent: EkidIncumbent
): RecordedDeferral | null {
  const stored = deferrals.get(environmentId)
  if (!stored) {
    return null
  }
  const { incumbentAtDeferral, ...deferral } = stored
  if (
    incumbent.active === deferral.candidateVersion ||
    incumbentAtDeferral.active !== incumbent.active ||
    incumbentAtDeferral.activatedAt !== incumbent.activatedAt
  ) {
    clearManagedEkidUpdateDeferral(environmentId)
    return null
  }
  return deferral
}
