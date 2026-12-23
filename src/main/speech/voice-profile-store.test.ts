import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createVoiceProfileStore, VOICE_PROFILE_FILE } from './voice-profile-store'
import type { VoiceConsentRecord } from '../../shared/speech/voice/voice-profile'

const consent: VoiceConsentRecord = {
  grantedBy: 'Ada Lovelace',
  evidence: 'written-permission',
  statement: 'I agree to my voice being cloned for the assistant.',
  grantedAt: '2026-01-05T10:00:00.000Z',
  reference: 'ticket #42'
}

const dirs: string[] = []
async function store() {
  const dir = await mkdtemp(join(tmpdir(), 'orca-voice-profile-'))
  dirs.push(dir)
  return {
    dir,
    store: createVoiceProfileStore({ dir, now: () => new Date('2026-01-06T00:00:00.000Z') })
  }
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('voice profile store', () => {
  it('resolves a person voice by bot id at speak time', async () => {
    const { store: profiles } = await store()
    await profiles.upsert({
      botId: 'bot-ada',
      provider: 'fish-audio',
      source: 'cloned',
      voiceModelId: 'voice-ada',
      modelState: 'trained',
      consent
    })
    await profiles.upsert({
      botId: 'bot-grace',
      provider: 'fish-audio',
      source: 'library',
      voiceModelId: 'voice-grace',
      modelState: 'trained',
      consent: null
    })

    expect(await profiles.get('bot-ada')).toMatchObject({
      botId: 'bot-ada',
      voiceModelId: 'voice-ada',
      source: 'cloned',
      consent: { grantedBy: 'Ada Lovelace' }
    })
    expect(await profiles.get('bot-grace')).toMatchObject({ source: 'library', consent: null })
    expect(await profiles.get('bot-nobody')).toBeNull()
    expect((await profiles.list()).map((profile) => profile.botId).sort()).toEqual([
      'bot-ada',
      'bot-grace'
    ])
  })

  it('refuses a cloned voice with no consent record', async () => {
    const { store: profiles } = await store()
    await expect(
      profiles.upsert({
        botId: 'bot-ada',
        provider: 'fish-audio',
        source: 'cloned',
        voiceModelId: 'voice-ada',
        modelState: 'trained',
        consent: null
      })
    ).rejects.toThrow('voice_clone_consent_required')
    expect(await profiles.get('bot-ada')).toBeNull()
  })

  it('keeps no audio and no secrets on disk', async () => {
    const { dir, store: profiles } = await store()
    await profiles.upsert({
      botId: 'bot-ada',
      provider: 'fish-audio',
      source: 'cloned',
      voiceModelId: 'voice-ada',
      modelState: 'trained',
      consent
    })
    const raw = await readFile(join(dir, VOICE_PROFILE_FILE), 'utf8')
    expect(raw).toContain('voice-ada')
    expect(raw).not.toMatch(/api[_-]?key|bearer|\.wav|\.mp3/i)
  })

  it('updates training state and replaces consent, then removes the profile', async () => {
    const { store: profiles } = await store()
    await profiles.upsert({
      botId: 'bot-ada',
      provider: 'fish-audio',
      source: 'cloned',
      voiceModelId: 'voice-ada',
      modelState: 'training',
      consent
    })

    expect((await profiles.setModelState('bot-ada', 'trained')).modelState).toBe('trained')
    const rescinded = { ...consent, statement: 'I withdraw my permission.' }
    expect((await profiles.recordConsent('bot-ada', rescinded)).consent).toEqual(rescinded)

    expect(await profiles.remove('bot-ada')).toBe(true)
    expect(await profiles.get('bot-ada')).toBeNull()
    expect(await profiles.remove('bot-ada')).toBe(false)
  })

  it('treats a corrupt file as empty rather than trusting a stale pointer', async () => {
    const { dir } = await store()
    const profiles = createVoiceProfileStore({ dir })
    await rm(join(dir, VOICE_PROFILE_FILE), { force: true })
    await rm(dir, { recursive: true, force: true })
    expect(await profiles.get('bot-ada')).toBeNull()
  })
})
