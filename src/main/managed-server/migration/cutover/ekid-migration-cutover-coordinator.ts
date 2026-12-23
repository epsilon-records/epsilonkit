/** Keep source authority until durable destination commit. Verify the fenced export before stage/commit; resolve lost replies by catalog reads and persist journal transitions before returning. Never release a committed destination. */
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
  EkidMigrationBlobChunkResult
} from '../../../../shared/ekid-migration/ekid-migration-blob-transfer'
import type {
  EkidMigrationSourceCutover,
  EkidMigrationSourceCutoverPhase
} from '../../../../shared/ekid-migration/ekid-migration-source-cutover'
import { resolveDurableEkidCatalogMutation } from './ekid-catalog-durable-mutation'
import { EKID_MIGRATION_DESTINATION_UNSUPPORTED } from '../catalog/ekid-migration-request'
import { ekidMigrationRequestFits } from '../catalog/ekid-migration-request-budget'
import { computeEkidMigrationManifestSha256 } from '../../../ekid/migration/ekid-migration-manifest-digest'
import {
  listEkidMigrationSourceCutovers,
  writeEkidMigrationSourceCutover
} from '../../../persistence/migrating-ekid-catalog/cutover-journals/ekid-migration-cutover-journal'
import type { EkidMigrationSourceCutoverPort } from './ekid-migration-source'
import {
  transferEkidMigrationSnapshots,
  type EkidMigrationSnapshotSource
} from '../transfers/ekid-migration-snapshot-coordinator'
import {
  exportedEkidMigrationBlobSource,
  transferEkidMigrationBlobs
} from '../transfers/ekid-migration-blob-coordinator'
import type { EkidMigrationExportedBlob } from '../../../persistence/migrating-ekid-catalog/source/catalog/ekid-migration-manifest-export'
import type { EkidMigrationPreflightStore } from '../../../ssh/targets/ssh-target-ekid-preflight'
import { sshRelayMigrationCutoverPort } from '../../../ssh/migration-source/ekid-migration-ssh-relay-source'
import type { SshTargetEkidClaims } from '../../../ssh/targets/ssh-target-ekid-claims'

export type EkidMigrationDestinationCatalog = {
  readState: (manifest: EkidMigrationManifest) => Promise<EkidMigrationCatalogState>
  stage: (manifest: EkidMigrationManifest) => Promise<EkidMigrationCatalogState>
  commit: (manifest: EkidMigrationManifest) => Promise<EkidMigrationCatalogState>
  abort: (manifest: EkidMigrationManifest) => Promise<EkidMigrationCatalogAbortResult>
  /** Use identity-only abort when the journal's full manifest cannot fit a request. */
  abortByReference: (
    manifest: EkidMigrationCatalogReference
  ) => Promise<EkidMigrationCatalogReferenceAbortResult>
  stageChunk: (
    request: EkidMigrationSnapshotChunkRequest
  ) => Promise<EkidMigrationSnapshotChunkResult>
  /** Read fresh before blobs are sent: each blob kind needs its own capability. */
  readCapabilities: () => Promise<readonly string[]>
  stageBlobChunk: (
    request: EkidMigrationBlobChunkRequest
  ) => Promise<EkidMigrationBlobChunkResult>
}

export type EkidMigrationCutoverContext = {
  userDataPath: string
  store: EkidMigrationPreflightStore & EkidMigrationSnapshotSource
  claims: SshTargetEkidClaims
  destination: EkidMigrationDestinationCatalog
  /** Rebuild copied stores for each check so concurrent edits remain visible. */
  freshSource?: () => EkidMigrationPreflightStore
  /** The fenced source; defaults to the relay-era SSH target the journal names. */
  source?: EkidMigrationSourceCutoverPort
  now?: () => Date
}

function cutoverSource(context: EkidMigrationCutoverContext): EkidMigrationSourceCutoverPort {
  return context.source ?? sshRelayMigrationCutoverPort(context)
}

