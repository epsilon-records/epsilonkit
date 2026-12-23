import type { EpsilonKitCloudAuthConfig } from '../cloud-auth/profile-cloud-auth-config'
import {
  EpsilonKitCloudRequestError,
  selectEpsilonKitCloudOrg
} from '../cloud-auth/profile-cloud-client'
import { forceRefreshEpsilonKitCloudSession } from '../cloud-session/profile-cloud-session-refresh'
import type { ActiveEpsilonKitProfileState } from '../profile-index-store'
import type { EpsilonKitProfileListState } from '../../../shared/epsilonkit-profiles/epsilonkit-profiles'
import {
  beginCloudSessionRelink,
  commitCloudSessionRelink,
  readCloudSession,
  takeCloudSessionTicket
} from '../cloud-session/profile-cloud-session-owner'
import { getActiveManagedPolicy } from '../managed-policy/managed-policy-state'

export async function selectCloudOrg(input: {
  config: EpsilonKitCloudAuthConfig
  active: ActiveEpsilonKitProfileState
  userDataPath: string
  orgId: string
}): Promise<EpsilonKitProfileListState | null> {
  const managedAllowedOrgs = getActiveManagedPolicy()?.allowedOrgIds
  if (managedAllowedOrgs?.length && !managedAllowedOrgs.includes(input.orgId)) {
    throw new Error('Organization switching is restricted by your organization policy.')
  }
  const profileId = input.active.profile.id
  const cloud = input.active.profile.cloud
  const stored = readCloudSession(profileId, input.userDataPath)
  if (!cloud || stored.status !== 'found') {
    return null
  }
  const ticket = beginCloudSessionRelink(profileId, input.userDataPath)
  let selected
  try {
    selected = await selectEpsilonKitCloudOrg(input.config, stored.session, input.orgId)
  } catch (error) {
    if (!(error instanceof EpsilonKitCloudRequestError) || error.statusCode !== 401) {
      throw error
    }
    const refreshed = await forceRefreshEpsilonKitCloudSession(
      input.config,
      input.active,
      input.userDataPath,
      stored.session
    )
    if (refreshed.status !== 'found') {
      throw error
    }
    ticket.sequence = takeCloudSessionTicket(profileId, input.userDataPath).sequence
    selected = await selectEpsilonKitCloudOrg(input.config, refreshed.session, input.orgId)
  }
  if (
    selected.cloud.userId !== cloud.userId ||
    selected.cloud.cloudProfileId !== cloud.cloudProfileId ||
    selected.cloud.activeOrgId !== input.orgId
  ) {
    throw new Error('epsilonkit_cloud_org_selection_identity_mismatch')
  }
  const list = commitCloudSessionRelink(profileId, input.userDataPath, ticket, selected)
  if (!list) {
    throw new Error('stale_cloud_session_mutation')
  }
  return list
}
