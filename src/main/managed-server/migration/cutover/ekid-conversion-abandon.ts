/** Registered destinations must abort/prove empty, then unregister before fence release so later starts cannot reclaim the host. Never-registered destinations held nothing. */
import { removeManagedEkidEnvironment } from '../../../../shared/remote-runtime/host-store/runtime-environment-managed-ekid-store'
import { listEnvironments } from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import type { KnownRuntimeEnvironment } from '../../../../shared/remote-runtime/host-catalog/runtime-environments'
import { closeEkidManagedTunnel } from '../../lifecycle/ekid-managed-tunnel'
import {
  abortEkidMigrationCutover,
  type EkidMigrationAbortResult,
  type EkidMigrationCutoverContext,
  type EkidMigrationDestinationCatalog
} from './ekid-migration-cutover-coordinator'
import { findEkidMigrationSourceCutoverForTarget } from '../../../persistence/migrating-ekid-catalog/cutover-journals/ekid-migration-cutover-journal'
import {
  releaseEkidMigrationFence,
  releaseUndeployedMigrationFence
} from '../../../ssh/migration-source/ekid-migration-source-fence'

export async function abandonEkidConversion(args: {
  userDataPath: string
  store: EkidMigrationCutoverContext['store']
  claims: EkidMigrationCutoverContext['claims']
  targetId: string
  destinationFor: (environment: KnownRuntimeEnvironment) => EkidMigrationDestinationCatalog
}): Promise<EkidMigrationAbortResult | 'none'> {
  const cutover = findEkidMigrationSourceCutoverForTarget(args.userDataPath, args.targetId)
  // Committed delta chains resolve only through the delta flow.
  if (!cutover || cutover.supersedesMigrationId) {
    return 'none'
  }
  const isRegistered = async (id: string): Promise<boolean> =>
    (await listEnvironments(args.userDataPath)).some((entry) => entry.id === id)
  const environment = (await listEnvironments(args.userDataPath)).find(
    (entry) => entry.id === cutover.destinationEnvironmentId
  )
  if (!environment) {
    await releaseUndeployedMigrationFence({ ...args, isDestinationRegistered: isRegistered })
    return 'none'
  }
  const context = { ...args, destination: args.destinationFor(environment) }
  return abortEkidMigrationCutover(context, cutover.migrationId, async (aborted) => {
    await closeEkidManagedTunnel(environment.id).catch(() => undefined)
    await removeManagedEkidEnvironment(args.userDataPath, environment.id)
    await releaseEkidMigrationFence(context, aborted)
  })
}
