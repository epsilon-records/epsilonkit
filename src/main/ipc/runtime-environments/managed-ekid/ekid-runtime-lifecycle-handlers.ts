import { ipcMain } from 'electron'
import type { IpcHandleRegistrar } from '../../lazy-ipc-handle-group'
import type { EkidManagedRuntimeStatus } from '../../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'
import { createManagedEkidEnvironment } from '../../../managed-server/lifecycle/ekid-runtime-deployment'
import { getManagedEkidRuntimeStatus } from '../../../managed-server/lifecycle/ekid-runtime-status'

export function registerEkidRuntimeLifecycleHandlers(
  options: {
    getUserDataPath: () => string
  },
  ipc: IpcHandleRegistrar = ipcMain
): void {
  ipc.handle(
    'runtimeEnvironments:deployEkid',
    async (_event, args: { name: string; sshTargetId: string; force?: boolean }) =>
      createManagedEkidEnvironment(options.getUserDataPath(), {
        name: requiredString(args?.name, 'Server name'),
        sshTargetId: requiredString(args?.sshTargetId, 'SSH target'),
        force: args?.force === true
      })
  )
  ipc.handle(
    'runtimeEnvironments:getEkidStatus',
    (
      _event,
      args: { selector: string; terminalCensus?: false }
    ): Promise<EkidManagedRuntimeStatus> =>
      getManagedEkidRuntimeStatus(
        options.getUserDataPath(),
        requiredString(args?.selector, 'Server'),
        undefined,
        args?.terminalCensus === false ? { terminalCensus: false } : {}
      )
  )
}

export function requiredString(value: unknown, label: string): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`${label} is required.`)
  }
  return value.trim()
}
