// The manifest omits blobs; descriptor filenames make staged uploads resumable after restart.
import { readFileSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import {
  EKID_MIGRATION_BLOB_KINDS,
  assertEkidMigrationBlobSet,
  decodeEkidMigrationBlobChunk,
  ekidMigrationBlobIdentity,
  parseEkidMigrationBlobDescriptor,
  sameEkidMigrationBlob,
  type EkidMigrationBlobChunkRequest,
  type EkidMigrationBlobChunkResult,
  type EkidMigrationBlobDescriptor,
  type EkidMigrationBlobKind,
  type EkidMigrationBlobUploadState
} from '../../../../shared/ekid-migration/ekid-migration-blob-transfer'
import type { EkidMigrationManifest } from '../../../../shared/ekid-migration/ekid-migration-manifest'
import { syncDirectoryDurablySync } from '../../../filesystem/durable-file-write'
import {
  appendEkidMigrationStagedChunk,
  ensureEkidMigrationDirectory,
  inspectEkidMigrationFinalFile,
  linkEkidMigrationStagedFile,
  ekidMigrationFileMatches,
  ekidMigrationStagedFileSize,
  ekidMigrationStagingDirectory,
  ekidMigrationStagingKey,
  pruneEkidMigrationKeyedDirectories,
  pruneEkidMigrationStagingDirectories,
  removeEkidMigrationStagingDirectory,
  requireStagedEkidMigrationManifest,
  type EkidMigrationRequestIdentity
} from './ekid-migration-staged-file'

const RECEIVED_DIRECTORY = 'received'
const STAGED_BLOB_NAME = /^([^.]+)\.([a-f0-9]{64})\.([1-9][0-9]*)\.part$/

type EkidMigrationBlobName = Pick<EkidMigrationBlobDescriptor, 'blobKind' | 'key'>

type ReceivedBlobPathResolver = (
  root: string,
  manifest: EkidMigrationRequestIdentity,
  descriptor: EkidMigrationBlobName
) => string

const receivedDirectoryPath: ReceivedBlobPathResolver = (root, manifest, descriptor) =>
  join(receivedBlobsDirectory(root, manifest), descriptor.blobKind, descriptor.key)

const RECEIVED_BLOB_DESTINATIONS: Record<EkidMigrationBlobKind, ReceivedBlobPathResolver> = {
  'terminal-restore-hints': receivedDirectoryPath,
  'shell-history': receivedDirectoryPath,
  'agent-session-records': receivedDirectoryPath,
  'terminal-history': receivedDirectoryPath,
  'automation-run-history': receivedDirectoryPath
}

export function getEkidMigrationReceivedBlobPath(
  root: string,
  manifest: EkidMigrationRequestIdentity,
  descriptor: EkidMigrationBlobName
): string {
  return RECEIVED_BLOB_DESTINATIONS[descriptor.blobKind](root, manifest, descriptor)
}

export function listEkidMigrationReceivedBlobNames(
  root: string,
  manifest: EkidMigrationRequestIdentity,
  blobKind: EkidMigrationBlobKind
): string[] {
  return readDirectory(join(receivedBlobsDirectory(root, manifest), blobKind))
}

export type EkidMigrationBlobChunkStaging = {
  stagedManifest: EkidMigrationManifest | null
  root: string
  request: EkidMigrationBlobChunkRequest
}

export function stageEkidMigrationBlobChunk(
  args: EkidMigrationBlobChunkStaging
): EkidMigrationBlobChunkResult {
  const manifest = requireStagedEkidMigrationManifest(
    args.stagedManifest,
    args.request,
    'ekid_migration_blob_catalog_not_staged'
  )
  const descriptor = parseEkidMigrationBlobDescriptor(args.request.blob)
  const bytes = decodeEkidMigrationBlobChunk(args.request.bytesBase64)
  const staged = stagedBlobDescriptors(args.root, manifest)
  const existing = staged.find(
    (entry) => ekidMigrationBlobIdentity(entry) === ekidMigrationBlobIdentity(descriptor)
  )
  if (existing && !sameEkidMigrationBlob(existing, descriptor)) {
    // Replacing staged bytes requires abort and restage.
    throw new Error(`ekid_migration_blob_descriptor_conflict:${descriptor.blobKind}`)
  }
  if (!existing) {
    assertEkidMigrationBlobSet([...staged, descriptor])
  }
  const path = stagedBlobPath(args.root, manifest, descriptor)
  ensureEkidMigrationDirectory(dirname(path))
  const receivedBytes = appendEkidMigrationStagedChunk({
    channel: 'blob',
    path,
    offset: args.request.offset,
    bytes,
    byteLength: descriptor.byteLength
  })
  return {
    migrationId: args.request.migrationId,
    manifestSha256: args.request.manifestSha256,
    blobKind: descriptor.blobKind,
    key: descriptor.key,
    receivedBytes
  }
}

export function inspectEkidMigrationBlobUploads(
  manifest: EkidMigrationManifest,
  root: string
): EkidMigrationBlobUploadState[] | undefined {
  const uploads = stagedBlobDescriptors(root, manifest).map((descriptor) => ({
    ...descriptor,
    receivedBytes:
      inspectReceivedBlob(root, manifest, descriptor) === 'matching'
        ? descriptor.byteLength
        : ekidMigrationStagedFileSize(
            stagedBlobPath(root, manifest, descriptor),
            descriptor.byteLength
          )
  }))
  return uploads.length > 0 ? uploads : undefined
}

export function assertEkidMigrationBlobsReady(
  manifest: EkidMigrationManifest,
  root: string
): void {
  for (const upload of inspectEkidMigrationBlobUploads(manifest, root) ?? []) {
    const label = `${upload.blobKind}:${upload.key}`
    const finalStatus = inspectReceivedBlob(root, manifest, upload)
    if (finalStatus === 'conflict') {
      throw new Error(`ekid_migration_blob_destination_conflict:${label}`)
    }
    if (upload.receivedBytes !== upload.byteLength) {
      throw new Error(`ekid_migration_blob_incomplete:${label}`)
    }
    if (
      finalStatus !== 'matching' &&
      !ekidMigrationFileMatches(stagedBlobPath(root, manifest, upload), upload)
    ) {
      throw new Error(`ekid_migration_blob_digest_mismatch:${label}`)
    }
  }
}

/** Verified staged files; call after assertEkidMigrationBlobsReady in the same synchronous turn. */
export function stagedEkidMigrationBlobFiles(
  manifest: EkidMigrationManifest,
  root: string
): { descriptor: EkidMigrationBlobDescriptor; path: string }[] {
  return stagedBlobDescriptors(root, manifest).map((descriptor) => ({
    descriptor,
    path: stagedBlobPath(root, manifest, descriptor)
  }))
}

/** A blob's verified bytes, staged or already moved to received by an earlier commit attempt. */
export function readEkidMigrationBlob(
  manifest: EkidMigrationManifest,
  root: string,
  descriptor: EkidMigrationBlobDescriptor
): Buffer {
  for (const path of [
    stagedBlobPath(root, manifest, descriptor),
    getEkidMigrationReceivedBlobPath(root, manifest, descriptor)
  ]) {
    if (ekidMigrationFileMatches(path, descriptor)) {
      return readFileSync(path)
    }
  }
  throw new Error(`ekid_migration_blob_incomplete:${descriptor.blobKind}:${descriptor.key}`)
}

/** Reject missing or extra blobs, including leftovers from another capture. */
export function assertEkidMigrationBlobSetMatches(
  manifest: EkidMigrationManifest,
  root: string,
  expected: readonly EkidMigrationBlobDescriptor[]
): void {
  assertEkidMigrationBlobSet(expected)
  const wanted = new Map(expected.map((entry) => [ekidMigrationBlobIdentity(entry), entry]))
  const staged = stagedBlobDescriptors(root, manifest)
  const stagedIds = new Set(staged.map(ekidMigrationBlobIdentity))
  for (const descriptor of staged) {
    const match = wanted.get(ekidMigrationBlobIdentity(descriptor))
    if (!match || !sameEkidMigrationBlob(match, descriptor)) {
      throw blobSetMismatch(descriptor)
    }
  }
  for (const identity of receivedBlobIdentities(root, manifest)) {
    if (!wanted.has(identity)) {
      throw new Error('ekid_migration_blob_set_mismatch')
    }
  }
  for (const descriptor of expected) {
    // Previous commit attempts may have moved these bytes to received.
    if (
      !stagedIds.has(ekidMigrationBlobIdentity(descriptor)) &&
      inspectReceivedBlob(root, manifest, descriptor) !== 'matching'
    ) {
      throw blobSetMismatch(descriptor)
    }
  }
}

/** Call assertEkidMigrationBlobsReady in the same synchronous turn so no chunk can change verified bytes. */
export function commitEkidMigrationBlobs(manifest: EkidMigrationManifest, root: string): void {
  const directories = new Set<string>()
  for (const descriptor of stagedBlobDescriptors(root, manifest)) {
    const finalPath = getEkidMigrationReceivedBlobPath(root, manifest, descriptor)
    ensureEkidMigrationDirectory(dirname(finalPath))
    linkEkidMigrationStagedFile({
      stagedPath: stagedBlobPath(root, manifest, descriptor),
      finalPath,
      expected: descriptor,
      conflictError: `ekid_migration_blob_destination_conflict:${descriptor.blobKind}:${descriptor.key}`
    })
    directories.add(dirname(finalPath))
  }
  for (const directory of directories) {
    syncDirectoryDurablySync(directory)
  }
  removeEkidMigrationStagingDirectory(root, manifest)
}

/** Also remove blobs moved by a commit that never landed. */
export function abortEkidMigrationBlobs(manifest: EkidMigrationManifest, root: string): void {
  removeEkidMigrationStagingDirectory(root, manifest)
  rmSync(receivedBlobsDirectory(root, manifest), { recursive: true, force: true })
}

export function pruneEkidMigrationBlobStaging(
  stagedManifests: readonly EkidMigrationManifest[],
  committedMigrations: readonly EkidMigrationRequestIdentity[],
  root: string
): void {
  pruneEkidMigrationStagingDirectories(root, stagedManifests)
  pruneEkidMigrationKeyedDirectories(join(root, RECEIVED_DIRECTORY), [
    ...stagedManifests,
    ...committedMigrations
  ])
}

function blobSetMismatch(descriptor: EkidMigrationBlobDescriptor): Error {
  return new Error(`ekid_migration_blob_set_mismatch:${descriptor.blobKind}:${descriptor.key}`)
}

function receivedBlobIdentities(root: string, manifest: EkidMigrationManifest): string[] {
  const received = receivedBlobsDirectory(root, manifest)
  return EKID_MIGRATION_BLOB_KINDS.flatMap((blobKind) =>
    readDirectory(join(received, blobKind)).map((key) =>
      ekidMigrationBlobIdentity({ blobKind, key })
    )
  )
}

function stagedBlobDescriptors(
  root: string,
  manifest: EkidMigrationManifest
): EkidMigrationBlobDescriptor[] {
  const staging = ekidMigrationStagingDirectory(root, manifest)
  const descriptors: EkidMigrationBlobDescriptor[] = []
  for (const blobKind of EKID_MIGRATION_BLOB_KINDS) {
    for (const name of readDirectory(join(staging, blobKind))) {
      const match = STAGED_BLOB_NAME.exec(name)
      if (!match) {
        continue
      }
      try {
        descriptors.push(
          parseEkidMigrationBlobDescriptor({
            blobKind,
            key: match[1],
            sha256: match[2],
            byteLength: Number(match[3])
          })
        )
      } catch {
        // Foreign names cannot belong to the staged set.
      }
    }
  }
  return descriptors
}

function readDirectory(path: string): string[] {
  try {
    return readdirSync(path).sort()
  } catch {
    return []
  }
}

function inspectReceivedBlob(
  root: string,
  manifest: EkidMigrationManifest,
  descriptor: EkidMigrationBlobDescriptor
): 'absent' | 'matching' | 'conflict' {
  return inspectEkidMigrationFinalFile(
    getEkidMigrationReceivedBlobPath(root, manifest, descriptor),
    descriptor
  )
}

function receivedBlobsDirectory(root: string, manifest: EkidMigrationRequestIdentity): string {
  return join(root, RECEIVED_DIRECTORY, ekidMigrationStagingKey(manifest))
}

function stagedBlobPath(
  root: string,
  manifest: EkidMigrationManifest,
  descriptor: EkidMigrationBlobDescriptor
): string {
  return join(
    ekidMigrationStagingDirectory(root, manifest),
    descriptor.blobKind,
    `${descriptor.key}.${descriptor.sha256}.${descriptor.byteLength}.part`
  )
}
