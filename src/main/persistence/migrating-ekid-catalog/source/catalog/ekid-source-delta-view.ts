// Export only additions from older builds by subtracting prior migrations from a profile copy.
import type {
  EkidMigrationCatalogPayload,
  EkidMigrationDormantStatePayload,
  EkidMigrationManifest,
  EkidMigrationManifestSource
} from '../../../../../shared/ekid-migration/ekid-migration-manifest'
import type { FolderWorkspace } from '../../../../../shared/folder-workspaces/folder-workspace-types'
import type { ProjectGroup } from '../../../../../shared/project/groups/project-group-types'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { StoreRuntimeState } from '../../../loading-store/store-runtime-state'
import { subtractEkidSourceCatalogState } from './ekid-source-catalog-subtraction'
import {
  collectEkidMigrationUntransferredDependencyCensus,
  type EkidMigrationSourceDependencyCensus
} from '../sessions/ekid-source-dependency-census'
import { subtractEkidMigrationSourceDormantState } from '../dormancy/ekid-source-dormant-subtraction'
import { collectEkidMigrationSourceDormantState } from '../dormancy/ekid-source-dormant-state'
import { subtractEkidMigrationScopeWorkspaceSession } from '../sessions/ekid-source-workspace-session-subtraction'

export type EkidMigrationDeltaView = {
  getRepos: () => Repo[]
  getFolderWorkspaces: () => FolderWorkspace[]
  getProjectGroups: () => ProjectGroup[]
  collectEkidMigrationSourceDormantState: (
    source: EkidMigrationManifestSource,
    catalog: EkidMigrationCatalogPayload,
    destinationEnvironmentId?: string
  ) => EkidMigrationDormantStatePayload
  inspectEkidMigrationUntransferredDependencies: (
    manifest: EkidMigrationManifest
  ) => EkidMigrationSourceDependencyCensus
}

/** moved includes today's edits to previously migrated rows. */
export function createEkidMigrationDeltaView(
  runtime: Pick<StoreRuntimeState, 'state' | 'terminalScrollbackSnapshotStorage'>,
  moved: EkidMigrationManifest
): EkidMigrationDeltaView {
  const state = structuredClone(runtime.state)
  subtractEkidSourceCatalogState(state, moved)
  subtractEkidMigrationSourceDormantState(state, moved)
  // The server owns the moved projects' tabs now, even ones the older build left unmovable.
  subtractEkidMigrationScopeWorkspaceSession(state, moved)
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
