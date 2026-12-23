import type { StateCreator } from 'zustand'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { hostCopyCodeText } from '@/lib/host-copy/host-copy-text'
import { readIpcErrorDetail } from '@/runtime/errors/ipc-error'
import type {
  ConnectCurrentEpsilonKitProfileResult,
  CreateCloudLinkedEpsilonKitProfileResult,
  RefreshCurrentEpsilonKitProfileAuthResult,
  SelectEpsilonKitProfileOrgResult,
  SignOutCurrentEpsilonKitProfileResult
} from '../../../../../shared/epsilonkit-profiles/epsilonkit-profiles'
import type { AppState } from '../../types'
import { SIGN_IN_FAILED_TOAST_ID } from './epsilonkit-sign-in-failed-toast-id'

function showSignInFailedToast(description: string): void {
  toast.error(
    translate('auto.store.slices.epsilonkit.profiles.33290e88ed', 'Failed to connect profile'),
    {
      id: SIGN_IN_FAILED_TOAST_ID,
      // Why: it lands while the person is still in the browser, so it waits for them.
      duration: Infinity,
      description
    }
  )
}

export type EpsilonKitProfilesAuthActions = {
  createCloudLinkedEpsilonKitProfile: (args: {
    orgId?: string
    name?: string
  }) => Promise<CreateCloudLinkedEpsilonKitProfileResult | null>
  connectCurrentEpsilonKitProfile: () => Promise<ConnectCurrentEpsilonKitProfileResult | null>
  refreshCurrentEpsilonKitProfileAuth: () => Promise<RefreshCurrentEpsilonKitProfileAuthResult | null>
  signOutCurrentEpsilonKitProfile: (options?: {
    suppressSuccessToast?: boolean
  }) => Promise<SignOutCurrentEpsilonKitProfileResult | null>
  selectEpsilonKitProfileOrg: (orgId: string) => Promise<SelectEpsilonKitProfileOrgResult | null>
}

export const createEpsilonKitProfilesAuthActions: StateCreator<
  AppState,
  [],
  [],
  EpsilonKitProfilesAuthActions
