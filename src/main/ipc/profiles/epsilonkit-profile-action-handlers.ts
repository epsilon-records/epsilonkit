import { ipcMain } from 'electron'
import type { Store } from '../../persistence/loading-store/store'
import type {
  CreateLocalEpsilonKitProfileArgs,
  CreateLocalEpsilonKitProfileResult,
  CreateCloudLinkedEpsilonKitProfileArgs,
  CreateCloudLinkedEpsilonKitProfileResult,
  FindEpsilonKitProfileProjectsByPathArgs,
  FindEpsilonKitProfileProjectsByPathResult,
  EpsilonKitProfileAppExit,
  RefreshCurrentEpsilonKitProfileAuthResult,
  SwitchEpsilonKitProfileArgs,
  SwitchEpsilonKitProfileResult,
  TransferEpsilonKitProfileProjectArgs,
  TransferEpsilonKitProfileProjectResult,
  ConnectCurrentEpsilonKitProfileResult,
  SelectEpsilonKitProfileOrgArgs,
  SelectEpsilonKitProfileOrgResult,
  SignOutCurrentEpsilonKitProfileResult
} from '../../../shared/epsilonkit-profiles/epsilonkit-profiles'
import {
  createLocalEpsilonKitProfile,
  getEpsilonKitProfileListState,
  setActiveEpsilonKitProfile
} from '../../epsilonkit-profiles/profile-index-store'
import { initializeNewEpsilonKitProfileState } from '../../epsilonkit-profiles/storage/new-profile-state'
import { getProfileUserDataPath } from '../../epsilonkit-profiles/profile-storage-paths'
import { transferEpsilonKitProfileProject } from '../../epsilonkit-profiles/project-transfer/profile-project-transfer'
import { transferActiveProfileProject } from '../../epsilonkit-profiles/project-transfer/profile-active-transfer'
import { findEpsilonKitProfileProjectsByPath } from '../../epsilonkit-profiles/catalog/profile-project-presence'
import {
  flushActiveProfileBeforeFileMutation,
  flushActiveProfileBeforeRelaunch
} from '../../epsilonkit-profiles/storage/profile-persistence-deadline'
import { normalizeExecutionHostId } from '../../../shared/execution-host/execution-host'
import type { EpsilonKitAccountService } from '../../epsilonkit-profiles/epsilonkit-account-service'
import {
  isEpsilonKitCloudConsoleSection,
  type EpsilonKitCloudConsoleOpenResult
} from '../../../shared/epsilonkit-cloud-console'
import { cancelEpsilonKitCloudSignIn } from '../../epsilonkit-profiles/cloud-auth/profile-cloud-sign-in-progress'
import { isSignInRequiredByManagedPolicy } from '../../epsilonkit-profiles/managed-policy/managed-policy-state'
import { profileIdFromArgs } from './epsilonkit-profile-id-arg'
import { scheduleProfileRelaunch } from './epsilonkit-profile-relaunch'
import { transferProjectArgsFromUnknown } from './epsilonkit-profile-project-transfer-args'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'

export type RegisterEpsilonKitProfileHandlersOptions = {
  onBeforeRelaunch?: () => void | Promise<void>
  onRelaunchCommitted?: () => void
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object'
}

function findProjectsByPathArgsFromUnknown(args: unknown): FindEpsilonKitProfileProjectsByPathArgs {
  if (!isRecord(args)) {
    throw new Error('invalid_epsilonkit_profile_project_path')
  }
  const candidate = args
  const path = typeof candidate.path === 'string' ? candidate.path.trim() : ''
  if (!path) {
    throw new Error('invalid_epsilonkit_profile_project_path')
  }
  let executionHostId: FindEpsilonKitProfileProjectsByPathArgs['executionHostId'] = null
  if (candidate.executionHostId !== null && candidate.executionHostId !== undefined) {
    if (typeof candidate.executionHostId !== 'string') {
      throw new Error('invalid_epsilonkit_profile_project_path')
    }
    executionHostId = normalizeExecutionHostId(candidate.executionHostId)
    if (!executionHostId) {
      throw new Error('invalid_epsilonkit_profile_project_path')
    }
  }
  return {
    path,
    connectionId:
      typeof candidate.connectionId === 'string' ? candidate.connectionId.trim() || null : null,
    executionHostId,
    excludeProfileId:
      typeof candidate.excludeProfileId === 'string'
        ? candidate.excludeProfileId.trim() || null
        : null
  }
}

