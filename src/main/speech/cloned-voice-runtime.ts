import { cloneVoiceForPerson, refreshClonedVoiceState, speakAsPerson } from './cloned-voice-speak'
import { createFishAudioKeyStore, type FishAudioKeyStore } from './fish-audio-key-store'
import { createVoiceProfileStore, type VoiceProfileStore } from './voice-profile-store'
import { assertTeamAllowsCloudVoice } from './voice-team-policy'
import type { PersonVoiceProfile } from '../../shared/speech/voice/voice-profile'

/** One process-wide profile store and key store; both are cheap and file-backed. */
let profileStore: VoiceProfileStore | null = null
let keyStore: FishAudioKeyStore | null = null

export function getVoiceProfileStore(): VoiceProfileStore {
  if (!profileStore) {
    profileStore = createVoiceProfileStore()
  }
  return profileStore
}

export function getFishAudioVoiceKeyStore(): FishAudioKeyStore {
  if (!keyStore) {
    keyStore = createFishAudioKeyStore()
  }
  return keyStore
}

/** Test seam: drop the singletons so a fresh process-like state can be built. */
export function setClonedVoiceStoresForTests(
  stores: { profiles?: VoiceProfileStore | null; keys?: FishAudioKeyStore | null } | null
): void {
  profileStore = stores?.profiles ?? null
  keyStore = stores?.keys ?? null
}

function deps(): Parameters<typeof speakAsPerson>[1] {
  return {
    store: getVoiceProfileStore(),
    readApiKey: () => getFishAudioVoiceKeyStore().read(),
    // The gate is read on every call: a team policy change takes effect at speak time.
    assertCloudVoiceAllowed: assertTeamAllowsCloudVoice
  }
}

export type SpeakAsBotResult = {
  audioBase64: string
  contentType: string
  voiceModelId: string
}

export async function speakBotReply(request: {
  botId: string
  text: string
  language?: string
}): Promise<SpeakAsBotResult> {
  const result = await speakAsPerson(
    {
      botId: request.botId,
      text: request.text,
      format: 'mp3',
      ...(request.language ? { language: request.language } : {})
    },
    deps()
  )
  return {
    audioBase64: Buffer.from(result.audio).toString('base64'),
    contentType: result.contentType,
    voiceModelId: result.voiceModelId
  }
}

export function cloneBotVoice(
  request: Parameters<typeof cloneVoiceForPerson>[0]
): Promise<PersonVoiceProfile> {
  return cloneVoiceForPerson(request, deps())
}

export function refreshBotVoice(botId: string): Promise<PersonVoiceProfile> {
  return refreshClonedVoiceState(botId, deps())
}
