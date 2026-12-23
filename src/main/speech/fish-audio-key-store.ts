import { mkdir, readFile, rm } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  credentialFileExists,
  inCredentialFileOrder,
  stageCredentialFile
} from '../credentials/credential-file-io'
import { readCredentialFileProtection } from '../credentials/credential-file-protection'
import {
  classifyUnenvelopedCredential,
  type SecretAtRestProtection
} from '../../shared/secure-storage/secret-at-rest-protection'
import { getSecretStore, type SecretStore } from '../../shared/secure-storage/secret-store'
import { FISH_AUDIO_KEY_MISSING_ERROR } from '../../shared/speech/voice/voice-profile'

/** Same file, protection and no-logging rules as the OpenAI speech key; only the provider differs. */
export const FISH_AUDIO_TOKEN_FILE = 'fish-audio-voice-token.enc'

export type FishAudioKeyStore = {
  has(): Promise<boolean>
  /** Null when no key exists; never the key itself. */
  protection(): Promise<SecretAtRestProtection | null>
  save(apiKey: string): Promise<void>
  /** Throws FISH_AUDIO_KEY_MISSING_ERROR when unset; callers must never log the result. */
  read(): Promise<string>
  clear(): Promise<void>
}

type FishAudioKeyStoreOptions = {
  /** Defaults to ~/.orca, the shared credential folder. */
  dir?: string
  /** Defaults to the host secret store; injectable so tests never touch a real keychain. */
  secretStore?: Pick<SecretStore, 'isEncryptionAvailable' | 'encryptString' | 'decryptString'>
}

function defaultDir(): string {
  return join(homedir(), '.orca')
}

/**
 * The Fish Audio API key, sealed like every other host credential. Failure to seal degrades to
 * a private (0600) plaintext file only where the host has no keychain, and callers surface that
 * through `protection()`; the key is never logged, returned to a renderer, or written elsewhere.
 */
export function createFishAudioKeyStore(options: FishAudioKeyStoreOptions = {}): FishAudioKeyStore {
  const readDir = (): string => options.dir ?? defaultDir()
  const keyPath = (): string => join(readDir(), FISH_AUDIO_TOKEN_FILE)
  const readStore = (): Pick<
    SecretStore,
    'isEncryptionAvailable' | 'encryptString' | 'decryptString'
  > => options.secretStore ?? getSecretStore()
  let cached: string | null = null

  return {
    has: () =>
      inCredentialFileOrder(`${keyPath()}.mutation`, () => credentialFileExists(keyPath())),

    protection: () =>
      inCredentialFileOrder(`${keyPath()}.mutation`, async () => {
        if (!(await credentialFileExists(keyPath()))) {
          return null
        }
        return readCredentialFileProtection(keyPath())
      }),

    save: (apiKey) =>
      inCredentialFileOrder(`${keyPath()}.mutation`, async () => {
        const trimmed = apiKey.trim()
        if (!trimmed) {
          throw new Error('Fish Audio API key is required')
        }
        const store = readStore()
        await mkdir(readDir(), { recursive: true, mode: 0o700 })
        if (store.isEncryptionAvailable()) {
          await stageCredentialFile(keyPath(), store.encryptString(trimmed))
          cached = trimmed
          return
        }
        await stageCredentialFile(keyPath(), trimmed)
        cached = trimmed
      }),

    read: () =>
      inCredentialFileOrder(`${keyPath()}.mutation`, async () => {
        if (cached !== null) {
          return cached
        }
        if (!(await credentialFileExists(keyPath()))) {
          throw new Error(FISH_AUDIO_KEY_MISSING_ERROR)
        }
        const store = readStore()
        let raw: Buffer
        try {
          raw = await readFile(keyPath())
        } catch {
          throw new Error(FISH_AUDIO_KEY_MISSING_ERROR)
        }
        // A sealed file the host cannot open is an error, not a plaintext key.
        if (!store.isEncryptionAvailable()) {
          if (classifyUnenvelopedCredential(raw) !== 'plaintext') {
            throw new Error(FISH_AUDIO_KEY_MISSING_ERROR)
          }
          cached = raw.toString('utf8')
          return cached
        }
        try {
          cached = store.decryptString(raw)
          return cached
        } catch {
          if (classifyUnenvelopedCredential(raw) === 'plaintext') {
            cached = raw.toString('utf8')
            return cached
          }
          throw new Error(FISH_AUDIO_KEY_MISSING_ERROR)
        }
      }),

    clear: () =>
      inCredentialFileOrder(`${keyPath()}.mutation`, async () => {
        cached = null
        await rm(keyPath(), { force: true })
      })
  }
}