function orgIdFromUnknown(args: unknown): string {
  if (!isRecord(args)) {
    throw new Error('invalid_epsilonkit_profile_org_selection')
  }
  const orgId = typeof args.orgId === 'string' ? args.orgId.trim() : ''
  if (!orgId) {
    throw new Error('invalid_epsilonkit_profile_org_selection')
  }
  return orgId
}

function createCloudLinkedProfileArgsFromUnknown(
  args: unknown
): CreateCloudLinkedEpsilonKitProfileArgs {
  if (!isRecord(args)) {
    return {}
  }
  const candidate = args
  const orgId = typeof candidate.orgId === 'string' ? candidate.orgId.trim() : undefined
  const name = typeof candidate.name === 'string' ? candidate.name.trim() : undefined
  return {
    ...(orgId ? { orgId } : {}),
    ...(name ? { name } : {})
  }
}

async function runBeforeProfileRelaunch(
  options: RegisterEpsilonKitProfileHandlersOptions
): Promise<void> {
  try {
    // The active profile or its writer already changed before this hook.
    options.onRelaunchCommitted?.()
    await options.onBeforeRelaunch?.()
  } catch (error) {
    console.warn(
      '[epsilonkit-profiles] Pre-relaunch cleanup failed; continuing profile switch:',
      error instanceof Error ? error.name : typeof error
    )
  }
}

