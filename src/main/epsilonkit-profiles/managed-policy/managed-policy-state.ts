import type {
  EpsilonKitManagedPolicy,
  EpsilonKitManagedPolicyLoadState
} from '../../../shared/epsilonkit-profiles/epsilonkit-managed-policy'
import { loadManagedPolicy } from './managed-policy-reader'

let currentState: EpsilonKitManagedPolicyLoadState = { status: 'none' }
let initialized = false

export async function initializeManagedPolicy(
  options?: Parameters<typeof loadManagedPolicy>[0]
): Promise<EpsilonKitManagedPolicyLoadState> {
  currentState = await loadManagedPolicy(options)
  initialized = true
  if (currentState.status === 'invalid') {
    console.warn(
      `[epsilonkit-managed-policy] Managed policy from ${currentState.source} is invalid; failing closed: ${currentState.error}`
    )
  }
  return currentState
}

export function getManagedPolicyState(): EpsilonKitManagedPolicyLoadState {
  return currentState
}

export function getActiveManagedPolicy(): EpsilonKitManagedPolicy | undefined {
  return currentState.status === 'active' ? currentState.policy : undefined
}

/** True whenever an OS managed policy is present (active OR malformed/fail-closed). */
export function isDeviceManaged(): boolean {
  return currentState.status !== 'none'
}

/**
 * True only when the policy forces sign-in: an active requireSignIn policy, or any
 * malformed policy (fail closed). A telemetry-only policy keeps local profiles usable.
 */
export function isSignInRequiredByManagedPolicy(): boolean {
  return (
    currentState.status === 'invalid' ||
    (currentState.status === 'active' && currentState.policy.requireSignIn)
  )
}

export function isManagedPolicyInitialized(): boolean {
  return initialized
}

export function setManagedPolicyStateForTests(state: EpsilonKitManagedPolicyLoadState): void {
  currentState = state
  initialized = true
}

export function resetManagedPolicyStateForTests(): void {
  currentState = { status: 'none' }
  initialized = false
}
