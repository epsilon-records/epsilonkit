import type { StateCreator } from 'zustand'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { readIpcErrorDetail } from '@/runtime/errors/ipc-error'
import type {
  EpsilonKitCloudSignInProgress,
  EpsilonKitProfileAuthStatus,
  EpsilonKitProfileSummary,
  SwitchEpsilonKitProfileResult,
  TransferEpsilonKitProfileProjectArgs,
  TransferEpsilonKitProfileProjectResult
} from '../../../../../shared/epsilonkit-profiles/epsilonkit-profiles'
import type { AppState } from '../../types'
import { deferAsyncActions } from '../../lazy-async-slice-actions'
import type { EpsilonKitProfilesAuthActions } from './epsilonkit-profiles-auth-actions'

export type EpsilonKitProfilesSlice = EpsilonKitProfilesAuthActions & {
  epsilonkitProfiles: EpsilonKitProfileSummary[]
  activeEpsilonKitProfileId: string | null
  epsilonkitProfileAuthStatus: EpsilonKitProfileAuthStatus | null
  epsilonkitProfileAuthStatusError: string | null
  epsilonkitProfileAuthStatusLoading: boolean
  epsilonkitProfileSignInProgress: EpsilonKitCloudSignInProgress | null
  epsilonkitProfilesMultiProfileUi: boolean
  epsilonkitProfilesLoading: boolean
  epsilonkitProfileSwitching: boolean
  fetchEpsilonKitProfiles: () => Promise<void>
  fetchEpsilonKitProfileAuthStatus: (
    reason?: 'initial' | 'retry' | 'refresh' | 'mount'
  ) => Promise<EpsilonKitProfileAuthStatus | null>
  createLocalEpsilonKitProfile: (name?: string) => Promise<EpsilonKitProfileSummary | null>
  switchEpsilonKitProfile: (profileId: string) => Promise<SwitchEpsilonKitProfileResult | null>
  transferEpsilonKitProfileProject: (
    args: TransferEpsilonKitProfileProjectArgs
  ) => Promise<TransferEpsilonKitProfileProjectResult | null>
}

function formatAuthStatusError(err: unknown): string {
  return (
    readIpcErrorDetail(err) ??
    translate(
      'auto.store.slices.epsilonkit.profiles.authStatusFailed',
      'Could not verify your organization sign-in status.'
    )
  )
}

// Auth actions never reject; a chunk that fails to load settles to their failure result with feedback.
function authActionLoadFailure(error: unknown): null {
  console.error('Failed to load EpsilonKit profile auth actions:', error)
  toast.error(
    translate('auto.store.slices.epsilonkit.profiles.33290e88ed', 'Failed to connect profile'),
    {
      description: readIpcErrorDetail(error) ?? String(error)
    }
  )
  return null
}

// Main pushes session and team-policy changes as forced reads, so a surface mount just after a good read reuses it.
const MOUNT_READ_FRESH_MS = 60_000

const createAuthStatusReader: StateCreator<
  AppState,
  [],
  [],
  EpsilonKitProfilesSlice['fetchEpsilonKitProfileAuthStatus']
> = (set, get) => {
  let pending: Promise<EpsilonKitProfileAuthStatus | null> | null = null
  let readAt = Number.NEGATIVE_INFINITY

  return (reason = 'refresh') => {
    const { epsilonkitProfileAuthStatus, epsilonkitProfileAuthStatusError } = get()
    if (reason === 'initial' && (epsilonkitProfileAuthStatus || epsilonkitProfileAuthStatusError)) {
      return Promise.resolve(epsilonkitProfileAuthStatus)
    }
    if (
      reason === 'mount' &&
      epsilonkitProfileAuthStatus &&
      !epsilonkitProfileAuthStatusError &&
      Date.now() - readAt < MOUNT_READ_FRESH_MS
    ) {
      return Promise.resolve(epsilonkitProfileAuthStatus)
    }
    // Gate mounts and retries share a read. An auth-change notification needs a fresh snapshot.
    if (pending && reason !== 'refresh') {
      return pending
    }
    const request = Promise.resolve()
      .then(() => window.api.epsilonkitProfiles.authStatus())
      .then((status) => {
        if (pending === request) {
          readAt = Date.now()
          set({ epsilonkitProfileAuthStatus: status, epsilonkitProfileAuthStatusError: null })
        }
        return status
      })
      .catch((err: unknown) => {
        if (pending === request) {
          console.error('Failed to fetch EpsilonKit profile auth status:', err)
          set({ epsilonkitProfileAuthStatusError: formatAuthStatusError(err) })
        }
        return null
      })
      .finally(() => {
        if (pending === request) {
          pending = null
          set({ epsilonkitProfileAuthStatusLoading: false })
        }
      })
    pending = request
    set({ epsilonkitProfileAuthStatusLoading: true })
    return request
  }
}