export function registerEpsilonKitProfileActionHandlers(
  store: Pick<Store, 'getSettings' | 'flushPendingOrThrowAsync' | 'beginProfileMaintenance'>,
  epsilonkitAccount: EpsilonKitAccountService,
  options: RegisterEpsilonKitProfileHandlersOptions = {},
  ipc: IpcHandleRegistrar = ipcMain
): void {
  function initializeProfile(id: string): Promise<void> {
    const settings = store.getSettings()
    return initializeNewEpsilonKitProfileState(
      id,
      settings.telemetry,
      getProfileUserDataPath(),
      settings
    )
  }

  ipc.handle(
    'epsilonkitProfiles:createLocal',
    async (
      _event,
      args?: CreateLocalEpsilonKitProfileArgs
    ): Promise<CreateLocalEpsilonKitProfileResult> => {
      if (isSignInRequiredByManagedPolicy()) {
        throw new Error('local_profile_disabled_by_managed_policy')
      }
      return createLocalEpsilonKitProfile(args, getProfileUserDataPath(), initializeProfile)
    }
  )

  ipc.handle(
    'epsilonkitProfiles:switch',
    async (event, args: SwitchEpsilonKitProfileArgs): Promise<SwitchEpsilonKitProfileResult> => {
      const profileId = profileIdFromArgs(args)
      const current = getEpsilonKitProfileListState()
      if (profileId === current.activeProfileId) {
        return { status: 'already-active' }
      }
      if (isSignInRequiredByManagedPolicy()) {
        const target = current.profiles.find((profile) => profile.id === profileId)
        if (!target || target.kind === 'local' || !target.cloud) {
          throw new Error('local_profile_disabled_by_managed_policy')
        }
      }

      // Flush the source profile before switching the startup index; keep its writer alive through relaunch cleanup.
      await flushActiveProfileBeforeRelaunch(store)
      setActiveEpsilonKitProfile(profileId)
      await runBeforeProfileRelaunch(options)

      return {
        status: scheduleProfileRelaunch('profile-switch', event.sender, 'profile-switched')
      }
    }
  )

  ipc.handle(
    'epsilonkitProfiles:transferProject',
    async (
      event,
      rawArgs: TransferEpsilonKitProfileProjectArgs
    ): Promise<TransferEpsilonKitProfileProjectResult> => {
      const args = transferProjectArgsFromUnknown(rawArgs)
      const current = getEpsilonKitProfileListState()
      if (args.targetProfileId === current.activeProfileId) {
        throw new Error('active_target_epsilonkit_profile_transfer_requires_relaunch')
      }
      if (args.mode === 'move' && args.sourceProfileId === current.activeProfileId) {
        // Finish transfer before relaunch side effects so validation failure cannot strand the app quitting.
        const result = await transferActiveProfileProject(
          args,
          getProfileUserDataPath(),
          store,
          async () => {
            await runBeforeProfileRelaunch(options)
            scheduleProfileRelaunch('profile-transfer', event.sender)
          }
        )
        if (result.status === 'transferred') {
          await runBeforeProfileRelaunch(options)
          let appExit: EpsilonKitProfileAppExit
          try {
            setActiveEpsilonKitProfile(args.targetProfileId)
          } finally {
            // The source has already changed and its writer cannot resume.
            appExit = scheduleProfileRelaunch('profile-transfer', event.sender, 'project-moved')
          }
          return { ...result, appExit }
        }
        return result
      }
      if (args.sourceProfileId !== current.activeProfileId) {
        await store.flushPendingOrThrowAsync({ drainToStableGeneration: false })
        return transferEpsilonKitProfileProject(args, getProfileUserDataPath())
      }
      const maintenance = await flushActiveProfileBeforeFileMutation(store)
      try {
        return transferEpsilonKitProfileProject(args, getProfileUserDataPath())
      } finally {
        await maintenance.resume()
      }
    }
  )

  ipc.handle(
    'epsilonkitProfiles:findProjectProfiles',
    (
      _event,
      rawArgs: FindEpsilonKitProfileProjectsByPathArgs
    ): FindEpsilonKitProfileProjectsByPathResult =>
      findEpsilonKitProfileProjectsByPath(
        findProjectsByPathArgsFromUnknown(rawArgs),
        getProfileUserDataPath()
      )
  )

  ipc.handle(
    'epsilonkitProfiles:connectCurrent',
    (): Promise<ConnectCurrentEpsilonKitProfileResult> => epsilonkitAccount.connect()
  )

  ipc.handle('epsilonkitProfiles:cancelSignIn', (): void => cancelEpsilonKitCloudSignIn())

  ipc.handle(
    'epsilonkitProfiles:createCloudLinked',
    async (
      _event,
      rawArgs?: CreateCloudLinkedEpsilonKitProfileArgs
    ): Promise<CreateCloudLinkedEpsilonKitProfileResult> =>
      epsilonkitAccount.createCloudLinked(
        createCloudLinkedProfileArgsFromUnknown(rawArgs),
        initializeProfile
      )
  )

  ipc.handle(
    'epsilonkitProfiles:refreshAuth',
    (): Promise<RefreshCurrentEpsilonKitProfileAuthResult> => epsilonkitAccount.refreshAuth()
  )

  ipc.handle(
    'epsilonkitProfiles:signOutCurrent',
    (): Promise<SignOutCurrentEpsilonKitProfileResult> => epsilonkitAccount.signOut()
  )

  ipc.handle(
    'epsilonkitProfiles:selectOrg',
    async (
      _event,
      rawArgs: SelectEpsilonKitProfileOrgArgs
    ): Promise<SelectEpsilonKitProfileOrgResult> =>
      epsilonkitAccount.selectOrg(orgIdFromUnknown(rawArgs))
  )

  ipc.handle(
    'epsilonkitProfiles:openCloudConsole',
    async (_event, rawArgs: unknown): Promise<EpsilonKitCloudConsoleOpenResult> => {
      const section =
        typeof rawArgs === 'object' && rawArgs !== null && 'section' in rawArgs
          ? rawArgs.section
          : undefined
      if (!isEpsilonKitCloudConsoleSection(section)) {
        return { status: 'failed', error: 'invalid_epsilonkit_cloud_console_section' }
      }
      return epsilonkitAccount.openConsole(section)
    }
  )
}
