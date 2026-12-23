import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { OptionalString, requiredString } from '../rpc-param-primitives'
import {
  VOICE_CONSENT_EVIDENCE,
  VOICE_CONSENT_STATEMENT_MAX_LENGTH,
  VOICE_PERSON_NAME_MAX_LENGTH
} from '../../speech/voice/voice-profile'

/** A Fish Audio AI key is short; anything far longer is a paste mistake. */
export const FISH_AUDIO_KEY_MAX_LENGTH = 1024

/** One spoken sample for cloning, base64 encoded; the same 5s cap the dictation contract uses. */
export const VOICE_SAMPLE_MAX_BASE64_LENGTH = 4 * 1024 * 1024

export const FishAudioVoiceKeySet = lazyZodSchema(() =>
  z.object({
    apiKey: z.string().trim().min(1).max(FISH_AUDIO_KEY_MAX_LENGTH)
  })
)

export const VoiceProfileRead = lazyZodSchema(() =>
  z.object({
    botId: requiredString('Missing bot ID')
  })
)

/** Consent as the person gave it; the host never infers it. */
export const VoiceConsentParams = lazyZodSchema(() =>
  z.object({
    grantedBy: z.string().trim().min(1).max(VOICE_PERSON_NAME_MAX_LENGTH),
    evidence: z.enum(VOICE_CONSENT_EVIDENCE),
    statement: z.string().trim().min(1).max(VOICE_CONSENT_STATEMENT_MAX_LENGTH),
    grantedAt: z.string().trim().min(1),
    reference: OptionalString
  })
)

export const VoiceCloneSample = lazyZodSchema(() =>
  z.object({
    fileName: requiredString('Missing sample file name'),
    mimeType: requiredString('Missing sample MIME type'),
    audioBase64: z
      .string()
      .min(1, 'Missing voice sample')
      .max(VOICE_SAMPLE_MAX_BASE64_LENGTH, 'Voice sample is too large')
      .regex(/^[A-Za-z0-9+/]*={0,2}$/, 'Voice sample must be base64'),
    transcript: OptionalString
  })
)

export const VoiceCloneParams = lazyZodSchema(() =>
  z.object({
    botId: requiredString('Missing bot ID'),
    title: requiredString('Missing voice title'),
    samples: z.array(VoiceCloneSample).min(1).max(20),
    // Required: a clone without recorded consent is never created.
    consent: VoiceConsentParams
  })
)

export const SpeakAsBotParams = lazyZodSchema(() =>
  z.object({
    botId: requiredString('Missing bot ID'),
    text: z.string().trim().min(1, 'Missing reply text').max(20_000, 'Reply text is too long'),
    language: OptionalString
  })
)
