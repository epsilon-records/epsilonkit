/** Finished automation runs travel as one blob; the signed manifest carries only its digest, so run
 * history never bounds the manifest. Format changes require a new capability. */
import type { AutomationRun } from '../automations/history/automation-run'
import type { EkidMigrationBlobDescriptor } from './ekid-migration-blob-transfer'
import {
  serializeEkidMigrationValue,
  type EkidMigrationAutomationRunHistoryRef,
  type EkidMigrationManifest
} from './ekid-migration-manifest'
import { parseEkidMigrationCatalogPayload } from './ekid-migration-manifest-validation'
import { requiredRecord } from './ekid-migration-dormant-value-validation'

const EKID_MIGRATION_AUTOMATION_RUN_HISTORY_VERSION = 1

/** Canonical, so a re-export of an unchanged source reproduces the journaled digest. */
export function serializeEkidMigrationAutomationRunHistory(
  runs: readonly AutomationRun[]
): string {
  return serializeEkidMigrationValue({
    version: EKID_MIGRATION_AUTOMATION_RUN_HISTORY_VERSION,
    runs
  })
}

export function ekidMigrationAutomationRunHistoryBlob(
  ref: EkidMigrationAutomationRunHistoryRef
): EkidMigrationBlobDescriptor {
  return { blobKind: 'automation-run-history', key: 'migration', ...ref }
}

/** Blobs the manifest itself names; its commit is refused until they are staged. */
export function ekidMigrationManifestBlobs(
  manifest: Pick<EkidMigrationManifest, 'payload'>
): EkidMigrationBlobDescriptor[] {
  const ref = manifest.payload.dormantState?.automationRunHistory
  return ref ? [ekidMigrationAutomationRunHistoryBlob(ref)] : []
}

/** The manifest with its runs inline, validated against its own catalog as inline runs would be. */
export function withEkidMigrationAutomationRunHistory<
  T extends Pick<EkidMigrationManifest, 'payload'>
>(manifest: T, text: string): T {
  let document: unknown
  try {
    document = JSON.parse(text)
  } catch {
    throw new Error('ekid_migration_automation_run_history_invalid')
  }
  const record = requiredRecord(document, 'ekid_migration_automation_run_history_invalid')
  if (record.version !== EKID_MIGRATION_AUTOMATION_RUN_HISTORY_VERSION) {
    throw new Error('ekid_migration_automation_run_history_version_unsupported')
  }
  const { automationRunHistory: _ref, ...dormantState } = manifest.payload.dormantState ?? {}
  return {
    ...manifest,
    payload: parseEkidMigrationCatalogPayload({
      ...manifest.payload,
      dormantState: { ...dormantState, automationRuns: record.runs }
    })
  }
}
