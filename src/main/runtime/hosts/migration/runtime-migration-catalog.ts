import type {
  EkidMigrationCatalogAbortResult,
  EkidMigrationCatalogReference,
  EkidMigrationCatalogReferenceAbortResult,
  EkidMigrationCatalogState,
  EkidMigrationManifest
} from '../../../../shared/ekid-migration/ekid-migration-manifest'
import type {
  EkidMigrationSnapshotChunkRequest,
  EkidMigrationSnapshotChunkResult
} from '../../../../shared/ekid-migration/ekid-migration-scrollback'
import type {
  EkidMigrationBlobChunkRequest,
  EkidMigrationBlobChunkResult,
  EkidMigrationBlobDescriptor
} from '../../../../shared/ekid-migration/ekid-migration-blob-transfer'
import {
  abortStagedEkidMigrationCatalogByReferenceDurably,
  abortStagedEkidMigrationCatalogDurably,
  commitStagedEkidMigrationCatalogDurably,
  getEkidMigrationCatalogState,
  stageEkidMigrationCatalogDurably
} from './ekid-migration-catalog-import'
import { EpsilonKitRuntimeWithTerminalTurnStops } from '../../terminal/stop/terminal-turn-stop-request'
import type { RuntimeStore } from '../../construction/runtime-store-contract'

type MigrationStoreKey =
  | 'stageEkidMigrationCatalog'
  | 'commitStagedEkidMigrationCatalog'
  | 'stageEkidMigrationSnapshotChunk'
  | 'stageEkidMigrationBlobChunk'
  | 'abortStagedEkidMigrationCatalog'
  | 'abortStagedEkidMigrationCatalogByReference'
  | 'getEkidMigrationCatalogState'
  | 'flushPendingOrThrowAsync'

export abstract class EpsilonKitRuntimeWithMigrationCatalog extends EpsilonKitRuntimeWithTerminalTurnStops {
  async stageEkidMigrationCatalog(
    manifest: EkidMigrationManifest,
    options: { signal?: AbortSignal } = {}
  ): Promise<EkidMigrationCatalogState> {
    return stageEkidMigrationCatalogDurably({
      store: this.requireMigrationStore('stageEkidMigrationCatalog', 'flushPendingOrThrowAsync'),
      manifest,
      signal: options.signal
    })
  }

  async commitStagedEkidMigrationCatalog(
    manifest: EkidMigrationManifest,
    options: {
      signal?: AbortSignal
      expectedBlobs?: readonly EkidMigrationBlobDescriptor[]
    } = {}
  ): Promise<EkidMigrationCatalogState> {
    return commitStagedEkidMigrationCatalogDurably({
      store: this.requireMigrationStore(
        'commitStagedEkidMigrationCatalog',
        'flushPendingOrThrowAsync'
      ),
      manifest,
      signal: options.signal,
      expectedBlobs: options.expectedBlobs,
      worktreeHasLiveShells: this.migrationWorktreeHasLiveShells,
      onDurableCommit: () => {
        this.invalidateResolvedWorktreeCache()
        this.notifyReposChanged()
      }
    })
  }

  stageEkidMigrationSnapshotChunk(
    request: EkidMigrationSnapshotChunkRequest
  ): EkidMigrationSnapshotChunkResult {
    // SAFETY: The virtual Store may differ from the checked Store; preserve its native failure.
    return this.requireMigrationStore('stageEkidMigrationSnapshotChunk')
      .stageEkidMigrationSnapshotChunk!(request)
  }

  stageEkidMigrationBlobChunk(
    request: EkidMigrationBlobChunkRequest
  ): EkidMigrationBlobChunkResult {
    // SAFETY: The virtual Store may differ from the checked Store; preserve its native failure.
    return this.requireMigrationStore('stageEkidMigrationBlobChunk').stageEkidMigrationBlobChunk!(
      request
    )
  }

  async abortStagedEkidMigrationCatalog(
    manifest: EkidMigrationManifest,
    options: { signal?: AbortSignal } = {}
  ): Promise<EkidMigrationCatalogAbortResult> {
    return abortStagedEkidMigrationCatalogDurably({
      store: this.requireMigrationStore(
        'abortStagedEkidMigrationCatalog',
        'flushPendingOrThrowAsync'
      ),
      manifest,
      signal: options.signal
    })
  }

  async abortStagedEkidMigrationCatalogByReference(
    reference: EkidMigrationCatalogReference,
    options: { signal?: AbortSignal } = {}
  ): Promise<EkidMigrationCatalogReferenceAbortResult> {
    return abortStagedEkidMigrationCatalogByReferenceDurably({
      store: this.requireMigrationStore(
        'abortStagedEkidMigrationCatalogByReference',
        'flushPendingOrThrowAsync'
      ),
      reference,
      signal: options.signal
    })
  }

  getEkidMigrationCatalogState(manifest: EkidMigrationManifest): EkidMigrationCatalogState {
    return getEkidMigrationCatalogState({
      store: this.requireMigrationStore('getEkidMigrationCatalogState'),
      manifest,
      worktreeHasLiveShells: this.migrationWorktreeHasLiveShells
    })
  }

  /** Install deferred migrated history after host-shell discovery; unanswered inventory retries on the next catalog query. */
  async installPendingEkidMigrationShellHistory(): Promise<void> {
    const store = this.store
    // Every daemon start calls this; no pending blobs must cost no inventory.
    if (
      !store?.installPendingEkidMigrationReceivedBlobs ||
      !store.hasPendingEkidMigrationShellHistory?.()
    ) {
      return
    }
    // Inventory first to find restart-surviving shells; real worktrees preserve their restored orchestration receipts.
    if (
      this.ptyController?.listProcesses &&
      !(await this.refreshPtyWorktreeRecordsWithControllerInventory([
        ...(await this.getResolvedWorktreeMap()).values()
      ]))
    ) {
      console.warn('[ekid-migration] shell history waits: the terminal inventory did not answer')
      return
    }
    store.installPendingEkidMigrationReceivedBlobs({
      worktreeHasLiveShells: this.migrationWorktreeHasLiveShells
    })
  }

  override onPtyExit(
    ...args: Parameters<EpsilonKitRuntimeWithTerminalTurnStops['onPtyExit']>
  ): ReturnType<EpsilonKitRuntimeWithTerminalTurnStops['onPtyExit']> {
    const worktreeId = this.ptysById.get(args[0])?.worktreeId
    const result = super.onPtyExit(...args)
    if (worktreeId) {
      try {
        this.store?.installDeferredEkidMigrationShellHistory?.(worktreeId, {
          worktreeHasLiveShells: this.migrationWorktreeHasLiveShells
        })
      } catch (error) {
        console.error('[ekid-migration] installing deferred shell history failed:', error)
      }
    }
    return result
  }

  // Migrated history belongs here; same-id SSH twins never write it.
  private readonly migrationWorktreeHasLiveShells = (worktreeId: string): boolean =>
    this.getLivePtyIdsForWorktree(worktreeId, 'every', undefined, { resolvedConnectionId: null })
      .size > 0

  // Check the captured Store, not a potentially different virtual return.
  private requireMigrationStore(...methods: MigrationStoreKey[]): RuntimeStore {
    const store = this.store
    if (!store || methods.some((method) => typeof store[method] !== 'function')) {
      throw new Error('runtime_unavailable')
    }
    return this.requireStore()
  }
}
