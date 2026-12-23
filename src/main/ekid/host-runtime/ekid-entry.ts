import process from 'node:process'
import { startBackendCore } from '../../backend/core-runtime'
import { resolveUserDataPath } from './ekid-app-paths'
import { prepareEkidCliLauncher } from '../serve-startup/ekid-cli-launcher'
import { installEkidHostAdapters, runEkidQuitHandlers } from './ekid-host-adapters'
import { prepareEkidSecretStoreAndMigrate } from '../credentials/ekid-secret-store-startup'
import type { EkidHandle, EkidOptions } from '../serve-startup/ekid-start-contract'
import { stampRuntimeSourceEnv } from '../../../shared/remote-runtime/host-catalog/runtime-source-env'
import { ORCA_SERVE_SUPERVISED_ENV } from '../../../shared/remote-runtime/serve-supervisor/serve-supervised-terminal-durability'
import { trackManagedProviderRelayOwnership } from '../../provider-relay/provider-relay-ownership'

/** Resolve after transport readiness publishes the desktop-compatible serve payload. */
export async function startEkid(options: EkidOptions = {}): Promise<EkidHandle> {
  installEkidHostAdapters()
  trackManagedProviderRelayOwnership()
  // Worker-row writers read the boot id synchronously; prime it before any worker starts.
  void import('../../system/system-boot').then(({ readSystemBootId }) => readSystemBootId())
  // Inherited terminal identity must not fence ekid’s CLI children to the launching desktop.
  stampRuntimeSourceEnv(process.env, null)
  const userDataPath = resolveUserDataPath()
  // Override inherited data roots so CLI-shared Codex homes resolve on this host.
  process.env.ORCA_USER_DATA_PATH = userDataPath
  return startBackendCore({
    userDataPath,
    supervised: process.env[ORCA_SERVE_SUPERVISED_ENV] === '1',
    options,
    prepareCliLauncher: prepareEkidCliLauncher,
    prepareSecrets: prepareEkidSecretStoreAndMigrate,
    runQuitHandlers: runEkidQuitHandlers
  })
}
