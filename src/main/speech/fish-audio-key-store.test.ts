import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createFishAudioKeyStore, FISH_AUDIO_TOKEN_FILE } from './fish-audio-key-store'

const KEY = 'fish-audio-secret-key-value'

// Ciphertext is binary, so a reader can tell it apart from a legacy plaintext key.
const SEAL_PREFIX = Buffer.from([0x00, 0x11])
const SEAL_SUFFIX = Buffer.from([0xff, 0xfe])
const fakeSealedStore = {
  isEncryptionAvailable: () => true,
  encryptString: (plain: string) =>
    Buffer.concat([SEAL_PREFIX, Buffer.from(plain, 'utf8'), SEAL_SUFFIX]),
  decryptString: (cipher: Buffer) => {
    if (!cipher.subarray(0, 2).equals(SEAL_PREFIX)) {
      throw new Error('not sealed by this store')
    }
    return cipher.subarray(2, cipher.length - 2).toString('utf8')
  }
}

const plaintextStore = {
  isEncryptionAvailable: () => false,
  encryptString: () => {
    throw new Error('unavailable')
  },
  decryptString: () => {
    throw new Error('unavailable')
  }
}

const dirs: string[] = []
async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'orca-fish-key-'))
  dirs.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('fish audio key store', () => {
  it('seals the key at rest and reads it back', async () => {
    const dir = await tempDir()
    const store = createFishAudioKeyStore({ dir, secretStore: fakeSealedStore })

    expect(await store.has()).toBe(false)
    await expect(store.read()).rejects.toThrow('fish_audio_key_missing')

    await store.save(`  ${KEY}  `)

    expect(await store.has()).toBe(true)
    expect(await store.protection()).toBe('sealed')
    expect(await store.read()).toBe(KEY)
    // The file is sealed, not the bare key, so a backup of it hands out no credential.
    expect((await readFile(join(dir, FISH_AUDIO_TOKEN_FILE))).equals(Buffer.from(KEY, 'utf8'))).toBe(
      false
    )
  })

  it('a fresh store reads the saved key and forgets it on clear', async () => {
    const dir = await tempDir()
    await createFishAudioKeyStore({ dir, secretStore: fakeSealedStore }).save(KEY)

    const reopened = createFishAudioKeyStore({ dir, secretStore: fakeSealedStore })
    expect(await reopened.read()).toBe(KEY)

    await reopened.clear()
    expect(await reopened.has()).toBe(false)
    await expect(reopened.read()).rejects.toThrow('fish_audio_key_missing')
  })

  it('reports an unsealed key rather than pretending it is protected', async () => {
    const dir = await tempDir()
    const store = createFishAudioKeyStore({ dir, secretStore: plaintextStore })
    await store.save(KEY)
    expect(await store.protection()).toBe('plaintext')
    expect(await store.read()).toBe(KEY)
  })

  it('refuses an empty key', async () => {
    const store = createFishAudioKeyStore({
      dir: await tempDir(),
      secretStore: fakeSealedStore
    })
    await expect(store.save('   ')).rejects.toThrow('Fish Audio API key is required')
  })

  it('treats a sealed file it cannot open as a missing credential', async () => {
    const dir = await tempDir()
    await createFishAudioKeyStore({ dir, secretStore: fakeSealedStore }).save(KEY)
    const lockedOut = createFishAudioKeyStore({
      dir,
      secretStore: {
        isEncryptionAvailable: () => true,
        encryptString: fakeSealedStore.encryptString,
        decryptString: () => {
          throw new Error('keychain locked')
        }
      }
    })
    await expect(lockedOut.read()).rejects.toThrow('fish_audio_key_missing')
  })
})
