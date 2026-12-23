import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { EkidMigrationManifest } from '../../../../shared/ekid-migration/ekid-migration-manifest'
import {
  decodeEkidMigrationSnapshotChunk,
  type EkidMigrationSnapshotChunkRequest,
  type EkidMigrationSnapshotChunkResult,
  type EkidMigrationSnapshotUploadState,
  type EkidMigrationTerminalScrollbackSnapshot
} from '../../../../shared/ekid-migration/ekid-migration-scrollback'
import { syncDirectoryDurablySync } from '../../../filesystem/durable-file-write'
import {
  getTerminalScrollbackSnapshotPath,
  getTerminalScrollbackSnapshotRoot,
  type TerminalScrollbackSnapshotStorage
} from '../../../pty/scrollback/terminal-scrollback-snapshots'
import {
  appendEkidMigrationStagedChunk,
  ensureEkidMigrationDirectory,
  inspectEkidMigrationFinalFile,
  linkEkidMigrationStagedFile,
  ekidMigrationFileMatches,
  ekidMigrationStagedFileSize,
  ekidMigrationStagingDirectory,
  pruneEkidMigrationStagingDirectories,
  removeEkidMigrationStagingDirectory,
  requireStagedEkidMigrationManifest
} from '../blob-transfer/ekid-migration-staged-file'

/** Only the staged manifest's snapshots may receive chunks; retried ranges must match. */
export function stageEkidMigrationSnapshotChunk(args: {
  stagedManifest: EkidMigrationManifest | null
  storage: TerminalScrollbackSnapshotStorage
  request: EkidMigrationSnapshotChunkRequest
}): EkidMigrationSnapshotChunkResult {
  const manifest = requireStagedEkidMigrationManifest(
    args.stagedManifest,
    args.request,
    'ekid_migration_snapshot_catalog_not_staged'
  )
  const descriptor = requireDescriptor(manifest, args.request.ref)
  const bytes = decodeEkidMigrationSnapshotChunk(args.request.bytesBase64)
  ensureEkidMigrationDirectory(stagingDirectory(args.storage, manifest))
  const acknowledgedOffset = appendEkidMigrationStagedChunk({
    channel: 'snapshot',
    path: stagedSnapshotPath(args.storage, manifest, descriptor),
    offset: args.request.offset,
    bytes,
    byteLength: descriptor.byteLength
  })
  return {
    migrationId: args.request.migrationId,
    manifestSha256: args.request.manifestSha256,
    ref: args.request.ref,
    acknowledgedOffset
  }
}

export function inspectEkidMigrationSnapshotUploads(
  manifest: EkidMigrationManifest,
  storage: TerminalScrollbackSnapshotStorage
): EkidMigrationSnapshotUploadState[] | undefined {
  const snapshots = manifest.payload.dormantState?.terminalScrollbackSnapshots ?? []
  if (snapshots.length === 0) {
    return undefined
  }
  return snapshots.map((descriptor) => ({
    ...descriptor,
    receivedBytes:
      inspectFinalSnapshot(storage, descriptor) === 'matching'
        ? descriptor.byteLength
        : ekidMigrationStagedFileSize(
            stagedSnapshotPath(storage, manifest, descriptor),
            descriptor.byteLength
          )
  }))
}

export function assertEkidMigrationSnapshotsReady(
  manifest: EkidMigrationManifest,
  storage: TerminalScrollbackSnapshotStorage
): void {
  for (const upload of inspectEkidMigrationSnapshotUploads(manifest, storage) ?? []) {
    const finalStatus = inspectFinalSnapshot(storage, upload)
    if (finalStatus === 'conflict') {
      throw new Error(`ekid_migration_snapshot_destination_conflict:${upload.ref}`)
    }
    if (upload.receivedBytes !== upload.byteLength) {
      throw new Error(`ekid_migration_snapshot_incomplete:${upload.ref}`)
    }
    const path =
      finalStatus === 'matching'
        ? getTerminalScrollbackSnapshotPath(upload.ref, storage)
        : stagedSnapshotPath(storage, manifest, upload)
    if (!path || !ekidMigrationFileMatches(path, upload)) {
      throw new Error(`ekid_migration_snapshot_digest_mismatch:${upload.ref}`)
    }
  }
}

export function commitEkidMigrationSnapshots(
  manifest: EkidMigrationManifest,
  storage: TerminalScrollbackSnapshotStorage
): void {
  const snapshots = manifest.payload.dormantState?.terminalScrollbackSnapshots ?? []
  assertEkidMigrationSnapshotsReady(manifest, storage)
  const root = getTerminalScrollbackSnapshotRoot(storage)
  mkdirSync(root, { recursive: true, mode: 0o700 })
  for (const descriptor of snapshots) {
    const finalPath = getTerminalScrollbackSnapshotPath(descriptor.ref, storage)
    if (!finalPath) {
      throw new Error('ekid_migration_snapshot_ref_invalid')
    }
    linkEkidMigrationStagedFile({
      stagedPath: stagedSnapshotPath(storage, manifest, descriptor),
      finalPath,
      expected: descriptor,
      conflictError: `ekid_migration_snapshot_destination_conflict:${descriptor.ref}`
    })
  }
  syncDirectoryDurablySync(root)
  removeEkidMigrationStagingDirectory(root, manifest)
}

export function abortEkidMigrationSnapshots(
  manifest: EkidMigrationManifest,
  storage: TerminalScrollbackSnapshotStorage
): void {
  removeEkidMigrationStagingDirectory(getTerminalScrollbackSnapshotRoot(storage), manifest)
}

export function pruneEkidMigrationSnapshotStaging(
  stagedManifests: readonly EkidMigrationManifest[],
  storage: TerminalScrollbackSnapshotStorage
): void {
  pruneEkidMigrationStagingDirectories(getTerminalScrollbackSnapshotRoot(storage), stagedManifests)
}

function requireDescriptor(
  manifest: EkidMigrationManifest,
  ref: string
): EkidMigrationTerminalScrollbackSnapshot {
  const descriptor = manifest.payload.dormantState?.terminalScrollbackSnapshots?.find(
    (entry) => entry.ref === ref
  )
  if (!descriptor) {
    throw new Error('ekid_migration_snapshot_unknown')
  }
  return descriptor
}

function inspectFinalSnapshot(
  storage: TerminalScrollbackSnapshotStorage,
  descriptor: EkidMigrationTerminalScrollbackSnapshot
): 'absent' | 'matching' | 'conflict' {
  return inspectEkidMigrationFinalFile(
    getTerminalScrollbackSnapshotPath(descriptor.ref, storage),
    descriptor
  )
}

function stagingDirectory(
  storage: TerminalScrollbackSnapshotStorage,
  manifest: EkidMigrationManifest
): string {
  return ekidMigrationStagingDirectory(getTerminalScrollbackSnapshotRoot(storage), manifest)
}

function stagedSnapshotPath(
  storage: TerminalScrollbackSnapshotStorage,
  manifest: EkidMigrationManifest,
  descriptor: EkidMigrationTerminalScrollbackSnapshot
): string {
  return join(stagingDirectory(storage, manifest), `${descriptor.ref}.${descriptor.sha256}.part`)
}
