import type {
  EpsilonKitProfileAuthStatus,
  SignOutCurrentEpsilonKitProfileResult
} from '../../../shared/epsilonkit-profiles/epsilonkit-profiles'
import { ensureActiveEpsilonKitProfile } from '../profile-index-store'
import {
  getEpsilonKitCloudAuthConfig,
  isEpsilonKitCloudDevAuthEnabled
} from './profile-cloud-auth-config'
import {
  invalidateCloudSessionChanges,
  readCloudSession,
  signOutCloudSession
} from '../cloud-session/profile-cloud-session-owner'
import { revokeEpsilonKitCloudSession } from './profile-cloud-client'
import { unlinkEpsilonKitProfileFromCloud } from './profile-cloud-index'
import { getEpsilonKitProfileAuthStatusFromProfile } from './profile-cloud-auth-status'
import { endEpsilonKitCloudSignInProgress } from './profile-cloud-sign-in-progress'
import { clearRelayRegionPreferenceCache } from '../../runtime/mobile-cloud-relay/region-selection/relay-region-preference'
import * as connectAttempts from './profile-cloud-connect-attempts'

export function invalidateOutstandingCloudConnectAttempts(): number {
  const epoch = connectAttempts.supersedeCloudConnectAttempts()
  endEpsilonKitCloudSignInProgress()
  return epoch
}

export function getCurrentEpsilonKitProfileAuthStatus(
  userDataPath: string
): EpsilonKitProfileAuthStatus {
  return getEpsilonKitProfileAuthStatusFromProfile(
    ensureActiveEpsilonKitProfile(userDataPath),
    userDataPath
  )
}

export async function signOutCurrentEpsilonKitProfile(
  userDataPath: string
): Promise<SignOutCurrentEpsilonKitProfileResult> {
  // Pending browser sign-ins must not relink after explicit sign-out.
  const signOutEpoch = invalidateOutstandingCloudConnectAttempts()
  const active = ensureActiveEpsilonKitProfile(userDataPath)
  const configState = getEpsilonKitCloudAuthConfig()
  const session = readCloudSession(active.profile.id, userDataPath)
  // Fence before network I/O so in-flight refreshes cannot save after sign-out.
  invalidateCloudSessionChanges(active.profile.id, userDataPath)
  if (!isEpsilonKitCloudDevAuthEnabled() && configState.configured && session.status === 'found') {
    await revokeEpsilonKitCloudSession(configState.config, session.session).catch(() => undefined)
  }
  if (connectAttempts.cloudConnectLinkEpoch() > signOutEpoch) {
    const current = ensureActiveEpsilonKitProfile(userDataPath)
    return {
      status: 'signed-out',
      auth: getCurrentEpsilonKitProfileAuthStatus(userDataPath),
      activeProfileId: current.index.activeProfileId,
      profiles: current.index.profiles
    }
  }
  signOutCloudSession(active.profile.id, userDataPath)
  const list = unlinkEpsilonKitProfileFromCloud(active.profile.id, userDataPath)
  try {
    clearRelayRegionPreferenceCache(userDataPath)
  } catch {
    // A leftover latency cache must not fail the sign-out itself.
  }
  return {
    status: 'signed-out',
    auth: getCurrentEpsilonKitProfileAuthStatus(userDataPath),
    activeProfileId: list.activeProfileId,
    profiles: list.profiles
  }
}
