import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { EKID_CLI_PACKAGE_FILENAME } from '../../../shared/remote-runtime/ekid-distribution/ekid-artifacts'
import {
  setAppEnvironment,
  type AppEnvironment
} from '../../../shared/app-lifecycle/app-environment'
import { createNodeServiceEnvironment } from '../../backend/node-service-environment'
import { setSecretStore } from '../../../shared/secure-storage/secret-store'
import { resolveEkidInstallRoot, resolveEkidPath } from './ekid-app-paths'
import { getEkidCliLauncherPath } from '../serve-startup/ekid-cli-launcher'
import { createEkidSecretStore, type EkidSecretStore } from '../credentials/ekid-secret-store'
import { setSpeechServiceFactories } from '../../speech/speech-runtime-service'
import { ekidSpeechServiceFactories } from './ekid-speech-services'
import { enableOsTrustForEpsilonKitRequests } from '../../network/node-system-ca'

let quitRegisteredHandlers = (): void => {}

export function runEkidQuitHandlers(): void {
  quitRegisteredHandlers()
}

function createNodeAppEnvironment(): AppEnvironment {
  const host = createNodeServiceEnvironment({
    getPath: resolveEkidPath,
    getAppPath: () => resolveEkidInstallRoot(),
    getVersion: () => process.env.ORCA_VERSION ?? '0.0.0-ekid',
    isPackaged: () => true,
    getCliLauncherPath: getEkidCliLauncherPath
  })
  quitRegisteredHandlers = host.runQuitHandlers
  return host.environment
}

let ekidSecretStore: EkidSecretStore | null = null

export async function prepareEkidSecretStore(
  keyDir: string,
  userDataPath: string
): Promise<boolean> {
  if (!ekidSecretStore) {
    throw new Error('ekid_secret_store_not_installed — call installEkidHostAdapters() first')
  }
  return ekidSecretStore.prepare({ keyDir, userDataPath })
}

/** Stamp the bundle’s own release so inherited desktop versions cannot misidentify this server. */
export function stampEkidAppVersion(installRoot: () => string = resolveEkidInstallRoot): void {
  let version: unknown
  try {
    const path = join(installRoot(), ...EKID_CLI_PACKAGE_FILENAME.split('/'))
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
    version = parsed && typeof parsed === 'object' && 'version' in parsed ? parsed.version : null
  } catch {
    return
  }
  if (typeof version === 'string' && version.length > 0) {
    process.env.ORCA_APP_VERSION = version
  }
}

export function installEkidHostAdapters(): void {
  enableOsTrustForEpsilonKitRequests()
  stampEkidAppVersion()
  setAppEnvironment(createNodeAppEnvironment())
  ekidSecretStore = createEkidSecretStore()
  setSecretStore(ekidSecretStore)
  setSpeechServiceFactories(ekidSpeechServiceFactories)
}
