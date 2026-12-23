import { parseEkidMigrationCatalogReferenceAbortResult } from '../../../../shared/ekid-migration/ekid-migration-catalog-state'
import type {
  EkidMigrationCatalogReference,
  EkidMigrationCatalogReferenceAbortResult
} from '../../../../shared/ekid-migration/ekid-migration-manifest'
import { EKID_MIGRATION_CATALOG_ABORT_BY_REFERENCE_RUNTIME_CAPABILITY } from '../../../../shared/remote-runtime/protocol/ekid-runtime-capabilities'
import { parsePairingCode } from '../../../../shared/remote-runtime/pairing/pairing'
import type { RuntimeRpcResponse } from '../../../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import {
  EKID_MIGRATION_DESTINATION_UNSUPPORTED,
  sendSupportedMigrationRequest,
  type CatalogRequestOptions
} from './ekid-migration-request'

/** Unlike migration-unsupported, this refusal cannot prove no earlier stage exists. */
export const EKID_MIGRATION_DESTINATION_ABORT_BY_REFERENCE_UNSUPPORTED =
  'ekid_migration_destination_abort_by_reference_unsupported:Update EpsilonKit on this host to cancel this move.'

/** Abort by manifest identity when the full request cannot fit the sealed frame. */
export async function abortRemoteEkidMigrationCatalogByReference(
  pairingCode: string,
  manifest: EkidMigrationCatalogReference,
  options: CatalogRequestOptions = {}
): Promise<EkidMigrationCatalogReferenceAbortResult> {
  const pairing = parsePairingCode(pairingCode)
  if (!pairing) {
    throw new Error('ekid_migration_pairing_code_invalid')
  }
  let supportsReference = false
  let response: RuntimeRpcResponse<unknown>
  try {
    response = await sendSupportedMigrationRequest(
      pairing,
      'ekid.migration.abortCatalogByReference',
      { migrationId: manifest.migrationId, manifestSha256: manifest.manifestSha256 },
      options,
      false,
      null,
      (capabilities) => {
        supportsReference = capabilities.includes(
          EKID_MIGRATION_CATALOG_ABORT_BY_REFERENCE_RUNTIME_CAPABILITY
        )
        if (!supportsReference) {
          throw new Error(EKID_MIGRATION_DESTINATION_ABORT_BY_REFERENCE_UNSUPPORTED)
        }
      }
    )
  } catch (error) {
    // A missing method on a host that advertised it proves nothing about what it staged.
    if (
      supportsReference &&
      error instanceof Error &&
      error.message === EKID_MIGRATION_DESTINATION_UNSUPPORTED
    ) {
      throw new Error(EKID_MIGRATION_DESTINATION_ABORT_BY_REFERENCE_UNSUPPORTED)
    }
    throw error
  }
  if (!response.ok) {
    throw new Error(`ekid_migration_abort_failed:${response.error.message}`)
  }
  return parseEkidMigrationCatalogReferenceAbortResult(response.result, manifest)
}
