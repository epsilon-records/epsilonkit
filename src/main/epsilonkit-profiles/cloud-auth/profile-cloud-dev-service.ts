import type {
  CreateCloudLinkedEpsilonKitProfileArgs,
  EpsilonKitProfileListState
} from '../../../shared/epsilonkit-profiles/epsilonkit-profiles'
import type { ActiveEpsilonKitProfileState } from '../profile-index-store'
import {
  createCloudLinkedEpsilonKitProfileRecord,
  linkEpsilonKitProfileToCloud
} from './profile-cloud-index'
import { readCloudSession, signInCloudSession } from '../cloud-session/profile-cloud-session-owner'
import { createDevEpsilonKitCloudSession } from './profile-cloud-dev-auth'

type DevCreateProfileResult =
  | {
      status: 'created'
      list: Awaited<ReturnType<typeof createCloudLinkedEpsilonKitProfileRecord>>
    }
  | { status: 'reconnect-required' }

type DevMutationResult =
  | {
      status: 'updated'
      list: EpsilonKitProfileListState
    }
  | { status: 'reconnect-required' }

export function connectDevEpsilonKitCloudProfile(
  active: ActiveEpsilonKitProfileState,
  userDataPath: string
): EpsilonKitProfileListState {
  const session = createDevEpsilonKitCloudSession({ localProfileId: active.profile.id })
  signInCloudSession(active.profile.id, userDataPath, session)
  return linkEpsilonKitProfileToCloud(
    active.profile.id,
    session.cloud,
    userDataPath,
    session.capabilities
  )
}

export async function createDevCloudLinkedEpsilonKitProfile(
  active: ActiveEpsilonKitProfileState,
  userDataPath: string,
  args: CreateCloudLinkedEpsilonKitProfileArgs,
  initialize?: (profileId: string) => void | Promise<void>
): Promise<DevCreateProfileResult> {
  if (readCloudSession(active.profile.id, userDataPath).status !== 'found') {
    return { status: 'reconnect-required' }
  }
  const session = createDevEpsilonKitCloudSession({ orgId: args.orgId })
  const list = await createCloudLinkedEpsilonKitProfileRecord(
    session.cloud,
    { name: args.name, capabilities: session.capabilities },
    userDataPath,
    (profileId) => signInCloudSession(profileId, userDataPath, session),
    initialize
  )
  return { status: 'created', list }
}

export function refreshDevEpsilonKitCloudProfile(
  active: ActiveEpsilonKitProfileState,
  userDataPath: string
): DevMutationResult {
  if (
    !active.profile.cloud ||
    readCloudSession(active.profile.id, userDataPath).status !== 'found'
  ) {
    return { status: 'reconnect-required' }
  }
  const session = createDevEpsilonKitCloudSession({
    localProfileId: active.profile.id,
    cloudProfileId: active.profile.cloud.cloudProfileId,
    orgId: active.profile.cloud.activeOrgId
  })
  signInCloudSession(active.profile.id, userDataPath, session)
  return {
    status: 'updated',
    list: linkEpsilonKitProfileToCloud(
      active.profile.id,
      session.cloud,
      userDataPath,
      session.capabilities
    )
  }
}

export function selectDevEpsilonKitCloudOrg(
  active: ActiveEpsilonKitProfileState,
  userDataPath: string,
  orgId: string
): DevMutationResult {
  if (
    !active.profile.cloud ||
    readCloudSession(active.profile.id, userDataPath).status !== 'found'
  ) {
    return { status: 'reconnect-required' }
  }
  const session = createDevEpsilonKitCloudSession({
    localProfileId: active.profile.id,
    cloudProfileId: active.profile.cloud.cloudProfileId,
    orgId
  })
  signInCloudSession(active.profile.id, userDataPath, session)
  return {
    status: 'updated',
    list: linkEpsilonKitProfileToCloud(
      active.profile.id,
      session.cloud,
      userDataPath,
      session.capabilities
    )
  }
}
