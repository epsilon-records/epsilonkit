import { MAX_EKID_MIGRATION_STAGED_CATALOGS } from '../../../shared/ekid-migration/ekid-migration-staged-catalog-validation'
import { EKID_CATALOG_COMMIT_DOMAINS } from './catalog-commit/ekid-catalog-commit-domains'
import { EKID_MIGRATION_MANIFEST_VERSION } from '../../../shared/ekid-migration/ekid-migration-manifest-validation'
import type {
  EkidMigrationCatalogAbortResult,
  EkidMigrationCatalogReference,
  EkidMigrationCatalogReferenceAbortResult,
  EkidMigrationCatalogState,
  EkidMigrationImportReceipt,
  EkidMigrationManifest
} from '../../../shared/ekid-migration/ekid-migration-manifest'
import type {
  EkidMigrationSnapshotChunkRequest,
  EkidMigrationSnapshotChunkResult
} from '../../../shared/ekid-migration/ekid-migration-scrollback'
import type {
  EkidMigrationBlobChunkRequest,
  EkidMigrationBlobChunkResult,
  EkidMigrationBlobDescriptor
} from '../../../shared/ekid-migration/ekid-migration-blob-transfer'
import type { RepoLifecycleOperations } from '../loading-store/project-catalog/repo-lifecycle-operations'
import type { StoreRuntimeState } from '../loading-store/store-runtime-state'

import { scheduleSave } from '../loading-store/profile-writing/write-scheduling'
import type { WriteSchedulingOperations } from '../loading-store/profile-writing/write-scheduling'
import {
  applyPreparedEkidMigrationCatalog,
  assertEkidMigrationReceiptMatchesManifest,
  assertSameEkidMigrationManifest,
  prepareEkidMigrationCatalog,
  type PreparedEkidMigrationCatalog
} from './catalog-commit/ekid-catalog-records'
import {
  expireEkidMigrationStages,
  findEkidMigrationImportReceipt,
  isLiveEkidMigrationStage,
  recordEkidMigrationCommitWriteGeneration,
  recordEkidMigrationImportReceipt,
  type EkidMigrationCommitGenerationRuntime
} from './catalog-commit/ekid-catalog-receipt-ledger'
import {
  abortEkidMigrationSnapshots,
  assertEkidMigrationSnapshotsReady,
  commitEkidMigrationSnapshots,
  inspectEkidMigrationSnapshotUploads,
  pruneEkidMigrationSnapshotStaging,
  stageEkidMigrationSnapshotChunk
} from './terminal-history/ekid-scrollback-snapshot-transfer'
import {
  abortEkidMigrationBlobs,
  assertEkidMigrationBlobSetMatches,
  assertEkidMigrationBlobsReady,
  commitEkidMigrationBlobs,
  inspectEkidMigrationBlobUploads,
  pruneEkidMigrationBlobStaging,
  stageEkidMigrationBlobChunk
} from './blob-transfer/ekid-migration-blob-staging'
import { withStagedAutomationRunHistory } from './catalog-commit/ekid-staged-automation-run-history'
import { assertEkidMigrationBlobContentsValid } from './blob-transfer/ekid-migration-blob-installers'
import {
  abortEkidMigrationCatalogByReference,
  committedMigrations,
  stagedManifests
} from './catalog-commit/ekid-catalog-reference-abort'

type EkidCatalogImportRuntime = EkidMigrationCommitGenerationRuntime &
  Pick<StoreRuntimeState, 'state' | 'terminalScrollbackSnapshotStorage' | 'ekidMigrationBlobRoot'>

const ekidCatalogImportContext = Symbol('EkidCatalogImportPersistence')
type EkidCatalogImportContext = {
  runtime: EkidCatalogImportRuntime
  repos: RepoLifecycleOperations
  scheduling: WriteSchedulingOperations
}

// Manifests arrive parsed; the RPC boundary verified the digest over the bytes as sent.

export class EkidCatalogImportPersistence {
  readonly [ekidCatalogImportContext]: EkidCatalogImportContext

  constructor(
    runtime: EkidCatalogImportRuntime,
    repos: RepoLifecycleOperations,
    scheduling: WriteSchedulingOperations
  ) {
    this[ekidCatalogImportContext] = { runtime, repos, scheduling }
  }

