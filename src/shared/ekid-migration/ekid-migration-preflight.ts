import type { FolderWorkspace } from '../folder-workspaces/folder-workspace-types'
import type { Repo } from '../repository/repo-types'
import type { SavedPortForward, SshRemotePtyLease } from '../remote-runtime/ssh/ssh-types'

export const EKID_MIGRATION_DEPENDENCY_KINDS = [
  'saved-port-forward',
  'terminal-lease',
  'terminal-recovery',
  'workspace-session',
  'worktree-metadata',
  'worktree-lineage',
  'workspace-lineage',
  'sparse-preset',
  'retired-worktree-name',
  'automation',
  'automation-run',
  'mobile-tab-selection',
  'ui-routing'
] as const

export type EkidMigrationDependencyKind = (typeof EKID_MIGRATION_DEPENDENCY_KINDS)[number]

export type EkidMigrationDependency = {
  kind: EkidMigrationDependencyKind
  count: number
  /** A bounded sample of what holds the reference, so the user can find and clear it. */
  names?: string[]
}

export type EkidMigrationRepository = Pick<Repo, 'id' | 'path' | 'displayName' | 'kind'>
export type EkidMigrationFolderWorkspace = Pick<FolderWorkspace, 'id' | 'name' | 'folderPath'>
export type EkidMigrationTerminalLease = Pick<
  SshRemotePtyLease,
  'ptyId' | 'worktreeId' | 'tabId' | 'leafId' | 'state' | 'updatedAt'
>

export type EkidMigrationBlocker =
  | {
      code: 'ekid_migration_target_not_found'
      category: 'registration'
    }
  | {
      code: 'ekid_migration_target_owned'
      category: 'exclusive-ownership'
      holder:
        | { kind: 'runtime'; runtimeId: string }
        | { kind: 'managed-server'; environmentId: string }
    }
  | {
      /** Owned by the asking environment, but no durable record of why. */
      code: 'ekid_migration_owner_unrecorded'
      category: 'exclusive-ownership'
    }
  | {
      code: 'ekid_migration_direct_ssh_repositories'
      category: 'drainable-static-state'
      repositories: EkidMigrationRepository[]
    }
  | {
      code: 'ekid_migration_direct_ssh_folder_workspaces'
      category: 'drainable-static-state'
      folderWorkspaces: EkidMigrationFolderWorkspace[]
    }
  | {
      code: 'ekid_migration_direct_ssh_terminal_leases'
      category: 'live-or-unverifiable'
      terminalLeases: EkidMigrationTerminalLease[]
    }
  | {
      code: 'ekid_migration_saved_port_forwards'
      category: 'client-owned-state'
      portForwards: SavedPortForward[]
    }
  | {
      code: 'ekid_migration_dependent_state'
      category: 'client-owned-state'
      dependencies: EkidMigrationDependency[]
    }
  | {
      code: 'ekid_migration_dependency_unverifiable'
      category: 'live-or-unverifiable'
      sources: EkidMigrationDependencyKind[]
    }

export type EkidMigrationPreflight = {
  targetId: string
  targetLabel: string | null
  claimable: boolean
  blockers: EkidMigrationBlocker[]
}
