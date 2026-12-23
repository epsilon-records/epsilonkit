import type {
  EkidMigrationCatalogAbortResult,
  EkidMigrationCatalogReference,
  EkidMigrationCatalogReferenceAbortResult,
  EkidMigrationCatalogState,
  EkidMigrationManifest
} from '../../../../shared/ekid-migration/ekid-migration-manifest'
import type { EkidMigrationBlobDescriptor } from '../../../../shared/ekid-migration/ekid-migration-blob-transfer'
import type { Store } from '../../../persistence/loading-store/store'

/** A moved history waits while a shell runs in its worktree: that shell would overwrite it. */
type WorktreeHasLiveShells = (worktreeId: string) => boolean

type EkidMigrationCatalogFlushStore = Partial<Pick<Store, 'flushPendingOrThrowAsync'>>
type EkidMigrationCatalogStageStore = EkidMigrationCatalogFlushStore &
  Partial<Pick<Store, 'stageEkidMigrationCatalog'>>
type EkidMigrationCatalogCommitStore = EkidMigrationCatalogFlushStore &
  Partial<Pick<Store, 'commitStagedEkidMigrationCatalog' | 'installEkidMigrationReceivedBlobs'>>
type EkidMigrationCatalogAbortStore = EkidMigrationCatalogFlushStore &
  Partial<Pick<Store, 'abortStagedEkidMigrationCatalog'>>
type EkidMigrationCatalogAbortByReferenceStore = EkidMigrationCatalogFlushStore &
  Partial<Pick<Store, 'abortStagedEkidMigrationCatalogByReference'>>

export async function stageEkidMigrationCatalogDurably(args: {
  store: EkidMigrationCatalogStageStore
  manifest: EkidMigrationManifest
  signal?: AbortSignal
}): Promise<EkidMigrationCatalogState> {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  const result = args.store.stageEkidMigrationCatalog!(args.manifest)
  await flushMigrationState(args.store, args.signal)
  return result
}

export async function commitStagedEkidMigrationCatalogDurably(args: {
  store: EkidMigrationCatalogCommitStore
  manifest: EkidMigrationManifest
  signal?: AbortSignal
  expectedBlobs?: readonly EkidMigrationBlobDescriptor[]
  onDurableCommit: () => void
  worktreeHasLiveShells?: WorktreeHasLiveShells
}): Promise<EkidMigrationCatalogState> {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  const result = args.store.commitStagedEkidMigrationCatalog!(
    args.manifest,
    args.expectedBlobs ? { expectedBlobs: args.expectedBlobs } : {}
  )
  await flushMigrationState(args.store, args.signal)
  args.onDurableCommit()
  installReceivedBlobs(args.store, args.manifest, args.worktreeHasLiveShells)
  return result
}

/** After the durable commit, on its retries and state queries; the store load retries too. */
function installReceivedBlobs(
  store: Partial<Pick<Store, 'installEkidMigrationReceivedBlobs'>>,
  manifest: EkidMigrationManifest,
  worktreeHasLiveShells: WorktreeHasLiveShells | undefined
): void {
  try {
    store.installEkidMigrationReceivedBlobs?.(manifest, { worktreeHasLiveShells })
  } catch (error) {
    // The catalog is committed; a failed install keeps its blob for the next retry.
    console.error('[ekid-migration] installing received blobs failed:', error)
  }
}

export async function abortStagedEkidMigrationCatalogDurably(args: {
  store: EkidMigrationCatalogAbortStore
  manifest: EkidMigrationManifest
  signal?: AbortSignal
}): Promise<EkidMigrationCatalogAbortResult> {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  const result = args.store.abortStagedEkidMigrationCatalog!(args.manifest)
  // An already-absent retry may follow an in-memory abort whose flush failed.
  if (result.state === 'absent') {
    await flushMigrationState(args.store, args.signal)
    return { ...result, durableAbsent: true }
  }
  return result
}

export async function abortStagedEkidMigrationCatalogByReferenceDurably(args: {
  store: EkidMigrationCatalogAbortByReferenceStore
  reference: EkidMigrationCatalogReference
  signal?: AbortSignal
}): Promise<EkidMigrationCatalogReferenceAbortResult> {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  const result = args.store.abortStagedEkidMigrationCatalogByReference!(args.reference)
  await flushMigrationState(args.store, args.signal)
  // Either answer is flushed first, so a source that cannot re-send the manifest may act on it.
  return result.state === 'absent'
    ? { ...result, durableAbsent: true }
    : { ...result, durableCommitted: true }
}

export function getEkidMigrationCatalogState(args: {
  store: Partial<
    Pick<Store, 'getEkidMigrationCatalogState' | 'installEkidMigrationReceivedBlobs'>
  >
  manifest: EkidMigrationManifest
  worktreeHasLiveShells?: WorktreeHasLiveShells
}): EkidMigrationCatalogState {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  const result = args.store.getEkidMigrationCatalogState!(args.manifest)
  if (result.state === 'committed') {
    installReceivedBlobs(args.store, args.manifest, args.worktreeHasLiveShells)
  }
  return result
}

function flushMigrationState(
  store: EkidMigrationCatalogFlushStore,
  signal?: AbortSignal
): Promise<void> {
  // SAFETY: Returned or mutable Store slots retain their original native missing-method failure.
  return store.flushPendingOrThrowAsync!({
    signal,
    drainToStableGeneration: false
  })
}
