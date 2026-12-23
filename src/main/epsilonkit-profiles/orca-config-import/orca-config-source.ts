import { readdir, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { openProfileStateDatabaseReadOnly } from '../../persistence/profile-state/database/profile-state-database'
import { readProfileStateSnapshot } from '../../persistence/profile-state/documents/profile-state-documents'
import { parseProfileStateRoot } from '../../persistence/profile-state/documents/profile-state-document-validation'

const PROFILE_STATE_DATABASE_FILE_NAME = 'profile-state.db'
const PROFILE_INDEX_FILE_NAMES = [
  'orca-profile-index.json',
  'epsilonkit-profile-index.json'
] as const
const LEGACY_STATE_FILE_NAMES = ['orca-data.json', 'epsilonkit-data.json'] as const
const DEFAULT_PROFILE_ID = 'local-default'
const EXPORT_PATTERN = /^profile-state\.db\.sqlite-export\.(\d+)\.json$/

/** Best-effort platform path for an Orca install; used only to seed the folder picker. */
export function defaultOrcaDataDirectory(
  platform: NodeJS.Platform = process.platform,
  home = homedir(),
  env: NodeJS.ProcessEnv = process.env
): string {
  if (platform === 'darwin') {
    return join(home, 'Library', 'Application Support', 'orca')
  }
  if (platform === 'win32') {
    return join(env.APPDATA ?? join(home, 'AppData', 'Roaming'), 'orca')
  }
  return join(env.XDG_CONFIG_HOME ?? join(home, '.config'), 'orca')
}

export type OrcaConfigSnapshot = {
  settings: Record<string, unknown>
  ui: Record<string, unknown>
  kind: 'sqlite' | 'json' | 'legacy-json'
}

export class OrcaConfigSourceError extends Error {
  readonly code = 'orca_config_source' as const

  constructor(message: string) {
    super(message)
    this.name = 'OrcaConfigSourceError'
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

/** Read only the settings and ui members; credentials and content domains are never touched. */
function snapshotFromStateJson(
  rawJson: string,
  kind: OrcaConfigSnapshot['kind']
): OrcaConfigSnapshot {
  let parsed: Record<string, unknown>
  try {
    parsed = parseProfileStateRoot(rawJson)
  } catch {
    // A hand-made or partial export may not carry every validated domain; still read the two we need.
    const fallback: unknown = JSON.parse(rawJson)
    if (!isRecord(fallback)) {
      throw new OrcaConfigSourceError('The selected file is not a profile state object.')
    }
    parsed = fallback
  }
  return {
    settings: isRecord(parsed.settings) ? parsed.settings : {},
    ui: isRecord(parsed.ui) ? parsed.ui : {},
    kind
  }
}

function readProfileStateDatabase(databasePath: string, profileId: string): OrcaConfigSnapshot {
  const opened = openProfileStateDatabaseReadOnly(databasePath, profileId)
  try {
    return snapshotFromStateJson(readProfileStateSnapshot(opened.db).json, 'sqlite')
  } finally {
    opened.db.close()
  }
}

async function readProfileIdFromIndex(directory: string): Promise<string> {
  for (const name of PROFILE_INDEX_FILE_NAMES) {
    const path = join(directory, name)
    if (!(await pathExists(path))) {
      continue
    }
    try {
      const parsed: unknown = JSON.parse(await readFile(path, 'utf8'))
      if (isRecord(parsed) && typeof parsed.activeProfileId === 'string') {
        return parsed.activeProfileId
      }
    } catch {
      // A damaged index is not itself the configuration; fall through to the default profile.
    }
  }
  return DEFAULT_PROFILE_ID
}

async function newestExportPath(profileDirectory: string): Promise<string | null> {
  if (!(await pathExists(profileDirectory))) {
    return null
  }
  let best: { revision: number; path: string } | null = null
  for (const name of await readdir(profileDirectory)) {
    const match = EXPORT_PATTERN.exec(name)
    if (!match) {
      continue
    }
    const revision = Number(match[1])
    if (!Number.isSafeInteger(revision)) {
      continue
    }
    if (!best || revision > best.revision) {
      best = { revision, path: join(profileDirectory, name) }
    }
  }
  return best?.path ?? null
}

async function readDirectorySource(directory: string): Promise<OrcaConfigSnapshot> {
  const profileId = await readProfileIdFromIndex(directory)
  const candidates = [join(directory, 'profiles', profileId), directory]
  let profileDirectory: string | null = null
  for (const candidate of candidates) {
    if (await pathExists(candidate)) {
      profileDirectory = candidate
      break
    }
  }
  if (!profileDirectory) {
    throw new OrcaConfigSourceError('No profiles folder was found in the chosen Orca data folder.')
  }
  const databasePath = join(profileDirectory, PROFILE_STATE_DATABASE_FILE_NAME)
  if (await pathExists(databasePath)) {
    return readProfileStateDatabase(databasePath, profileId)
  }
  for (const name of LEGACY_STATE_FILE_NAMES) {
    const legacyPath = join(profileDirectory, name)
    if (await pathExists(legacyPath)) {
      return snapshotFromStateJson(await readFile(legacyPath, 'utf8'), 'legacy-json')
    }
  }
  const exportPath = await newestExportPath(profileDirectory)
  if (exportPath) {
    return snapshotFromStateJson(await readFile(exportPath, 'utf8'), 'json')
  }
  throw new OrcaConfigSourceError(
    'The chosen folder holds no Orca profile state (profile-state.db, orca-data.json or an export).'
  )
}

/**
 * Read an Orca configuration snapshot from a folder (or one state JSON file). Never reads credential
 * files: only the profile state's settings/ui domains or an explicit state JSON are parsed.
 */
export async function readOrcaConfigSnapshot(sourcePath: string): Promise<OrcaConfigSnapshot> {
  const info = await stat(sourcePath)
  if (info.isFile()) {
    if (!sourcePath.toLowerCase().endsWith('.json')) {
      throw new OrcaConfigSourceError('Choose an Orca data folder, or a profile state JSON file.')
    }
    return snapshotFromStateJson(await readFile(sourcePath, 'utf8'), 'json')
  }
  return readDirectorySource(sourcePath)
}

export function orcaConfigSourceLabel(sourcePath: string): string {
  return basename(sourcePath) || sourcePath
}
