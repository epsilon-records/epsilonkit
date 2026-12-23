import { createHash, randomUUID } from 'node:crypto'

import {
  EKID_MIGRATION_MANIFEST_VERSION,
  parseEkidMigrationManifest
} from '../../../../../shared/ekid-migration/ekid-migration-manifest-validation'

import type {
  EkidMigrationCatalogPayload,
  EkidMigrationManifest
} from '../../../../../shared/ekid-migration/ekid-migration-manifest'

import {
  EKID_MIGRATION_BLOB_KIND_CONTRACTS,
  type EkidMigrationBlobDescriptor
} from '../../../../../shared/ekid-migration/ekid-migration-blob-transfer'

import {
  ekidMigrationAutomationRunHistoryBlob,
  serializeEkidMigrationAutomationRunHistory,
  withEkidMigrationAutomationRunHistory
} from '../../../../../shared/ekid-migration/ekid-migration-automation-run-history'

import type { SshTarget } from '../../../../../shared/remote-runtime/ssh/ssh-types'
import type { Store } from '../../../loading-store/store'
import { collectEkidMigrationSourceCatalog } from './ekid-source-catalog'
import { computeEkidMigrationManifestSha256 } from '../../../../ekid/migration/ekid-migration-manifest-digest'
import {
  IDENTITY_EKID_MIGRATION_PATH_REWRITER,
  rewriteEkidMigrationPayloadPaths,
  type EkidMigrationPathRewriter
} from '../../path-rewrite/ekid-migration-path-rewrite'

import {
  EKID_MIGRATION_MANIFEST_TOO_LARGE,
  describeOversizedEkidMigrationPayload
} from '../../../../managed-server/migration/catalog/ekid-migration-payload-capacity'

import { formatFileSize } from '../../../../../shared/text/format-bytes'

import { hasDormantState } from '../dormancy/ekid-migration-dormant-state'

export type EkidMigrationExportStore = Pick<
  Store,
  | 'collectEkidMigrationSourceDormantState'
  | 'getFolderWorkspaces'
  | 'getProjectGroups'
  | 'getRepos'
> & {
  /** Groups the server's record wins for: still read for row ownership, never exported. */
  serverOwnedProjectGroupIds?: ReadonlySet<string>
}

export type EkidMigrationManifestExportOptions = {
  migrationId?: string
  now?: () => Date
  destinationEnvironmentId?: string
  onlyCatalog?: EkidMigrationCatalogIds
  /** Maps source paths to destination paths before signing; identity for an SSH host. */
  rewrite?: EkidMigrationPathRewriter
  /** Re-export a journal written before run history moved out of the manifest, as it was signed. */
  inlineAutomationRuns?: boolean
}

export type EkidMigrationExportedBlob = {
  descriptor: EkidMigrationBlobDescriptor
  bytes: Buffer
}

export type EkidMigrationManifestExport = {
  manifest: EkidMigrationManifest
  /** The bytes of every blob the manifest names. */
  blobs: EkidMigrationExportedBlob[]
}

export function createEkidMigrationManifest(
  store: EkidMigrationExportStore,
  target: SshTarget,
  options: EkidMigrationManifestExportOptions = {}
): EkidMigrationManifest {
  return exportEkidMigrationManifest(store, target, options).manifest
}

