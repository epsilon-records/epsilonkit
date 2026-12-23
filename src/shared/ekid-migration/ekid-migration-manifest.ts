import type { FolderWorkspace } from '../folder-workspaces/folder-workspace-types'
import type { Automation } from '../automations/automation-definition'
import type { AutomationRun } from '../automations/history/automation-run'
import type { EkidMigrationManifestVersion } from './ekid-migration-manifest-validation'
import type { ProjectGroup } from '../project/groups/project-group-types'
import type { Repo } from '../repository/repo-types'
import type { SparsePreset } from '../worktree/create-types'
import type { WorkspaceLineage, WorktreeLineage } from '../worktree/lineage-types'
import type { WorktreeMeta } from '../worktree/meta-types'
import type { RetiredNameRegistry } from '../worktree/naming/retired-name-registry'
import type { WorkspaceSessionState } from '../workspace-session/workspace-session-state-types'
import type { EkidMigrationClientStatePayload } from './ekid-migration-client-state'
import type {
  EkidMigrationSnapshotUploadState,
  EkidMigrationTerminalScrollbackSnapshot
} from './ekid-migration-scrollback'
import type { EkidMigrationBlobUploadState } from './ekid-migration-blob-transfer'

import { isRecord } from './ekid-migration-manifest-fields'

/** The relay-era SSH source: on the wire it never carries `kind` (see ekid-migration-source-kind). */
export type EkidMigrationSshManifestSource = {
  sshTargetId: string
  sshTargetGeneration: number | null
  targetLabel: string
}

/** Explicit desktop WSL project scope prevents destination path inference; generation orders delta moves. */
export type EkidMigrationLocalWslManifestSource = {
  kind: 'local-wsl'
  distro: string
  /** The distro's registry id, when known: a re-registered distro of the same name is another one. */
  distroGuid?: string
  scopeRepoIds: string[]
  scopeFolderWorkspaceIds: string[]
  generation: number
}

export type EkidMigrationManifestSource =
  | EkidMigrationSshManifestSource
  | EkidMigrationLocalWslManifestSource

export type EkidMigrationCatalogPayload = {
  repositories: Repo[]
  projectGroups: ProjectGroup[]
  folderWorkspaces: FolderWorkspace[]
  dormantState?: EkidMigrationDormantStatePayload
}

export type EkidMigrationDormantWorktreeMeta = {
  sourceKey: string
  worktreeId: string
  meta: WorktreeMeta
}

export type EkidMigrationDormantWorktreeLineage = {
  sourceKey: string
  worktreeId: string
  lineage: WorktreeLineage
}

export type EkidMigrationDormantWorkspaceLineage = {
  sourceKey: string
  childWorkspaceKey: string
  lineage: WorkspaceLineage
}

export type EkidMigrationDormantRetiredNames = {
  repoId: string
  registry: RetiredNameRegistry
}

export type EkidMigrationDormantRetirementNamespace = {
  sourceNamespaceKeys: string[]
  namespaceKey: string
  registry: RetiredNameRegistry
}

export type EkidMigrationAutomationRunHistoryRef = {
  sha256: string
  byteLength: number
}

export type EkidMigrationDormantStatePayload = {
  version: 1
  worktreeMeta: EkidMigrationDormantWorktreeMeta[]
  worktreeLineage: EkidMigrationDormantWorktreeLineage[]
  workspaceLineage: EkidMigrationDormantWorkspaceLineage[]
  sparsePresets: SparsePreset[]
  retiredWorktreeNames: EkidMigrationDormantRetiredNames[]
  retiredWorktreeNamespaces: EkidMigrationDormantRetirementNamespace[]
  workspaceSession?: WorkspaceSessionState
  terminalScrollbackSnapshots?: EkidMigrationTerminalScrollbackSnapshot[]
  automations?: Automation[]
  /** Inline runs, as older desktops send them; never alongside `automationRunHistory`. */
  automationRuns?: AutomationRun[]
  /** Digest of the runs sent as an `automation-run-history` blob, so history never bounds the manifest. */
  automationRunHistory?: EkidMigrationAutomationRunHistoryRef
  /** Client-owned durable intent projected to the destination authority. */
  clientState?: EkidMigrationClientStatePayload
}

export type EkidMigrationManifest = {
  version: EkidMigrationManifestVersion
  migrationId: string
  createdAt: string
  source: EkidMigrationManifestSource
  payload: EkidMigrationCatalogPayload
  /** Destination runtime identity used to re-key desktop routing after commit. */
  destinationEnvironmentId?: string
  manifestSha256: string
}

export type EkidMigrationImportReceipt = {
  version: EkidMigrationManifestVersion
  migrationId: string
  manifestSha256: string
  source: EkidMigrationManifestSource
  importedAt: string
  repositoryIds: string[]
  projectGroupIds: string[]
  folderWorkspaceIds: string[]
}

export type EkidMigrationStagedCatalog = {
  version: EkidMigrationManifestVersion
  manifest: EkidMigrationManifest
  stagedAt: string
}

export type EkidMigrationCatalogState =
  | {
      state: 'absent'
      migrationId: string
      manifestSha256: string
    }
  | {
      state: 'staged'
      migrationId: string
      manifestSha256: string
      stagedAt: string
      snapshotUploads?: EkidMigrationSnapshotUploadState[]
      /** Blobs staged so far; absent from hosts without the blob channel. */
      blobUploads?: EkidMigrationBlobUploadState[]
    }
  | {
      state: 'committed'
      migrationId: string
      manifestSha256: string
      receipt: EkidMigrationImportReceipt
    }

export type EkidMigrationCatalogAbortResult = EkidMigrationCatalogState & {
  aborted: boolean
  durableAbsent?: true
}

export type EkidMigrationCatalogReference = Pick<
  EkidMigrationManifest,
  'migrationId' | 'manifestSha256'
>

/** An abort by reference: no receipt, since an evicted one is rebuilt only from the manifest. */
export type EkidMigrationCatalogReferenceAbortResult = EkidMigrationCatalogReference & {
  state: 'absent' | 'committed'
  aborted: boolean
  durableAbsent?: true
  /** The receipt was flushed before this answer; older hosts never send it. */
  durableCommitted?: true
}

export function ekidMigrationManifestHashInput(
  manifest: Omit<EkidMigrationManifest, 'manifestSha256'>
): string {
  return serializeEkidMigrationValue(manifest)
}

export function serializeEkidMigrationValue(value: unknown): string {
  return JSON.stringify(canonicalizeJsonValue(value))
}

function canonicalizeJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeJsonValue)
  }
  if (!isRecord(value)) {
    return value
  }
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([key, entry]) => [key, canonicalizeJsonValue(entry)])
  )
}
