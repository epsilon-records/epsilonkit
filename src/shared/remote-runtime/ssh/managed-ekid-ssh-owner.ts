import type { SshTarget, SshTargetOwner } from './ssh-types'

/** The runtime id phase-3 builds wrote into `owner` before the fence moved to `ekidFence`. */
const LEGACY_MANAGED_EKID_RUNTIME_ID_PREFIX = 'managed-ekid:'

/** The managed EpsilonKit server this host serves, or null for a direct SSH host. */
export function getManagedEkidFenceEnvironmentId(
  target: Pick<SshTarget, 'ekidFence'> | undefined
): string | null {
  return target?.ekidFence?.environmentId || null
}

/** Managed hosts cannot serve direct relays unless older retained projects still require their previous relay. */
export function allowsDirectSshRelay(
  target: Pick<SshTarget, 'ekidFence' | 'ekidProvisioning'>
): boolean {
  if (target.ekidProvisioning) {
    return false
  }
  return !target.ekidFence || Boolean(target.ekidFence.sourceChangedAt)
}

/** Every server id a managed-host claim names: its fence and any unfinished setup. */
export function getManagedEkidClaimEnvironmentIds(
  target: Pick<SshTarget, 'ekidFence' | 'ekidProvisioning'>
): string[] {
  return [target.ekidFence?.environmentId, target.ekidProvisioning?.requestId].filter(
    (id): id is string => id !== undefined
  )
}

/** Reads a legacy `owner` fence, only to migrate it to `ekidFence` on load. */
export function getLegacyManagedEkidOwnerEnvironmentId(
  owner: SshTargetOwner | undefined
): string | null {
  if (!owner?.runtimeId.startsWith(LEGACY_MANAGED_EKID_RUNTIME_ID_PREFIX)) {
    return null
  }
  return owner.runtimeId.slice(LEGACY_MANAGED_EKID_RUNTIME_ID_PREFIX.length) || null
}

export function isEphemeralRuntimeSshOwner(owner: SshTargetOwner | undefined): boolean {
  return (
    owner?.type === 'on-demand-runtime' && getLegacyManagedEkidOwnerEnvironmentId(owner) === null
  )
}

/** Every VM a recipe makes shares its label, so the runtime id keeps their server names unique. */
export function managedEkidServerName(target: Pick<SshTarget, 'label' | 'owner'>): string {
  const runtimeId = isEphemeralRuntimeSshOwner(target.owner) ? target.owner?.runtimeId : undefined
  return runtimeId ? `${target.label} VM ${runtimeId.slice(-8)}` : target.label
}

/** Refusal for a new desktop automation on a host whose managed EpsilonKit server owns its automations. */
export function moveProjectToManagedHostFirst(host: string): string {
  return `Move this project to ${host} first.`
}
