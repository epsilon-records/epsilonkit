import type { z } from 'zod'
import {
  EkidMigrationCatalogParams,
  EkidMigrationCatalogReferenceParams,
  EkidMigrationCommitCatalogParams
} from '../../../../../shared/rpc-contract/host-management/ekid-migration-params'
import { parseEkidMigrationManifest } from '../../../../../shared/ekid-migration/ekid-migration-manifest-validation'
import { EkidMigrationSnapshotChunkRequestSchema } from '../../../../../shared/ekid-migration/ekid-migration-scrollback'
import { EkidMigrationBlobChunkRequestSchema } from '../../../../../shared/ekid-migration/ekid-migration-blob-transfer'
import { assertEkidMigrationManifestDigest } from '../../../../ekid/migration/ekid-migration-manifest-digest'
import { assertEkidMigrationSourceServedHere } from '../../../../ekid/migration/ekid-migration-wsl-destination'
import { defineMethod, type RpcContext } from '../../core'

export const EKID_MIGRATION_METHODS = [
  defineMethod({
    name: 'ekid.migration.stageCatalog',
    permission: 'host-admin',
    share: 'not-shared',
    params: EkidMigrationCatalogParams,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.stageEkidMigrationCatalog(migrationManifest(params), {
        signal: context.signal
      })
    }
  }),
  defineMethod({
    name: 'ekid.migration.commitCatalog',
    permission: 'host-admin',
    share: 'not-shared',
    params: EkidMigrationCommitCatalogParams,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.commitStagedEkidMigrationCatalog(migrationManifest(params), {
        signal: context.signal,
        ...(params.expectedBlobs ? { expectedBlobs: params.expectedBlobs } : {})
      })
    }
  }),
  defineMethod({
    name: 'ekid.migration.stageSnapshotChunk',
    permission: 'host-admin',
    share: 'not-shared',
    params: EkidMigrationSnapshotChunkRequestSchema,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.stageEkidMigrationSnapshotChunk(params)
    }
  }),
  // A separate method, not a field on stageSnapshotChunk: an older host would strip the field and
  // stage the bytes as a snapshot.
  defineMethod({
    name: 'ekid.migration.stageBlobChunk',
    permission: 'host-admin',
    share: 'not-shared',
    params: EkidMigrationBlobChunkRequestSchema,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.stageEkidMigrationBlobChunk(params)
    }
  }),
  defineMethod({
    name: 'ekid.migration.abortCatalog',
    permission: 'host-admin',
    share: 'not-shared',
    params: EkidMigrationCatalogParams,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.abortStagedEkidMigrationCatalog(migrationManifest(params), {
        signal: context.signal
      })
    }
  }),
  // Why a reference: a source fenced on a manifest no request can carry must still be releasable.
  defineMethod({
    name: 'ekid.migration.abortCatalogByReference',
    permission: 'host-admin',
    share: 'not-shared',
    params: EkidMigrationCatalogReferenceParams,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.abortStagedEkidMigrationCatalogByReference(params, {
        signal: context.signal
      })
    }
  }),
  defineMethod({
    name: 'ekid.migration.catalogState',
    permission: 'host-admin',
    share: 'not-shared',
    params: EkidMigrationCatalogParams,
    handler: async (params, context) => {
      requireMigrationRuntimeClient(context)
      return context.runtime.getEkidMigrationCatalogState(migrationManifest(params))
    }
  })
]

function migrationManifest(params: z.infer<typeof EkidMigrationCatalogParams>) {
  const manifest = parseEkidMigrationManifest(params.manifest)
  // Raw, not parsed: parsing drops fields this host predates, which a newer client signed.
  assertEkidMigrationManifestDigest(params.manifest)
  assertEkidMigrationSourceServedHere(manifest.source)
  return manifest
}

function requireMigrationRuntimeClient(context: RpcContext): void {
  if (context.clientKind !== 'runtime' || !context.pairedDeviceId) {
    throw new Error('ekid_migration_runtime_client_required')
  }
}
