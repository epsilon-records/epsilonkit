import { useState } from 'react'
import { Loader2, Unlink } from 'lucide-react'
import { Button } from '../../ui/button'
import { Input } from '../../ui/input'
import { Label } from '../../ui/label'
import { useTranslate } from '@/i18n/use-translate'
import { readIpcErrorMessage } from '@/runtime/errors/ipc-error'
import type { SecretAtRestProtection } from '../../../../../shared/secure-storage/secret-at-rest-protection'

/** Saves the key, then reloads the status the section shows. */
async function saveKey(draft: string, onSaved: () => Promise<void>): Promise<void> {
  await window.api.speech.saveFishAudioKey(draft)
  await onSaved()
}

type FishAudioKeySectionProps = {
  configured: boolean
  protection: SecretAtRestProtection | null
  cloudBlocked: boolean
  onSaved: () => Promise<void>
}

/** The Fish Audio credential: saved sealed on this host, never shown back to the renderer. */
export function FishAudioKeySection({
  configured,
  protection,
  cloudBlocked,
  onSaved
}: FishAudioKeySectionProps): React.JSX.Element {
  const t = useTranslate()
  const [draft, setDraft] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async (): Promise<void> => {
    if (!draft.trim() || pending) {
      return
    }
    setPending(true)
    setError(null)
    try {
      await saveKey(draft, onSaved)
      setDraft('')
    } catch (saveError) {
      setError(readIpcErrorMessage(saveError) ?? 'The key could not be saved.')
    }
    setPending(false)
  }

  const clear = async (): Promise<void> => {
    setError(null)
    try {
      await window.api.speech.clearFishAudioKey()
      await onSaved()
    } catch (clearError) {
      setError(readIpcErrorMessage(clearError) ?? 'The key could not be removed.')
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-medium">
            {t('components.settings.voice.cloning.provider', 'Fish Audio key')}
          </p>
          <p className="text-xs text-muted-foreground">
            {configured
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
        {configured ? (
          <Button variant="outline" size="sm" onClick={() => void clear()}>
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
            value={draft}
            placeholder="••••••••"
            onChange={(event) => setDraft(event.target.value)}
          />
        </div>
        <Button
          size="sm"
          disabled={pending || !draft.trim() || cloudBlocked}
          onClick={() => void save()}
        >
          {pending ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : null}
          {t('components.settings.voice.cloning.saveKey', 'Save key')}
        </Button>
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  )
}
