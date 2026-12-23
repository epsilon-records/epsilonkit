// Export copies of relay-hosted SSH state without mutating source rows.
import {
  EKID_MIGRATION_SCROLLBACK_CHUNK_BYTES,
  type EkidMigrationTerminalScrollbackSnapshot
} from '../../../../../shared/ekid-migration/ekid-migration-scrollback'
import type {
  EkidMigrationCatalogPayload,
  EkidMigrationDormantStatePayload,
  EkidMigrationManifest,
  EkidMigrationManifestSource
} from '../../../../../shared/ekid-migration/ekid-migration-manifest'
import { assertEkidMigrationManifestDigest } from '../../../../ekid/migration/ekid-migration-manifest-digest'
import type { StoreRuntimeState } from '../../../loading-store/store-runtime-state'
import {
  collectEkidMigrationUntransferredDependencyCensus,
  type EkidMigrationSourceDependencyCensus
} from '../sessions/ekid-source-dependency-census'
import {
  collectEkidMigrationSourceDormantState,
  type EkidMigrationSourceDormantInspection
} from '../dormancy/ekid-source-dormant-state'
import { readEkidMigrationSourceScrollbackChunk } from '../scrollback/ekid-source-scrollback-state'
import {
  createEkidMigrationDeltaView,
  type EkidMigrationDeltaView
} from './ekid-source-delta-view'
import { syncEkidMigrationScrollbackRetention } from '../scrollback/ekid-source-scrollback-retention'
import { createEkidMigrationLeaveBehindView } from './ekid-source-leave-behind-view'
import {
  collectEkidMigrationSourceDrafts,
  type EkidMigrationSourceDrafts
} from '../worktrees/ekid-source-draft-rename'

type EkidSourceExportRuntime = Pick<
  StoreRuntimeState,
  'state' | 'terminalScrollbackSnapshotStorage' | 'retainedScrollbackRefsByMigrationId'
>

const ekidSourceExportContext = Symbol('EkidSourceExportPersistence')

export class EkidSourceExportPersistence {
  readonly [ekidSourceExportContext]: EkidSourceExportRuntime

  constructor(runtime: EkidSourceExportRuntime) {
    this[ekidSourceExportContext] = runtime
  }

  collectEkidMigrationSourceDormantState(
    source: EkidMigrationManifestSource,
    catalog: EkidMigrationCatalogPayload,
    destinationEnvironmentId?: string
  ): EkidMigrationDormantStatePayload {
    const runtime = this[ekidSourceExportContext]
    return collectEkidMigrationSourceDormantState(
      runtime.state,
      source,
      catalog,
      runtime.terminalScrollbackSnapshotStorage,
      destinationEnvironmentId
    ).payload
  }

  /** The export plus what it could not carry, for a move that must refuse rather than drop rows. */
  inspectEkidMigrationSourceDormantState(
    source: EkidMigrationManifestSource,
    catalog: EkidMigrationCatalogPayload,
    destinationEnvironmentId?: string,
    daemonHistoryLeaf?: (tabId: string, leafId: string) => boolean
  ): EkidMigrationSourceDormantInspection {
    const runtime = this[ekidSourceExportContext]
    return collectEkidMigrationSourceDormantState(
      runtime.state,
      source,
      catalog,
      runtime.terminalScrollbackSnapshotStorage,
      destinationEnvironmentId,
      daemonHistoryLeaf
    )
  }

  collectEkidMigrationSourceDrafts(manifest: EkidMigrationManifest): EkidMigrationSourceDrafts {
    return collectEkidMigrationSourceDrafts(this[ekidSourceExportContext].state, manifest)
  }

  createEkidMigrationDeltaView(moved: EkidMigrationManifest): EkidMigrationDeltaView {
    return createEkidMigrationDeltaView(this[ekidSourceExportContext], moved)
  }

  /** Preview "Move anyway" without recording consent. */
  createEkidMigrationLeaveBehindView(targetId: string): EkidMigrationDeltaView {
    return createEkidMigrationLeaveBehindView(this[ekidSourceExportContext], targetId)
  }

  inspectEkidMigrationUntransferredDependencies(
    manifest: EkidMigrationManifest
  ): EkidMigrationSourceDependencyCensus {
    const runtime = this[ekidSourceExportContext]
    return collectEkidMigrationUntransferredDependencyCensus(
      runtime.state,
      manifest,
      runtime.terminalScrollbackSnapshotStorage
    )
  }

  /** Retain unfinished migrations' snapshots even if their tabs close. */
  syncEkidMigrationScrollbackRetention(pending: readonly EkidMigrationManifest[]): void {
    syncEkidMigrationScrollbackRetention(this[ekidSourceExportContext], pending)
  }

  /** Verify snapshot bytes against the signed manifest so changed buffers cannot be transferred. */
  readEkidMigrationSourceSnapshotChunk(
    manifest: EkidMigrationManifest,
    ref: string,
    offset: number
  ): { bytesBase64: string; totalBytes: number; eof: boolean } {
    assertEkidMigrationManifestDigest(manifest)
    const descriptor: EkidMigrationTerminalScrollbackSnapshot | undefined =
      manifest.payload.dormantState?.terminalScrollbackSnapshots?.find((entry) => entry.ref === ref)
    if (!descriptor) {
      throw new Error('ekid_migration_source_snapshot_unknown')
    }
    const runtime = this[ekidSourceExportContext]
    return readEkidMigrationSourceScrollbackChunk({
      state: runtime.state,
      descriptor,
      retained: [...runtime.retainedScrollbackRefsByMigrationId.values()].some((refs) =>
        refs.has(ref)
      ),
      offset,
      length: EKID_MIGRATION_SCROLLBACK_CHUNK_BYTES,
      storage: runtime.terminalScrollbackSnapshotStorage
    })
  }
}
