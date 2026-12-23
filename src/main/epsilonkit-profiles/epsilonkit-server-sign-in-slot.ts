import {
  ORCA_ACCOUNT_APPROVE_IN_BROWSER_RUNTIME_CAPABILITY,
  ORCA_ACCOUNT_SERVER_SIGN_IN_RUNTIME_CAPABILITY
} from '../../shared/epsilonkit-account-runtime-capabilities'
import type { EpsilonKitServerSignIn } from './epsilonkit-server-sign-in'

export type EpsilonKitServerSignInSource =
  | EpsilonKitServerSignIn
  | (() => Promise<EpsilonKitServerSignIn>)

let installedSource: EpsilonKitServerSignInSource | null = null
let resolvedInstance: EpsilonKitServerSignIn | null = null
let loadingPromise: Promise<EpsilonKitServerSignIn | null> | null = null
let generation = 0

/** One account per host process; the runtime advertises the capability only once installed. */
export function installEpsilonKitServerSignIn(server: EpsilonKitServerSignInSource | null): void {
  generation += 1
  resolvedInstance?.dispose()
  resolvedInstance = typeof server === 'function' ? null : server
  installedSource = server
  loadingPromise = null
}

export function getEpsilonKitServerSignIn(): EpsilonKitServerSignIn | null {
  return resolvedInstance
}

export function resolveEpsilonKitServerSignIn(): Promise<EpsilonKitServerSignIn | null> {
  if (resolvedInstance) {
    return Promise.resolve(resolvedInstance)
  }
  const source = installedSource
  if (!source) {
    return Promise.resolve(null)
  }
  if (typeof source !== 'function') {
    resolvedInstance = source
    return Promise.resolve(source)
  }
  if (!loadingPromise) {
    const loadGeneration = generation
    const loading = source()
      .then((instance) => {
        if (generation !== loadGeneration) {
          instance.dispose()
          return resolvedInstance
        }
        resolvedInstance = instance
        return instance
      })
      .catch((error) => {
        if (loadingPromise === loading) {
          loadingPromise = null
        }
        throw error
      })
    loadingPromise = loading
  }
  return loadingPromise
}

export function hasEpsilonKitServerSignInInstalled(): boolean {
  return installedSource !== null
}

/** Only a host that installed its account sign-in can be signed in by a client. */
export function epsilonkitAccountRuntimeCapabilities(): string[] {
  return installedSource
    ? [
        ORCA_ACCOUNT_SERVER_SIGN_IN_RUNTIME_CAPABILITY,
        ORCA_ACCOUNT_APPROVE_IN_BROWSER_RUNTIME_CAPABILITY
      ]
    : []
}
