import type { CommandHandler, HandlerContext } from '../dispatch/dispatch'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'
import type { RuntimeRpcSuccess } from '../../shared/remote-runtime/rpc/runtime-rpc-envelope'
import { OPENAI_SPEECH_KEY_MAX_LENGTH } from '../../shared/rpc-contract/speech/speech-params'
import { readApiKeyFromStdin } from '../arguments/stdin-api-key'
import type { PersonVoiceProfile } from '../../shared/speech/voice/voice-profile'

type OpenAiSpeechKeyStatus = { configured: boolean; protection: string | null }
type FishAudioKeyStatus = OpenAiSpeechKeyStatus

function formatFishAudioKeyStatus(status: FishAudioKeyStatus): string {
  if (!status.configured) {
    return 'No Fish Audio key on this host: cloned voices cannot speak.'
  }
  return status.protection === 'plaintext'
    ? 'Fish Audio key saved on this host, unencrypted: this host cannot seal secrets.'
    : 'Fish Audio key saved on this host.'
}

function formatVoiceProfile(profile: PersonVoiceProfile): string {
  const consent = profile.consent
    ? `${profile.consent.grantedBy} (${profile.consent.evidence}) on ${profile.consent.grantedAt}`
    : 'no consent recorded'
  return `${profile.botId}: ${profile.source} voice ${profile.voiceModelId}, ${profile.modelState}, ${consent}`
}

function formatKeyStatus(status: OpenAiSpeechKeyStatus): string {
  if (!status.configured) {
    return 'No OpenAI key for voice dictation on this host.'
  }
  return status.protection === 'plaintext'
    ? 'OpenAI key saved on this host, unencrypted: this host cannot seal secrets.'
    : 'OpenAI key saved on this host.'
}

export function readOpenAiKeyFromStdin(
  stdin?: AsyncIterable<unknown> & { isTTY?: boolean }
): Promise<string> {
  return readApiKeyFromStdin(
    {
      name: 'an OpenAI key',
      pipeExample: 'printf %s "$OPENAI_API_KEY" | epsilonkit speech openai-key set',
      maxLength: OPENAI_SPEECH_KEY_MAX_LENGTH
    },
    stdin
  )
}

export async function callOpenAiKeyMethod(
  client: Pick<HandlerContext['client'], 'call'>,
  method: string,
  params?: { apiKey: string }
): Promise<RuntimeRpcSuccess<OpenAiSpeechKeyStatus>> {
  try {
    return params === undefined
      ? await client.call<OpenAiSpeechKeyStatus>(method)
      : await client.call<OpenAiSpeechKeyStatus>(method, params)
  } catch (error) {
    if (error instanceof RuntimeClientError && error.code === 'method_not_found') {
      throw new RuntimeClientError(
        'incompatible_runtime',
        'This EpsilonKit server cannot store a voice dictation key yet. Update EpsilonKit on the server and try again.'
      )
    }
    throw error
  }
}

export const SPEECH_HANDLERS: Record<string, CommandHandler> = {
  'speech openai-key status': async ({ client, json }) => {
    const result = await callOpenAiKeyMethod(client, 'speech.openAiKey.status')
    printResult(result, json, formatKeyStatus)
  },
  'speech openai-key set': async ({ client, json }) => {
    const apiKey = await readOpenAiKeyFromStdin()
    const result = await callOpenAiKeyMethod(client, 'speech.openAiKey.set', { apiKey })
    printResult(result, json, formatKeyStatus)
  },
  'speech openai-key clear': async ({ client, json }) => {
    const result = await callOpenAiKeyMethod(client, 'speech.openAiKey.clear')
    printResult(result, json, formatKeyStatus)
  },
  'speech fish-key status': async ({ client, json }) => {
    const result = await callOpenAiKeyMethod(client, 'speech.fishAudioKey.status')
    printResult(result, json, formatFishAudioKeyStatus)
  },
  'speech fish-key set': async ({ client, json }) => {
    const apiKey = await readApiKeyFromStdin({
      name: 'a Fish Audio key',
      pipeExample: 'printf %s "$FISH_AUDIO_API_KEY" | epsilonkit speech fish-key set',
      maxLength: 1024
    })
    const result = await callOpenAiKeyMethod(client, 'speech.fishAudioKey.set', { apiKey })
    printResult(result, json, formatFishAudioKeyStatus)
  },
  'speech fish-key clear': async ({ client, json }) => {
    const result = await callOpenAiKeyMethod(client, 'speech.fishAudioKey.clear')
    printResult(result, json, formatFishAudioKeyStatus)
  },
  'speech voice list': async ({ client, json }) => {
    const result = await client.call<PersonVoiceProfile[]>('speech.voiceProfiles.list')
    printResult(result, json, (profiles) =>
      profiles.length === 0
        ? 'No per-person voices on this host.'
        : profiles.map(formatVoiceProfile).join('\n')
    )
  },
  'speech voice remove': async ({ client, json, flags }) => {
    const botId = typeof flags.get('bot') === 'string' ? String(flags.get('bot')) : ''
    if (!botId) {
      throw new RuntimeClientError(
        'invalid_argument',
        'Pass --bot <bot-id>, e.g. epsilonkit speech voice remove --bot bot-123'
      )
    }
    const result = await client.call<{ removed: boolean }>('speech.voiceProfiles.remove', { botId })
    printResult(result, json, (value) =>
      value.removed ? `Removed the voice profile for ${botId}.` : `No voice profile for ${botId}.`
    )
  }
}
