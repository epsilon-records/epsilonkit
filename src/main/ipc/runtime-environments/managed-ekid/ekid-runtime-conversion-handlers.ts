import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../../lazy-ipc-handle-group'
import type {
  EkidManagedConversionResult,
  EkidManagedPendingMigrationRow
} from '../../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'
import { listPendingManagedEkidMigrations } from '../../../managed-server/lifecycle/ekid-managed-migration-status'
import { convertSshTargetToManagedEkid } from '../../../managed-server/lifecycle/ekid-runtime-conversion'
import { conversionCollaborators } from '../../../managed-server/lifecycle/ekid-runtime-conversion-wiring'
import { requiredString } from './ekid-runtime-lifecycle-handlers'

export function registerEkidRuntimeConversionHandlers(
  getUserDataPath: () => string,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  ipc.handle(
    'runtimeEnvironments:convertSshHostToManagedEkid',
    (
      _event,
      args: { sshTargetId: string; name: string }
    ): Promise<EkidManagedConversionResult> => {
      return convertSshTargetToManagedEkid(getUserDataPath(), {
        sshTargetId: requiredString(args?.sshTargetId, 'SSH target'),
        name: requiredString(args?.name, 'Server name'),
        ...conversionCollaborators()
      })
    }
  )
  ipc.handle(
    'runtimeEnvironments:listPendingEkidMigrations',
    (): EkidManagedPendingMigrationRow[] => listPendingManagedEkidMigrations(getUserDataPath())
  )
}
