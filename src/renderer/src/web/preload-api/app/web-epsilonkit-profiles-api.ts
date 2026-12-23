import type { PreloadApi } from '../../../../../preload/api-types'
import {
  DEFAULT_LOCAL_ORCA_PROFILE_ID,
  createDefaultLocalEpsilonKitProfile
} from '../../../../../shared/epsilonkit-profiles/epsilonkit-profiles'
import { noopUnsubscribe } from '../web-storage'

export function createWebEpsilonKitProfilesApi(): Partial<PreloadApi> {
  const webEpsilonKitProfileAuthStatus = () =>
    Promise.resolve({
      activeProfileId: DEFAULT_LOCAL_ORCA_PROFILE_ID,
      configured: false,
      state: 'unconfigured' as const,
      persistence: 'none' as const,
      setupMessage: 'EpsilonKit Cloud sign-in is not available in the browser fallback.'
    })
  return {
    epsilonkitProfiles: {
      list: () =>
        Promise.resolve({
          activeProfileId: DEFAULT_LOCAL_ORCA_PROFILE_ID,
          profiles: [createDefaultLocalEpsilonKitProfile(0)],
          multiProfileUi: false
        }),
      authStatus: webEpsilonKitProfileAuthStatus,
      onAuthStatusChanged: () => noopUnsubscribe,
      onSignInProgressChanged: () => noopUnsubscribe,
      createLocal: () =>
        Promise.resolve({
          activeProfileId: DEFAULT_LOCAL_ORCA_PROFILE_ID,
          profiles: [createDefaultLocalEpsilonKitProfile(0)],
          profile: createDefaultLocalEpsilonKitProfile(0)
        }),
      createCloudLinked: async () => ({
        status: 'unconfigured',
        auth: await webEpsilonKitProfileAuthStatus()
      }),
      switchProfile: () => Promise.resolve({ status: 'already-active' }),
      transferProject: (args) =>
        Promise.resolve({
          status: 'duplicate-target',
          sourceProfileId: args.sourceProfileId,
          targetProfileId: args.targetProfileId,
          sourceRepoId: args.repoId,
          duplicateRepoId: args.repoId
        }),
      findProjectProfiles: async () => ({ projects: [] }),
      connectCurrent: async () => ({
        status: 'unconfigured',
        auth: await webEpsilonKitProfileAuthStatus()
      }),
      signInProgress: async () => null,
      cancelSignIn: async () => {},
      refreshAuth: async () => ({
        status: 'unconfigured',
        auth: await webEpsilonKitProfileAuthStatus()
      }),
      signOutCurrent: async () => ({
        status: 'signed-out',
        auth: await webEpsilonKitProfileAuthStatus(),
        activeProfileId: DEFAULT_LOCAL_ORCA_PROFILE_ID,
        profiles: [createDefaultLocalEpsilonKitProfile(0)]
      }),
      selectOrg: async () => ({
        status: 'unconfigured',
        auth: await webEpsilonKitProfileAuthStatus()
      }),
      openCloudConsole: async () => ({ status: 'unconfigured' }),
      accountDeletionPreview: async () => ({ status: 'unconfigured' }),
      accountDeletionStart: async () => ({
        status: 'failed',
        error: '',
        errorCode: 'unconfigured'
      })
    }
  }
}
