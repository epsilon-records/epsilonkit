// Offer "Move anyway" only when a consent-free preview shows it clears the blockers.
import type { StoreRuntimeState } from '../../../loading-store/store-runtime-state'
import { collectEkidMigrationUntransferredDependencyCensus } from '../sessions/ekid-source-dependency-census'
import { collectEkidMigrationSourceDormantState } from '../dormancy/ekid-source-dormant-state'
import type { EkidMigrationDeltaView } from './ekid-source-delta-view'

export function createEkidMigrationLeaveBehindView(
  runtime: Pick<StoreRuntimeState, 'state' | 'terminalScrollbackSnapshotStorage'>,
  targetId: string
): EkidMigrationDeltaView {
  // Read-only collectors make a shallow copy sufficient.
  const state = {
    ...runtime.state,
    sshTargets: runtime.state.sshTargets.map((target) =>
      target.id === targetId
        ? { ...target, managedServerLeaveBehind: { confirmedAt: new Date(0).toISOString() } }
        : target
    )
  }
  const storage = runtime.terminalScrollbackSnapshotStorage
  return {
    getRepos: () => state.repos,
    getFolderWorkspaces: () => state.folderWorkspaces,
    getProjectGroups: () => state.projectGroups,
    collectEkidMigrationSourceDormantState: (source, catalog, destinationEnvironmentId) =>
      collectEkidMigrationSourceDormantState(
        state,
        source,
        catalog,
        storage,
        destinationEnvironmentId
      ).payload,
    inspectEkidMigrationUntransferredDependencies: (manifest) =>
      collectEkidMigrationUntransferredDependencyCensus(state, manifest, storage)
  }
}
