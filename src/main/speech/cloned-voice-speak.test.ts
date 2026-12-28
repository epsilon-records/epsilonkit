import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  cloneVoiceForPerson,
  refreshClonedVoiceState,
  speakAsPerson,
  type ClonedVoiceDeps
} from './cloned-voice-speak'
import { createVoiceProfileStore, type VoiceProfileStore } from './voice-profile-store'
import type { VoiceConsentRecord } from '../../shared/speech/voice/voice-profile'

const KEY = 'fish-live-key-abcdef123456'
const consent: VoiceConsentRecord = {
  grantedBy: 'Ada Lovelace',
  evidence: 'self-recorded',
  statement: 'I recorded this sample myself and agree to it being used for my assistant voice.',
  grantedAt: '2026-01-05T10:00:00.000Z'
}

const dirs: string[] = []
async function profiles(): Promise<VoiceProfileStore> {
  const dir = await mkdtemp(join(tmpdir(), 'orca-cloned-voice-'))
  dirs.push(dir)
  return createVoiceProfileStore({ dir })
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

function deps(store: VoiceProfileStore, overrides: Partial<ClonedVoiceDeps> = {}): ClonedVoiceDeps {
  return {
    store,
    readApiKey: async () => KEY,
    assertCloudVoiceAllowed: () => {},
    ...overrides
  }
}

const audioFetch = (bytes: number[] = [7, 7, 7]) =>
  vi.fn(
    async (_url: string, _init: RequestInit) => new Response(new Uint8Array(bytes), { status: 200 })
  )

describe('speakAsPerson', () => {
  it('synthesizes a reply in the bots cloned voice', async () => {
    const store = await profiles()
    await store.upsert({
      botId: 'bot-ada',
      provider: 'fish-audio',
      source: 'cloned',
      voiceModelId: 'voice-ada',
      modelState: 'trained',
      consent
    })
    const fetchImpl = audioFetch()

    const result = await speakAsPerson(
      { botId: 'bot-ada', text: 'Yes, I read it.' },
      deps(store, { fetch: fetchImpl })
    )

    expect(result.voiceModelId).toBe('voice-ada')
    expect(result.cloned).toBe(true)
    expect(Array.from(result.audio)).toEqual([7, 7, 7])
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(JSON.parse(String(fetchImpl.mock.calls[0][1]?.body))).toMatchObject({
      text: 'Yes, I read it.',
      reference_id: 'voice-ada'
    })
  })

  it('fails closed when the team blocks cloud voice, without any request', async () => {
    const store = await profiles()
    await store.upsert({
      botId: 'bot-ada',
      provider: 'fish-audio',
      source: 'cloned',
      voiceModelId: 'voice-ada',
      modelState: 'trained',
      consent
    })
    const fetchImpl = audioFetch()
    const readApiKey = vi.fn(async () => KEY)

    await expect(
      speakAsPerson(
        { botId: 'bot-ada', text: 'Hello.' },
        deps(store, {
          fetch: fetchImpl,
          readApiKey,
          assertCloudVoiceAllowed: () => {
            throw new Error('dictation_cloud_blocked_by_team')
          }
        })
      )
    ).rejects.toThrow('dictation_cloud_blocked_by_team')
    // No key read and no audio sent: the block is enforced before the credential is touched.
    expect(readApiKey).not.toHaveBeenCalled()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('fails safely when the credential is missing', async () => {
    const store = await profiles()
    await store.upsert({
      botId: 'bot-ada',
      provider: 'fish-audio',
      source: 'cloned',
      voiceModelId: 'voice-ada',
      modelState: 'trained',
      consent
    })
    const fetchImpl = audioFetch()

    await expect(
      speakAsPerson(
        { botId: 'bot-ada', text: 'Hello.' },
        deps(store, {
          fetch: fetchImpl,
          readApiKey: async () => {
            throw new Error('fish_audio_key_missing')
          }
        })
      )
    ).rejects.toThrow('fish_audio_key_missing')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('refuses a cloned voice whose consent was never recorded', async () => {
    const store = await profiles()
    // Bypass the store's own guard to prove the speak path checks again.
    const raw = JSON.parse(
      JSON.stringify({
        botId: 'bot-ada',
        provider: 'fish-audio',
        source: 'cloned',
        voiceModelId: 'voice-ada',
        modelState: 'trained',
        consent: null,
        createdAt: '2026-01-05T10:00:00.000Z',
        updatedAt: '2026-01-05T10:00:00.000Z'
      })
    )
    vi.spyOn(store, 'get').mockResolvedValue(raw)
    const fetchImpl = audioFetch()

    await expect(
      speakAsPerson({ botId: 'bot-ada', text: 'Hello.' }, deps(store, { fetch: fetchImpl }))
    ).rejects.toThrow('voice_clone_consent_required')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('refuses an unknown person rather than speaking as someone else', async () => {
    const store = await profiles()
    const fetchImpl = audioFetch()
    await expect(
      speakAsPerson({ botId: 'bot-nobody', text: 'Hello.' }, deps(store, { fetch: fetchImpl }))
    ).rejects.toThrow('voice_profile_not_ready')
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})

describe('cloneVoiceForPerson', () => {
  it('creates a private clone and saves the consent with the profile', async () => {
    const store = await profiles()
    const fetchImpl = vi.fn(
      async (_url: string, _init: RequestInit) =>
        new Response(JSON.stringify({ _id: 'voice-new', state: 'trained' }), { status: 201 })
    )

    const profile = await cloneVoiceForPerson(
      {
        botId: 'bot-ada',
        title: 'Ada',
        samples: [{ bytes: new Uint8Array([1, 2, 3]), fileName: 'ada.wav', mimeType: 'audio/wav' }],
        consent
      },
      deps(store, { fetch: fetchImpl })
    )

    expect(profile.voiceModelId).toBe('voice-new')
    expect(profile.consent?.grantedBy).toBe('Ada Lovelace')
    const form: unknown = fetchImpl.mock.calls[0][1]?.body
    if (!(form instanceof FormData)) {
      throw new Error('Expected a multipart form body')
    }
    expect(form.get('visibility')).toBe('private')
    expect((await store.get('bot-ada'))?.voiceModelId).toBe('voice-new')
  })

  it('never uploads a sample without a complete consent record', async () => {
    const store = await profiles()
    const fetchImpl = vi.fn()
    await expect(
      cloneVoiceForPerson(
        {
          botId: 'bot-ada',
          title: 'Ada',
          samples: [{ bytes: new Uint8Array([1]), fileName: 'a.wav', mimeType: 'audio/wav' }],
          consent: { ...consent, grantedBy: '' }
        },
        deps(store, { fetch: fetchImpl })
      )
    ).rejects.toThrow('voice_clone_consent_required')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('polls a clone until the provider reports it trained', async () => {
    const store = await profiles()
    await store.upsert({
      botId: 'bot-ada',
      provider: 'fish-audio',
      source: 'cloned',
      voiceModelId: 'voice-new',
      modelState: 'training',
      consent
    })
    const fetchImpl = vi.fn(
      async (_url: string, _init: RequestInit) =>
        new Response(JSON.stringify({ _id: 'voice-new', state: 'trained' }), { status: 200 })
    )

    const profile = await refreshClonedVoiceState('bot-ada', deps(store, { fetch: fetchImpl }))
    expect(profile.modelState).toBe('trained')
  })
})
