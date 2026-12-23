/** Check every blob kind against destination capabilities before uploading. Resume from staged offsets and confirm lost acknowledgements by re-reading state; never assume delivery or silently omit unsupported data. */
import {
  EKID_MIGRATION_BLOB_CHUNK_BYTES,
  type EkidMigrationBlobChunkRequest,
  type EkidMigrationBlobChunkResult,
  type EkidMigrationBlobDescriptor,
  assertEkidMigrationBlobSet,
  findUnsupportedMigrationBlobKind,
  ekidMigrationBlobIdentity,
  ekidMigrationBlobKindUnsupportedBlocker,
  sameEkidMigrationBlob
} from '../../../../shared/ekid-migration/ekid-migration-blob-transfer'
import type {
  EkidMigrationCatalogState,
  EkidMigrationManifest
} from '../../../../shared/ekid-migration/ekid-migration-manifest'

export type EkidMigrationBlobSource = {
  /** Return the descriptor's exact hashed bytes at offset, up to maxBytes. */
  readChunk: (
    descriptor: EkidMigrationBlobDescriptor,
    offset: number,
    maxBytes: number
  ) => Promise<Buffer>
}

export type EkidMigrationBlobDestination = {
  readCapabilities: () => Promise<readonly string[]>
  readState: (manifest: EkidMigrationManifest) => Promise<EkidMigrationCatalogState>
  stageChunk: (request: EkidMigrationBlobChunkRequest) => Promise<EkidMigrationBlobChunkResult>
}

/** Serve exported bytes, refusing any descriptor they were not exported as. */
export function exportedEkidMigrationBlobSource(
  blobs: readonly { descriptor: EkidMigrationBlobDescriptor; bytes: Buffer }[]
): EkidMigrationBlobSource {
  return {
    readChunk: async (descriptor, offset, maxBytes) => {
      const blob = blobs.find((entry) => sameEkidMigrationBlob(entry.descriptor, descriptor))
      if (!blob) {
        throw new Error(`ekid_migration_source_blob_changed:${descriptor.blobKind}`)
      }
      return blob.bytes.subarray(offset, offset + maxBytes)
    }
  }
}

type EkidMigrationBlobTransfer = {
  source: EkidMigrationBlobSource
  manifest: EkidMigrationManifest
  blobs: readonly EkidMigrationBlobDescriptor[]
  destination: EkidMigrationBlobDestination
}

type StagedCatalogState = Extract<EkidMigrationCatalogState, { state: 'staged' }>

export async function transferEkidMigrationBlobs(
  transfer: EkidMigrationBlobTransfer
): Promise<void> {
  if (transfer.blobs.length === 0) {
    return
  }
  assertEkidMigrationBlobSet(transfer.blobs)
  const unsupported = findUnsupportedMigrationBlobKind(
    transfer.blobs,
    await transfer.destination.readCapabilities()
  )
  if (unsupported) {
    throw new Error(ekidMigrationBlobKindUnsupportedBlocker(unsupported))
  }
  const offsets = receivedOffsets(transfer, await readStagedState(transfer))
  for (const blob of transfer.blobs) {
    let offset = offsets.get(ekidMigrationBlobIdentity(blob)) ?? 0
    while (offset < blob.byteLength) {
      const bytes = await transfer.source.readChunk(
        blob,
        offset,
        Math.min(EKID_MIGRATION_BLOB_CHUNK_BYTES, blob.byteLength - offset)
      )
      if (
        bytes.length === 0 ||
        bytes.length > EKID_MIGRATION_BLOB_CHUNK_BYTES ||
        offset + bytes.length > blob.byteLength
      ) {
        throw new Error(`ekid_migration_source_blob_changed:${blob.blobKind}`)
      }
      const request: EkidMigrationBlobChunkRequest = {
        migrationId: transfer.manifest.migrationId,
        manifestSha256: transfer.manifest.manifestSha256,
        blob: { ...blob },
        offset,
        bytesBase64: bytes.toString('base64')
      }
      offset = await stageChunkWithRecovery(transfer, request, offset + bytes.length)
    }
  }
  assertAllReceived(transfer, await readStagedState(transfer))
}

async function readStagedState(transfer: EkidMigrationBlobTransfer): Promise<StagedCatalogState> {
  const state = await transfer.destination.readState(transfer.manifest)
  if (state.state !== 'staged') {
    throw new Error('ekid_migration_blob_catalog_not_staged')
  }
  return state
}

function receivedOffsets(
  transfer: EkidMigrationBlobTransfer,
  state: StagedCatalogState
): Map<string, number> {
  const wanted = new Map(transfer.blobs.map((blob) => [ekidMigrationBlobIdentity(blob), blob]))
  const offsets = new Map<string, number>()
  for (const upload of state.blobUploads ?? []) {
    const blob = wanted.get(ekidMigrationBlobIdentity(upload))
    // A reused key with different bytes is another capture; restaging would mix them.
    if (!blob || !sameEkidMigrationBlob(blob, upload)) {
      throw new Error(`ekid_migration_blob_descriptor_conflict:${upload.blobKind}`)
    }
    offsets.set(ekidMigrationBlobIdentity(upload), upload.receivedBytes)
  }
  return offsets
}

function assertAllReceived(transfer: EkidMigrationBlobTransfer, state: StagedCatalogState): void {
  const received = receivedOffsets(transfer, state)
  for (const blob of transfer.blobs) {
    if (received.get(ekidMigrationBlobIdentity(blob)) !== blob.byteLength) {
      throw new Error(`ekid_migration_blob_transfer_incomplete:${blob.blobKind}`)
    }
  }
}

async function stageChunkWithRecovery(
  transfer: EkidMigrationBlobTransfer,
  request: EkidMigrationBlobChunkRequest,
  expectedOffset: number
): Promise<number> {
  try {
    const result = await transfer.destination.stageChunk(request)
    if (result.receivedBytes !== expectedOffset) {
      throw new Error('ekid_migration_blob_ack_invalid')
    }
    return result.receivedBytes
  } catch (error) {
    try {
      const observed = await transfer.destination.readState(transfer.manifest)
      const received =
        observed.state === 'staged'
          ? observed.blobUploads?.find(
              (entry) =>
                ekidMigrationBlobIdentity(entry) === ekidMigrationBlobIdentity(request.blob)
            )?.receivedBytes
          : undefined
      if (received === expectedOffset) {
        return received
      }
    } catch {
      // Unverifiable chunks retain the original failure.
    }
    throw error
  }
}
