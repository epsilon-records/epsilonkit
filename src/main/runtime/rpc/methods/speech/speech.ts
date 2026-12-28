import { defineMethod } from '../../core'
import {
  DictationChunk,
  DictationHandle,
  DictationSetup,
  DictationStart,
  OpenAiSpeechKeySet,
  SpeechModelAction,
  SpeechModelDelete,
  SpeechSetupRead
} from '../../../../../shared/rpc-contract/speech/speech-params'
import {
  FishAudioVoiceKeySet,
  SpeakAsBotParams,
  VoiceCloneParams,
  VoiceProfileRead
} from '../../../../../shared/rpc-contract/speech/voice-params'

export const SPEECH_METHODS = [
  defineMethod({
    name: 'speech.models.list',
    permission: 'workspace',
    share: 'not-shared',
    params: SpeechSetupRead,
    handler: async (params, { runtime }) => runtime.listMobileSpeechModels(params ?? {})
  }),
  defineMethod({
    name: 'speech.models.download',
    permission: 'workspace',
    share: 'not-shared',
    params: SpeechModelAction,
    handler: async (params, { runtime }) => runtime.downloadMobileSpeechModel(params.modelId)
  }),
  defineMethod({
    name: 'speech.models.delete',
    permission: 'workspace',
    share: 'not-shared',
    params: SpeechModelDelete,
    handler: async (params, { runtime }) =>
      runtime.deleteMobileSpeechModel(params.modelId, params.locale)
  }),
  defineMethod({
    name: 'speech.dictation.setup',
    permission: 'workspace',
    share: 'not-shared',
    params: DictationSetup,
    handler: async (params, { runtime }) =>
      runtime.configureMobileDictation({
        ...(params.enabled !== undefined ? { enabled: params.enabled } : {}),
        ...(params.modelId !== undefined ? { modelId: params.modelId } : {}),
        ...(params.dictationMode !== undefined ? { dictationMode: params.dictationMode } : {}),
        ...(params.dictationHoldToRecord !== undefined
          ? { dictationHoldToRecord: params.dictationHoldToRecord }
          : {}),
        locale: params.locale
      })
  }),
  defineMethod({
    name: 'speech.dictation.start',
    permission: 'workspace',
    share: 'not-shared',
    params: DictationStart,
    handler: async (params, { runtime, clientId }) =>
      runtime.startMobileDictation({ ...params, clientId })
  }),
  defineMethod({
    name: 'speech.dictation.chunk',
    permission: 'workspace',
    share: 'not-shared',
    params: DictationChunk,
    handler: (params, { runtime, clientId }) => runtime.feedMobileDictation({ ...params, clientId })
  }),
  defineMethod({
    name: 'speech.dictation.finish',
    permission: 'workspace',
    share: 'not-shared',
    params: DictationHandle,
    handler: async (params, { runtime, clientId }) =>
      runtime.finishMobileDictation({ ...params, clientId })
  }),
  defineMethod({
    name: 'speech.dictation.cancel',
    permission: 'workspace',
    share: 'not-shared',
    params: DictationHandle,
    handler: async (params, { runtime, clientId }) =>
      runtime.cancelMobileDictation({ ...params, clientId })
  }),
  defineMethod({
    name: 'speech.openAiKey.status',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async (_params, { runtime }) => runtime.getOpenAiSpeechKeyStatus()
  }),
  defineMethod({
    name: 'speech.openAiKey.set',
    permission: 'settings-write',
    share: 'not-shared',
    params: OpenAiSpeechKeySet,
    handler: async (params, { runtime }) => runtime.setOpenAiSpeechKey(params.apiKey)
  }),
  defineMethod({
    name: 'speech.openAiKey.clear',
    permission: 'settings-write',
    share: 'not-shared',
    params: null,
    handler: async (_params, { runtime }) => runtime.clearOpenAiSpeechKey()
  }),
  // Per-person voices: a cloned voice is stored with the consent that makes it lawful.
  defineMethod({
    name: 'speech.voiceProfiles.list',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async (_params, { runtime }) => runtime.listVoiceProfiles()
  }),
  defineMethod({
    name: 'speech.voiceProfiles.get',
    permission: 'workspace',
    share: 'not-shared',
    params: VoiceProfileRead,
    handler: async (params, { runtime }) => runtime.getVoiceProfile(params.botId)
  }),
  defineMethod({
    name: 'speech.voiceProfiles.clone',
    permission: 'settings-write',
    share: 'not-shared',
    params: VoiceCloneParams,
    handler: async (params, { runtime }) =>
      runtime.clonePersonVoice({
        botId: params.botId,
        title: params.title,
        samples: params.samples.map((sample) => ({
          bytes: Buffer.from(sample.audioBase64, 'base64'),
          fileName: sample.fileName,
          mimeType: sample.mimeType,
          ...(sample.transcript ? { transcript: sample.transcript } : {})
        })),
        consent: {
          grantedBy: params.consent.grantedBy,
          evidence: params.consent.evidence,
          statement: params.consent.statement,
          grantedAt: params.consent.grantedAt,
          ...(params.consent.reference ? { reference: params.consent.reference } : {})
        }
      })
  }),
  defineMethod({
    name: 'speech.voiceProfiles.refresh',
    permission: 'workspace',
    share: 'not-shared',
    params: VoiceProfileRead,
    handler: async (params, { runtime }) => runtime.refreshPersonVoice(params.botId)
  }),
  defineMethod({
    name: 'speech.voiceProfiles.remove',
    permission: 'settings-write',
    share: 'not-shared',
    params: VoiceProfileRead,
    handler: async (params, { runtime }) => runtime.removePersonVoice(params.botId)
  }),
  defineMethod({
    name: 'speech.voiceProfiles.speak',
    permission: 'workspace',
    share: 'not-shared',
    params: SpeakAsBotParams,
    handler: async (params, { runtime }) =>
      runtime.speakAsPerson({
        botId: params.botId,
        text: params.text,
        ...(params.language ? { language: params.language } : {})
      })
  }),
  defineMethod({
    name: 'speech.fishAudioKey.status',
    permission: 'workspace',
    share: 'not-shared',
    params: null,
    handler: async (_params, { runtime }) => runtime.getFishAudioVoiceKeyStatus()
  }),
  defineMethod({
    name: 'speech.fishAudioKey.set',
    permission: 'settings-write',
    share: 'not-shared',
    params: FishAudioVoiceKeySet,
    handler: async (params, { runtime }) => runtime.setFishAudioVoiceKey(params.apiKey)
  }),
  defineMethod({
    name: 'speech.fishAudioKey.clear',
    permission: 'settings-write',
    share: 'not-shared',
    params: null,
    handler: async (_params, { runtime }) => runtime.clearFishAudioVoiceKey()
  })
]
