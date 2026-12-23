import { useCallback, useEffect, useState } from 'react'
import { Loader2, Lock, Play, RefreshCw, Unlink, UserCheck } from 'lucide-react'
import { Button } from '../../ui/button'
import { Input } from '../../ui/input'
import { Label } from '../../ui/label'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { useTranslate } from '@/i18n/use-translate'
import { readIpcErrorMessage } from '@/runtime/errors/ipc-error'
import { useInlineSuccess } from '@/hooks/use-inline-success'
import type { SecretAtRestProtection } from '../../../../../shared/secure-storage/secret-at-rest-protection'
import type {
  PersonVoiceProfile,
  VoiceConsentEvidence,
  VoiceSampleUpload
} from '../../../../../shared/speech/voice/voice-profile'
import { VOICE_CONSENT_EVIDENCE } from '../../../../../shared/speech/voice/voice-profile'

type VoiceCloningSettingsProps = {
  /** Bots that can be given a voice; free text when the caller cannot list them. */
  bots?: { id: string; name: string }[]
  cloudBlocked: boolean
}

type ConsentDraft = {
  grantedBy: string
  evidence: VoiceConsentEvidence
  statement: string
  reference: string
}

const EMPTY_CONSENT: ConsentDraft = {
  grantedBy: '',
  evidence: 'self-recorded',
  statement: '',
  reference: ''
}

function base64ToObjectUrl(base64: string, contentType: string): string {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return URL.createObjectURL(new Blob([bytes], { type: contentType }))
}

/**
 * Settings for per-person voices. A cloned voice is only created with a written consent
 * record, and that record is shown with the voice so it can be checked or revoked.
 */