  stageEkidMigrationCatalog(
    manifest: EkidMigrationManifest,
    options: { now?: () => Date } = {}
  ): EkidMigrationCatalogState {
    const context = this[ekidCatalogImportContext]
    const now = options.now ?? (() => new Date())
    if (expireEkidMigrationStages(context.runtime.state, now().getTime())) {
      scheduleSave(context.scheduling, ['ekidMigrationStagedCatalogs'])
    }
    pruneEkidMigrationSnapshotStaging(
      stagedManifests(context.runtime.state),
      context.runtime.terminalScrollbackSnapshotStorage
    )
    pruneEkidMigrationBlobStaging(
      stagedManifests(context.runtime.state),
      committedMigrations(context.runtime.state),
      context.runtime.ekidMigrationBlobRoot
    )
    const current = migrationCatalogState(context.runtime, manifest)
    if (current.state === 'committed') {
      return current
    }
    prepareEkidMigrationCatalog(manifest, context.runtime.state)
    if (current.state === 'staged') {
      return current
    }
    const staged = context.runtime.state.ekidMigrationStagedCatalogs ?? []
    if (staged.length >= MAX_EKID_MIGRATION_STAGED_CATALOGS) {
      throw new Error('ekid_migration_staging_capacity_exceeded')
    }
    const stagedAt = now().toISOString()
    context.runtime.state.ekidMigrationStagedCatalogs = [
      ...staged,
      {
        version: EKID_MIGRATION_MANIFEST_VERSION,
        manifest: structuredClone(manifest),
        stagedAt
      }
    ]
    scheduleSave(context.scheduling, ['ekidMigrationStagedCatalogs'])
    return stagedCatalogState(manifest, stagedAt, context.runtime)
  }

  stageEkidMigrationSnapshotChunk(
    request: EkidMigrationSnapshotChunkRequest
  ): EkidMigrationSnapshotChunkResult {
    const context = this[ekidCatalogImportContext]
    return stageEkidMigrationSnapshotChunk({
      stagedManifest:
        stagedManifests(context.runtime.state).find(
          (manifest) => manifest.migrationId === request.migrationId
        ) ?? null,
      storage: context.runtime.terminalScrollbackSnapshotStorage,
      request
    })
  }

  stageEkidMigrationBlobChunk(
    request: EkidMigrationBlobChunkRequest
  ): EkidMigrationBlobChunkResult {
    const context = this[ekidCatalogImportContext]
    return stageEkidMigrationBlobChunk({
      stagedManifest:
        stagedManifests(context.runtime.state).find(
          (manifest) => manifest.migrationId === request.migrationId
        ) ?? null,
      root: context.runtime.ekidMigrationBlobRoot,
      request
    })
  }

  /** Omitted expectedBlobs preserves older senders' commit behavior. */
  commitStagedEkidMigrationCatalog(
    manifest: EkidMigrationManifest,
    options: { now?: () => Date; expectedBlobs?: readonly EkidMigrationBlobDescriptor[] } = {}
  ): EkidMigrationCatalogState {
    const context = this[ekidCatalogImportContext]
    const current = migrationCatalogState(context.runtime, manifest)
    if (current.state === 'committed') {
      return current
    }
    if (current.state !== 'staged') {
      throw new Error('ekid_migration_catalog_not_staged')
    }
    const blobRoot = context.runtime.ekidMigrationBlobRoot
    assertEkidMigrationSnapshotsReady(manifest, context.runtime.terminalScrollbackSnapshotStorage)
    if (options.expectedBlobs) {
      assertEkidMigrationBlobSetMatches(manifest, blobRoot, options.expectedBlobs)
    }
    assertEkidMigrationBlobsReady(manifest, blobRoot)
    assertEkidMigrationBlobContentsValid(manifest, blobRoot)
    const prepared = prepareEkidMigrationCatalog(
      withStagedAutomationRunHistory(manifest, blobRoot),
      context.runtime.state
    )
    commitEkidMigrationSnapshots(manifest, context.runtime.terminalScrollbackSnapshotStorage)
    commitEkidMigrationBlobs(manifest, blobRoot)
    const receipt = commitPreparedCatalog(context, manifest, prepared, options.now)
    const generationBefore = context.runtime.writeGeneration
    scheduleSave(context.scheduling, EKID_CATALOG_COMMIT_DOMAINS)
    recordEkidMigrationCommitWriteGeneration(context.runtime, manifest, generationBefore)
    return committedCatalogState(receipt)
  }

  abortStagedEkidMigrationCatalog(
    manifest: EkidMigrationManifest
  ): EkidMigrationCatalogAbortResult {
    const context = this[ekidCatalogImportContext]
    const current = migrationCatalogState(context.runtime, manifest)
    if (current.state === 'committed' || current.state === 'absent') {
      return { ...current, aborted: false }
    }
    // Staged rows are dormant and unreferenced outside this stage.
    context.runtime.state.ekidMigrationStagedCatalogs = (
      context.runtime.state.ekidMigrationStagedCatalogs ?? []
    ).filter((entry) => entry.manifest.migrationId !== manifest.migrationId)
    abortEkidMigrationSnapshots(manifest, context.runtime.terminalScrollbackSnapshotStorage)
    abortEkidMigrationBlobs(manifest, context.runtime.ekidMigrationBlobRoot)
    scheduleSave(context.scheduling, ['ekidMigrationStagedCatalogs'])
    return { ...absentCatalogState(manifest), aborted: true }
  }

