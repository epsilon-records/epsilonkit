import * as z from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

/** Fish Audio is the verified provider behind "fish.ai" (the domain resolves to fish.audio). */
export const VOICE_PROVIDERS = ['fish-audio'] as const
export type VoiceProvider = (typeof VOICE_PROVIDERS)[number]

/** `s3-pro` is the documented TTS default; `s3-pro-free` is the same model on the free developer tier. */
export const FISH_AUDIO_DEFAULT_TTS_MODEL = 's3-pro'
export const FISH_AUDIO_FREE_TTS_MODEL = 's3-pro-free'

/** Where a voice came from decides whether it needs the person's consent. */
export const VOICE_SOURCES = ['cloned', 'library'] as const
export type VoiceSource = (typeof VOICE_SOURCES)[number]

export const VOICE_MODEL_STATES = ['created', 'training', 'trained', 'failed'] as const
export type VoiceModelState = (typeof VOICE_MODEL_STATES)[number]

/**
 * A public library voice is licensed by the provider and belongs to nobody here, so it needs no consent.
 * A cloned voice is the person's likeness and is only usable with their recorded permission.
 */
export const VOICE_CONSENT_EVIDENCE = ['self-recorded', 'written-permission'] as const
export type VoiceConsentEvidence = (typeof VOICE_CONSENT_EVIDENCE)[number]

/** One uploaded sample for cloning. It lives in memory only; nothing here is persisted. */
export type VoiceSampleUpload = {
  bytes: Uint8Array
  fileName: string
  mimeType: string
  /** What the clip says; the provider skips ASR when it is supplied. */
  transcript?: string
}

export const VOICE_CONSENT_STATEMENT_MAX_LENGTH = 2000
export const VOICE_PERSON_NAME_MAX_LENGTH = 200
export const VOICE_MODEL_ID_MAX_LENGTH = 200

const isoDate = lazyZodSchema(() =>
  z
    .string()
    .trim()
    .refine((value) => !Number.isNaN(Date.parse(value)), 'Consent date must be an ISO date')
)

/**
 * The record that makes a clone lawful to use. It is deliberately more than a boolean:
 * who consented, in what words, when, and where the written permission is kept.
 */
export const VoiceConsentRecord = lazyZodSchema(() =>
  z.object({
    /** The person whose voice this is, named so the record is attributable. */
    grantedBy: z.string().trim().min(1).max(VOICE_PERSON_NAME_MAX_LENGTH),
    evidence: z.enum(VOICE_CONSENT_EVIDENCE),
    /** The permission, as given; never an interpretation of it. */
    statement: z.string().trim().min(1).max(VOICE_CONSENT_STATEMENT_MAX_LENGTH),
    grantedAt: isoDate,
    /** Where the written permission is kept (ticket, folder, email). Never audio. */
    reference: z.string().trim().max(500).optional()
  })
)
export type VoiceConsentRecord = z.infer<typeof VoiceConsentRecord>

export const PersonVoiceProfile = lazyZodSchema(() =>
  z.object({
    /** The bot id is the person: one bot, one voice. */
    botId: z.string().trim().min(1).max(VOICE_MODEL_ID_MAX_LENGTH),
    provider: z.enum(VOICE_PROVIDERS),
    source: z.enum(VOICE_SOURCES),
    /** The provider's voice model id, passed as `reference_id` at speak time. */
    voiceModelId: z.string().trim().min(1).max(VOICE_MODEL_ID_MAX_LENGTH),
    modelState: z.enum(VOICE_MODEL_STATES),
    /** Required for cloned voices, absent for library voices. */
    consent: VoiceConsentRecord.nullable(),
    createdAt: isoDate,
    updatedAt: isoDate
  })
)
export type PersonVoiceProfile = z.infer<typeof PersonVoiceProfile>

export const VoiceProfileFile = lazyZodSchema(() =>
  z.object({
    version: z.literal(1),
    profiles: z.record(z.string(), PersonVoiceProfile)
  })
)
export type VoiceProfileFile = z.infer<typeof VoiceProfileFile>

export const VOICE_CONSENT_REQUIRED_ERROR = 'voice_clone_consent_required'
export const VOICE_PROFILE_MISSING_ERROR = 'voice_profile_missing'
export const VOICE_PROFILE_UNUSABLE_ERROR = 'voice_profile_not_ready'
export const FISH_AUDIO_KEY_MISSING_ERROR = 'fish_audio_key_missing'

export type VoiceProfileSpeakability = { ok: true } | { ok: false; code: string; message: string }

/**
 * Speak-time gate. Library voices pass; a cloned voice passes only with a complete consent
 * record. Anything else refuses rather than falling back to an uncloned voice, which would
 * be a different person talking.
 */
export function voiceProfileSpeakability(profile: PersonVoiceProfile): VoiceProfileSpeakability {
  if (profile.source === 'library') {
    return profile.modelState === 'trained'
      ? { ok: true }
      : {
          ok: false,
          code: VOICE_PROFILE_UNUSABLE_ERROR,
          message: 'This library voice is not ready yet.'
        }
  }
  const consent = profile.consent
  if (!consent) {
    return {
      ok: false,
      code: VOICE_CONSENT_REQUIRED_ERROR,
      message: `No recorded consent to clone ${profile.botId}'s voice.`
    }
  }
  const parsed = VoiceConsentRecord.safeParse(consent)
  if (!parsed.success) {
    return {
      ok: false,
      code: VOICE_CONSENT_REQUIRED_ERROR,
      message: `The consent record for ${profile.botId}'s voice is incomplete.`
    }
  }
  if (profile.modelState !== 'trained') {
    return {
      ok: false,
      code: VOICE_PROFILE_UNUSABLE_ERROR,
      message: 'This cloned voice is still training.'
    }
  }
  return { ok: true }
}

/** Present the consent record exactly as recorded when it must be confirmed or revoked. */
export function describeVoiceConsent(consent: VoiceConsentRecord): string {
  return `${consent.grantedBy} (${consent.evidence}) on ${consent.grantedAt}: ${consent.statement}`
}