export function VoiceCloningSettings({
  bots,
  cloudBlocked
}: VoiceCloningSettingsProps): React.JSX.Element {
  const t = useTranslate()
  const [keyConfigured, setKeyConfigured] = useState(false)
  const [protection, setProtection] = useState<SecretAtRestProtection | null>(null)
  const [keyDraft, setKeyDraft] = useState('')
  const [keyPending, setKeyPending] = useState(false)
  const [profiles, setProfiles] = useState<PersonVoiceProfile[]>([])
  const [botId, setBotId] = useState('')
  const [title, setTitle] = useState('')
  const [consent, setConsent] = useState<ConsentDraft>(EMPTY_CONSENT)
  const [samples, setSamples] = useState<VoiceSampleUpload[]>([])
  const [clonePending, setClonePending] = useState(false)
  const [playingFor, setPlayingFor] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fail = (caught: unknown): void =>
    setError(readIpcErrorMessage(caught) ?? 'Voice cloning failed.')
  const success = useInlineSuccess()

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const [status, list] = await Promise.all([
        window.api.speech.getFishAudioKeyStatus(),
        window.api.speech.listVoiceProfiles()
      ])
      setKeyConfigured(status.configured)
      setProtection(status.protection)
      setProfiles(list)
    } catch (readError) {
      fail(readError)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const saveKey = async (): Promise<void> => {
    if (!keyDraft.trim() || keyPending) {
      return
    }
    setKeyPending(true)
    setError(null)
    try {
      await window.api.speech.saveFishAudioKey(keyDraft)
      setKeyDraft('')
      success.confirm(t('components.settings.voice.cloning.saved', 'Saved.'))
    } catch (saveError) {
      fail(saveError)
    } finally {
      setKeyPending(false)
      await refresh()
    }
  }

  const clearKey = async (): Promise<void> => {
    setError(null)
    try {
      await window.api.speech.clearFishAudioKey()
    } catch (clearError) {
      fail(clearError)
    } finally {
      await refresh()
    }
  }

  const pickSamples = async (files: FileList | null): Promise<void> => {
    if (!files?.length) {
      return
    }
    const read: VoiceSampleUpload[] = []
    for (const file of Array.from(files).slice(0, 20)) {
      const bytes = new Uint8Array(await file.arrayBuffer())
      read.push({ bytes, fileName: file.name, mimeType: file.type || 'audio/wav' })
    }
    setSamples(read)
  }

  const clone = async (): Promise<void> => {
    if (cloudBlocked || clonePending || !botId.trim() || !title.trim() || !samples.length) {
      return
    }
    setClonePending(true)
    setError(null)
    try {
      await window.api.speech.cloneVoice({
        botId: botId.trim(),
        title: title.trim(),
        samples,
        consent: {
          grantedBy: consent.grantedBy.trim(),
          evidence: consent.evidence,
          statement: consent.statement.trim(),
          grantedAt: new Date().toISOString(),
          ...(consent.reference.trim() ? { reference: consent.reference.trim() } : {})
        }
      })
      setBotId('')
      setTitle('')
      setConsent(EMPTY_CONSENT)
      setSamples([])
      success.confirm(
        t('components.settings.voice.cloning.saved', 'Saved.')
      )
    } catch (cloneError) {
      fail(cloneError)
    } finally {
      setClonePending(false)
      await refresh()
    }
  }

  const speak = async (bot: string): Promise<void> => {
    setPlayingFor(bot)
    setError(null)
    try {
      const result = await window.api.speech.speakAsPerson({
        botId: bot,
        text: t(
          'components.settings.voice.cloning.testLine',
          'This is my voice, saying a short line out loud.'
        )
      })
      const url = base64ToObjectUrl(result.audioBase64, result.contentType)
      const audio = new Audio(url)
      audio.addEventListener('ended', () => URL.revokeObjectURL(url))
      await audio.play()
    } catch (speakError) {
      fail(speakError)
    } finally {
      setPlayingFor(null)
    }
  }

  const canClone =
    !cloudBlocked &&
    keyConfigured &&
    botId.trim() !== '' &&
    title.trim() !== '' &&
    samples.length > 0 &&
    consent.grantedBy.trim() !== '' &&
    consent.statement.trim() !== ''

  return (
    <SettingsGroup
      title={t('components.settings.voice.cloning.title', 'Cloned voices')}
      description={t(
        'components.settings.voice.cloning.description',
        'Give each person a voice of their own, cloned from their recorded permission.'
      )}
    >
      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm font-medium">
              {t('components.settings.voice.cloning.provider', 'Fish Audio key')}
            </p>
            <p className="text-xs text-muted-foreground">
              {keyConfigured
                ? protection === 'plaintext'
                  ? t(
                      'components.settings.voice.cloning.keyUnsealed',
                      'Saved on this computer, unencrypted: this host cannot seal secrets.'
                    )
                  : t(
                      'components.settings.voice.cloning.keySealed',
                      'Saved on this computer and sealed by the OS keychain.'
                    )
                : t(
                    'components.settings.voice.cloning.keyMissing',
                    'Add a Fish Audio key to speak in cloned voices.'
                  )}
            </p>
          </div>
          {keyConfigured ? (
            <Button variant="outline" size="sm" onClick={() => void clearKey()}>
              <Unlink className="mr-1.5 size-3.5" />
              {t('components.settings.voice.cloning.disconnect', 'Disconnect')}
            </Button>
          ) : null}
        </div>
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1 space-y-1.5">
            <Label htmlFor="fish-audio-key">
              {t('components.settings.voice.cloning.keyLabel', 'API key')}
            </Label>
            <Input
              id="fish-audio-key"
              type="password"
              autoComplete="off"
              value={keyDraft}
              placeholder="••••••••"
              onChange={(event) => setKeyDraft(event.target.value)}
            />
          </div>
          <Button
            size="sm"
            disabled={keyPending || !keyDraft.trim() || cloudBlocked}
            onClick={() => void saveKey()}
          >
            {keyPending ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : null}
            {t('components.settings.voice.cloning.saveKey', 'Save key')}
          </Button>
        </div>

        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Lock className="mt-0.5 size-3.5 shrink-0" />
          {t(
            'components.settings.voice.cloning.consentNotice',
            'Only clone a voice with that person\'s written permission. The permission is stored with the voice and can be revoked.'
          )}
        </p>

        {cloudBlocked ? (
          <p className="text-xs text-muted-foreground">
            {t(
              'components.settings.voice.cloning.blocked',
              'Cloud voice is turned off by your team, so cloned voices are unavailable. Dictation keeps running on this computer.'
            )}
          </p>
        ) : null}

        {profiles.length > 0 ? (
          <ul className="space-y-2">
            {profiles.map((profile) => (
              <li
                key={profile.botId}
                className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm">{profile.botId}</p>
                  <p className="text-xs text-muted-foreground">
                    {profile.source === 'library'
                      ? t('components.settings.voice.cloning.libraryVoice', 'Library voice')
                      : profile.consent
                        ? `${profile.consent.grantedBy} · ${profile.consent.evidence}`
                        : t(
                            'components.settings.voice.cloning.noConsent',
                            'No consent recorded: this voice will not be used.'
                          )}
                    {profile.modelState !== 'trained' ? ` · ${profile.modelState}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={playingFor !== null || cloudBlocked}
                    onClick={() => void speak(profile.botId)}
                  >
                    {playingFor === profile.botId ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Play className="size-3.5" />
                    )}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={cloudBlocked}
                    onClick={() =>
                      void window.api.speech
                        .refreshVoiceProfile(profile.botId)
                        .then(refresh)
                        .catch(fail)
                    }
                  >
                    <RefreshCw className="size-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      void window.api.speech
                        .removeVoiceProfile(profile.botId)
                        .then(refresh)
                        .catch(fail)
                    }
                  >
                    <Unlink className="size-3.5" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="space-y-2 rounded-lg border border-border p-3">
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <UserCheck className="size-4" />
            {t('components.settings.voice.cloning.addVoice', 'Clone a person\'s voice')}
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="voice-bot-id">
                {t('components.settings.voice.cloning.botId', 'Person (bot id)')}
              </Label>
              {bots && bots.length > 0 ? (
                <select
                  id="voice-bot-id"
                  className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
                  value={botId}
                  onChange={(event) => setBotId(event.target.value)}
                >
                  <option value="">{t('components.settings.voice.cloning.choose', 'Choose…')}</option>
                  {bots.map((bot) => (
                    <option key={bot.id} value={bot.id}>
                      {bot.name}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  id="voice-bot-id"
                  value={botId}
                  onChange={(event) => setBotId(event.target.value)}
                />
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="voice-title">
                {t('components.settings.voice.cloning.voiceTitle', 'Voice name')}
              </Label>
              <Input
                id="voice-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="voice-consent-person">
                {t('components.settings.voice.cloning.consentPerson', 'Who gave permission')}
              </Label>
              <Input
                id="voice-consent-person"
                value={consent.grantedBy}
                onChange={(event) =>
                  setConsent((current) => ({ ...current, grantedBy: event.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="voice-consent-evidence">
                {t('components.settings.voice.cloning.consentEvidence', 'How it was given')}
              </Label>
              <select
                id="voice-consent-evidence"
                className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
                value={consent.evidence}
                onChange={(event) =>
                  setConsent((current) => ({
                    ...current,
                    evidence: event.target.value as VoiceConsentEvidence
                  }))
                }
              >
                {VOICE_CONSENT_EVIDENCE.map((evidence) => (
                  <option key={evidence} value={evidence}>
                    {evidence === 'self-recorded'
                      ? t('components.settings.voice.cloning.evidenceSelf', 'They recorded it')
                      : t('components.settings.voice.cloning.evidenceWritten', 'Written permission')}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="voice-consent-reference">
                {t(
                  'components.settings.voice.cloning.consentReference',
                  'Where the permission is kept (optional)'
                )}
              </Label>
              <Input
                id="voice-consent-reference"
                value={consent.reference}
                onChange={(event) =>
                  setConsent((current) => ({ ...current, reference: event.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="voice-consent-statement">
                {t('components.settings.voice.cloning.consentStatement', 'Permission, in their words')}
              </Label>
              <Input
                id="voice-consent-statement"
                value={consent.statement}
                onChange={(event) =>
                  setConsent((current) => ({ ...current, statement: event.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="voice-samples">
                {t('components.settings.voice.cloning.samples', 'Voice samples (10–30 s each)')}
              </Label>
              <input
                id="voice-samples"
                type="file"
                accept="audio/*"
                multiple
                className="w-full text-sm"
                onChange={(event) => void pickSamples(event.target.files)}
              />
            </div>
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              {samples.length > 0
                ? t('components.settings.voice.cloning.sampleCount', '{} sample(s) ready')
                    .replace('{}', String(samples.length))
                : t(
                    'components.settings.voice.cloning.sampleHint',
                    'Samples are uploaded once for cloning and are not kept on this computer.'
                  )}
            </p>
            <Button
              size="sm"
              disabled={!canClone || clonePending}
              onClick={() => void clone()}
            >
              {clonePending ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : null}
              {t('components.settings.voice.cloning.clone', 'Create voice')}
            </Button>
          </div>
        </div>

        {error ? <p className="text-xs text-destructive">{error}</p> : null}
        {success.statusRegion}
      </div>
    </SettingsGroup>
  )
}
