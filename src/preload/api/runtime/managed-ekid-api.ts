/** Managed ekid servers over SSH; desktop-only, so web clients leave it undefined. */
import { ipcRenderer } from 'electron'
import type {
  EkidDeltaMovePreview,
  EkidDeltaMoveResult,
  EkidManagedCancelStopResult,
  EkidManagedConversionResult,
  EkidManagedDeployResult,
  EkidManagedForgetResult,
  EkidManagedPastLiveTerminals,
  EkidManagedPendingMigrationRow,
  EkidManagedRecoveryResult,
  EkidManagedRestartResult,
  EkidManagedStaleLockReclaimRequest,
  EkidManagedStaleLockReclaimResult,
  EkidManagedRollbackResult,
  EkidManagedRuntimeStatus,
  EkidManagedStopResult
} from '../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'
import type { PublicKnownRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import type {
  RuntimeSshAccessLinkRequest,
  RuntimeSshAccessUnlinkRequest
} from '../../../shared/remote-runtime/host-catalog/runtime-ssh-access'

export type ManagedEkidPreloadApi = {
  deploy: (args: {
    name: string
    sshTargetId: string
    force?: boolean
  }) => Promise<EkidManagedDeployResult>
  /** `terminalCensus: false` skips asking the host for its terminal count. */
  getStatus: (args: {
    selector: string
    terminalCensus?: false
  }) => Promise<EkidManagedRuntimeStatus>
  update: (args: {
    selector: string
    force?: boolean
    pastLiveTerminals?: EkidManagedPastLiveTerminals
  }) => Promise<EkidManagedDeployResult>
  rollback: (args: { selector: string }) => Promise<EkidManagedRollbackResult>
  recover: (args: {
    selector: string
    /** Restore the snapshot over state a rejected build changed; see EKID_RECOVERY_CHANGED_STATE_CODE. */
    acceptChangedState?: boolean
  }) => Promise<EkidManagedRecoveryResult>
  /** Restarts from this client's SSH session; refused while terminals run. */
  restart: (args: { selector: string }) => Promise<EkidManagedRestartResult>
  /** Without `yes`, only reports whether the host's instance lock may be cleared. */
  reclaimStaleLock: (
    args: { selector: string } & EkidManagedStaleLockReclaimRequest
  ) => Promise<EkidManagedStaleLockReclaimResult>
  stop: (args: { selector: string }) => Promise<EkidManagedStopResult>
  cancelStop: (args: { selector: string }) => Promise<EkidManagedCancelStopResult>
  forget: (args: { selector: string }) => Promise<EkidManagedForgetResult>
  linkSshAccess: (args: RuntimeSshAccessLinkRequest) => Promise<PublicKnownRuntimeEnvironment>
  unlinkSshAccess: (args: RuntimeSshAccessUnlinkRequest) => Promise<PublicKnownRuntimeEnvironment>
  convertSshHost: (args: {
    sshTargetId: string
    name: string
  }) => Promise<EkidManagedConversionResult>
  listPendingMigrations: () => Promise<EkidManagedPendingMigrationRow[]>
  previewDeltaMove: (args: { sshTargetId: string }) => Promise<EkidDeltaMovePreview>
  moveDelta: (args: { sshTargetId: string }) => Promise<EkidDeltaMoveResult>
  keepServerVersion: (args: { sshTargetId: string }) => Promise<void>
  /** "Move anyway": the next connect leaves what can't move on this desktop. */
  allowMoveLeavingBehind: (args: { sshTargetId: string }) => Promise<void>
}

export const managedEkidApi: ManagedEkidPreloadApi = {
  deploy: (args) => ipcRenderer.invoke('runtimeEnvironments:deployEkid', args),
  getStatus: (args) => ipcRenderer.invoke('runtimeEnvironments:getEkidStatus', args),
  update: (args) => ipcRenderer.invoke('runtimeEnvironments:updateEkid', args),
  rollback: (args) => ipcRenderer.invoke('runtimeEnvironments:rollbackEkid', args),
  recover: (args) => ipcRenderer.invoke('runtimeEnvironments:recoverEkid', args),
  restart: (args) => ipcRenderer.invoke('runtimeEnvironments:restartEkid', args),
  reclaimStaleLock: (args) => ipcRenderer.invoke('runtimeEnvironments:reclaimEkidStaleLock', args),
  stop: (args) => ipcRenderer.invoke('runtimeEnvironments:stopEkid', args),
  cancelStop: (args) => ipcRenderer.invoke('runtimeEnvironments:cancelEkidStop', args),
  forget: (args) => ipcRenderer.invoke('runtimeEnvironments:forgetEkid', args),
  linkSshAccess: (args) => ipcRenderer.invoke('runtimeEnvironments:linkSshAccess', args),
  unlinkSshAccess: (args) => ipcRenderer.invoke('runtimeEnvironments:unlinkSshAccess', args),
  convertSshHost: (args) =>
    ipcRenderer.invoke('runtimeEnvironments:convertSshHostToManagedEkid', args),
  listPendingMigrations: () => ipcRenderer.invoke('runtimeEnvironments:listPendingEkidMigrations'),
  previewDeltaMove: (args) => ipcRenderer.invoke('runtimeEnvironments:previewEkidDeltaMove', args),
  moveDelta: (args) => ipcRenderer.invoke('runtimeEnvironments:moveEkidDelta', args),
  keepServerVersion: (args) =>
    ipcRenderer.invoke('runtimeEnvironments:keepEkidServerVersion', args),
  allowMoveLeavingBehind: (args) =>
    ipcRenderer.invoke('runtimeEnvironments:allowEkidMoveLeavingBehind', args)
}
