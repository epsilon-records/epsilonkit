/** Read-only export preflight: catalog rows and representable dormant state can migrate; ownership, live leases and untransferred dependencies block. */
import { isLiveSshPtyLease } from '../../../shared/remote-runtime/ssh/ssh-types'
import type { Store } from '../../persistence/loading-store/store'
import type {
  EkidMigrationBlocker,
  EkidMigrationPreflight
} from '../../../shared/ekid-migration/ekid-migration-preflight'
import {
  createEkidMigrationManifest,
  type EkidMigrationExportStore
} from '../../persistence/migrating-ekid-catalog/source/catalog/ekid-migration-manifest-export'
import {
  collectTargetCatalogBlockers,
  resolveEkidPreflightTarget
} from './ssh-target-ekid-claims'
import { collectUntransferredDependentBlockers } from './ssh-target-ekid-dependents'
import {
  preservesEkidMigrationBridgedPanes,
  type EkidMigrationPaneLeasePredicate
} from '../migration-source/ekid-migration-bridged-panes'

export type EkidMigrationPreflightStore = EkidMigrationExportStore &
  Pick<
    Store,
    'getSshTarget' | 'getSshRemotePtyLeases' | 'inspectEkidMigrationUntransferredDependencies'
  >

/** `owner` passes the environment's own fence only when its migration journal is on disk. */
export function preflightEkidMigrationExport(
  store: EkidMigrationPreflightStore,
  targetId: string,
  owner?: { environmentId: string; recorded: boolean },
  /** COMPAT(legacy-relay-bridge): leases a bridged proof left running for the bridge. */
  bridgedPtyIds: readonly string[] = []
): EkidMigrationPreflight {
  const resolved = resolveEkidPreflightTarget(store, targetId, owner)
  if ('result' in resolved) {
    return resolved.result
  }
  const { target } = resolved
  const blockers: EkidMigrationBlocker[] = [...collectTargetCatalogBlockers(store, target)]
  const terminalLeases = store
    .getSshRemotePtyLeases(targetId)
    .filter((lease) => isLiveSshPtyLease(lease) && !bridgedPtyIds.includes(lease.ptyId))
    .map(({ ptyId, worktreeId, tabId, leafId, state, updatedAt }) => ({
      ptyId,
      worktreeId,
      tabId,
      leafId,
      state,
      updatedAt
    }))
  if (terminalLeases.length > 0) {
    // A relay PTY cannot move to ekid; its work must finish first.
    blockers.push({
      code: 'ekid_migration_direct_ssh_terminal_leases',
      category: 'live-or-unverifiable',
      terminalLeases
    })
  }
  blockers.push(
    ...collectUntransferredDependentBlockers(store, createEkidMigrationManifest(store, target))
  )
  return {
    targetId,
    targetLabel: target.label,
    claimable: !blockers.some(isBlockingEkidMigrationBlocker),
    blockers
  }
}

/** Confirmed Move anyway can leave saved state, but desktop drafts that cannot be left still block. */
export function leaveBehindClearsEkidMigrationBlockers(
  store: EkidMigrationPreflightStore & Pick<Store, 'createEkidMigrationLeaveBehindView'>,
  targetId: string,
  bridgedPtyIds: readonly string[] = [],
  isBridgedPaneLease?: EkidMigrationPaneLeasePredicate
): boolean {
  const view = store.createEkidMigrationLeaveBehindView(targetId)
  const preflight = preflightEkidMigrationExport(
    {
      ...view,
      getSshTarget: (id) => store.getSshTarget(id),
      getSshRemotePtyLeases: (id) => store.getSshRemotePtyLeases(id)
    },
    targetId,
    undefined,
    bridgedPtyIds
  )
  const target = store.getSshTarget(targetId)
  return (
    preflight.claimable &&
    target !== undefined &&
    preservesEkidMigrationBridgedPanes(
      createEkidMigrationManifest(view, target).payload,
      store.getSshRemotePtyLeases(targetId),
      bridgedPtyIds,
      isBridgedPaneLease
    )
  )
}

/** Only saved state blocks: a confirmed "Move anyway" may leave it on this desktop. */
export function onlyLeavableEkidMigrationBlockers(
  blockers: readonly EkidMigrationBlocker[]
): boolean {
  const blocking = blockers.filter(isBlockingEkidMigrationBlocker)
  return (
    blocking.length > 0 &&
    blocking.every((blocker) => blocker.code === 'ekid_migration_dependent_state')
  )
}

export function isBlockingEkidMigrationBlocker(blocker: EkidMigrationBlocker): boolean {
  return (
    blocker.category !== 'drainable-static-state' &&
    blocker.code !== 'ekid_migration_saved_port_forwards'
  )
}
