import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import type { EkidManagedServing } from './ekid-managed-serving'

// Kept apart from ekid-managed-serving so boot can install it without loading the managed stack.
export type ManagedEkidStartListener = {
  starting: (target: SshTarget) => void
  /** Unverifiable results include the reason and log tail. */
  settled: (target: SshTarget, environmentId: string, serving: EkidManagedServing) => void
}

let startListener: ManagedEkidStartListener | null = null

export function setManagedEkidStartListener(listener: ManagedEkidStartListener | null): void {
  startListener = listener
}

export function getManagedEkidStartListener(): ManagedEkidStartListener | null {
  return startListener
}