export async function stageEkidMigrationDestination(
  context: EkidMigrationCutoverContext,
  migrationId: string
): Promise<EkidMigrationSourceCutover> {
  let cutover = requireCutover(context.userDataPath, migrationId)
  if (cutover.phase === 'destination-committed' || cutover.phase === 'source-retired') {
    return cutover
  }
  const blobs = assertSourceUnchanged(context, cutover)
  const { destination } = context
  const read = await destination.readState(cutover.manifest)
  const state =
    read.state === 'committed'
      ? await confirmDurableCommit(destination, cutover.manifest)
      : await resolveDurableEkidCatalogMutation(
          () => destination.stage(cutover.manifest),
          () => destination.readState(cutover.manifest),
          (observed) => observed.state !== 'absent'
        )
  cutover = recordObservedState(context, cutover, state)
  if (state.state === 'staged') {
    await transferEkidMigrationSnapshots({
      source: context.store,
      manifest: cutover.manifest,
      state,
      destination: { readState: destination.readState, stageChunk: destination.stageChunk }
    })
    await transferEkidMigrationBlobs({
      source: exportedEkidMigrationBlobSource(blobs),
      manifest: cutover.manifest,
      blobs: blobs.map((blob) => blob.descriptor),
      destination: {
        readCapabilities: destination.readCapabilities,
        readState: destination.readState,
        stageChunk: destination.stageBlobChunk
      }
    })
  }
  return cutover
}

export async function commitEkidMigrationDestination(
  context: EkidMigrationCutoverContext,
  migrationId: string
): Promise<EkidMigrationSourceCutover> {
  const staged = await stageEkidMigrationDestination(context, migrationId)
  if (staged.phase !== 'destination-staged') {
    return staged
  }
  assertSourceUnchanged(context, staged)
  const { destination } = context
  // A lost commit reply may hide success; catalog read decides the next step.
  const state = await resolveDurableEkidCatalogMutation(
    () => destination.commit(staged.manifest),
    () => destination.readState(staged.manifest),
    (observed) => observed.state === 'committed'
  )
  if (state.state !== 'committed') {
    throw new Error(`ekid_migration_commit_not_committed:${state.state}`)
  }
  return recordObservedState(context, staged, state)
}

export type EkidMigrationAbortResult =
  | { outcome: 'released'; evidence: 'catalog-absent' | 'destination-unsupported' }
  | { outcome: 'refused'; code: string; reason: string }

/** Release only on proven destination absence; default drops journal/fence, while delta moves retain the fence. */
export async function abortEkidMigrationCutover(
  context: EkidMigrationCutoverContext,
  migrationId: string,
  release: (cutover: EkidMigrationSourceCutover) => Promise<void> = (cutover) =>
    cutoverSource(context).releaseFence(cutover)
): Promise<EkidMigrationAbortResult> {
  const cutover = requireCutover(context.userDataPath, migrationId)
  if (cutover.phase === 'destination-committed' || cutover.phase === 'source-retired') {
    return committedRefusal()
  }
  const { destination } = context
  // Older journals can hold oversized manifests, and rolled-back builds drop unknown fields from newer manifests;
  // identity-only abort must still release them.
  if (
    !ekidMigrationRequestFits({ manifest: cutover.manifest }) ||
    !manifestDigestMatches(cutover.manifest)
  ) {
    const aborted = await destination.abortByReference(cutover.manifest)
    if (aborted.state === 'committed') {
      return committedRefusal()
    }
    await release(cutover)
    return { outcome: 'released', evidence: 'catalog-absent' }
  }
  let state: EkidMigrationCatalogState
  try {
    state = await destination.readState(cutover.manifest)
  } catch (error) {
    // Unsupported proves absence only before any stage could have landed.
    if (isDestinationUnsupported(error) && cutover.phase === 'source-fenced') {
      await release(cutover)
      return { outcome: 'released', evidence: 'destination-unsupported' }
    }
    throw error
  }
  if (state.state !== 'committed') {
    state = await abortWithRecovery(destination, cutover.manifest)
  }
  if (state.state === 'committed') {
    recordObservedState(context, cutover, await confirmDurableCommit(destination, cutover.manifest))
    return committedRefusal()
  }
  if (state.state !== 'absent') {
    throw new Error(`ekid_migration_abort_not_absent:${state.state}`)
  }
  await release(cutover)
  return { outcome: 'released', evidence: 'catalog-absent' }
}

