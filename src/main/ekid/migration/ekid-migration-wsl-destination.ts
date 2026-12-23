// In-place WSL moves require the desktop-launched ekid in the source distro to own the unchanged paths.
import type { EkidMigrationManifestSource } from '../../../shared/ekid-migration/ekid-migration-manifest'
import { isEkidMigrationLocalWslSource } from '../../../shared/ekid-migration/ekid-migration-source-kind'
import { isWslHostEkidProcess } from '../../wsl/filesystem/wsl-guest-windows-drive-path'
import { EKID_WSL_DISTRO_GUID_ENV } from '../../../shared/remote-runtime/serve-supervisor/ekid-server-launch-env'

export const EKID_MIGRATION_SOURCE_NOT_THIS_HOST = 'ekid_migration_source_not_this_host'

export function servesLocalWslMigrationSource(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform
): boolean {
  return isWslHostEkidProcess(env, platform)
}

// E2E hosts stand in for a WSL host's ekid; a real one is identified by isWslHostEkidProcess.
export const ORCA_E2E_WSL_MOVE_DESTINATION_ENV = 'ORCA_E2E_WSL_MOVE_DESTINATION'

/**
 * Whether this host is a WSL move's destination: it installs moved panes' terminal history and
 * serves their stored scrollback. Every other host keeps that wire surface off.
 */
export function servesWslMovedPaneHistory(env: NodeJS.ProcessEnv = process.env): boolean {
  return isWslHostEkidProcess(env) || env[ORCA_E2E_WSL_MOVE_DESTINATION_ENV] === '1'
}

export function assertEkidMigrationSourceServedHere(
  source: EkidMigrationManifestSource,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform
): void {
  if (!isEkidMigrationLocalWslSource(source)) {
    return
  }
  // WSL distro names and their UNC forms are case-insensitive.
  const distro = env.WSL_DISTRO_NAME?.trim().toLowerCase()
  if (!servesLocalWslMigrationSource(env, platform) || distro !== source.distro.toLowerCase()) {
    throw new Error(EKID_MIGRATION_SOURCE_NOT_THIS_HOST)
  }
  // Re-registering a distro reuses its name, not its files; require its registry ID when supplied.
  const guid = env[EKID_WSL_DISTRO_GUID_ENV]?.trim().toLowerCase()
  if (source.distroGuid !== undefined && guid !== source.distroGuid.toLowerCase()) {
    throw new Error(EKID_MIGRATION_SOURCE_NOT_THIS_HOST)
  }
}
