import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'

/** Orca's own folders. They are only ever copied from, never opened or written. */
export type OrcaSetupLocation = {
  /** Electron's userData folder: profiles, chats and items. */
  userData: string
  /** The `.orca` folder in the home folder: bot homes. */
  home: string
}

export type OrcaSetupSource = OrcaSetupLocation & {
  /** Where the setup lived when Orca wrote it; the paths inside its data name this place. */
  recordedAs: OrcaSetupLocation
}

/** `off` skips the first-start setup; any other value is a folder holding `user-data` and `home`. */
export const ORCA_SETUP_SOURCE_ENV = 'EPSILONKIT_ORCA_SETUP'

export const ORCA_PROFILE_INDEX_FILE = 'orca-profile-index.json'

export function defaultOrcaSetupLocation(args: {
  homeDir: string
  platform: NodeJS.Platform
  env: NodeJS.ProcessEnv
}): OrcaSetupLocation {
  const { homeDir, platform, env } = args
  const appData =
    platform === 'darwin'
      ? join(homeDir, 'Library', 'Application Support')
      : platform === 'win32'
        ? env.APPDATA || join(homeDir, 'AppData', 'Roaming')
        : env.XDG_CONFIG_HOME || join(homeDir, '.config')
  return { userData: join(appData, 'orca'), home: join(homeDir, '.orca') }
}

/** The Orca setup to copy, or null when there is none or the caller turned the setup off. */
export function findOrcaSetup(args: {
  homeDir: string
  platform: NodeJS.Platform
  env: NodeJS.ProcessEnv
  targetUserData: string
}): OrcaSetupSource | null {
  const chosen = args.env[ORCA_SETUP_SOURCE_ENV]
  if (chosen === 'off') {
    return null
  }
  const recordedAs = defaultOrcaSetupLocation(args)
  const location = chosen
    ? { userData: resolve(chosen, 'user-data'), home: resolve(chosen, 'home') }
    : recordedAs
  if (resolve(location.userData) === resolve(args.targetUserData)) {
    return null
  }
  return existsSync(join(location.userData, ORCA_PROFILE_INDEX_FILE))
    ? { ...location, recordedAs }
    : null
}