/** Committed reads may be unflushed memory; require the idempotent commit acknowledgement to prove durability. */
export async function confirmDurableCommit(
  destination: EkidMigrationDestinationCatalog,
  manifest: EkidMigrationManifest
): Promise<EkidMigrationCatalogState> {
  const state = await destination.commit(manifest)
  if (state.state !== 'committed') {
    throw new Error(`ekid_migration_commit_not_committed:${state.state}`)
  }
  return state
}

function assertSourceUnchanged(
  context: EkidMigrationCutoverContext,
  cutover: EkidMigrationSourceCutover
): EkidMigrationExportedBlob[] {
  return cutoverSource(context).verifyFence(cutover)
}

/** Persist observed state before returning. */
function recordObservedState(
  context: EkidMigrationCutoverContext,
  cutover: EkidMigrationSourceCutover,
  state: EkidMigrationCatalogState
): EkidMigrationSourceCutover {
  if (state.state === 'absent') {
    throw new Error('ekid_migration_destination_catalog_absent')
  }
  if (
    state.migrationId !== cutover.migrationId ||
    state.manifestSha256 !== cutover.manifestSha256
  ) {
    throw new Error('ekid_migration_destination_state_mismatch')
  }
  if (
    state.state === 'committed' &&
    (state.receipt.migrationId !== cutover.migrationId ||
      state.receipt.manifestSha256 !== cutover.manifestSha256)
  ) {
    throw new Error('ekid_migration_destination_receipt_mismatch')
  }
  const phase: EkidMigrationSourceCutoverPhase =
    state.state === 'committed' ? 'destination-committed' : 'destination-staged'
  if (phase === cutover.phase) {
    return cutover
  }
  if (cutover.phase === 'destination-committed' || cutover.phase === 'source-retired') {
    // Never regress a proven commit.
    return cutover
  }
  const next: EkidMigrationSourceCutover = {
    ...cutover,
    phase,
    updatedAt: (context.now ?? (() => new Date()))().toISOString()
  }
  writeEkidMigrationSourceCutover(context.userDataPath, next)
  return next
}

/** Aborts staging; a failed abort is decided by a re-read, never assumed. */
export async function abortWithRecovery(
  destination: EkidMigrationDestinationCatalog,
  manifest: EkidMigrationManifest
): Promise<EkidMigrationCatalogState> {
  try {
    return await destination.abort(manifest)
  } catch (abortError) {
    try {
      const observed = await destination.readState(manifest)
      if (observed.state === 'committed') {
        return observed
      }
      if (observed.state === 'absent') {
        // Absent reads may predate flush; repeat abort to prove durable absence.
        return await destination.abort(manifest)
      }
    } catch {
      // Keep the original failure and fence while abort remains unverifiable.
    }
    throw abortError
  }
}

function requireCutover(userDataPath: string, migrationId: string): EkidMigrationSourceCutover {
  const cutover = listEkidMigrationSourceCutovers(userDataPath).find(
    (entry) => entry.migrationId === migrationId
  )
  if (!cutover) {
    throw new Error('ekid_migration_source_cutover_not_found')
  }
  return cutover
}

function committedRefusal(): EkidMigrationAbortResult {
  return {
    outcome: 'refused',
    code: 'ekid_migration_committed_source_cannot_be_released',
    reason: 'This host’s EpsilonKit server already holds this migration; it can only move forward.'
  }
}

function manifestDigestMatches(manifest: EkidMigrationManifest): boolean {
  const { manifestSha256, ...unsigned } = manifest
  return computeEkidMigrationManifestSha256(unsigned) === manifestSha256
}

function isDestinationUnsupported(error: unknown): boolean {
  return error instanceof Error && error.message === EKID_MIGRATION_DESTINATION_UNSUPPORTED
}
