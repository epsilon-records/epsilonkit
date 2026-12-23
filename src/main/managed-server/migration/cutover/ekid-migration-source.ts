/** Expose fenced-source checks/release through the cutover port; conversion owns terminal assessment, export and fence acquisition. */
import type { EkidMigrationSourceKind } from '../../../../shared/ekid-migration/ekid-migration-source-kind'
import type {
  EkidMigrationCatalogPayload,
  EkidMigrationManifest
} from '../../../../shared/ekid-migration/ekid-migration-manifest'
import type { EkidMigrationSourceCutover } from '../../../../shared/ekid-migration/ekid-migration-source-cutover'
import type {
  EkidMigrationExportedBlob,
  EkidMigrationManifestExportOptions
} from '../../../persistence/migrating-ekid-catalog/source/catalog/ekid-migration-manifest-export'
import type {
  EkidMigrationFenceResult,
  EkidMigrationFenceState
} from '../../../ssh/migration-source/ekid-migration-source-fence'
import type { EkidMigrationTerminalVerdict } from '../../../ssh/migration-source/ekid-migration-terminal-gate'

export type EkidMigrationSourceCutoverPort = {
  /** Before every stage and commit; throws unless the fenced source still matches the journal.
   * Returns the bytes of the blobs its manifest names, which that match proves are the journaled ones. */
  verifyFence: (cutover: EkidMigrationSourceCutover) => EkidMigrationExportedBlob[]
  /** Drops the fence, then the journal; only on proof the destination holds nothing. */
  releaseFence: (cutover: EkidMigrationSourceCutover) => Promise<void>
}

type EkidMigrationFenceAcquireArgs = {
  destinationEnvironmentId: string
  destinationName: string
  terminalProof: EkidMigrationTerminalVerdict
  now?: () => Date
  signal?: AbortSignal
}

export type EkidMigrationSource = EkidMigrationSourceCutoverPort & {
  readonly kind: EkidMigrationSourceKind
  readonly journalKey: string
  collectCatalog: () => EkidMigrationCatalogPayload
  /** Rewrite paths before signing; export must not mutate source. */
  exportManifest: (options?: EkidMigrationManifestExportOptions) => EkidMigrationManifest
  /** Before the fence. Loss of contact is `unverifiable`, never `exited`. */
  assessTerminals: () => Promise<EkidMigrationTerminalVerdict>
  retireProvenExitedTerminals: (proof: EkidMigrationTerminalVerdict) => void
  /** Throws when the journal cannot be read: an unreadable record keeps the source fenced. */
  resolveFence: () => EkidMigrationFenceState
  /** Journal, then fence, then flush, then the terminal re-check under the fence. */
  acquireFence: (args: EkidMigrationFenceAcquireArgs) => Promise<EkidMigrationFenceResult>
}
