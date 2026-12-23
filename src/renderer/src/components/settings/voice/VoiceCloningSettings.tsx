import { useCallback, useEffect, useState } from 'react'
import { Loader2, Lock, Play, RefreshCw, Unlink } from 'lucide-react'
import { Button } from '../../ui/button'
import { SettingsGroup } from '../section-layout/SettingsGroup'
import { useTranslate } from '@/i18n/use-translate'
import { readIpcErrorMessage } from '@/runtime/errors/ipc-error'
import { FishAudioKeySection } from './FishAudioKeySection'
import { VoiceCloneForm } from './VoiceCloneForm'
import type { SecretAtRestProtection } from '../../../../../shared/secure-storage/secret-at-rest-protection'
import type { PersonVoiceProfile } from '../../../../../shared/speech/voice/voice-profile'

type VoiceCloningSettingsProps = {
  /** Bots that can be given a voice; free text when the caller cannot list them. */
  bots?: { id: string; name: string }[]
  cloudBlocked: boolean
}

/** Fetches the reply in the person's voice and plays it once; the caller handles failure. */
async function speakReplyAsPerson(botId: string, text: string): Promise<void> {
  const result = await window.api.speech.speakAsPerson({ botId, text })
  const url = base64ToObjectUrl(result.audioBase64, result.contentType)
  const audio = new Audio(url)
  audio.onended = () => URL.revokeObjectURL(url)
  audio.onerror = () => URL.revokeObjectURL(url)
  await audio.play()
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
  const [profiles, setProfiles] = useState<PersonVoiceProfile[]>([])
  const [playingFor, setPlayingFor] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const fail = (caught: unknown): void =>
    setError(readIpcErrorMessage(caught) ?? 'The voice settings could not be read.')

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

  const speak = async (botId: string): Promise<void> => {
    setPlayingFor(botId)
    setError(null)
    try {
      await speakReplyAsPerson(
        botId,
        t(
          'components.settings.voice.cloning.testLine',
          'This is my voice, saying a short line out loud.'
        )
      )
    } catch (speakError) {
      fail(speakError)
    }
    setPlayingFor(null)
  }

  return (
    <SettingsGroup
      title={t('components.settings.voice.cloning.title', 'Cloned voices')}
      description={t(
        'components.settings.voice.cloning.description',
        'Give each person a voice of their own, cloned from their recorded permission.'
      )}
    >
      <div className="space-y-3 p-4">
        <FishAudioKeySection
          configured={keyConfigured}
          protection={protection}
          cloudBlocked={cloudBlocked}
          onSaved={refresh}
        />

        <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
          <Lock className="mt-0.5 size-3.5 shrink-0" />
          {t(
            'components.settings.voice.cloning.consentNotice',
            "Only clone a voice with that person's written permission. The permission is stored with the voice and can be revoked."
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

        <ul className="space-y-2 empty:hidden">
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

        <VoiceCloneForm
          bots={bots}
          cloudBlocked={cloudBlocked}
          keyConfigured={keyConfigured}
          onCloned={refresh}
        />

        {error ? <p className="text-xs text-destructive">{error}</p> : null}
      </div>
    </SettingsGroup>
  )
}
