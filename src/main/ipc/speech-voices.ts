import type { IpcHandleRegistrar } from './lazy-ipc-handle-group'
import {
  cloneBotVoice,
  getFishAudioVoiceKeyStore,
  getVoiceProfileStore,
  refreshBotVoice,
  speakBotReply
} from '../speech/cloned-voice-runtime'
import { assertTeamAllowsCloudVoice } from '../speech/voice-team-policy'
import type {
  PersonVoiceProfile,
  VoiceConsentRecord
} from '../../shared/speech/voice/voice-profile'
import type { FishAudioCloneSample } from '../speech/fish-audio-voice-client'

type FishAudioKeyStatus = {
  configured: boolean
  protection: Awaited<ReturnType<ReturnType<typeof getFishAudioVoiceKeyStore>['protection']>>
}

export type CloneVoiceRequest = {
  botId: string
  title: string
  samples: FishAudioCloneSample[]
  consent: VoiceConsentRecord
}

/** Per-person voices over IPC: the settings surface clones, refreshes, speaks and removes them. */
export function registerSpeechVoiceHandlers(ipc: IpcHandleRegistrar): void {
  const keyStatus = async (): Promise<FishAudioKeyStatus> => {
    const keys = getFishAudioVoiceKeyStore()
    return { configured: await keys.has(), protection: await keys.protection() }
  }

  ipc.handle('speech:getFishAudioKeyStatus', keyStatus)
  ipc.handle('speech:saveFishAudioKey', async (_event, apiKey: string) => {
    assertTeamAllowsCloudVoice()
    await getFishAudioVoiceKeyStore().save(apiKey)
    return keyStatus()
  })
  ipc.handle('speech:clearFishAudioKey', async () => {
    await getFishAudioVoiceKeyStore().clear()
    return keyStatus()
  })
  ipc.handle('speech:listVoiceProfiles', () => getVoiceProfileStore().list())
  ipc.handle(
    'speech:getVoiceProfile',
    (_event, botId: string): Promise<PersonVoiceProfile | null> => getVoiceProfileStore().get(botId)
  )
  ipc.handle('speech:cloneVoice', (_event, args: CloneVoiceRequest): Promise<PersonVoiceProfile> =>
    cloneBotVoice(args)
  )
  ipc.handle('speech:refreshVoiceProfile', (_event, botId: string): Promise<PersonVoiceProfile> =>
    refreshBotVoice(botId)
  )
  ipc.handle('speech:removeVoiceProfile', (_event, botId: string) =>
    getVoiceProfileStore().remove(botId)
  )
  ipc.handle('speech:speakAsPerson', (_event, args: { botId: string; text: string }) =>
    speakBotReply(args)
  )
}
