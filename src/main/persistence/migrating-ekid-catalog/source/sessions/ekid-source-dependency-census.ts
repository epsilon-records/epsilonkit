import type { EkidMigrationManifest } from '../../../../../shared/ekid-migration/ekid-migration-manifest'
import {
  EKID_MIGRATION_DEPENDENCY_KINDS,
  type EkidMigrationDependencyKind
} from '../../../../../shared/ekid-migration/ekid-migration-preflight'
import type { PersistedState } from '../../../../../shared/epsilonkit-profiles/persisted-state-types'
import type { TerminalScrollbackSnapshotStorage } from '../../../../pty/scrollback/terminal-scrollback-snapshots'
import {
  inspectEkidMigrationSourceSessions,
  type EkidMigrationSourceSessionInspection
} from './ekid-source-session-dependencies'
import {
  collectEkidMigrationSourceDormantState,
  ekidMigrationLeavesBehind
} from '../dormancy/ekid-source-dormant-state'
import {
  createEkidMigrationSourceScope,
  ekidMigrationOwnerMatchesScope,
  ekidMigrationPartitionScope,
  type EkidMigrationSourceScope
} from '../catalog/ekid-source-scope'
import { paneBelongsToTabs } from '../../../../../shared/workspace-session/workspace-session-pane-ownership'

export type EkidMigrationSourceDependencyCensus = {
  totalCount: number
  counts: Record<EkidMigrationDependencyKind, number>
  /** Blocker names and remedies where available. */
  names?: Partial<Record<EkidMigrationDependencyKind, string[]>>
}

export function collectEkidMigrationUntransferredDependencyCensus(
  state: PersistedState,
  manifest: EkidMigrationManifest,
  storage?: TerminalScrollbackSnapshotStorage
): EkidMigrationSourceDependencyCensus {
  const scope = createEkidMigrationSourceScope({
    source: manifest.source,
    catalog: manifest.payload,
    repos: state.repos
  })
  const sessions = inspectEkidMigrationSourceSessions(state, {
    hostId: scope.hostId,
    ownerMatches: (ownerKey, partitionHostId) =>
      ekidMigrationOwnerMatchesScope(
        ownerKey,
        ekidMigrationPartitionScope(scope, partitionHostId)
      )
  })
  const dormant = collectEkidMigrationSourceDormantState(
    state,
    manifest.source,
    manifest.payload,
    storage,
    manifest.destinationEnvironmentId
  )
  const counts: Record<EkidMigrationDependencyKind, number> = {
    ...dormant.blockedCounts,
    'terminal-lease': state.sshRemotePtyLeases.filter(
      (lease) => lease.targetId === scope.targetId && lease.state !== 'terminated'
    ).length,
    // Retained recoveries can stay behind; the terminal gate still requires exit.
    'terminal-recovery': ekidMigrationLeavesBehind(state, scope.targetId)
      ? 0
      : countTerminalRecoveryState(state, scope, sessions)
  }
  return {
    counts,
    totalCount: EKID_MIGRATION_DEPENDENCY_KINDS.reduce((total, kind) => total + counts[kind], 0),
    names: {
      ...(dormant.blockedSessionItems.length > 0
        ? { 'workspace-session': dormant.blockedSessionItems }
        : {}),
      ...(dormant.runningAutomationItems.length > 0
        ? { 'automation-run': dormant.runningAutomationItems }
        : {})
    }
  }
}

// The terminal gate proves recovery leases exited; hook aliases add no independent terminal ownership.
function countTerminalRecoveryState(
  state: PersistedState,
  scope: EkidMigrationSourceScope,
  sessions: EkidMigrationSourceSessionInspection
): number {
  return state.migrationUnsupportedPtyEntries.filter(
    (entry) =>
      ekidMigrationOwnerMatchesScope(entry.worktreeId, scope) ||
      (entry.tabId ? sessions.tabIds.has(entry.tabId) : false) ||
      sessions.ptyIds.has(entry.ptyId) ||
      (entry.paneKey ? paneBelongsToTabs(entry.paneKey, sessions.tabIds) : false)
  ).length
}
