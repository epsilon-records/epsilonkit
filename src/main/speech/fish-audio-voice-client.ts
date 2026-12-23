import {
  FISH_AUDIO_DEFAULT_TTS_MODEL,
  VOICE_MODEL_STATES,
  type VoiceModelState,
  type VoiceSampleUpload
} from '../../shared/speech/voice/voice-profile'

/**
 * Fish Audio (the provider behind "fish.ai", which resolves to fish.audio).
 * Docs: https://docs.fish.audio/features/text-to-speech (POST /v1/tts)
 *       https://docs.fish.audio/features/voice-cloning (POST /model)
 *       https://docs.fish.audio/api-reference/endpoint/model/get-model (GET /model/{id})
 */
export const FISH_AUDIO_API_ORIGIN = 'https://api.fish.audio'
export const FISH_AUDIO_TTS_PATH = '/v1/tts'
export const FISH_AUDIO_MODEL_PATH = '/model'

export type FishAudioAudioFormat = 'mp3' | 'wav' | 'pcm'
export type FishAudioLatency = 'low' | 'balanced' | 'normal'

export type FishAudioFetch = (url: string, init: RequestInit) => Promise<Response>

/** A sample sent for cloning: the person's own recording, never logged or persisted by this code. */
export type FishAudioCloneSample = VoiceSampleUpload

export type FishAudioSynthesisRequest = {
  text: string
  /** A library or cloned voice model id, sent as `reference_id`. */
  voiceModelId: string
  format?: FishAudioAudioFormat
  latency?: FishAudioLatency
  language?: string
}

export type FishAudioSynthesisResult = {
  audio: Uint8Array
  contentType: string
  format: FishAudioAudioFormat
}

export type FishAudioCloneRequest = {
  title: string
  description?: string
  samples: readonly FishAudioCloneSample[]
}

export type FishAudioVoiceModel = {
  id: string
  title: string
  state: VoiceModelState
  visibility: string
}

export type FishAudioVoiceClientDeps = {
  /** Reads the provider key from the host secret store; the value never leaves this module. */
  readApiKey: () => Promise<string>
  /** Fail-closed team policy check, run before any request is built or dispatched. */
  assertCloudVoiceAllowed: () => void
  fetch?: FishAudioFetch
  ttsModel?: string
}

export type FishAudioErrorCode =
  | 'unauthorized'
  | 'payment_required'
  | 'bad_request'
  | 'not_found'
  | 'rate_limited'
  | 'provider_error'
  | 'network'

export class FishAudioRequestError extends Error {
  constructor(
    readonly code: FishAudioErrorCode,
    message: string,
    readonly status?: number
  ) {
    super(message)
    this.name = 'FishAudioRequestError'
  }
}

/** Errors must never echo the key or a bearer token back into a log, a toast or a test failure. */
export function sanitizeFishAudioErrorMessage(message: string, apiKey = ''): string {
  const redacted = (apiKey.length >= 8 ? message.split(apiKey).join('[redacted]') : message)
    .replace(/\bsk-[A-Za-z0-9_-]+/g, '[redacted]')
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [redacted]')
    .trim()
  return redacted || 'Fish Audio request failed'
}

function errorCodeForStatus(status: number): FishAudioErrorCode {
  if (status === 400 || status === 415) {
    return 'bad_request'
  }
  if (status === 401 || status === 403) {
    return 'unauthorized'
  }
  if (status === 402) {
    return 'payment_required'
  }
  if (status === 404) {
    return 'not_found'
  }
  if (status === 429) {
    return 'rate_limited'
  }
  return 'provider_error'
}

async function readErrorMessage(response: Response, apiKey: string): Promise<string> {
  try {
    const body: unknown = await response.json()
    if (body && typeof body === 'object') {
      const record = body as { message?: unknown; reason?: unknown }
      const message = typeof record.message === 'string' ? record.message : record.reason
      if (typeof message === 'string' && message.trim()) {
        return sanitizeFishAudioErrorMessage(message, apiKey)
      }
    }
  } catch {
    // A non-JSON error body says nothing safe; fall through to the status.
  }
  return `Fish Audio request failed with status ${response.status}`
}

async function defaultFetch(url: string, init: RequestInit): Promise<Response> {
  const { getMainHttpClient } = await import('../network/http-client')
  return getMainHttpClient().fetch(url, init)
}

function urlFor(path: string): string {
  return `${FISH_AUDIO_API_ORIGIN}${path}`
}

/**
 * Every request passes the same gate: team policy first (fail closed), then the sealed key,
 * then the network. A blocked team never reaches the provider and never uploads audio.
 */
