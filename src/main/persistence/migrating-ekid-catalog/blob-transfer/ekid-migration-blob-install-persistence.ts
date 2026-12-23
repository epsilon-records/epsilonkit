import { EKID_MIGRATION_BLOB_KIND_CONTRACTS } from '../../../../shared/ekid-migration/ekid-migration-blob-transfer'
import type { EkidMigrationManifest } from '../../../../shared/ekid-migration/ekid-migration-manifest'
import type { PersistedState } from '../../../../shared/epsilonkit-profiles/persisted-state-types'
import { resolveTerminalWorkspacePath } from '../../../../shared/shell/launch/terminal-startup-cwd'
import { parsePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import { getDaemonHistoryDir } from '../../../daemon/launch/daemon-launch-paths'
import { getHistoryRoot } from '../../../pty/history/terminal-history-paths'
import type { StoreRuntimeState } from '../../loading-store/store-runtime-state'
import {
  findEkidMigrationImportReceipt,
  isEkidMigrationCommitDurable
} from '../catalog-commit/ekid-catalog-receipt-ledger'
import {
  installEkidMigrationReceivedBlobs,
  installEkidMigrationReceivedTerminalHistory,
  type EkidMigrationBlobInstall
} from './ekid-migration-blob-installers'
import { listEkidMigrationReceivedBlobNames } from './ekid-migration-blob-staging'
import {
  ekidMigrationStagingKey,
  type EkidMigrationRequestIdentity
} from './ekid-migration-staged-file'

type EkidMigrationBlobInstallRuntime = Pick<
  StoreRuntimeState,
  | 'state'
  | 'ekidMigrationBlobRoot'
  | 'ekidTerminalRestoreHints'
  | 'paneShellPath'
  | 'deferredShellHistoryWorktreeIds'
  | 'writeGeneration'
  | 'lastDurableWriteGeneration'
  | 'ekidMigrationCommitWriteGenerations'
>

type ClockOptions = { now?: () => Date }
type InstallOptions = ClockOptions & {
  /** Defer history installation while shells run in its worktree. */
  worktreeHasLiveShells?: (worktreeId: string) => boolean
}

const ekidMigrationBlobInstallContext = Symbol('EkidMigrationBlobInstallPersistence')
type EkidMigrationBlobInstallContext = {
  runtime: EkidMigrationBlobInstallRuntime
  /** One terminal-history install at a time, so two never race on a blob; it never rejects. */
  terminalHistoryInstalls: Promise<void>
  /** Migrations queued but not started: a repeated trigger (state polls) adds no second install. */
  queuedTerminalHistory: Set<string>
}

export class EkidMigrationBlobInstallPersistence {
  readonly [ekidMigrationBlobInstallContext]: EkidMigrationBlobInstallContext

  constructor(runtime: EkidMigrationBlobInstallRuntime) {
    this[ekidMigrationBlobInstallContext] = {
      runtime,
      terminalHistoryInstalls: Promise.resolve(),
      queuedTerminalHistory: new Set()
    }
  }

  /** Settles once every terminal-history install queued so far has finished or failed. */
  whenEkidMigrationTerminalHistoryInstalled(): Promise<void> {
    return this[ekidMigrationBlobInstallContext].terminalHistoryInstalls
  }

  /** Wait for durable commit or a restart could lose both the catalog and its consumed blobs. */
  installEkidMigrationReceivedBlobs(
    manifest: EkidMigrationManifest,
    options: InstallOptions = {}
  ): void {
    const receipt = findEkidMigrationImportReceipt(
      this[ekidMigrationBlobInstallContext].runtime.state,
      manifest
    )
    if (receipt?.manifestSha256 !== manifest.manifestSha256) {
      return
    }
    installCommitted(this[ekidMigrationBlobInstallContext], manifest, options)
  }

  /** Recover interrupted installs; disk-loaded receipts already prove durability. */
  installPendingEkidMigrationReceivedBlobs(options: InstallOptions = {}): void {
    const context = this[ekidMigrationBlobInstallContext]
    const { runtime } = context
    for (const receipt of [
      ...(runtime.state.ekidMigrationImportReceipts ?? []),
      ...(runtime.state.ekidMigrationEvictedReceipts ?? [])
    ]) {
      try {
        installCommitted(context, receipt, options)
      } catch (error) {
        console.error(
          `[ekid-migration] installing received blobs for ${receipt.migrationId} failed:`,
          error
        )
      }
    }
  }

  /** Only the runtime installs pending shell history. */
  hasPendingEkidMigrationShellHistory(): boolean {
    const { runtime } = this[ekidMigrationBlobInstallContext]
    return [
      ...(runtime.state.ekidMigrationImportReceipts ?? []),
      ...(runtime.state.ekidMigrationEvictedReceipts ?? [])
    ].some((receipt) =>
      listEkidMigrationReceivedBlobNames(
        runtime.ekidMigrationBlobRoot,
        receipt,
        'shell-history'
      ).some((key) => EKID_MIGRATION_BLOB_KIND_CONTRACTS['shell-history'].key.test(key))
    )
  }

  installDeferredEkidMigrationShellHistory(
    worktreeId: string,
    options: InstallOptions = {}
  ): void {
    const { runtime } = this[ekidMigrationBlobInstallContext]
    if (runtime.deferredShellHistoryWorktreeIds.has(worktreeId)) {
      this.installPendingEkidMigrationReceivedBlobs(options)
    }
  }

  /** Read without consuming. */
  peekEkidMigrationTerminalRestoreHint(
    paneKey: string,
    worktreeId: string,
    options: ClockOptions = {}
  ): string | null {
    return this[ekidMigrationBlobInstallContext].runtime.ekidTerminalRestoreHints.peek(
      paneKey,
      worktreeId,
      clock(options)
    )
  }

  /** Consume after spawn, even if it used a different cwd. */
  consumeEkidMigrationTerminalRestoreHint(paneKey: string, options: ClockOptions = {}): void {
    this[ekidMigrationBlobInstallContext].runtime.ekidTerminalRestoreHints.consume(
      paneKey,
      clock(options)
    )
  }
}

function installCommitted(
  context: EkidMigrationBlobInstallContext,
  migration: EkidMigrationRequestIdentity,
  options: InstallOptions
): void {
  if (!isEkidMigrationCommitDurable(context.runtime, migration)) {
    return
  }
  const install = blobInstall(context.runtime, migration, options)
  queueTerminalHistoryInstall(context, install)
  installEkidMigrationReceivedBlobs(install)
}

function queueTerminalHistoryInstall(
  context: EkidMigrationBlobInstallContext,
  install: EkidMigrationBlobInstall
): void {
  const key = ekidMigrationStagingKey(install.migration)
  if (context.queuedTerminalHistory.has(key)) {
    return
  }
  context.queuedTerminalHistory.add(key)
  context.terminalHistoryInstalls = context.terminalHistoryInstalls.then(async () => {
    context.queuedTerminalHistory.delete(key)
    try {
      await installEkidMigrationReceivedTerminalHistory(install)
    } catch (error) {
      console.error(
        `[ekid-migration] installing terminal history for ${install.migration.migrationId} failed:`,
        error
      )
    }
  })
}

function blobInstall(
  runtime: EkidMigrationBlobInstallRuntime,
  migration: EkidMigrationRequestIdentity,
  options: InstallOptions
): EkidMigrationBlobInstall {
  return {
    migration,
    root: runtime.ekidMigrationBlobRoot,
    terminalRestoreHints: runtime.ekidTerminalRestoreHints,
    shellHistoryRoot: getHistoryRoot(),
    terminalHistoryRoot: getDaemonHistoryDir(),
    paneShellPath: () => runtime.paneShellPath(runtime.state.settings?.terminalDefaultShell),
    worktreeHasLiveShells: options.worktreeHasLiveShells,
    deferredShellHistoryWorktreeIds: runtime.deferredShellHistoryWorktreeIds,
    paneWorktreeId: (paneKey) => findPaneWorktreeId(runtime.state, paneKey),
    workspacePath: (worktreeId) => findWorkspacePath(runtime.state, worktreeId),
    now: clock(options)
  }
}

function clock(options: ClockOptions): number {
  return (options.now ?? (() => new Date()))().getTime()
}

// Same root a new terminal in this workspace opens at.
function findWorkspacePath(state: PersistedState, worktreeId: string): string | null {
  return resolveTerminalWorkspacePath(
    worktreeId,
    (id) => state.folderWorkspaces.find((folder) => folder.id === id)?.folderPath
  )
}

// The commit merged the moved session in with its worktree ids unchanged.
function findPaneWorktreeId(state: PersistedState, paneKey: string): string | null {
  const tabId = parsePaneKey(paneKey)?.tabId
  if (!tabId) {
    return null
  }
  const sessions = [state.workspaceSession, ...Object.values(state.workspaceSessionsByHostId ?? {})]
  for (const session of sessions) {
    for (const [worktreeId, tabs] of Object.entries(session?.tabsByWorktree ?? {})) {
      if (tabs.some((tab) => tab.id === tabId)) {
        return worktreeId
      }
    }
  }
  return null
}
