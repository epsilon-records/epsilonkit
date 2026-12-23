import { ipcMain } from 'electron'
import type { Store } from '../../persistence/loading-store/store'
import type {
  EpsilonKitCloudSignInProgress,
  EpsilonKitProfileAuthStatus,
  EpsilonKitProfileListResult
} from '../../../shared/epsilonkit-profiles/epsilonkit-profiles'
import { getEpsilonKitProfileListState } from '../../epsilonkit-profiles/profile-index-store'
import { isMultiProfileUiEnabled } from '../../epsilonkit-profiles/profile-ui-scope'
import type { EpsilonKitAccountService } from '../../epsilonkit-profiles/epsilonkit-account-service'
import { onEpsilonKitCloudSessionInvalidated } from '../../epsilonkit-profiles/cloud-session/profile-cloud-session-invalidation'
import {
  broadcastEpsilonKitProfileAuthStatusChanged,
  broadcastEpsilonKitProfileSignInProgressChanged,
  broadcastTeamPolicyChanges
} from './epsilonkit-profile-auth-status-broadcast'
import {
  getEpsilonKitCloudSignInProgress,
  onEpsilonKitCloudSignInProgressChanged
} from '../../epsilonkit-profiles/cloud-auth/profile-cloud-sign-in-progress'
import { registerLazyIpcHandleGroup } from '../lazy-ipc-handle-group'
import type { RegisterEpsilonKitProfileHandlersOptions } from './epsilonkit-profile-action-handlers'

const ORCA_PROFILE_ACTION_IPC_CHANNELS = [
  'epsilonkitProfiles:createLocal',
  'epsilonkitProfiles:switch',
  'epsilonkitProfiles:transferProject',
  'epsilonkitProfiles:findProjectProfiles',
  'epsilonkitProfiles:connectCurrent',
  'epsilonkitProfiles:cancelSignIn',
  'epsilonkitProfiles:createCloudLinked',
  'epsilonkitProfiles:refreshAuth',
  'epsilonkitProfiles:signOutCurrent',
  'epsilonkitProfiles:selectOrg',
  'epsilonkitProfiles:openCloudConsole'
] as const

const ORCA_PROFILE_ACCOUNT_DELETION_IPC_CHANNELS = [
  'epsilonkitProfiles:accountDeletionPreview',
  'epsilonkitProfiles:accountDeletionStart'
] as const

export function registerEpsilonKitProfileHandlers(
  store: Store,
  epsilonkitAccount: EpsilonKitAccountService,
  options: RegisterEpsilonKitProfileHandlersOptions = {}
): void {
  ipcMain.handle('epsilonkitProfiles:list', (): EpsilonKitProfileListResult => ({
    ...getEpsilonKitProfileListState(),
    multiProfileUi: isMultiProfileUiEnabled()
  }))

  ipcMain.handle('epsilonkitProfiles:authStatus', (): EpsilonKitProfileAuthStatus =>
    epsilonkitAccount.getAuthStatus()
  )

  ipcMain.handle('epsilonkitProfiles:signInProgress', (): EpsilonKitCloudSignInProgress | null =>
    getEpsilonKitCloudSignInProgress()
  )

  // Push background invalidation; re-entering onAuthMutation would loop into the relay coordinator that just failed.
  onEpsilonKitCloudSessionInvalidated(broadcastEpsilonKitProfileAuthStatusChanged)
  broadcastTeamPolicyChanges()
  onEpsilonKitCloudSignInProgressChanged(broadcastEpsilonKitProfileSignInProgressChanged)

  registerLazyIpcHandleGroup(ORCA_PROFILE_ACTION_IPC_CHANNELS, async (ipc) => {
    const { registerEpsilonKitProfileActionHandlers } =
      await import('./epsilonkit-profile-action-handlers')
    registerEpsilonKitProfileActionHandlers(store, epsilonkitAccount, options, ipc)
  })

  registerLazyIpcHandleGroup(ORCA_PROFILE_ACCOUNT_DELETION_IPC_CHANNELS, async (ipc) => {
    const { registerEpsilonKitProfileAccountDeletionHandlers } =
      await import('./epsilonkit-profile-account-deletion-handlers')
    registerEpsilonKitProfileAccountDeletionHandlers(epsilonkitAccount, ipc)
  })
}
