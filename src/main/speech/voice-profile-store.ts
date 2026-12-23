import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  VOICE_CONSENT_REQUIRED_ERROR,
  VOICE_PROFILE_MISSING_ERROR,
  VoiceProfileFile,
  type PersonVoiceProfile,
  type VoiceConsentRecord,
  type VoiceModelState,
  type VoiceProvider,
  type VoiceSource
} from '../../shared/speech/voice/voice-profile'

/** One file beside the other host state; a bot's voice is not part of bot.json. */
export const VOICE_PROFILE_FILE = 'voice-profiles.json'

export type VoiceProfileUpsert = {
  botId: string
  provider: VoiceProvider
  source: VoiceSource
  voiceModelId: string
  modelState: VoiceModelState
  consent: VoiceConsentRecord | null
}

export type VoiceProfileStore = {
  get(botId: string): Promise<PersonVoiceProfile | null>
  list(): Promise<PersonVoiceProfile[]>
  /** Refuses a cloned voice without a complete consent record. */
  upsert(input: VoiceProfileUpsert): Promise<PersonVoiceProfile>
  setModelState(botId: string, state: VoiceModelState): Promise<PersonVoiceProfile>
  /** Replaces the consent record; used when a person rescinds or rewords permission. */
  recordConsent(botId: string, consent: VoiceConsentRecord): Promise<PersonVoiceProfile>
  /** Removes the profile, and with it the pointer to the cloned voice. */
  remove(botId: string): Promise<boolean>
}

type VoiceProfileStoreOptions = {
  /** Defaults to ~/.orca. */
  dir?: string
  now?: () => Date
}

function defaultDir(): string {
  return join(homedir(), '.orca')
}

async function readFileData(path: string): Promise<VoiceProfileFile> {
  let raw: string
  try {
    raw = await readFile(path, 'utf8')
  } catch {
    return { version: 1, profiles: {} }
  }
  try {
    const parsed = VoiceProfileFile.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : { version: 1, profiles: {} }
  } catch {
    // A corrupt file is treated as empty; losing a stale pointer is safer than trusting it.
    return { version: 1, profiles: {} }
  }
}

async function writeFileData(path: string, data: VoiceProfileFile): Promise<void> {
  const dir = dirname(path)
  await mkdir(dir, { recursive: true, mode: 0o700 })
  const temp = `${path}.${process.pid}.${Date.now()}.tmp`
  try {
    await writeFile(temp, `${JSON.stringify(data, null, 2)}\n`, { mode: 0o600 })
    await rename(temp, path)
  } finally {
    await rm(temp, { force: true })
  }
}

/**
 * Per-person voice profiles: which provider voice a bot speaks with, and the consent that
 * makes a clone lawful. No audio and no credentials are stored here.
 */
export function createVoiceProfileStore(options: VoiceProfileStoreOptions = {}): VoiceProfileStore {
  const filePath = (): string => join(options.dir ?? defaultDir(), VOICE_PROFILE_FILE)
  const now = (): Date => options.now?.() ?? new Date()
  // Serialize writes so two settings saves cannot drop each other's profile.
  let queue: Promise<unknown> = Promise.resolve()
  const ordered = <T,>(run: () => Promise<T>): Promise<T> => {
    const next = queue.then(run, run)
    queue = next.catch(() => {})
    return next
  }

  const requireProfile = async (botId: string): Promise<PersonVoiceProfile> => {
    const data = await readFileData(filePath())
    const profile = data.profiles[botId]
    if (!profile) {
      throw new Error(VOICE_PROFILE_MISSING_ERROR)
    }
    return profile
  }

  return {
    get: async (botId) => (await readFileData(filePath())).profiles[botId] ?? null,

    list: async () => Object.values((await readFileData(filePath())).profiles),

    upsert: (input) =>
      ordered(async () => {
        // A cloned voice is a likeness; without recorded permission it is never stored.
        if (input.source === 'cloned' && !input.consent) {
          throw new Error(VOICE_CONSENT_REQUIRED_ERROR)
        }
        const data = await readFileData(filePath())
        const existing = data.profiles[input.botId]
        const timestamp = now().toISOString()
        const profile: PersonVoiceProfile = {
          botId: input.botId,
          provider: input.provider,
          source: input.source,
          voiceModelId: input.voiceModelId,
          modelState: input.modelState,
          consent: input.source === 'cloned' ? input.consent : null,
          createdAt: existing?.createdAt ?? timestamp,
          updatedAt: timestamp
        }
        data.profiles[input.botId] = profile
        await writeFileData(filePath(), data)
        return profile
      }),

    setModelState: (botId, state) =>
      ordered(async () => {
        const data = await readFileData(filePath())
        const existing = data.profiles[botId]
        if (!existing) {
          throw new Error(VOICE_PROFILE_MISSING_ERROR)
        }
        const updated: PersonVoiceProfile = {
          ...existing,
          modelState: state,
          updatedAt: now().toISOString()
        }
        data.profiles[botId] = updated
        await writeFileData(filePath(), data)
        return updated
      }),

    recordConsent: (botId, consent) =>
      ordered(async () => {
        const data = await readFileData(filePath())
        const existing = data.profiles[botId]
        if (!existing) {
          throw new Error(VOICE_PROFILE_MISSING_ERROR)
        }
        const updated: PersonVoiceProfile = {
          ...existing,
          consent,
          updatedAt: now().toISOString()
        }
        data.profiles[botId] = updated
        await writeFileData(filePath(), data)
        return updated
      }),

    remove: (botId) =>
      ordered(async () => {
        const profile = await requireProfile(botId).catch(() => null)
        if (!profile) {
          return false
        }
        const data = await readFileData(filePath())
        delete data.profiles[botId]
        await writeFileData(filePath(), data)
        return true
      })
  }
}
