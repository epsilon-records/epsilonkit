import { describe, expect, it, vi } from 'vitest'
import {
  cloneFishAudioVoice,
  FishAudioRequestError,
  sanitizeFishAudioErrorMessage,
  synthesizeFishAudioSpeech,
  type FishAudioVoiceClientDeps
} from './fish-audio-voice-client'

const KEY = 'fish-test-key-0123456789'

function deps(
  fetchImpl: (url: string, init: RequestInit) => Promise<Response>,
  overrides: Partial<FishAudioVoiceClientDeps> = {}
): FishAudioVoiceClientDeps {
  return {
    readApiKey: async () => KEY,
    assertCloudVoiceAllowed: () => {},
    fetch: fetchImpl,
    ...overrides
  }
}

function audioResponse(bytes: number[], contentType = 'audio/mpeg'): Response {
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: { 'content-type': contentType }
  })
}

describe('synthesizeFishAudioSpeech', () => {
  it('speaks text with the saved voice model as reference_id', async () => {
    const calls: { url: string; init: RequestInit }[] = []
    const result = await synthesizeFishAudioSpeech(
      { text: 'Hello there.', voiceModelId: 'voice-123' },
      deps(async (url, init) => {
        calls.push({ url, init })
        return audioResponse([1, 2, 3, 4])
      })
    )

    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('https://api.fish.audio/v1/tts')
    expect(calls[0].init.method).toBe('POST')
    expect(calls[0].init.credentials).toBe('omit')
    const headers = new Headers(calls[0].init.headers)
    expect(headers.get('authorization')).toBe(`Bearer ${KEY}`)
    expect(headers.get('model')).toBe('s3-pro')
    expect(JSON.parse(String(calls[0].init.body))).toMatchObject({
      text: 'Hello there.',
      reference_id: 'voice-123',
      format: 'mp3'
    })
    expect(Array.from(result.audio)).toEqual([1, 2, 3, 4])
    expect(result.format).toBe('mp3')
  })

  it('honours the free-tier model and explicit format', async () => {
    let sentModel = ''
    await synthesizeFishAudioSpeech(
      { text: 'Hi.', voiceModelId: 'voice-123', format: 'wav' },
      deps(
        async (_url, init) => {
          sentModel = new Headers(init.headers).get('model') ?? ''
          return audioResponse([0], 'audio/wav')
        },
        { ttsModel: 's3-pro-free' }
      )
    )
    expect(sentModel).toBe('s3-pro-free')
  })
})

describe('cloneFishAudioVoice', () => {
  it('uploads samples as a private model', async () => {
    let body: unknown = null
    const result = await cloneFishAudioVoice(
      {
        title: 'Ada',
        samples: [
          {
            bytes: new Uint8Array([9, 9]),
            fileName: 'ada.wav',
            mimeType: 'audio/wav',
            transcript: 'Hello, I am Ada.'
          }
        ]
      },
      deps(async (_url, init) => {
        body = init.body
        return new Response(
          JSON.stringify({
            _id: 'voice-abc',
            title: 'Ada',
            state: 'trained',
            visibility: 'private'
          }),
          { status: 201, headers: { 'content-type': 'application/json' } }
        )
      })
    )

    if (!(body instanceof FormData)) {
      throw new Error('Expected a multipart form body')
    }
    expect(body.get('type')).toBe('tts')
    const form = body
    expect(form.get('train_mode')).toBe('fast')
    expect(form.get('visibility')).toBe('private')
    expect(form.getAll('voices')).toHaveLength(1)
    expect(form.getAll('texts')).toEqual(['Hello, I am Ada.'])
    expect(result).toEqual({
      id: 'voice-abc',
      title: 'Ada',
      state: 'trained',
      visibility: 'private'
    })
  })
})

describe('team policy and credentials', () => {
  it('fails closed before reading the key or calling the provider', async () => {
    const fetchImpl = vi.fn()
    const readApiKey = vi.fn(async () => KEY)
    await expect(
      synthesizeFishAudioSpeech(
        { text: 'Hi.', voiceModelId: 'voice-123' },
        {
          readApiKey,
          assertCloudVoiceAllowed: () => {
            throw new Error('dictation_cloud_blocked_by_team')
          },
          fetch: fetchImpl
        }
      )
    ).rejects.toThrow('dictation_cloud_blocked_by_team')
    expect(readApiKey).not.toHaveBeenCalled()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('reports an unauthorized key without echoing it', async () => {
    const error = await synthesizeFishAudioSpeech(
      { text: 'Hi.', voiceModelId: 'voice-123' },
      deps(
        async () =>
          new Response(JSON.stringify({ status: 401, message: `Invalid key ${KEY}` }), {
            status: 401,
            headers: { 'content-type': 'application/json' }
          })
      )
    ).catch((caught: unknown) => caught)

    if (!(error instanceof FishAudioRequestError)) {
      throw new Error('Expected a FishAudioRequestError')
    }
    expect(error).toBeInstanceOf(FishAudioRequestError)
    expect(error.code).toBe('unauthorized')
    expect(error.message).not.toContain(KEY)
    expect(error.message).toContain('[redacted]')
  })

  it('maps a missing credential to a safe error', async () => {
    await expect(
      synthesizeFishAudioSpeech(
        { text: 'Hi.', voiceModelId: 'voice-123' },
        {
          readApiKey: async () => {
            throw new Error('fish_audio_key_missing')
          },
          assertCloudVoiceAllowed: () => {},
          fetch: vi.fn()
        }
      )
    ).rejects.toThrow('fish_audio_key_missing')
  })

  it('redacts bearer tokens from provider messages', () => {
    expect(sanitizeFishAudioErrorMessage('Failed: Bearer abc.def-123', KEY)).toBe(
      'Failed: Bearer [redacted]'
    )
  })
})
