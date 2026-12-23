// Always report available to prevent plaintext fallback; throw on seal/unseal when the key is unavailable.
import type { SecretStore } from '../../../shared/secure-storage/secret-store'
import { sweepStaleRecordStaging } from './ekid-secret-key-record'
import {
  ekidSecretStatePath,
  resolveState,
  type EkidSecretStorePrepareOptions,
  type StoreState
} from './ekid-secret-key-resolution'
import { openEkidSecret, sealEkidSecret } from './ekid-secret-sealing'
import { describeEkidHostKeyGap } from './ekid-secret-protection-gap'

export type EkidSecretStore = SecretStore & {
  prepare(options: EkidSecretStorePrepareOptions): Promise<boolean>
}

export function createEkidSecretStore(
  log: (message: string) => void = (message) => console.warn(message)
): EkidSecretStore {
  let state: StoreState = { kind: 'pending' }
  const readyKey = (): Buffer => {
    if (state.kind === 'ready') {
      return state.key
    }
    throw new Error(
      state.kind === 'unavailable'
        ? state.message
        : 'ekid_secret_store_not_prepared — the headless secret store has not loaded its key yet'
    )
  }
  return {
    isEncryptionAvailable: () => state.kind !== 'plaintext',
    encryptString: (plainText) => sealEkidSecret(readyKey(), plainText),
    decryptString: (cipher) => openEkidSecret(readyKey(), cipher),
    describeProtectionGap: () => {
      switch (state.kind) {
        case 'ready':
          return state.gap
        case 'unavailable':
          return state.message
        case 'plaintext':
          return state.reason
        case 'pending':
          return "EpsilonKit's headless server has not loaded its credential key yet."
      }
    },
    describeSealing: () => {
      switch (state.kind) {
        case 'ready':
          return { kind: 'host-key', warning: state.gap ?? describeEkidHostKeyGap(false) }
        case 'unavailable':
          return { kind: 'none', reason: state.message }
        case 'plaintext':
          return { kind: 'none', reason: state.reason }
        case 'pending':
          return {
            kind: 'none',
            reason: "EpsilonKit's headless server has not loaded its credential key yet."
          }
      }
    },
    async prepare(next) {
      sweepStaleRecordStaging(ekidSecretStatePath(next))
      state = await resolveState(next, log)
      return state.kind === 'ready'
    }
  }
}
