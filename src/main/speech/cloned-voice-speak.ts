import {
  CLOUD_VOICE_BLOCKED_BY_TEAM_ERROR
} from '../../shared/speech/dictation/host-dictation-error-messages'
import {
  VOICE_CONSENT_REQUIRED_ERROR,
  VOICE_PROFILE_UNUSABLE_ERROR,
  VoiceConsentRecord,
  voiceProfileSpeakability,
  type PersonVoiceProfile,
  type VoiceConsentRecord as VoiceConsent
} from '../../shared/speech/voice/voice-profile'
import {
  cloneFishAudioVoice,
  getFishAudioVoiceModel,
  synthesizeFishAudioSpeech,
  type FishAudioAudioFormat,
  type FishAudioCloneSample,
  type FishAudioFetch,
  type FishAudioSynthesisResult
} from './fish-audio-voice-client'
import type { VoiceProfileStore } from './voice-profile-store'

export type ClonedVoiceDeps = {
  store: VoiceProfileStore
  /** Host secret store read; the key is never returned to a caller or logged. */
  readApiKey: () => Promise<string>
  /** Team policy gate. Blocked means no cloud voice at all: synthesizing here would leak audio. */
  assertCloudVoiceAllowed: () => void
  fetch?: FishAudioFetch
  ttsModel?: string
}

export type SpeakAsPersonRequest = {
  botId: string
  text: string
  format?: FishAudioAudioFormat
  language?: string
}

export type SpeakAsPersonResult = FishAudioSynthesisResult & {
  botId: string
  voiceModelId: string
  /** True when the audio came from the person's own cloned model rather than a library voice. */
  cloned: boolean
}

/**
 * Speak a reply in one person's voice. Looks the voice up by bot id, refuses a cloned voice
 * whose consent is missing or incomplete, and refuses everything while the team blocks cloud
 * voice. It does not fall back to another voice: that would be a different person talking.
 */
export async function speakAsPerson(
  request: SpeakAsPersonRequest,
  deps: ClonedVoiceDeps
): Promise<SpeakAsPersonResult> {
  const profile = await deps.store.get(request.botId)
  if (!profile) {
    throw new Error(VOICE_PROFILE_UNUSABLE_ERROR)
  }
  const speakable = voiceProfileSpeakability(profile)
  if (!speakable.ok) {
    throw new Error(speakable.code)
  }
  // The client checks the gate again right before dispatch; this check keeps a blocked team
  // from even reading the credential.
  deps.assertCloudVoiceAllowed()
  const result = await synthesizeFishAudioSpeech(
    {
      text: request.text,
      voiceModelId: profile.voiceModelId,
      ...(request.format ? { format: request.format } : {}),
      ...(request.language ? { language: request.language } : {})
    },
    {
      readApiKey: deps.readApiKey,
      assertCloudVoiceAllowed: deps.assertCloudVoiceAllowed,
      ...(deps.fetch ? { fetch: deps.fetch } : {}),
      ...(deps.ttsModel ? { ttsModel: deps.ttsModel } : {})
    }
  )
  return { ...result, botId: profile.botId, voiceModelId: profile.voiceModelId, cloned: profile.source === 'cloned' }
}

export type CloneVoiceForPersonRequest = {
  botId: string
  title: string
  samples: readonly FishAudioCloneSample[]
  /** The person's recorded permission; a clone is never created without it. */
  consent: VoiceConsent
}

/**
 * Create a person's cloned voice and save the profile. Consent is validated and stored with
 * the profile, and the model is always private.
 */
export async function cloneVoiceForPerson(
  request: CloneVoiceForPersonRequest,
  deps: ClonedVoiceDeps
): Promise<PersonVoiceProfile> {
  const consent = VoiceConsentRecord.safeParse(request.consent)
  if (!consent.success) {
    throw new Error(VOICE_CONSENT_REQUIRED_ERROR)
  }
  deps.assertCloudVoiceAllowed()
  const model = await cloneFishAudioVoice(
    { title: request.title, samples: request.samples },
    {
      readApiKey: deps.readApiKey,
      assertCloudVoiceAllowed: deps.assertCloudVoiceAllowed,
      ...(deps.fetch ? { fetch: deps.fetch } : {}),
      ...(deps.ttsModel ? { ttsModel: deps.ttsModel } : {})
    }
  )
  return deps.store.upsert({
    botId: request.botId,
    provider: 'fish-audio',
    source: 'cloned',
    voiceModelId: model.id,
    modelState: model.state,
    consent: consent.data
  })
}

/** Refresh a clone's training state so the settings surface can say "still training". */
export async function refreshClonedVoiceState(
  botId: string,
  deps: ClonedVoiceDeps
): Promise<PersonVoiceProfile> {
  const profile = await deps.store.get(botId)
  if (!profile || profile.source !== 'cloned') {
    throw new Error(VOICE_PROFILE_UNUSABLE_ERROR)
  }
  deps.assertCloudVoiceAllowed()
  const model = await getFishAudioVoiceModel(profile.voiceModelId, {
    readApiKey: deps.readApiKey,
    assertCloudVoiceAllowed: deps.assertCloudVoiceAllowed,
    ...(deps.fetch ? { fetch: deps.fetch } : {}),
    ...(deps.ttsModel ? { ttsModel: deps.ttsModel } : {})
  })
  return deps.store.setModelState(botId, model.state)
}

export { CLOUD_VOICE_BLOCKED_BY_TEAM_ERROR }
