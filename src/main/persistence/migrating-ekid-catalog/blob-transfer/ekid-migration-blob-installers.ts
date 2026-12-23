// Validate blob contents before commit; install only advertised kinds after durable commit.
import { servesWslMovedPaneHistory } from '../../../ekid/migration/ekid-migration-wsl-destination'
import { readFileSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import type { EkidMigrationBlobKind } from '../../../../shared/ekid-migration/ekid-migration-blob-transfer'
import type { EkidMigrationManifest } from '../../../../shared/ekid-migration/ekid-migration-manifest'
import {
  EKID_MIGRATION_TERMINAL_RESTORE_HINTS_KEY,
  parseEkidMigrationTerminalRestoreHintsText,
  type EkidMigrationTerminalRestoreHint
} from '../../../../shared/ekid-migration/ekid-migration-terminal-restore-hints'
import { syncDirectoryDurablySync } from '../../../filesystem/durable-file-write'
import {
  getEkidMigrationReceivedBlobPath,
  stagedEkidMigrationBlobFiles
} from './ekid-migration-blob-staging'
import {
  ekidMigrationStagingKey,
  type EkidMigrationRequestIdentity
} from './ekid-migration-staged-file'
import {
  assertEkidMigrationShellHistoryValid,
  installEkidMigrationShellHistory
} from '../terminal-history/ekid-shell-history-installer'
import {
  assertEkidMigrationTerminalHistoryValid,
  installEkidMigrationTerminalHistory
} from '../terminal-history/ekid-terminal-history-installer'
import type {
  EkidTerminalRestoreHintPlacement,
  EkidTerminalRestoreHintStore
} from '../terminal-history/ekid-terminal-restore-hint-store'

type EkidMigrationStagedBlobFile = {
  key: string
  path: string
  manifest: EkidMigrationManifest
}

type EkidMigrationBlobContentCheck = (file: EkidMigrationStagedBlobFile) => void

const UTF8 = new TextDecoder('utf-8', { fatal: true })

const BLOB_CONTENT_CHECKS: Partial<Record<EkidMigrationBlobKind, EkidMigrationBlobContentCheck>> =
  {
    'terminal-restore-hints': ({ path }) => {
      parseEkidMigrationTerminalRestoreHintsText(decodeUtf8(readFileSync(path)))
    },
    'shell-history': ({ key, path, manifest }) => {
      assertEkidMigrationShellHistoryValid(key, path, manifest.payload)
    },
    'terminal-history': ({ key, path, manifest }) => {
      assertEkidMigrationTerminalHistoryValid(key, path, manifest)
    }
  }

/** Reject malformed content before commit while the source still owns everything. */
export function assertEkidMigrationBlobContentsValid(
  manifest: EkidMigrationManifest,
  root: string
): void {
  for (const { descriptor, path } of stagedEkidMigrationBlobFiles(manifest, root)) {
    const check = BLOB_CONTENT_CHECKS[descriptor.blobKind]
    if (!check) {
      continue
    }
    try {
      check({ key: descriptor.key, path, manifest })
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      throw new Error(`ekid_migration_blob_content_invalid:${descriptor.blobKind}:${reason}`)
    }
  }
}

export type EkidMigrationBlobInstall = {
  migration: EkidMigrationRequestIdentity
  root: string
  terminalRestoreHints: EkidTerminalRestoreHintStore
  /** This host's getHistoryRoot(). */
  shellHistoryRoot: string
  /** This host's `getDaemonHistoryDir()`, where its terminals' checkpoints live. */
  terminalHistoryRoot: string
  /** The shell binary a new pane on this host would actually run. */
  paneShellPath: () => string
  /** Defer without runtime evidence: shells surviving a restart could overwrite installed history. */
  worktreeHasLiveShells?: (worktreeId: string) => boolean
  deferredShellHistoryWorktreeIds: Set<string>
  paneWorktreeId: (paneKey: string) => string | null
  /** The workspace's folder on this host, or null when it is not here. */
  workspacePath: (worktreeId: string) => string | null
  now: number
}

/** Retain failed blobs for retry; installed-migration markers prevent consumed hints from reviving. */
export function installEkidMigrationReceivedBlobs(install: EkidMigrationBlobInstall): void {
  let firstError: unknown = null
  // Keep failures independent so other blob kinds can still install.
  for (const installKind of [
    installTerminalRestoreHints,
    installShellHistory,
    removeImportedAutomationRunHistory
  ]) {
    try {
      installKind(install)
    } catch (error) {
      firstError ??= error
    }
  }
  if (firstError !== null) {
    throw firstError
  }
}

// The durable commit already holds these runs; the blob only served that commit.
function removeImportedAutomationRunHistory(install: EkidMigrationBlobInstall): void {
  rmSync(
    getEkidMigrationReceivedBlobPath(install.root, install.migration, {
      blobKind: 'automation-run-history',
      key: 'migration'
    }),
    { force: true }
  )
}

/** A failure keeps the blob for the next install; callers serialize these so two never race on one blob. */
export async function installEkidMigrationReceivedTerminalHistory(
  install: EkidMigrationBlobInstall
): Promise<void> {
  // Only a WSL host advertises terminal history, so no other destination should hold any.
  if (!servesWslMovedPaneHistory()) {
    return
  }
  await installEkidMigrationTerminalHistory({
    migration: install.migration,
    root: install.root,
    historyRoot: install.terminalHistoryRoot,
    paneWorktreeId: install.paneWorktreeId,
    workspacePath: install.workspacePath,
    now: install.now
  })
}

function installShellHistory(install: EkidMigrationBlobInstall): void {
  if (!install.worktreeHasLiveShells) {
    return
  }
  installEkidMigrationShellHistory({
    migration: install.migration,
    root: install.root,
    historyRoot: install.shellHistoryRoot,
    paneShellPath: install.paneShellPath,
    worktreeHasLiveShells: install.worktreeHasLiveShells,
    deferredWorktreeIds: install.deferredShellHistoryWorktreeIds,
    now: install.now
  })
}

function installTerminalRestoreHints(install: EkidMigrationBlobInstall): void {
  const path = getEkidMigrationReceivedBlobPath(install.root, install.migration, {
    blobKind: 'terminal-restore-hints',
    key: EKID_MIGRATION_TERMINAL_RESTORE_HINTS_KEY
  })
  let bytes: Buffer
  try {
    bytes = readFileSync(path)
  } catch {
    return
  }
  const migrationKey = ekidMigrationStagingKey(install.migration)
  if (!install.terminalRestoreHints.hasInstalledMigration(migrationKey)) {
    try {
      const document = parseEkidMigrationTerminalRestoreHintsText(decodeUtf8(bytes))
      install.terminalRestoreHints.install(
        { migrationKey, migrationId: install.migration.migrationId },
        placeHints(document.hints, install.paneWorktreeId),
        install.now
      )
    } catch (error) {
      if (!isHintFormatError(error)) {
        throw error
      }
      // Pre-commit validation passed; damaged hints can only fall back to the default folder now.
      console.error(
        `[ekid-migration] dropped unreadable terminal restore hints for ${install.migration.migrationId}:`,
        error
      )
    }
  }
  rmSync(path, { force: true })
  syncDirectoryDurablySync(dirname(path))
}

// Drop hints whose panes have no worktree on this host.
function placeHints(
  hints: readonly EkidMigrationTerminalRestoreHint[],
  paneWorktreeId: (paneKey: string) => string | null
): EkidTerminalRestoreHintPlacement[] {
  return hints.flatMap((hint) => {
    const worktreeId = paneWorktreeId(hint.paneKey)
    return worktreeId ? [{ ...hint, worktreeId }] : []
  })
}

function decodeUtf8(bytes: Buffer): string {
  try {
    return UTF8.decode(bytes)
  } catch {
    throw new Error('ekid_migration_terminal_restore_hints_not_utf8')
  }
}

function isHintFormatError(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith('ekid_migration_terminal_restore_')
}