async function authorizedRequest(
  url: string,
  deps: FishAudioVoiceClientDeps,
  build: (apiKey: string) => RequestInit
): Promise<Response> {
  // Checked before reading the key so a blocked team learns nothing about credentials either.
  deps.assertCloudVoiceAllowed()
  const apiKey = await deps.readApiKey()
  const fetchImpl = deps.fetch ?? defaultFetch
  let response: Response
  try {
    response = await fetchImpl(url, build(apiKey))
  } catch (error) {
    throw new FishAudioRequestError(
      'network',
      sanitizeFishAudioErrorMessage(
        error instanceof Error ? error.message : 'Fish Audio could not be reached',
        apiKey
      )
    )
  }
  // Failures become sanitized errors here, so no caller ever holds a body that echoed the key.
  if (!response.ok) {
    throw new FishAudioRequestError(
      errorCodeForStatus(response.status),
      await readErrorMessage(response, apiKey),
      response.status
    )
  }
  return response
}

/** Speak `text` in a person's voice. `reference_id` is the saved voice model. */
export async function synthesizeFishAudioSpeech(
  request: FishAudioSynthesisRequest,
  deps: FishAudioVoiceClientDeps
): Promise<FishAudioSynthesisResult> {
  const format = request.format ?? 'mp3'
  const body = {
    text: request.text,
    reference_id: request.voiceModelId,
    format,
    latency: request.latency ?? 'balanced',
    ...(request.language ? { language: request.language } : {})
  }
  const response = await authorizedRequest(urlFor(FISH_AUDIO_TTS_PATH), deps, (apiKey) => ({
    method: 'POST',
    credentials: 'omit',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      // The documented TTS model selector; s3-pro-free is the same model on the free tier.
      model: deps.ttsModel ?? FISH_AUDIO_DEFAULT_TTS_MODEL
    },
    body: JSON.stringify(body)
  }))
  return {
    audio: new Uint8Array(await response.arrayBuffer()),
    contentType: response.headers.get('content-type') ?? `audio/${format}`,
    format
  }
}

/** Create a private voice model from the person's own samples. Public cloning is never offered. */
export async function cloneFishAudioVoice(
  request: FishAudioCloneRequest,
  deps: FishAudioVoiceClientDeps
): Promise<FishAudioVoiceModel> {
  if (request.samples.length === 0) {
    throw new FishAudioRequestError('bad_request', 'At least one voice sample is required')
  }
  const form = new FormData()
  form.set('type', 'tts')
  form.set('title', request.title)
  if (request.description) {
    form.set('description', request.description)
  }
  form.set('train_mode', 'fast')
  // Private: a cloned person's voice must never become a public or unlisted model.
  form.set('visibility', 'private')
  for (const sample of request.samples) {
    // Copy into a fresh ArrayBuffer-backed view: Blob rejects SharedArrayBuffer-backed views.
    form.append(
      'voices',
      new Blob([new Uint8Array(sample.bytes)], { type: sample.mimeType }),
      sample.fileName
    )
    if (sample.transcript) {
      form.append('texts', sample.transcript)
    }
  }
  const response = await authorizedRequest(urlFor(FISH_AUDIO_MODEL_PATH), deps, (apiKey) => ({
    method: 'POST',
    credentials: 'omit',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form
  }))
  return parseVoiceModel(await response.json())
}

/** Poll a clone's training state; only a `trained` model is spoken with. */
export async function getFishAudioVoiceModel(
  voiceModelId: string,
  deps: FishAudioVoiceClientDeps
): Promise<FishAudioVoiceModel> {
  const response = await authorizedRequest(
    urlFor(`${FISH_AUDIO_MODEL_PATH}/${encodeURIComponent(voiceModelId)}`),
    deps,
    (apiKey) => ({
      method: 'GET',
      credentials: 'omit',
      headers: { Authorization: `Bearer ${apiKey}` }
    })
  )
  return parseVoiceModel(await response.json())
}

function parseVoiceModel(body: unknown): FishAudioVoiceModel {
  if (!body || typeof body !== 'object') {
    throw new FishAudioRequestError('provider_error', 'Fish Audio returned an unreadable voice')
  }
  const record = body as {
    _id?: unknown
    id?: unknown
    title?: unknown
    state?: unknown
    visibility?: unknown
  }
  const id = typeof record._id === 'string' ? record._id : record.id
  if (typeof id !== 'string' || !id) {
    throw new FishAudioRequestError('provider_error', 'Fish Audio returned a voice without an id')
  }
  const state = VOICE_MODEL_STATES.find((candidate) => candidate === record.state) ?? 'created'
  return {
    id,
    title: typeof record.title === 'string' ? record.title : '',
    state,
    visibility: typeof record.visibility === 'string' ? record.visibility : 'private'
  }
}
