import type { EkidMigrationManifest } from '../../../../shared/ekid-migration/ekid-migration-manifest'
import {
  REMOTE_RUNTIME_MAX_INBOUND_REQUEST_JSON_BYTES,
  REMOTE_RUNTIME_REQUEST_ENVELOPE_RESERVE_BYTES
} from '../../../../shared/remote-runtime/remote-runtime-memory-limits'
import { describeOversizedEkidMigrationPayload } from './ekid-migration-payload-capacity'

/** The largest catalog-request params that still fit the host's sealed inbound frame. */
export const EKID_MIGRATION_REQUEST_PARAMS_BUDGET_BYTES =
  REMOTE_RUNTIME_MAX_INBOUND_REQUEST_JSON_BYTES - REMOTE_RUNTIME_REQUEST_ENVELOPE_RESERVE_BYTES

/** Reject oversized manifest requests before fencing: stage/state/full abort would all exceed the sealed frame and close its socket. */
export function assertEkidMigrationRequestFits(params: {
  manifest: EkidMigrationManifest
}): void {
  if (!ekidMigrationRequestFits(params)) {
    throw new Error(
      describeOversizedEkidMigrationPayload(
        params.manifest.payload,
        EKID_MIGRATION_REQUEST_PARAMS_BUDGET_BYTES
      )
    )
  }
}

export function ekidMigrationRequestFits(params: { manifest: EkidMigrationManifest }): boolean {
  return (
    Buffer.byteLength(JSON.stringify(params), 'utf8') <= EKID_MIGRATION_REQUEST_PARAMS_BUDGET_BYTES
  )
}
