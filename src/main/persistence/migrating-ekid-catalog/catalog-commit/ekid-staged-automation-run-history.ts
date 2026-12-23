import {
  ekidMigrationAutomationRunHistoryBlob,
  withEkidMigrationAutomationRunHistory
} from '../../../../shared/ekid-migration/ekid-migration-automation-run-history'
import type { EkidMigrationManifest } from '../../../../shared/ekid-migration/ekid-migration-manifest'
import { readEkidMigrationBlob } from '../blob-transfer/ekid-migration-blob-staging'

/** The manifest signs the history's digest, so its rows import with the catalog or not at all. */
export function withStagedAutomationRunHistory(
  manifest: EkidMigrationManifest,
  blobRoot: string
): EkidMigrationManifest {
  const ref = manifest.payload.dormantState?.automationRunHistory
  if (!ref) {
    return manifest
  }
  const descriptor = ekidMigrationAutomationRunHistoryBlob(ref)
  return withEkidMigrationAutomationRunHistory(
    manifest,
    readEkidMigrationBlob(manifest, blobRoot, descriptor).toString('utf8')
  )
}
