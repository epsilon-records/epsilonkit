import { ipcMain } from 'electron'
import type { Store } from '../../persistence/loading-store/store'
import {
  registerManagedServerActions,
  type ManagedServerActions
} from '../../runtime/hosts/management/managed-server-actions-registry'
import { registerManagedHostAgentHookStatusReader } from '../../runtime/hosts/management/managed-host-agent-hook-status-registry'
import { registerLazyIpcHandleGroup } from '../lazy-ipc-handle-group'
import { clearPublishedManagedServer } from '../ssh/ssh-renderer-broadcast'

export type LazyRuntimeEnvironmentHandlersOptions = {
  store: Store
  getUserDataPath: () => string
  invalidateTransport: (environmentId: string) => Promise<void>
}

function createLazyManagedServerActions(
  options: LazyRuntimeEnvironmentHandlersOptions
): ManagedServerActions {
  let cached: Promise<ManagedServerActions> | null = null
  const load = (): Promise<ManagedServerActions> => {
    if (!cached) {
      cached = Promise.all([
        import('./managed-ekid/managed-ekid-actions'),
        import('./managed-ekid/runtime-environment-managed-tunnel')
      ])
        .then(([{ createManagedEkidActions }, { clearManagedServerNotes }]) =>
          createManagedEkidActions({
            getUserDataPath: options.getUserDataPath,
            getActiveEnvironmentId: () => options.store.getSettings().activeRuntimeEnvironmentId,
            invalidateTransport: options.invalidateTransport,
            clearHostServerStatus: clearPublishedManagedServer,
            clearHostServerNotes: clearManagedServerNotes,
            store: options.store
          })
        )
        .catch((error) => {
          cached = null
          throw error
        })
    }
    return cached
  }
  return {
    status: async (selector, options) => (await load()).status(selector, options),
    update: async (selector, force, pastLiveTerminals, endInProcessTerminals) =>
      (await load()).update(selector, force, pastLiveTerminals, endInProcessTerminals),
    rollback: async (selector) => (await load()).rollback(selector),
    recover: async (selector, acceptChangedState) =>
      (await load()).recover(selector, acceptChangedState),
    stop: async (selector) => (await load()).stop(selector),
    cancelStop: async (selector) => (await load()).cancelStop(selector),
    forget: async (selector) => (await load()).forget(selector),
    forgetRedundant: async (selector) => (await load()).forgetRedundant(selector)
  }
}

export function registerLazyRuntimeEnvironmentHandlers(
  options: LazyRuntimeEnvironmentHandlersOptions
): void {
  const { store, getUserDataPath, invalidateTransport } = options

  registerLazyIpcHandleGroup(
    [
      'runtimeEnvironments:prepareBrowserClientHostPlacement',
      'runtimeEnvironments:browserClientHostViewer'
    ],
    async (ipc) => {
      const { registerRuntimeEnvironmentBrowserClientHostHandler } =
        await import('./browser-hosting/runtime-environment-browser-client-host-handler')
      registerRuntimeEnvironmentBrowserClientHostHandler(
        {
          getUserDataPath,
          getSettings: () => store.getSettings()
        },
        ipc
      )
    }
  )

  ipcMain.removeHandler('runtimeEnvironments:retryConnectionsNow')
  registerLazyIpcHandleGroup(['runtimeEnvironments:retryConnectionsNow'], async (ipc) => {
    const { registerRuntimeEnvironmentRecoveryHandler } =
      await import('./connectivity/runtime-environment-recovery-handler')
    registerRuntimeEnvironmentRecoveryHandler(ipc)
  })

  registerLazyIpcHandleGroup(['runtimeEnvironments:repairFromPairingCode'], async (ipc) => {
    const { registerRuntimeEnvironmentRepairHandler } =
      await import('./pairing/runtime-environment-repair-handler')
    registerRuntimeEnvironmentRepairHandler({ getUserDataPath, invalidateTransport }, ipc)
  })

  registerLazyIpcHandleGroup(
    ['runtimeEnvironments:linkSshAccess', 'runtimeEnvironments:unlinkSshAccess'],
    async (ipc) => {
      const { registerRuntimeSshAccessHandlers } =
        await import('./connectivity/runtime-ssh-access-handlers')
      registerRuntimeSshAccessHandlers({ getUserDataPath, invalidateTransport }, ipc)
    }
  )

  registerLazyIpcHandleGroup(
    ['runtimeEnvironments:deployEkid', 'runtimeEnvironments:getEkidStatus'],
    async (ipc) => {
      const { registerEkidRuntimeLifecycleHandlers } =
        await import('./managed-ekid/ekid-runtime-lifecycle-handlers')
      registerEkidRuntimeLifecycleHandlers({ getUserDataPath }, ipc)
    }
  )

  registerLazyIpcHandleGroup(
    [
      'runtimeEnvironments:convertSshHostToManagedEkid',
      'runtimeEnvironments:listPendingEkidMigrations'
    ],
    async (ipc) => {
      const { registerEkidRuntimeConversionHandlers } =
        await import('./managed-ekid/ekid-runtime-conversion-handlers')
      registerEkidRuntimeConversionHandlers(getUserDataPath, ipc)
    }
  )

  registerLazyIpcHandleGroup(
    [
      'runtimeEnvironments:previewEkidDeltaMove',
      'runtimeEnvironments:moveEkidDelta',
      'runtimeEnvironments:keepEkidServerVersion'
    ],
    async (ipc) => {
      const { registerEkidDeltaMoveHandlers } =
        await import('./managed-ekid/ekid-delta-move-handlers')
      registerEkidDeltaMoveHandlers(getUserDataPath, ipc)
    }
  )

  registerLazyIpcHandleGroup(['runtimeEnvironments:allowEkidMoveLeavingBehind'], async (ipc) => {
    const { registerEkidLeaveBehindHandlers } =
      await import('./managed-ekid/ekid-leave-behind-handlers')
    registerEkidLeaveBehindHandlers(ipc)
  })

  // CLI runtime RPC uses managedServer actions even before any desktop maintenance IPC fires.
  registerManagedServerActions(createLazyManagedServerActions(options))
  registerManagedHostAgentHookStatusReader(async () => {
    const { readManagedHostAgentHookStatuses } =
      await import('./managed-ekid/managed-host-agent-hook-status')
    return readManagedHostAgentHookStatuses(getUserDataPath)
  })
  registerLazyIpcHandleGroup(
    [
      'runtimeEnvironments:updateEkid',
      'runtimeEnvironments:rollbackEkid',
      'runtimeEnvironments:recoverEkid',
      'runtimeEnvironments:restartEkid',
      'runtimeEnvironments:reclaimEkidStaleLock',
      'runtimeEnvironments:stopEkid',
      'runtimeEnvironments:cancelEkidStop',
      'runtimeEnvironments:forgetEkid'
    ],
    async (ipc) => {
      const [{ registerEkidRuntimeMaintenanceHandlers }, { clearManagedServerNotes }] =
        await Promise.all([
          import('./managed-ekid/ekid-runtime-maintenance-handlers'),
          import('./managed-ekid/runtime-environment-managed-tunnel')
        ])
      registerEkidRuntimeMaintenanceHandlers(
        {
          getUserDataPath,
          getActiveEnvironmentId: () => store.getSettings().activeRuntimeEnvironmentId,
          invalidateTransport,
          clearHostServerStatus: clearPublishedManagedServer,
          clearHostServerNotes: clearManagedServerNotes,
          store
        },
        ipc
      )
    }
  )
}
