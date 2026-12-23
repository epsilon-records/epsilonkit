import { vi, type Mock } from 'vitest'
import type {
  EkidMigrationCatalogState,
  EkidMigrationManifest
} from '../../../../../shared/ekid-migration/ekid-migration-manifest'
import { parseEkidMigrationManifest } from '../../../../../shared/ekid-migration/ekid-migration-manifest-validation'
import { advertisedEkidMigrationDestinationCapabilities } from '../../../../ekid/migration/ekid-migration-destination-capabilities'
import { assertEkidMigrationManifestDigest } from '../../../../ekid/migration/ekid-migration-manifest-digest'
import type { Store } from '../../../../persistence/loading-store/store'
import type { EkidMigrationDestinationCatalog } from '../ekid-migration-cutover-coordinator'

type Catalog = EkidMigrationDestinationCatalog

export type FakeEkidMigrationDestination = { commits: number } & {
  [Method in keyof Catalog]: Mock<Catalog[Method]>
}

/** Model idempotent stage and receipt-keyed commit with separate catalog state for each migration, including later deltas. */
export function fakeEkidMigrationDestination(): FakeEkidMigrationDestination {
  const states = new Map<string, 'absent' | 'staged' | 'committed'>()
  const stateOf = (manifest: Pick<EkidMigrationManifest, 'migrationId'>) =>
    states.get(manifest.migrationId) ?? 'absent'
  const view = (manifest: EkidMigrationManifest): EkidMigrationCatalogState => {
    const state = stateOf(manifest)
    const base = { migrationId: manifest.migrationId, manifestSha256: manifest.manifestSha256 }
    if (state === 'committed') {
      return {
        ...base,
        state,
        receipt: {
          version: 1,
          migrationId: manifest.migrationId,
          manifestSha256: manifest.manifestSha256,
          source: manifest.source,
          importedAt: '2026-10-01T00:00:00.000Z',
          repositoryIds: [],
          projectGroupIds: [],
          folderWorkspaceIds: []
        }
      }
    }
    return state === 'staged'
      ? { ...base, state, stagedAt: '2026-10-01T00:00:00.000Z', snapshotUploads: [] }
      : { ...base, state }
  }
  const destination: FakeEkidMigrationDestination = {
    commits: 0,
    readState: vi.fn<Catalog['readState']>(async (manifest: EkidMigrationManifest) =>
      view(manifest)
    ),
    stage: vi.fn<Catalog['stage']>(async (manifest: EkidMigrationManifest) => {
      if (stateOf(manifest) === 'absent') {
        states.set(manifest.migrationId, 'staged')
      }
      return view(manifest)
    }),
    commit: vi.fn<Catalog['commit']>(async (manifest: EkidMigrationManifest) => {
      if (stateOf(manifest) === 'staged') {
        states.set(manifest.migrationId, 'committed')
        destination.commits += 1
      }
      return view(manifest)
    }),
    abort: vi.fn<Catalog['abort']>(async (manifest: EkidMigrationManifest) => {
      const aborted = stateOf(manifest) === 'staged'
      if (aborted) {
        states.set(manifest.migrationId, 'absent')
      }
      return { ...view(manifest), aborted, ...(aborted ? {} : { durableAbsent: true as const }) }
    }),
    abortByReference: vi.fn<Catalog['abortByReference']>(async (manifest) => {
      const identity = {
        migrationId: manifest.migrationId,
        manifestSha256: manifest.manifestSha256
      }
      if (stateOf(manifest) === 'committed') {
        return { ...identity, state: 'committed', aborted: false }
      }
      const aborted = stateOf(manifest) === 'staged'
      states.delete(manifest.migrationId)
      return { ...identity, state: 'absent', aborted, durableAbsent: true }
    }),
    stageChunk: vi.fn<Catalog['stageChunk']>(),
    readCapabilities: vi.fn<Catalog['readCapabilities']>(async () => []),
    stageBlobChunk: vi.fn<Catalog['stageBlobChunk']>()
  }
  return destination
}

/** A host server's real import, behind manifests sent as the RPC handler receives them. */
export function storeBackedEkidMigrationDestination(server: Store): Catalog {
  const sent = (manifest: EkidMigrationManifest): EkidMigrationManifest => {
    const raw = JSON.parse(JSON.stringify(manifest))
    assertEkidMigrationManifestDigest(raw)
    return parseEkidMigrationManifest(raw)
  }
  return {
    readState: async (manifest) => server.getEkidMigrationCatalogState(sent(manifest)),
    stage: async (manifest) => server.stageEkidMigrationCatalog(sent(manifest)),
    commit: async (manifest) => server.commitStagedEkidMigrationCatalog(sent(manifest)),
    abort: async (manifest) => {
      const result = server.abortStagedEkidMigrationCatalog(sent(manifest))
      return result.aborted ? result : { ...result, durableAbsent: true as const }
    },
    abortByReference: async (reference) =>
      server.abortStagedEkidMigrationCatalogByReference(reference),
    stageChunk: async (request) => server.stageEkidMigrationSnapshotChunk(request),
    readCapabilities: async () => advertisedEkidMigrationDestinationCapabilities(),
    stageBlobChunk: async (request) => server.stageEkidMigrationBlobChunk(request)
  }
}