export const createEpsilonKitProfilesSlice: StateCreator<
  AppState,
  [],
  [],
  EpsilonKitProfilesSlice
> = (set, get, api) => ({
  epsilonkitProfiles: [],
  activeEpsilonKitProfileId: null,
  epsilonkitProfileAuthStatus: null,
  epsilonkitProfileAuthStatusError: null,
  epsilonkitProfileAuthStatusLoading: false,
  epsilonkitProfileSignInProgress: null,
  epsilonkitProfilesMultiProfileUi: false,
  epsilonkitProfilesLoading: false,
  epsilonkitProfileSwitching: false,

  fetchEpsilonKitProfiles: async () => {
    set({ epsilonkitProfilesLoading: true })
    try {
      const [state] = await Promise.all([
        window.api.epsilonkitProfiles.list(),
        get().fetchEpsilonKitProfileAuthStatus('initial')
      ])
      set({
        activeEpsilonKitProfileId: state.activeProfileId,
        epsilonkitProfiles: state.profiles,
        epsilonkitProfilesMultiProfileUi: state.multiProfileUi
      })
    } catch (err) {
      console.error('Failed to fetch EpsilonKit profiles:', err)
    } finally {
      set({ epsilonkitProfilesLoading: false })
    }
  },

  fetchEpsilonKitProfileAuthStatus: createAuthStatusReader(set, get, api),

  createLocalEpsilonKitProfile: async (name) => {
    try {
      const state = await window.api.epsilonkitProfiles.createLocal({ name })
      set({
        activeEpsilonKitProfileId: state.activeProfileId,
        epsilonkitProfiles: state.profiles
      })
      void get().fetchEpsilonKitProfileAuthStatus()
      return state.profile
    } catch (err) {
      console.error('Failed to create EpsilonKit profile:', err)
      toast.error(
        translate('auto.store.slices.epsilonkit.profiles.612f7f6861', 'Failed to create profile'),
        {
          description: readIpcErrorDetail(err) ?? String(err)
        }
      )
      return null
    }
  },

  // Sign-in, sign-out and org actions run on user request, so their code loads on first call.
  ...deferAsyncActions(
    () =>
      import('./epsilonkit-profiles-auth-actions').then((m) =>
        m.createEpsilonKitProfilesAuthActions(set, get, api)
      ),
    [
      'createCloudLinkedEpsilonKitProfile',
      'connectCurrentEpsilonKitProfile',
      'refreshCurrentEpsilonKitProfileAuth',
      'signOutCurrentEpsilonKitProfile',
      'selectEpsilonKitProfileOrg'
    ],
    {
      createCloudLinkedEpsilonKitProfile: authActionLoadFailure,
      connectCurrentEpsilonKitProfile: authActionLoadFailure,
      refreshCurrentEpsilonKitProfileAuth: authActionLoadFailure,
      signOutCurrentEpsilonKitProfile: authActionLoadFailure,
      selectEpsilonKitProfileOrg: authActionLoadFailure
    }
  ),

  switchEpsilonKitProfile: async (profileId) => {
    if (!profileId || profileId === get().activeEpsilonKitProfileId) {
      return { status: 'already-active' }
    }
    set({ epsilonkitProfileSwitching: true })
    try {
      const result = await window.api.epsilonkitProfiles.switchProfile({ profileId })
      if (result?.status !== 'relaunching' && result?.status !== 'relaunch-failed') {
        // Only a committed switch locks the switcher; stale already-active answers must unlock it.
        set({ epsilonkitProfileSwitching: false })
      }
      return result
    } catch (err) {
      console.error('Failed to switch EpsilonKit profile:', err)
      set({ epsilonkitProfileSwitching: false })
      toast.error(
        translate('auto.store.slices.epsilonkit.profiles.7d4bc516ee', 'Failed to switch profile'),
        {
          description: readIpcErrorDetail(err) ?? String(err)
        }
      )
      return null
    }
  },

  transferEpsilonKitProfileProject: async (args) => {
    try {
      const result = await window.api.epsilonkitProfiles.transferProject(args)
      if (result.status === 'duplicate-target') {
        toast.error(
          translate(
            'auto.store.slices.epsilonkit.profiles.f518e89aa5',
            'Project already exists in that profile'
          )
        )
      }
      if (result.status === 'transferred' && result.appExit) {
        set({ epsilonkitProfileSwitching: true })
      }
      return result
    } catch (err) {
      console.error('Failed to transfer EpsilonKit profile project:', err)
      toast.error(
        translate('auto.store.slices.epsilonkit.profiles.f03ae7f27b', 'Failed to transfer project'),
        {
          description: readIpcErrorDetail(err) ?? String(err)
        }
      )
      return null
    }
  }
})
