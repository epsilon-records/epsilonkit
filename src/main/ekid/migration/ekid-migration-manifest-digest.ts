import { createHash } from 'node:crypto'
import {
  ekidMigrationManifestHashInput,
  serializeEkidMigrationValue,
  type EkidMigrationManifest
} from '../../../shared/ekid-migration/ekid-migration-manifest'

export function computeEkidMigrationManifestSha256(
  manifest: Omit<EkidMigrationManifest, 'manifestSha256'>
): string {
  return createHash('sha256').update(ekidMigrationManifestHashInput(manifest)).digest('hex')
}

/** Hash the received manifest: unknown fields from newer peers are part of its signature. */
export function assertEkidMigrationManifestDigest(manifest: unknown): void {
  if (typeof manifest !== 'object' || manifest === null || Array.isArray(manifest)) {
    throw new Error('ekid_migration_manifest_invalid')
  }
  const unsigned = Object.fromEntries(
    Object.entries(manifest).filter(([key]) => key !== 'manifestSha256')
  )
  const digest = createHash('sha256').update(serializeEkidMigrationValue(unsigned)).digest('hex')
  if (!('manifestSha256' in manifest) || digest !== manifest.manifestSha256) {
    throw new Error('ekid_migration_manifest_digest_mismatch')
  }
}
