import { ipcMain } from 'electron'
/** IPC for a host an older build changed after conversion: move its newer projects, or keep the server's. */
import type { IpcHandleRegistrar } from '../../lazy-ipc-handle-group'
import type {
  EkidDeltaMovePreview,
  EkidDeltaMoveResult
} from '../../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'
import { listEnvironments } from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import { requireManagedEkidInfrastructure } from '../../../managed-server/lifecycle/ekid-managed-runtime-context'
import { ensureEkidManagedTunnel } from '../../../managed-server/lifecycle/ekid-managed-tunnel'
import {
  keepEkidServerVersion,
  runEkidDeltaMove
} from '../../../managed-server/migration/cutover/ekid-migration-delta-move'
import { planEkidDeltaMove } from '../../../managed-server/migration/cutover/ekid-migration-delta-plan'
import { censusHostRelayTerminalsFor } from '../../../ssh/legacy-relay/endpoints/ssh-host-relay-census-for-target'
import {
  ekidMigrationDestinationFor,
  ekidServerAutomationEnablerFor
} from '../../../managed-server/lifecycle/ekid-runtime-conversion-wiring'
import { enableMovedEkidAutomationsForTarget } from '../../../persistence/migrating-ekid-catalog/retained-source/ekid-migration-moved-automations'
import { requiredString } from './ekid-runtime-lifecycle-handlers'
import { publishResolvedChangedHostStatus } from './runtime-environment-managed-tunnel'
import { runTargetLifecycle } from '../../ssh/ssh-target-lifecycle-queue'

export function registerEkidDeltaMoveHandlers(
  getUserDataPath: () => string,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  ipc.handle(
    'runtimeEnvironments:previewEkidDeltaMove',
    (_event, args: { sshTargetId: string }): EkidDeltaMovePreview => {
      const { store, target } = requireChangedHost(args)
      const plan = planEkidDeltaMove(getUserDataPath(), store, target)
      const { sshTargetId, environmentId, added, notReflected, blockers } = plan
      return { sshTargetId, environmentId, added, notReflected, blockers }
    }
  )
  ipc.handle(
    'runtimeEnvironments:moveEkidDelta',
    async (_event, args: { sshTargetId: string }): Promise<EkidDeltaMoveResult> => {
      const userDataPath = getUserDataPath()
      const { store, claims, target } = requireChangedHost(args)
      const environment = (await listEnvironments(userDataPath)).find(
        (entry) => entry.id === target.ekidFence?.environmentId
      )
      if (!environment) {
        throw new Error('This host’s EpsilonKit server is no longer registered.')
      }
      const result = await runEkidDeltaMove({
        userDataPath,
        store,
        claims,
        target,
        environment,
        connectDestination: async () =>
          ekidMigrationDestinationFor(
            await ensureEkidManagedTunnel(userDataPath, environment.id)
          ),
        censusHost: censusHostRelayTerminalsFor(target),
        runTargetLifecycle
      })
      if (result.outcome === 'moved') {
        // Tunnel repair may have re-paired the server; read its current credentials.
        const paired = (await listEnvironments(userDataPath)).find(
          (entry) => entry.id === environment.id
        )
        const automationsLeftDisabled = await enableMovedEkidAutomationsForTarget(
          userDataPath,
          target.id,
          ekidServerAutomationEnablerFor(paired ?? environment)
        ).catch((error: unknown) => {
          console.warn('[ssh] Could not re-enable moved automations:', error)
          return 0
        })
        publishResolvedChangedHostStatus(target, environment.id, automationsLeftDisabled)
      }
      return result
    }
  )
  ipc.handle(
    'runtimeEnvironments:keepEkidServerVersion',
    async (_event, args: { sshTargetId: string }): Promise<void> => {
      const { store, claims, target, environmentId } = requireChangedHost(args)
      await runTargetLifecycle(target.id, () =>
        keepEkidServerVersion({ userDataPath: getUserDataPath(), store, claims, target })
      )
      publishResolvedChangedHostStatus(target, environmentId)
    }
  )
}

function requireChangedHost(args: { sshTargetId: string } | undefined) {
  const sshTargetId = requiredString(args?.sshTargetId, 'SSH target')
  const { targetStore, claims } = requireManagedEkidInfrastructure()
  const store = targetStore.getEkidMigrationSource()
  const target = store.getSshTarget(sshTargetId)
  if (!target?.ekidFence?.sourceChangedAt) {
    throw new Error('This SSH host has no changes from an older EpsilonKit to resolve.')
  }
  return { store, claims, target, environmentId: target.ekidFence.environmentId }
}
