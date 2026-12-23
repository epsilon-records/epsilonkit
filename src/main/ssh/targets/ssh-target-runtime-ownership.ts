import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import { RUNTIME_OWNED_SSH_TARGET_ID_PREFIX } from '../../../shared/execution-host/execution-host'
export { allowsDirectSshRelay } from '../../../shared/remote-runtime/ssh/managed-ekid-ssh-owner'

export function getRuntimeOwnedSshTargetId(runtimeId: string): string {
  return `${RUNTIME_OWNED_SSH_TARGET_ID_PREFIX}${runtimeId}`
}

/** Any target EpsilonKit created as an implementation detail; hidden from SSH-host surfaces. */
export function isRuntimeOwnedSshTarget(target: SshTarget): boolean {
  return target.owner !== undefined
}

/** A host serving (or being set up for) a managed EpsilonKit server: visible, but never a direct relay. */
export function isManagedEkidSshTarget(target: SshTarget): boolean {
  return target.ekidFence !== undefined || target.ekidProvisioning !== undefined
}
