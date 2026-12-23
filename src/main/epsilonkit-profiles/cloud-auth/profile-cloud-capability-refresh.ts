import type { RefreshCurrentEpsilonKitProfileAuthResult } from '../../../shared/epsilonkit-profiles/epsilonkit-profiles'
import {
  getEpsilonKitCloudAuthConfig,
  isEpsilonKitCloudDevAuthEnabled
} from './profile-cloud-auth-config'
import { getEpsilonKitProfileAuthStatusFromProfile } from './profile-cloud-auth-status'
import {
  refreshEpsilonKitCloudCapabilities,
  uploadDesktopReportAfterCapabilityRefresh
} from './profile-cloud-client'
import { ensureActiveEpsilonKitProfile } from '../profile-index-store'
import { refreshDevEpsilonKitCloudProfile } from './profile-cloud-dev-service'
import {
  commitCloudSessionCapabilities,
  takeCloudSessionTicket,
  type CloudSessionTicket
} from '../cloud-session/profile-cloud-session-owner'
import { runWithFreshEpsilonKitCloudSession } from '../cloud-session/profile-cloud-session-refresh'

export async function refreshCurrentEpsilonKitProfileAuth(
  userDataPath: string
): Promise<RefreshCurrentEpsilonKitProfileAuthResult> {
  const active = ensureActiveEpsilonKitProfile(userDataPath)
  const auth = () =>
    getEpsilonKitProfileAuthStatusFromProfile(
      ensureActiveEpsilonKitProfile(userDataPath),
      userDataPath
    )
  if (!active.profile.cloud) {
    return { status: 'local', auth: auth() }
  }
  if (isEpsilonKitCloudDevAuthEnabled()) {
    const result = refreshDevEpsilonKitCloudProfile(active, userDataPath)
    if (result.status !== 'updated') {
      return { status: 'reconnect-required', auth: auth() }
    }
    return {
      status: 'refreshed',
      auth: auth(),
      activeProfileId: result.list.activeProfileId,
      profiles: result.list.profiles
    }
  }
  const configState = getEpsilonKitCloudAuthConfig()
  if (!configState.configured) {
    return { status: 'unconfigured', auth: auth() }
  }
  try {
    const cloud = active.profile.cloud
    let ticket: CloudSessionTicket | undefined
    const operation = await runWithFreshEpsilonKitCloudSession(
      configState.config,
      active,
      userDataPath,
      async (session) => {
        if (
          session.identity &&
          (session.identity.userId !== cloud.userId ||
            session.identity.cloudProfileId !== cloud.cloudProfileId)
        ) {
          throw new Error('epsilonkit_cloud_identity_changed_during_capability_refresh')
        }
        // Take the ticket after refresh because refreshing may relink the session.
        ticket = takeCloudSessionTicket(active.profile.id, userDataPath)
        return {
          session,
          refresh: await refreshEpsilonKitCloudCapabilities(configState.config, session)
        }
      }
    )
    if (operation.status !== 'ok' || !ticket) {
      return { status: 'reconnect-required', auth: auth() }
    }
    const { refresh, session } = operation.value
    if (
      refresh.cloud &&
      (refresh.cloud.userId !== cloud.userId ||
        refresh.cloud.cloudProfileId !== cloud.cloudProfileId)
    ) {
      throw new Error('epsilonkit_cloud_identity_changed_during_capability_refresh')
    }
    const list = commitCloudSessionCapabilities(active.profile.id, userDataPath, ticket, refresh)
    if (!list) {
      return { status: 'reconnect-required', auth: auth() }
    }
    if (list.activeProfileId === active.profile.id) {
      // Reporting is separate so inventory outages do not affect sign-in or policy refresh.
      void uploadDesktopReportAfterCapabilityRefresh(
        configState.config,
        session,
        refresh.capabilities
      ).catch(() => undefined)
    }
    return {
      status: 'refreshed',
      auth: auth(),
      activeProfileId: list.activeProfileId,
      profiles: list.profiles
    }
  } catch (error) {
    return {
      status: 'failed',
      auth: auth(),
      error: error instanceof Error ? error.message : String(error)
    }
  }
}
