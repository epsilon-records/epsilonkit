import type { SecretAtRestProtection } from '../../../shared/secure-storage/secret-at-rest-protection'
import type {
  PersonVoiceProfile,
  VoiceConsentRecord
} from '../../../shared/speech/voice/voice-profile'
import {
  cloneBotVoice,
  getFishAudioVoiceKeyStore,
  getVoiceProfileStore,
  refreshBotVoice,
  speakBotReply,
  type SpeakAsBotResult
} from '../../speech/cloned-voice-runtime'
import { assertTeamAllowsCloudVoice } from '../../speech/voice-team-policy'
import type { FishAudioCloneSample } from '../../speech/fish-audio-voice-client'

export type FishAudioKeyStatus = {
  configured: boolean
  protection: SecretAtRestProtection | null
}

export type VoiceCloneInput = {
  botId: string
  title: string
  samples: readonly FishAudioCloneSample[]
  consent: VoiceConsentRecord
}

/**
 * Per-person voice profiles over RPC: the settings surface, the phone and the CLI all use these
 * so the consent and team-policy rules live in one place.
 */
export class RuntimeVoiceProfiles {
  async list(): Promise<PersonVoiceProfile[]> {
    return getVoiceProfileStore().list()
  }

  async get(botId: string): Promise<PersonVoiceProfile | null> {
    return getVoiceProfileStore().get(botId)
  }

  /** Cloning needs the key and the team's permission; status is still readable when blocked. */
  async keyStatus(): Promise<FishAudioKeyStatus> {
    const store = getFishAudioVoiceKeyStore()
    return { configured: await store.has(), protection: await store.protection() }
  }

  async setKey(apiKey: string): Promise<FishAudioKeyStatus> {
    assertTeamAllowsCloudVoice()
    await getFishAudioVoiceKeyStore().save(apiKey)
    return this.keyStatus()
  }

  async clearKey(): Promise<FishAudioKeyStatus> {
    await getFishAudioVoiceKeyStore().clear()
    return this.keyStatus()
  }

  async clone(input: VoiceCloneInput): Promise<PersonVoiceProfile> {
    return cloneBotVoice(input)
  }

  async refresh(botId: string): Promise<PersonVoiceProfile> {
    return refreshBotVoice(botId)
  }

  async speak(request: {
    botId: string
    text: string
    language?: string
  }): Promise<SpeakAsBotResult> {
    return speakBotReply(request)
  }

  async remove(botId: string): Promise<{ removed: boolean }> {
    return { removed: await getVoiceProfileStore().remove(botId) }
  }
}
