// Whether a bot's EpsilonKit Cloud features wait on this window's EpsilonKit sign-in.
import { useAppStore } from '@/store'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useBotHostConnectorStatus } from '@/lib/bot-catalog'
import { epsilonkitCloudNeedsSignIn } from '../../../../shared/bots/host-epsilonkit-sign-in'
import type { EpsilonKitProfileAuthStatus } from '../../../../shared/epsilonkit-profiles/epsilonkit-profiles'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'

function signedOut(status: EpsilonKitProfileAuthStatus | null): boolean {
  return status?.state === 'local' || status?.state === 'reconnect-required'
}

/** `useEpsilonKitCloudSignedOut` for code outside React. */
export function readEpsilonKitCloudSignedOut(
  hostId: ExecutionHostId = LOCAL_EXECUTION_HOST_ID
): boolean {
  return (
    hostId === LOCAL_EXECUTION_HOST_ID &&
    signedOut(useAppStore.getState().epsilonkitProfileAuthStatus)
  )
}

/**
 * Whether EpsilonKit Cloud features of `hostId`'s bots wait on this window's sign-in. Only this computer's:
 * Sign in here signs in this desktop, never a paired server.
 */
export function useEpsilonKitCloudSignedOut(
  hostId: ExecutionHostId = LOCAL_EXECUTION_HOST_ID
): boolean {
  return useAppStoreKey(
    'epsilonkitProfileAuthStatus',
    (epsilonkitProfileAuthStatus) =>
      hostId === LOCAL_EXECUTION_HOST_ID && signedOut(epsilonkitProfileAuthStatus)
  )
}

/**
 * Whether this computer's bots wait on its EpsilonKit sign-in: signed out, or signed in with a sign-in EpsilonKit
 * Cloud refuses (its bots.list connector status), which only signing in again fixes.
 */
export function useEpsilonKitCloudNeedsSignIn(): boolean {
  const signedOut = useEpsilonKitCloudSignedOut(LOCAL_EXECUTION_HOST_ID)
  const connector = useBotHostConnectorStatus(LOCAL_EXECUTION_HOST_ID)
  return signedOut || epsilonkitCloudNeedsSignIn(connector)
}
