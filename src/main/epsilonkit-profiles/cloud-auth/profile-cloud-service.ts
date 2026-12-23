import type {
  ConnectCurrentEpsilonKitProfileResult,
  CreateCloudLinkedEpsilonKitProfileArgs,
  CreateCloudLinkedEpsilonKitProfileResult,
  EpsilonKitProfileAuthStatus,
  SelectEpsilonKitProfileOrgResult,
  SignOutCurrentEpsilonKitProfileResult
} from '../../../shared/epsilonkit-profiles/epsilonkit-profiles'
import { ensureActiveEpsilonKitProfile } from '../profile-index-store'
import { getEpsilonKitCloudAuthConfig, isEpsilonKitCloudDevAuthEnabled } from './profile-cloud-auth-config'
import {
  invalidateCloudSessionChanges,
  readCloudSession,
  signInCloudSession,
  signOutCloudSession
} from '../cloud-session/profile-cloud-session-owner'
import {
  createEpsilonKitCloudProfile,
  exchangeEpsilonKitCloudAuthCode,
  revokeEpsilonKitCloudSession
} from './profile-cloud-client'
import { cloudSignInFailure } from './profile-cloud-request-error'
import { beginEpsilonKitCloudPkceFlow, type EpsilonKitCloudBrowserReturn } from './profile-cloud-pkce'
import { epsilonkitCloudCallbackOutcomeOf } from './profile-cloud-callback-page'
import {
  createCloudLinkedEpsilonKitProfileRecord,
  unlinkEpsilonKitProfileFromCloud
} from './profile-cloud-index'
import { runWithFreshEpsilonKitCloudSession } from '../cloud-session/profile-cloud-session-refresh'
import {
  connectDevEpsilonKitCloudProfile,
  createDevCloudLinkedEpsilonKitProfile,
  selectDevEpsilonKitCloudOrg
} from './profile-cloud-dev-service'
import { getEpsilonKitProfileAuthStatusFromProfile } from './profile-cloud-auth-status'
import { selectCloudOrg } from '../cloud-org/profile-cloud-org-selection'
import {
  endEpsilonKitCloudSignInProgress,
  setEpsilonKitCloudSignInLink,
  startEpsilonKitCloudSignInProgress
} from './profile-cloud-sign-in-progress'
import { clearRelayRegionPreferenceCache } from '../../runtime/mobile-cloud-relay/region-selection/relay-region-preference'

import './profile-cloud-capability-refresh'
import {
  commitExchangedCloudSession,
  type CloudSessionCommitGuards
} from '../cloud-session/profile-cloud-session-commit'
import * as connectAttempts from './profile-cloud-connect-attempts'
import { loadOrCreateHostInstallationId } from '../../runtime/hosts/platform-probe/host-descriptor'

function invalidateOutstandingCloudConnectAttempts(): number {
  const epoch = connectAttempts.supersedeCloudConnectAttempts()
  endEpsilonKitCloudSignInProgress()
  return epoch
}

export function getCurrentEpsilonKitProfileAuthStatus(userDataPath: string): EpsilonKitProfileAuthStatus {
  return getEpsilonKitProfileAuthStatusFromProfile(ensureActiveEpsilonKitProfile(userDataPath), userDataPath)
}

