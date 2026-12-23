import { parseEkidMigrationSnapshotChunkResult } from '../../../../shared/ekid-migration/ekid-migration-scrollback'
import type {
  EkidMigrationSnapshotChunkRequest,
  EkidMigrationSnapshotChunkResult
} from '../../../../shared/ekid-migration/ekid-migration-scrollback'

import {
  findUnsupportedMigrationBlobKind,
  ekidMigrationBlobKindUnsupportedBlocker,
  parseEkidMigrationBlobChunkResult
} from '../../../../shared/ekid-migration/ekid-migration-blob-transfer'

import type {
  EkidMigrationBlobChunkRequest,
  EkidMigrationBlobChunkResult
} from '../../../../shared/ekid-migration/ekid-migration-blob-transfer'

import { parsePairingCode } from '../../../../shared/remote-runtime/pairing/pairing'
import type { CatalogRequestOptions } from '../catalog/ekid-migration-request'
import { sendSupportedMigrationRequest } from '../catalog/ekid-migration-request'

export async function stageRemoteEkidMigrationSnapshotChunk(
  pairingCode: string,
  request: EkidMigrationSnapshotChunkRequest,
  options: CatalogRequestOptions = {}
): Promise<EkidMigrationSnapshotChunkResult> {
  const pairing = parsePairingCode(pairingCode)
  if (!pairing) {
    throw new Error('ekid_migration_pairing_code_invalid')
  }
  const response = await sendSupportedMigrationRequest(
    pairing,
    'ekid.migration.stageSnapshotChunk',
    request,
    options
  )
  if (!response.ok) {
    throw new Error(`ekid_migration_snapshot_failed:${response.error.message}`)
  }
  return parseEkidMigrationSnapshotChunkResult(response.result, request)
}

export async function stageRemoteEkidMigrationBlobChunk(
  pairingCode: string,
  request: EkidMigrationBlobChunkRequest,
  options: CatalogRequestOptions = {}
): Promise<EkidMigrationBlobChunkResult> {
  const pairing = parsePairingCode(pairingCode)
  if (!pairing) {
    throw new Error('ekid_migration_pairing_code_invalid')
  }
  const response = await sendSupportedMigrationRequest(
    pairing,
    'ekid.migration.stageBlobChunk',
    request,
    options,
    false,
    null,
    // Recheck every request so a downgraded destination cannot stage an unsupported blob kind.
    (capabilities) => {
      const unsupported = findUnsupportedMigrationBlobKind([request.blob], capabilities)
      if (unsupported) {
        throw new Error(ekidMigrationBlobKindUnsupportedBlocker(unsupported))
      }
    }
  )
  if (!response.ok) {
    throw new Error(`ekid_migration_blob_failed:${response.error.message}`)
  }
  return parseEkidMigrationBlobChunkResult(response.result, request)
}
