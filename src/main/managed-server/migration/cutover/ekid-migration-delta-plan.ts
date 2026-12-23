/** Subtract earlier migrations' currently retained rows/state; export only additions. Never merge overlapping old source copies over server-owned state. */
import type {
  EkidDeltaMovePreview,
  EkidDeltaMoveRow
} from '../../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'
import type {
  EkidMigrationCatalogPayload,
  EkidMigrationManifest
} from '../../../../shared/ekid-migration/ekid-migration-manifest'
import {
  isRetainedEkidMigrationSourceCutover,
  type EkidMigrationSourceCutover
} from '../../../../shared/ekid-migration/ekid-migration-source-cutover'

import type { SshTarget } from '../../../../shared/remote-runtime/ssh/ssh-types'
import type { Store } from '../../../persistence/loading-store/store'
import { collectEkidMigrationSourceCatalog } from '../../../persistence/migrating-ekid-catalog/source/catalog/ekid-source-catalog'
import { listEkidMigrationCutoverChainForTarget } from '../../../persistence/migrating-ekid-catalog/cutover-journals/ekid-migration-cutover-journal'
import {
  createEkidMigrationManifest,
  ekidMigrationCatalogIds,
  type EkidMigrationCatalogIds
} from '../../../persistence/migrating-ekid-catalog/source/catalog/ekid-migration-manifest-export'
import type { EkidMigrationSnapshotSource } from '../transfers/ekid-migration-snapshot-coordinator'
import { collectUntransferredDependentBlockers } from '../../../ssh/targets/ssh-target-ekid-dependents'
import type { EkidMigrationPreflightStore } from '../../../ssh/targets/ssh-target-ekid-preflight'

export type EkidDeltaSourceStore = EkidMigrationPreflightStore & EkidMigrationSnapshotSource

export function unfinishedEkidDelta(
  chain: readonly EkidMigrationSourceCutover[]
): EkidMigrationSourceCutover | null {
  const head = chain.at(-1)
  return head?.supersedesMigrationId &&
    head.phase !== 'source-retired' &&
    !isRetainedEkidMigrationSourceCutover(head)
    ? head
    : null
}

export function committedEkidMigrationChain(
  chain: readonly EkidMigrationSourceCutover[]
): EkidMigrationSourceCutover[] {
  return (unfinishedEkidDelta(chain) ? chain.slice(0, -1) : chain).filter(
    (cutover) => cutover.phase === 'destination-committed' || cutover.phase === 'source-retired'
  )
}

export function ekidDeltaSourceStore(
  store: Store,
  target: SshTarget,
  moved: readonly EkidMigrationSourceCutover[],
  /** Older interrupted deltas may still include server-owned groups. */
  journaled?: EkidMigrationManifest
): EkidDeltaSourceStore {
  const ids = ekidMigrationCatalogIds(moved.map((cutover) => cutover.manifest.payload))
  // Never move projects/groups already owned through earlier links.
  const linked = moved.flatMap((cutover) => cutover.linkedRepositoryIds ?? [])
  const linkedGroups = moved.flatMap((cutover) => cutover.linkedProjectGroupIds ?? [])
  const linkedFolders = moved.flatMap((cutover) => cutover.linkedFolderWorkspaceIds ?? [])
  // New rows reference server-owned groups; exporting retained copies could overwrite newer server edits.
  const serverGroups = new Set([...ids.projectGroupIds, ...linkedGroups])
  const exported = new Set(journaled?.payload.projectGroups.map((group) => group.id))
  return ekidSourceStoreWithout(
    store,
    target,
    {
      ...ids,
      repositoryIds: new Set([...ids.repositoryIds, ...linked]),
      folderWorkspaceIds: new Set([...ids.folderWorkspaceIds, ...linkedFolders]),
      projectGroupIds: serverGroups
    },
    moved.at(-1)?.destinationEnvironmentId,
    new Set([...serverGroups].filter((id) => !exported.has(id)))
  )
}

export function ekidSourceStoreWithout(
  store: Store,
  target: SshTarget,
  owned: EkidMigrationCatalogIds,
  destinationEnvironmentId: string | undefined,
  /** Groups the server's record wins for: never exported, even while a moving row sits in one. */
  serverGroupIds: ReadonlySet<string> = new Set()
): EkidDeltaSourceStore {
  const ownedNow = createEkidMigrationManifest(store, target, {
    destinationEnvironmentId,
    onlyCatalog: owned
  })
  const view = store.createEkidMigrationDeltaView(ownedNow)
  return {
    ...view,
    serverOwnedProjectGroupIds: serverGroupIds,
    getSshTarget: (id) => store.getSshTarget(id),
    getSshRemotePtyLeases: (id) => store.getSshRemotePtyLeases(id),
    readEkidMigrationSourceSnapshotChunk: (...args) =>
      store.readEkidMigrationSourceSnapshotChunk(...args)
  }
}