> = (set, get) => {
  let nextConnectAttempt = 0
  let appliedConnectAttempt = 0

  return {
    createCloudLinkedEpsilonKitProfile: async (args) => {
      try {
        const result = await window.api.epsilonkitProfiles.createCloudLinked(args)
        set({
          epsilonkitProfileAuthStatus: result.auth,
          ...(result.status === 'created'
            ? {
                activeEpsilonKitProfileId: result.activeProfileId,
                epsilonkitProfiles: result.profiles
              }
            : {})
        })
        if (result.status === 'created') {
          toast.success(
            translate('auto.store.slices.epsilonkit.profiles.319d7cf39b', 'Cloud profile created')
          )
        } else if (result.status === 'reconnect-required') {
          toast.error(
            translate('auto.store.slices.epsilonkit.profiles.d6e764e7db', 'Reconnect this profile')
          )
        } else if (result.status === 'failed') {
          toast.error(
            translate(
              'auto.store.slices.epsilonkit.profiles.f0c9e11a6d',
              'Failed to create cloud profile'
            ),
            { description: result.error }
          )
          // A profile whose local setup failed is still saved, so list it.
          void get().fetchEpsilonKitProfiles()
        }
        return result
      } catch (err) {
        console.error('Failed to create EpsilonKit cloud profile:', err)
        toast.error(
          translate(
            'auto.store.slices.epsilonkit.profiles.f0c9e11a6d',
            'Failed to create cloud profile'
          ),
          {
            description: readIpcErrorDetail(err) ?? String(err)
          }
        )
        return null
      }
    },

    connectCurrentEpsilonKitProfile: async () => {
      const attempt = ++nextConnectAttempt
      try {
        // Pending PKCE must not block retry; newer linked waits supersede older callbacks.
        const result = await window.api.epsilonkitProfiles.connectCurrent()
        if (attempt < appliedConnectAttempt) {
          return result
        }
        // Why: a new failure updates the toast in place; dismissing first can swallow it mid-exit.
        // A superseded attempt's late result must not clear a newer attempt's failure.
        if (attempt === nextConnectAttempt && result.status !== 'failed') {
          toast.dismiss(SIGN_IN_FAILED_TOAST_ID)
        }
        const alreadyConnected = get().epsilonkitProfileAuthStatus?.state === 'connected'
        set({
          epsilonkitProfileAuthStatus: result.auth,
          ...(result.status === 'connected'
            ? {
                activeEpsilonKitProfileId: result.activeProfileId,
                epsilonkitProfiles: result.profiles
              }
            : {})
        })
        if (result.status === 'connected') {
          appliedConnectAttempt = attempt
          if (!alreadyConnected) {
            toast.success(
              translate('auto.store.slices.epsilonkit.profiles.9fcb07a796', 'Profile connected')
            )
          }
        } else if (result.status === 'unconfigured') {
          toast.error(
            translate(
              'auto.store.slices.epsilonkit.profiles.8b8fa73174',
              'EpsilonKit Cloud sign-in is not configured'
            ),
            {
              description: result.auth.setupMessage
            }
          )
        } else if (result.status === 'timed-out' && !alreadyConnected) {
          toast.error(
            translate('auto.store.slices.epsilonkit.profiles.signInTimedOut', 'Sign-in timed out')
          )
        } else if (
          result.status === 'failed' &&
          !alreadyConnected &&
          result.auth.state !== 'connected'
        ) {
          showSignInFailedToast(
            hostCopyCodeText(result.errorCode, translate, result.errorParams) ?? result.error
          )
        }
        return result
      } catch (err) {
        console.error('Failed to connect EpsilonKit profile:', err)
        if (
          attempt >= appliedConnectAttempt &&
          get().epsilonkitProfileAuthStatus?.state !== 'connected'
        ) {
          showSignInFailedToast(readIpcErrorDetail(err) ?? String(err))
        }
        return null
      }
    },

    refreshCurrentEpsilonKitProfileAuth: async () => {
      try {
        const result = await window.api.epsilonkitProfiles.refreshAuth()
        set({
          epsilonkitProfileAuthStatus: result.auth,
          ...(result.status === 'refreshed'
            ? {
                activeEpsilonKitProfileId: result.activeProfileId,
                epsilonkitProfiles: result.profiles
              }
            : {})
        })
        if (result.status === 'reconnect-required') {
          toast.error(
            translate('auto.store.slices.epsilonkit.profiles.d6e764e7db', 'Reconnect this profile')
          )
        } else if (result.status === 'failed') {
          toast.error(
            translate(
              'auto.store.slices.epsilonkit.profiles.2f6c78a039',
              'Failed to refresh profile auth'
            ),
            { description: result.error }
          )
        }
        return result
      } catch (err) {
        console.error('Failed to refresh EpsilonKit profile auth:', err)
        toast.error(
          translate(
            'auto.store.slices.epsilonkit.profiles.2f6c78a039',
            'Failed to refresh profile auth'
          ),
          {
            description: readIpcErrorDetail(err) ?? String(err)
          }
        )
        return null
      }
    },

    signOutCurrentEpsilonKitProfile: async (options) => {
      nextConnectAttempt += 1
      appliedConnectAttempt = nextConnectAttempt
      toast.dismiss(SIGN_IN_FAILED_TOAST_ID)
      try {
        const result = await window.api.epsilonkitProfiles.signOutCurrent()
        set({
          activeEpsilonKitProfileId: result.activeProfileId,
          epsilonkitProfiles: result.profiles,
          epsilonkitProfileAuthStatus: result.auth
        })
        if (!options?.suppressSuccessToast && result.auth.state !== 'connected') {
          toast.success(
            translate(
              'auto.store.slices.epsilonkit.profiles.a37b5e6d37',
              'Signed out of EpsilonKit'
            )
          )
        }
        return result
      } catch (err) {
        console.error('Failed to sign out of EpsilonKit profile:', err)
        toast.error(
          translate('auto.store.slices.epsilonkit.profiles.83600521e7', 'Failed to sign out'),
          {
            description: readIpcErrorDetail(err) ?? String(err)
          }
        )
        return null
      }
    },

    selectEpsilonKitProfileOrg: async (orgId) => {
      try {
        const result = await window.api.epsilonkitProfiles.selectOrg({ orgId })
        set({
          epsilonkitProfileAuthStatus: result.auth,
          ...(result.status === 'selected'
            ? {
                activeEpsilonKitProfileId: result.activeProfileId,
                epsilonkitProfiles: result.profiles
              }
            : {})
        })
        if (result.status === 'reconnect-required') {
          toast.error(
            translate('auto.store.slices.epsilonkit.profiles.d6e764e7db', 'Reconnect this profile')
          )
        } else if (result.status === 'failed') {
          toast.error(
            translate(
              'auto.store.slices.epsilonkit.profiles.76deec8f58',
              'Failed to switch organization'
            ),
            { description: result.error }
          )
        }
        return result
      } catch (err) {
        console.error('Failed to switch EpsilonKit profile org:', err)
        toast.error(
          translate(
            'auto.store.slices.epsilonkit.profiles.76deec8f58',
            'Failed to switch organization'
          ),
          {
            description: readIpcErrorDetail(err) ?? String(err)
          }
        )
        return null
      }
    }
  }
}
