import { ipcRenderer } from 'electron'
import { subscribeToIpc } from '../subscribe-to-ipc'
import type { PreloadApi } from '../../api-types'
import {
  ORCA_PROFILE_AUTH_STATUS_CHANGED_CHANNEL,
  ORCA_PROFILE_SIGN_IN_PROGRESS_CHANGED_CHANNEL
} from '../../../shared/epsilonkit-profiles/epsilonkit-profile-channels'
import type {
  EpsilonKitCloudSignInProgress,
  EpsilonKitProfileListResult,
  SwitchEpsilonKitProfileResult,
  TransferEpsilonKitProfileProjectResult
} from '../../../shared/epsilonkit-profiles/epsilonkit-profiles'
import { prepareAndInvokeAppRestart } from '../../renderer/restart/renderer-restart-wiring'
import { awaitBeforeUnloadCheckpoint } from '../../renderer/renderer-runtime'

export const epsilonkitProfilesApi = {
  initialManagedDevice: process.argv.includes('--epsilonkit-managed-device'),
  list: () => ipcRenderer.invoke('epsilonkitProfiles:list'),
  authStatus: () => ipcRenderer.invoke('epsilonkitProfiles:authStatus'),
  onAuthStatusChanged: (callback: () => void): (() => void) => {
    const listener = (): void => callback()
    return subscribeToIpc(ORCA_PROFILE_AUTH_STATUS_CHANGED_CHANNEL, listener)
  },
  onSignInProgressChanged: (
    callback: (progress: EpsilonKitCloudSignInProgress | null) => void
  ): (() => void) => {
    const listener = (_event: unknown, progress: EpsilonKitCloudSignInProgress | null): void =>
      callback(progress)
    return subscribeToIpc(ORCA_PROFILE_SIGN_IN_PROGRESS_CHANGED_CHANNEL, listener)
  },
  createLocal: (args) => ipcRenderer.invoke('epsilonkitProfiles:createLocal', args),
  createCloudLinked: (args) => ipcRenderer.invoke('epsilonkitProfiles:createCloudLinked', args),
  switchProfile: (args) =>
    prepareAndInvokeAppRestart(
      window,
      (): Promise<SwitchEpsilonKitProfileResult> =>
        ipcRenderer.invoke('epsilonkitProfiles:switch', args),
      awaitBeforeUnloadCheckpoint,
      (result) => result.status !== 'already-active'
    ),
  transferProject: async (args) => {
    const invoke = (): Promise<TransferEpsilonKitProfileProjectResult> =>
      ipcRenderer.invoke('epsilonkitProfiles:transferProject', args)
    if (args.mode !== 'move') {
      return invoke()
    }
    const current: EpsilonKitProfileListResult = await ipcRenderer.invoke('epsilonkitProfiles:list')
    if (args.sourceProfileId !== current.activeProfileId) {
      return invoke()
    }
    return prepareAndInvokeAppRestart(
      window,
      invoke,
      awaitBeforeUnloadCheckpoint,
      (result) => result.status === 'transferred' && result.appExit !== undefined
    )
  },
  findProjectProfiles: (args) => ipcRenderer.invoke('epsilonkitProfiles:findProjectProfiles', args),
  connectCurrent: () => ipcRenderer.invoke('epsilonkitProfiles:connectCurrent'),
  signInProgress: () => ipcRenderer.invoke('epsilonkitProfiles:signInProgress'),
  cancelSignIn: () => ipcRenderer.invoke('epsilonkitProfiles:cancelSignIn'),
  refreshAuth: () => ipcRenderer.invoke('epsilonkitProfiles:refreshAuth'),
  signOutCurrent: () => ipcRenderer.invoke('epsilonkitProfiles:signOutCurrent'),
  selectOrg: (args) => ipcRenderer.invoke('epsilonkitProfiles:selectOrg', args),
  openCloudConsole: (args) => ipcRenderer.invoke('epsilonkitProfiles:openCloudConsole', args),
  accountDeletionPreview: () => ipcRenderer.invoke('epsilonkitProfiles:accountDeletionPreview'),
  accountDeletionStart: (args) =>
    ipcRenderer.invoke('epsilonkitProfiles:accountDeletionStart', args)
} satisfies PreloadApi['epsilonkitProfiles']
