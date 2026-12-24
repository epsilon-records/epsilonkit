import {
  cpSync,
  constants,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  renameSync,
  rmSync,
  symlinkSync
} from 'node:fs'
import { join } from 'node:path'
import { durableWriteTempPath, writeFileDurableSync } from '../filesystem/durable-file-write'
import {
  getOrcaProfileDirectory,
  getOrcaProfileStateDatabaseFile
} from '../orca-profiles/profile-storage-paths'
import { ensureProfileStateAuthorityMarker } from '../persistence/profile-state/database/profile-state-authority-marker'
import {
  openProfileStateDatabase,
  openWritableProfileStateDatabase
} from '../persistence/profile-state/database/profile-state-database'
import {
  importProfileStateJson,
  readProfileStateParsedSnapshot
} from '../persistence/profile-state/documents/profile-state-documents'
import { copyLiveDatabase } from './copy-live-database'
import { prepareImportedChats } from './imported-chats'
import { prepareImportedItems } from './imported-items'
import { toImportedProfileState, type ImportedProfileCounts } from './imported-profile-state'
import {
  COPIED_USER_DATA_FOLDERS,
  createPathRewrite,
  type PathRewrite
} from './orca-path-rewrite'
import {
  ORCA_PROFILE_INDEX_FILE,
  type OrcaSetupLocation,
  type OrcaSetupSource
} from './orca-setup-location'

export const ORCA_FIRST_START_REPORT_FILE = 'orca-first-start.json'
const STAGING_FOLDER = 'orca-first-start-staging'
const CHATS_FILE = 'agent-session-domain.db'
const ITEMS_FILE = 'bot-items.sqlite'
const ATTACHMENTS_FOLDER = 'agent-session-attachments'

export type OrcaFirstStartReport = ImportedProfileCounts & {
  version: 1
  finishedAt: number
  chats: number
  items: number
  botHomes: number
}

export type OrcaFirstStartResult =
  | { state: 'not-needed' }
  | { state: 'copied'; report: OrcaFirstStartReport }
  | { state: 'failed'; error: unknown }

type StoredProfile = Record<string, unknown> & { id: string }

/**
 * Fill an empty EpsilonKit from the Orca on this computer. Orca's files are only copied. All work
 * happens in a staging folder; the profile index moves last, so an interrupted run starts again.
 */
export function setUpFromOrcaOnFirstStart(args: {
  source: OrcaSetupSource | null
  target: OrcaSetupLocation
  workspaceDir: string
  now?: () => number
}): OrcaFirstStartResult {
  const { source, target } = args
  if (!source || existsSync(join(target.userData, ORCA_PROFILE_INDEX_FILE))) {
    return { state: 'not-needed' }
  }
  const staging = join(target.userData, STAGING_FOLDER)
  try {
    rmSync(staging, { recursive: true, force: true })
    mkdirSync(staging, { recursive: true, mode: 0o700 })
    const report = stageOrcaSetup({ ...args, source, staging, now: args.now ?? Date.now })
    placeStagedSetup(staging, target)
    return { state: 'copied', report }
  } catch (error) {
    return { state: 'failed', error }
  } finally {
    rmSync(staging, { recursive: true, force: true })
  }
}

function copyFolder(source: string, target: string): boolean {
  if (!existsSync(source)) {
    return false
  }
  cpSync(source, target, {
    recursive: true,
    mode: constants.COPYFILE_FICLONE,
    verbatimSymlinks: true
  })
  return true
}

/** Bot homes link to folders inside themselves by full path; a kept link would write into Orca's. */
function rewriteLinks(folder: string, rewrite: PathRewrite): void {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name)
    if (entry.isDirectory()) {
      rewriteLinks(path, rewrite)
    } else if (entry.isSymbolicLink()) {
      const linked = readlinkSync(path)
      if (rewrite(linked) !== linked) {
        rmSync(path)
        symlinkSync(rewrite(linked), path)
      }
    }
  }
}

function readOrcaProfileIndex(userData: string): {
  activeProfileId: string
  profiles: StoredProfile[]
  rest: Record<string, unknown>
} {
  const { activeProfileId, profiles, ...rest } = JSON.parse(
    readFileSync(join(userData, ORCA_PROFILE_INDEX_FILE), 'utf8')
  ) as { activeProfileId: string; profiles: StoredProfile[] } & Record<string, unknown>
  return { activeProfileId, profiles, rest }
}