  /** Use the stored manifest when the source cannot send one. */
  abortStagedEkidMigrationCatalogByReference(
    reference: EkidMigrationCatalogReference
  ): EkidMigrationCatalogReferenceAbortResult {
    return abortEkidMigrationCatalogByReference(
      this[ekidCatalogImportContext].runtime.state,
      reference,
      (manifest) => this.abortStagedEkidMigrationCatalog(manifest)
    )
  }

  getEkidMigrationCatalogState(manifest: EkidMigrationManifest): EkidMigrationCatalogState {
    const context = this[ekidCatalogImportContext]
    return migrationCatalogState(context.runtime, manifest)
  }

  hasStagedEkidMigrationCatalog(now: number = Date.now()): boolean {
    return (this[ekidCatalogImportContext].runtime.state.ekidMigrationStagedCatalogs ?? []).some(
      (entry) => isLiveEkidMigrationStage(entry.stagedAt, now)
    )
  }
}

function commitPreparedCatalog(
  context: EkidCatalogImportContext,
  manifest: EkidMigrationManifest,
  prepared: PreparedEkidMigrationCatalog,
  now?: () => Date
): EkidMigrationImportReceipt {
  applyPreparedEkidMigrationCatalog(prepared, context.runtime.state, context.repos)
  const receipt: EkidMigrationImportReceipt = {
    version: EKID_MIGRATION_MANIFEST_VERSION,
    migrationId: manifest.migrationId,
    manifestSha256: manifest.manifestSha256,
    source: structuredClone(manifest.source),
    importedAt: (now ?? (() => new Date()))().toISOString(),
    repositoryIds: prepared.repositories.map((repo) => repo.id),
    projectGroupIds: prepared.projectGroups.map((group) => group.id),
    folderWorkspaceIds: prepared.folderWorkspaces.map((workspace) => workspace.id)
  }
  context.runtime.state.ekidMigrationStagedCatalogs = (
    context.runtime.state.ekidMigrationStagedCatalogs ?? []
  ).filter((entry) => entry.manifest.migrationId !== manifest.migrationId)
  recordEkidMigrationImportReceipt(context.runtime.state, receipt)
  return receipt
}

function migrationCatalogState(
  runtime: EkidCatalogImportRuntime,
  manifest: EkidMigrationManifest
): EkidMigrationCatalogState {
  const { state } = runtime
  const receipt = findEkidMigrationImportReceipt(state, manifest)
  if (receipt) {
    assertCommittedReceipt(receipt, manifest)
    return committedCatalogState(receipt)
  }
  const staged = state.ekidMigrationStagedCatalogs?.find(
    (entry) => entry.manifest.migrationId === manifest.migrationId
  )
  if (!staged) {
    return absentCatalogState(manifest)
  }
  assertSameEkidMigrationManifest(staged.manifest, manifest)
  return stagedCatalogState(manifest, staged.stagedAt, runtime)
}

// A committed receipt stays authoritative even after live rows and snapshots change.
function assertCommittedReceipt(
  receipt: EkidMigrationImportReceipt,
  manifest: EkidMigrationManifest
): void {
  if (receipt.manifestSha256 !== manifest.manifestSha256) {
    throw new Error('ekid_migration_id_reused_with_different_manifest')
  }
  assertEkidMigrationReceiptMatchesManifest(receipt, manifest)
}

function absentCatalogState(manifest: EkidMigrationManifest): EkidMigrationCatalogState {
  return {
    state: 'absent',
    migrationId: manifest.migrationId,
    manifestSha256: manifest.manifestSha256
  }
}

function stagedCatalogState(
  manifest: EkidMigrationManifest,
  stagedAt: string,
  runtime: EkidCatalogImportRuntime
): EkidMigrationCatalogState {
  const snapshotUploads = inspectEkidMigrationSnapshotUploads(
    manifest,
    runtime.terminalScrollbackSnapshotStorage
  )
  // Omit absent uploads to preserve older hosts' response shape.
  const blobUploads = inspectEkidMigrationBlobUploads(manifest, runtime.ekidMigrationBlobRoot)
  return {
    state: 'staged',
    migrationId: manifest.migrationId,
    manifestSha256: manifest.manifestSha256,
    stagedAt,
    ...(snapshotUploads ? { snapshotUploads } : {}),
    ...(blobUploads ? { blobUploads } : {})
  }
}

function committedCatalogState(receipt: EkidMigrationImportReceipt): EkidMigrationCatalogState {
  return {
    state: 'committed',
    migrationId: receipt.migrationId,
    manifestSha256: receipt.manifestSha256,
    receipt: structuredClone(receipt)
  }
}