export function exportEkidMigrationManifest(
  store: EkidMigrationExportStore,
  target: SshTarget,
  options: EkidMigrationManifestExportOptions = {}
): EkidMigrationManifestExport {
  const rewrite = options.rewrite ?? IDENTITY_EKID_MIGRATION_PATH_REWRITER
  const collected = restrictCatalog(
    collectEkidMigrationSourceCatalog(store, target),
    options.onlyCatalog
  )
  const serverOwned = store.serverOwnedProjectGroupIds
  const sourcePayload = serverOwned
    ? {
        ...collected,
        projectGroups: collected.projectGroups.filter((group) => !serverOwned.has(group.id))
      }
    : collected
  const source = {
    sshTargetId: target.id,
    sshTargetGeneration: target.generation ?? null,
    targetLabel: target.label
  }
  const dormantState = store.collectEkidMigrationSourceDormantState(
    source,
    sourcePayload,
    options.destinationEnvironmentId
  )
  // Select dormant state using source identities before rewriting destination paths.
  const rewritten = rewriteEkidMigrationPayloadPaths(
    { ...sourcePayload, ...(hasDormantState(dormantState) ? { dormantState } : {}) },
    rewrite
  )
  const { payload, runHistory } = options.inlineAutomationRuns
    ? { payload: rewritten, runHistory: null }
    : moveAutomationRunsToBlob(rewritten)
  const unsigned = {
    version: EKID_MIGRATION_MANIFEST_VERSION,
    migrationId: options.migrationId ?? randomUUID(),
    createdAt: (options.now ?? (() => new Date()))().toISOString(),
    source,
    payload,
    ...(options.destinationEnvironmentId
      ? { destinationEnvironmentId: options.destinationEnvironmentId }
      : {})
  }
  try {
    // Sign what the journal and the host read back: the parsed form (the parser keeps only the fields
    // it knows) of the JSON (a value with toJSON serializes differently), never the live objects.
    const { manifestSha256: _unsigned, ...normalized } = parseEkidMigrationManifest({
      ...JSON.parse(JSON.stringify(unsigned)),
      manifestSha256: UNSIGNED_DIGEST
    })
    if (runHistory) {
      // Refuse here what the destination's commit would refuse, while nothing is fenced.
      withEkidMigrationAutomationRunHistory(normalized, runHistory.bytes.toString('utf8'))
    }
    return {
      manifest: { ...normalized, manifestSha256: computeEkidMigrationManifestSha256(normalized) },
      blobs: runHistory ? [runHistory] : []
    }
  } catch (error) {
    if (error instanceof Error && error.message === EKID_MIGRATION_MANIFEST_TOO_LARGE) {
      throw new Error(describeOversizedEkidMigrationPayload(payload))
    }
    throw error
  }
}

/** Run history scales with every run ever kept, so it travels beside the manifest, never in it. */
function moveAutomationRunsToBlob(payload: EkidMigrationCatalogPayload): {
  payload: EkidMigrationCatalogPayload
  runHistory: EkidMigrationExportedBlob | null
} {
  if (!payload.dormantState?.automationRuns?.length) {
    return { payload, runHistory: null }
  }
  const { automationRuns, ...dormantState } = payload.dormantState
  // The JSON round trip matches what the manifest's own normalization keeps.
  const bytes = Buffer.from(
    serializeEkidMigrationAutomationRunHistory(JSON.parse(JSON.stringify(automationRuns))),
    'utf8'
  )
  const maxBytes = EKID_MIGRATION_BLOB_KIND_CONTRACTS['automation-run-history'].maxBytes
  if (bytes.length > maxBytes) {
    throw new Error(
      `This SSH host's automation run history is too large to move to its EpsilonKit server ` +
        `(${formatFileSize(bytes.length, 'up')}, limit ${formatFileSize(maxBytes, 'down')}). ` +
        `Delete automations you no longer need from this host's projects; their run history goes ` +
        `with them. Then reconnect. ` +
        `(ekid_migration_automation_run_history_too_large)`
    )
  }
  const ref = { sha256: createHash('sha256').update(bytes).digest('hex'), byteLength: bytes.length }
  return {
    payload: {
      ...payload,
      dormantState: { ...dormantState, automationRunHistory: ref }
    },
    runHistory: { descriptor: ekidMigrationAutomationRunHistoryBlob(ref), bytes }
  }
}

const UNSIGNED_DIGEST = '0'.repeat(64)

export type EkidMigrationCatalogIds = {
  repositoryIds: ReadonlySet<string>
  folderWorkspaceIds: ReadonlySet<string>
  projectGroupIds: ReadonlySet<string>
}

export function ekidMigrationCatalogIds(
  payloads: readonly EkidMigrationCatalogPayload[]
): EkidMigrationCatalogIds {
  return {
    repositoryIds: new Set(payloads.flatMap((p) => p.repositories.map((row) => row.id))),
    folderWorkspaceIds: new Set(payloads.flatMap((p) => p.folderWorkspaces.map((row) => row.id))),
    projectGroupIds: new Set(payloads.flatMap((p) => p.projectGroups.map((row) => row.id)))
  }
}

function restrictCatalog(
  payload: EkidMigrationCatalogPayload,
  ids: EkidMigrationCatalogIds | undefined
): EkidMigrationCatalogPayload {
  if (!ids) {
    return payload
  }
  return {
    repositories: payload.repositories.filter((row) => ids.repositoryIds.has(row.id)),
    folderWorkspaces: payload.folderWorkspaces.filter((row) => ids.folderWorkspaceIds.has(row.id)),
    projectGroups: payload.projectGroups.filter((row) => ids.projectGroupIds.has(row.id))
  }
}