function stageOrcaSetup(args: {
  source: OrcaSetupSource
  target: OrcaSetupLocation
  staging: string
  workspaceDir: string
  now: () => number
}): OrcaFirstStartReport {
  const { source, target, staging } = args
  const rewrite = createPathRewrite(source.recordedAs, target)
  const attachments = {
    from: join(source.recordedAs.userData, ATTACHMENTS_FOLDER),
    to: join(target.userData, ATTACHMENTS_FOLDER)
  }
  const userData = join(staging, 'user-data')
  const index = readOrcaProfileIndex(source.userData)
  const counts = new Map<string, ImportedProfileCounts>()
  for (const { id } of index.profiles) {
    if (existsSync(getOrcaProfileStateDatabaseFile(id, source.userData))) {
      counts.set(id, stageProfile({ ...args, id, userData, rewrite }))
    }
  }
  const activeCounts = counts.get(index.activeProfileId)
  if (!activeCounts) {
    throw new Error('This Orca is too old to copy. Update Orca, open it once and try again.')
  }

  let chats = 0
  if (existsSync(join(source.userData, CHATS_FILE))) {
    copyLiveDatabase(join(source.userData, CHATS_FILE), join(userData, CHATS_FILE))
    chats = prepareImportedChats(join(userData, CHATS_FILE), {
      rewrite,
      attachments,
      now: args.now()
    })
  }
  let items = 0
  if (existsSync(join(source.userData, ITEMS_FILE))) {
    copyLiveDatabase(join(source.userData, ITEMS_FILE), join(userData, ITEMS_FILE))
    items = prepareImportedItems(join(userData, ITEMS_FILE), attachments)
  }
  for (const folder of COPIED_USER_DATA_FOLDERS) {
    copyFolder(join(source.userData, folder), join(userData, folder))
  }
  const stagedBots = join(staging, 'bots')
  const hasBots = copyFolder(join(source.home, 'bots'), stagedBots)
  if (hasBots) {
    rewriteLinks(stagedBots, rewrite)
  }
  const botHomes = hasBots ? readdirSync(stagedBots).length : 0

  const report: OrcaFirstStartReport = {
    version: 1,
    finishedAt: args.now(),
    ...activeCounts,
    chats,
    items,
    botHomes
  }
  writeJson(join(userData, ORCA_FIRST_START_REPORT_FILE), report)
  writeJson(join(userData, ORCA_PROFILE_INDEX_FILE), {
    ...index.rest,
    activeProfileId: index.activeProfileId,
    // The Orca account sign-in stays with Orca.
    profiles: index.profiles
      .filter(({ id }) => counts.has(id))
      .map(({ cloud: _cloud, ...profile }) => ({ ...profile, kind: 'local' }))
  })
  return report
}

function stageProfile(args: {
  id: string
  source: OrcaSetupSource
  staging: string
  userData: string
  workspaceDir: string
  rewrite: PathRewrite
}): ImportedProfileCounts {
  const { id, source, staging, userData } = args
  const copy = join(staging, 'orca-copy', `${id}.db`)
  copyLiveDatabase(getOrcaProfileStateDatabaseFile(id, source.userData), copy)
  const opened = openProfileStateDatabase(copy, id)
  let orcaState: Record<string, unknown>
  try {
    orcaState = readProfileStateParsedSnapshot(opened.db).state
  } finally {
    opened.db.close()
  }
  const { state, counts } = toImportedProfileState(orcaState, args)
  mkdirSync(getOrcaProfileDirectory(id, userData), { recursive: true })
  const database = getOrcaProfileStateDatabaseFile(id, userData)
  const created = openWritableProfileStateDatabase(database, id)
  try {
    importProfileStateJson(created.db, JSON.stringify(state))
    created.db.pragma('wal_checkpoint(TRUNCATE)')
  } finally {
    created.db.close()
  }
  ensureProfileStateAuthorityMarker(database)
  return counts
}

function writeJson(path: string, value: unknown): void {
  writeFileDurableSync(durableWriteTempPath(path), path, `${JSON.stringify(value, null, 2)}\n`)
}

/** Nothing here belongs to a finished setup yet, so leftovers of an interrupted run are replaced. */
function placeStagedSetup(staging: string, target: OrcaSetupLocation): void {
  const stagedBots = join(staging, 'bots')
  if (existsSync(stagedBots)) {
    const bots = join(target.home, 'bots')
    mkdirSync(bots, { recursive: true, mode: 0o700 })
    for (const bot of readdirSync(stagedBots)) {
      replace(join(stagedBots, bot), join(bots, bot))
    }
  }
  const stagedUserData = join(staging, 'user-data')
  const entries = readdirSync(stagedUserData).filter((name) => name !== ORCA_PROFILE_INDEX_FILE)
  for (const name of [...entries, ORCA_PROFILE_INDEX_FILE]) {
    replace(join(stagedUserData, name), join(target.userData, name))
  }
}

function replace(staged: string, target: string): void {
  rmSync(target, { recursive: true, force: true })
  renameSync(staged, target)
}
