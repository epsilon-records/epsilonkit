import { useState } from 'react'
import { Loader2, UserCheck } from 'lucide-react'
import { Button } from '../../ui/button'
import { Input } from '../../ui/input'
import { Label } from '../../ui/label'
import { useTranslate } from '@/i18n/use-translate'
import { readIpcErrorMessage } from '@/runtime/errors/ipc-error'
import {
  VOICE_CONSENT_EVIDENCE,
  type VoiceConsentEvidence,
  type VoiceSampleUpload
} from '../../../../../shared/speech/voice/voice-profile'

const EMPTY_CONSENT: {
  grantedBy: string
  evidence: VoiceConsentEvidence
  statement: string
  reference: string
} = {
  grantedBy: '',
  evidence: 'self-recorded',
  statement: '',
  reference: ''
}

/** The select only offers catalog evidence kinds, so an unknown value keeps the current one. */
function toConsentEvidence(value: string, current: VoiceConsentEvidence): VoiceConsentEvidence {
  return VOICE_CONSENT_EVIDENCE.find((evidence) => evidence === value) ?? current
}

/** Sends the samples plus the permission; the host refuses a clone without a consent record. */
async function cloneVoiceWithConsent(input: {
  botId: string
  title: string
  samples: VoiceSampleUpload[]
  consent: {
    grantedBy: string
    evidence: VoiceConsentEvidence
    statement: string
    reference: string
  }
}): Promise<void> {
  await window.api.speech.cloneVoice({
    botId: input.botId,
    title: input.title,
    samples: input.samples,
    consent: {
      grantedBy: input.consent.grantedBy.trim(),
      evidence: input.consent.evidence,
      statement: input.consent.statement.trim(),
      grantedAt: new Date().toISOString(),
      ...(input.consent.reference.trim() ? { reference: input.consent.reference.trim() } : {})
    }
  })
}

type VoiceCloneFormProps = {
  bots?: { id: string; name: string }[]
  cloudBlocked: boolean
  keyConfigured: boolean
  onCloned: () => Promise<void>
}

/** Cloning a person's voice: their samples plus the permission that makes the clone lawful. */
export function VoiceCloneForm({
  bots,
  cloudBlocked,
  keyConfigured,
  onCloned
}: VoiceCloneFormProps): React.JSX.Element {
  const t = useTranslate()
  const [botId, setBotId] = useState('')
  const [title, setTitle] = useState('')
  const [consent, setConsent] = useState(EMPTY_CONSENT)
  const [samples, setSamples] = useState<VoiceSampleUpload[]>([])
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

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

  const canClone =
    !cloudBlocked &&
    keyConfigured &&
    botId.trim() !== '' &&
    title.trim() !== '' &&
    samples.length > 0 &&
    consent.grantedBy.trim() !== '' &&
    consent.statement.trim() !== ''

  const clone = async (): Promise<void> => {
    if (!canClone || pending) {
      return
    }
    setPending(true)
    setError(null)
    try {
      await cloneVoiceWithConsent({
        botId: botId.trim(),
        title: title.trim(),
        samples,
        consent
      })
      setBotId('')
      setTitle('')
      setConsent(EMPTY_CONSENT)
      setSamples([])
      await onCloned()
    } catch (cloneError) {
      setError(readIpcErrorMessage(cloneError) ?? 'The voice could not be cloned.')
    }
    setPending(false)
  }

  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      <p className="flex items-center gap-1.5 text-sm font-medium">
        <UserCheck className="size-4" />
        {t('components.settings.voice.cloning.addVoice', "Clone a person's voice")}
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
                evidence: toConsentEvidence(event.target.value, current.evidence)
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
            ? t('components.settings.voice.cloning.sampleCount', 'Voice samples are ready.')
            : t(
                'components.settings.voice.cloning.sampleHint',
                'Samples are uploaded once for cloning and are not kept on this computer.'
              )}
        </p>
        <Button size="sm" disabled={!canClone || pending} onClick={() => void clone()}>
          {pending ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : null}
          {t('components.settings.voice.cloning.clone', 'Create voice')}
        </Button>
      </div>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  )
}