export async function connectCurrentEpsilonKitProfile(
  userDataPath: string,
  openBrowser: (url: string) => Promise<void>,
  mayCommit?: CloudSessionCommitGuards['mayCommit']
): Promise<ConnectCurrentEpsilonKitProfileResult> {
  const active = ensureActiveEpsilonKitProfile(userDataPath)
  if (isEpsilonKitCloudDevAuthEnabled()) {
    const list = connectDevEpsilonKitCloudProfile(active, userDataPath)
    return {
      status: 'connected',
      auth: getCurrentEpsilonKitProfileAuthStatus(userDataPath),
      activeProfileId: list.activeProfileId,
      profiles: list.profiles
    }
  }

  const configState = getEpsilonKitCloudAuthConfig()
  if (!configState.configured) {
    return {
      status: 'unconfigured',
      auth: getEpsilonKitProfileAuthStatusFromProfile(active, userDataPath)
    }
  }

  const attempt = connectAttempts.beginCloudConnectAttempt()
  const browserWait = new AbortController()
  startEpsilonKitCloudSignInProgress(attempt, () => browserWait.abort())
  let respondToBrowser: EpsilonKitCloudBrowserReturn['respond'] | undefined
  const finish = (result: ConnectCurrentEpsilonKitProfileResult): ConnectCurrentEpsilonKitProfileResult => {
    respondToBrowser?.(epsilonkitCloudCallbackOutcomeOf(result))
    return result
  }
  try {
    const code = await beginEpsilonKitCloudPkceFlow(configState.config, active.profile.id, {
      openBrowser,
      signal: browserWait.signal,
      onAuthorizeUrl: (link) => setEpsilonKitCloudSignInLink(attempt, link)
    })
    respondToBrowser = code.respond
    // The browser came back, so its link is spent.
    setEpsilonKitCloudSignInLink(attempt, null)
    if (connectAttempts.isCloudConnectAttemptSuperseded(attempt)) {
      return finish({ status: 'cancelled', auth: getCurrentEpsilonKitProfileAuthStatus(userDataPath) })
    }
    const exchange = await exchangeEpsilonKitCloudAuthCode(configState.config, {
      ...code,
      localProfileId: active.profile.id,
      // Created if missing: a first sign-in may come before anything else wrote it.
      machineId: await loadOrCreateHostInstallationId(userDataPath).catch(() => null)
    })
    const outcome = await commitExchangedCloudSession({
      config: configState.config,
      profileId: active.profile.id,
      userDataPath,
      attempt,
      exchange,
      guards: { mayCommit }
    })
    if (outcome.status === 'cancelled') {
      return finish({ status: 'cancelled', auth: getCurrentEpsilonKitProfileAuthStatus(userDataPath) })
    }
    if (outcome.status === 'refused') {
      // The refusal's English, and its code when it has one.
      return finish({
        ...outcome,
        status: 'failed',
        auth: getCurrentEpsilonKitProfileAuthStatus(userDataPath)
      })
    }
    return finish({
      status: 'connected',
      auth: getCurrentEpsilonKitProfileAuthStatus(userDataPath),
      activeProfileId: outcome.list.activeProfileId,
      profiles: outcome.list.profiles
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (
      message === 'epsilonkit_cloud_auth_timeout' &&
      connectAttempts.isNewestCloudConnectAttempt(attempt)
    ) {
      return finish({ status: 'timed-out', auth: getCurrentEpsilonKitProfileAuthStatus(userDataPath) })
    }
    if (
      message === 'epsilonkit_cloud_auth_timeout' ||
      message === 'epsilonkit_cloud_auth_denied' ||
      message === 'epsilonkit_cloud_auth_cancelled'
    ) {
      return finish({ status: 'cancelled', auth: getCurrentEpsilonKitProfileAuthStatus(userDataPath) })
    }
    return finish({
      status: 'failed',
      auth: getCurrentEpsilonKitProfileAuthStatus(userDataPath),
      ...cloudSignInFailure(error, message)
    })
  } finally {
    endEpsilonKitCloudSignInProgress(attempt)
  }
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

export async function createCloudLinkedEpsilonKitProfile(
  userDataPath: string,
  args: CreateCloudLinkedEpsilonKitProfileArgs,
  initialize?: (profileId: string) => void | Promise<void>
): Promise<CreateCloudLinkedEpsilonKitProfileResult> {
  const active = ensureActiveEpsilonKitProfile(userDataPath)
  const currentAuth = () => getCurrentEpsilonKitProfileAuthStatus(userDataPath)
  try {
    if (isEpsilonKitCloudDevAuthEnabled()) {
      const result = await createDevCloudLinkedEpsilonKitProfile(active, userDataPath, args, initialize)
      if (result.status !== 'created') {
        return {
          status: 'reconnect-required',
          auth: getEpsilonKitProfileAuthStatusFromProfile(active, userDataPath)
        }
      }
      return {
        status: 'created',
        auth: currentAuth(),
        ...result.list
      }
    }

    const configState = getEpsilonKitCloudAuthConfig()
    if (!configState.configured) {
      return {
        status: 'unconfigured',
        auth: getEpsilonKitProfileAuthStatusFromProfile(active, userDataPath)
      }
    }

    const operation = await runWithFreshEpsilonKitCloudSession(
      configState.config,
      active,
      userDataPath,
      (session) => createEpsilonKitCloudProfile(configState.config, session, args)
    )
    if (operation.status !== 'ok') {
      return { status: 'reconnect-required', auth: currentAuth() }
    }
    const created = operation.value
    const list = await createCloudLinkedEpsilonKitProfileRecord(
      created.cloud,
      { name: args.name, capabilities: created.capabilities },
      userDataPath,
      (profileId) => signInCloudSession(profileId, userDataPath, created),
      initialize
    )
    return {
      status: 'created',
      auth: currentAuth(),
      ...list
    }
  } catch (error) {
    return {
      status: 'failed',
      auth: currentAuth(),
      error: error instanceof Error ? error.message : String(error)
    }
  }
}

export async function selectCurrentEpsilonKitProfileOrg(
  userDataPath: string,
  orgId: string
): Promise<SelectEpsilonKitProfileOrgResult> {
  const active = ensureActiveEpsilonKitProfile(userDataPath)
  const currentAuth = () => getCurrentEpsilonKitProfileAuthStatus(userDataPath)
  if (isEpsilonKitCloudDevAuthEnabled()) {
    const result = selectDevEpsilonKitCloudOrg(active, userDataPath, orgId)
    if (result.status !== 'updated') {
      return {
        status: 'reconnect-required',
        auth: getEpsilonKitProfileAuthStatusFromProfile(active, userDataPath)
      }
    }
    return {
      status: 'selected',
      auth: currentAuth(),
      activeProfileId: result.list.activeProfileId,
      profiles: result.list.profiles
    }
  }

  const configState = getEpsilonKitCloudAuthConfig()
  if (!configState.configured) {
    return {
      status: 'unconfigured',
      auth: getEpsilonKitProfileAuthStatusFromProfile(active, userDataPath)
    }
  }
  try {
    const list = await selectCloudOrg({
      config: configState.config,
      active,
      userDataPath,
      orgId
    })
    if (!list) {
      return { status: 'reconnect-required', auth: currentAuth() }
    }
    return {
      status: 'selected',
      auth: currentAuth(),
      activeProfileId: list.activeProfileId,
      profiles: list.profiles
    }
  } catch (error) {
    return {
      status: 'failed',
      auth: currentAuth(),
      error: error instanceof Error ? error.message : String(error)
    }
  }
}