export type EkidDeltaMovePlan = EkidDeltaMovePreview & {
  manifest: EkidMigrationManifest
  moved: EkidMigrationSourceCutover[]
  head: EkidMigrationSourceCutover
  resumes: EkidMigrationSourceCutover | null
  source: EkidDeltaSourceStore
}

export function planEkidDeltaMove(
  userDataPath: string,
  store: Store,
  target: SshTarget,
  options: { migrationId?: string; now?: () => Date } = {}
): EkidDeltaMovePlan {
  const environmentId = target.ekidFence?.environmentId
  if (!environmentId || !target.ekidFence?.sourceChangedAt) {
    throw new Error('ekid_delta_not_changed')
  }
  const chain = listEkidMigrationCutoverChainForTarget(userDataPath, target.id)
  const resumes = unfinishedEkidDelta(chain)
  const moved = committedEkidMigrationChain(chain)
  const head = chain.at(resumes ? -2 : -1)
  if (
    !head ||
    !isRetainedEkidMigrationSourceCutover(head) ||
    moved.at(-1)?.migrationId !== head.migrationId
  ) {
    throw new Error('ekid_delta_no_retained_migration')
  }
  const source = ekidDeltaSourceStore(store, target, moved, resumes?.manifest)
  const manifest =
    resumes?.manifest ??
    createEkidMigrationManifest(source, target, {
      migrationId: options.migrationId,
      now: options.now,
      destinationEnvironmentId: environmentId
    })
  const current = collectEkidMigrationSourceCatalog(store, target)
  return {
    sshTargetId: target.id,
    environmentId,
    added: catalogRows(manifest.payload),
    notReflected: notReflected(
      current,
      moved.map((cutover) => cutover.manifest.payload)
    ),
    blockers: collectUntransferredDependentBlockers(source, manifest),
    manifest,
    moved,
    head,
    resumes,
    source
  }
}

function catalogRows(catalog: EkidMigrationCatalogPayload): EkidDeltaMoveRow[] {
  return [
    ...catalog.repositories.map((row) => ({
      kind: 'repository' as const,
      id: row.id,
      label: row.displayName
    })),
    ...catalog.folderWorkspaces.map((row) => ({
      kind: 'folder-workspace' as const,
      id: row.id,
      label: row.name
    })),
    ...catalog.projectGroups.map((row) => ({
      kind: 'project-group' as const,
      id: row.id,
      label: row.name
    }))
  ]
}

/** Rows earlier migrations moved that an older build has since changed or removed. */
function notReflected(
  current: EkidMigrationCatalogPayload,
  movedPayloads: readonly EkidMigrationCatalogPayload[]
): EkidDeltaMovePreview['notReflected'] {
  const latestMoved = new Map<string, { row: EkidDeltaMoveRow; identity: string }>()
  for (const payload of movedPayloads) {
    for (const row of catalogRows(payload)) {
      latestMoved.set(`${row.kind}:${row.id}`, { row, identity: identityOf(payload, row) })
    }
  }
  const currentByKey = new Map(
    catalogRows(current).map((row) => [`${row.kind}:${row.id}`, identityOf(current, row)])
  )
  const edited: EkidDeltaMoveRow[] = []
  const removed: EkidDeltaMoveRow[] = []
  for (const [key, moved] of latestMoved) {
    const identity = currentByKey.get(key)
    if (identity === undefined) {
      removed.push(moved.row)
    } else if (identity !== moved.identity) {
      edited.push(moved.row)
    }
  }
  return { edited, removed }
}

function identityOf(catalog: EkidMigrationCatalogPayload, row: EkidDeltaMoveRow): string {
  switch (row.kind) {
    case 'repository': {
      const repo = catalog.repositories.find((entry) => entry.id === row.id)
      return `${repo?.path}\0${repo?.displayName}`
    }
    case 'folder-workspace': {
      const folder = catalog.folderWorkspaces.find((entry) => entry.id === row.id)
      return `${folder?.folderPath}\0${folder?.name}`
    }
    case 'project-group':
      return catalog.projectGroups.find((entry) => entry.id === row.id)?.name ?? ''
  }
}
