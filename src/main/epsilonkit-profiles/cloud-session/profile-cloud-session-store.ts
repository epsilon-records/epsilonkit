import { existsSync, readFileSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { englishTranslate } from '../../../shared/i18n/english-translate'
import { getRuntimeDesktopSurface } from '../../runtime/construction/runtime-desktop-surface'
import { getSecretStore } from '../../../shared/secure-storage/secret-store'
import {
  EpsilonKitCloudSessionStorageRefusedError,
  sealedStorageRefusal
} from './profile-cloud-session-sealing'
import { isUnreadableError, writeSecureJsonFile } from '../../../shared/secure-storage/secure-file'
import type {
  EpsilonKitCloudCapabilities,
  EpsilonKitCloudOrgSummary,
  EpsilonKitCloudSessionPersistence
} from '../../../shared/epsilonkit-profiles/epsilonkit-profiles'
import { getEpsilonKitProfileDirectory } from '../profile-storage-paths'
import { allowsPlaintextEpsilonKitCloudSession } from '../cloud-auth/profile-cloud-auth-config'
import {
  decodeStoredEpsilonKitCloudSession,
  sealedSessionFormat,
  type PersistedEncryptedSession,
  type PersistedPlaintextSession
} from './profile-cloud-session-codec'
import { observeActiveTeamSession } from '../cloud-auth/active-team-capabilities'
import type { EpsilonKitCloudWakeToken } from './profile-cloud-session-exchange'

export type EpsilonKitCloudSession = {
  accessToken: string
  refreshToken: string
  expiresAt: number
  capabilities: EpsilonKitCloudCapabilities
  organizations?: EpsilonKitCloudOrgSummary[]
  /** Whose tokens these are, so a profile linked to someone else never uses them. Absent on older files. */
  identity?: EpsilonKitCloudSessionIdentity
  /** The last refresh's wake token, kept so a launch can dial before the next refresh. */
  wakeToken?: EpsilonKitCloudWakeToken
}

export type EpsilonKitCloudSessionIdentity = { userId: string; cloudProfileId: string }

export type EpsilonKitCloudSessionReadResult =
  | {
      status: 'found'
      session: EpsilonKitCloudSession
      persistence: EpsilonKitCloudSessionPersistence
    }
  | { status: 'missing'; persistence: 'none' }
  | { status: 'decrypt-failed'; persistence: 'none'; error: string }
  /** Unlike decrypt-failed, unreadable proves nothing and must not authorize replacement. */
  | { status: 'unreadable'; persistence: 'none'; error: string }

type CachedEpsilonKitCloudSession = {
  session: EpsilonKitCloudSession
  persistence: Exclude<EpsilonKitCloudSessionPersistence, 'none'>
}

const memorySessions = new Map<string, CachedEpsilonKitCloudSession>()
export const MAX_MEMORY_CLOUD_SESSIONS = 64

function rememberMemorySession(key: string, session: CachedEpsilonKitCloudSession): void {
  memorySessions.delete(key)
  memorySessions.set(key, session)
  while (memorySessions.size > MAX_MEMORY_CLOUD_SESSIONS) {
    const oldest = memorySessions.keys().next()
    if (oldest.done || oldest.value === key) {
      break
    }
    memorySessions.delete(oldest.value)
  }
}

export function epsilonkitCloudSessionKey(profileId: string, userDataPath: string): string {
  return `${userDataPath}\0${profileId}`
}

export function getEpsilonKitCloudSessionPath(profileId: string, userDataPath: string): string {
  return join(getEpsilonKitProfileDirectory(profileId, userDataPath), 'account-session.json.enc')
}

// Disk may hold spent tokens: retry unsaved rotations on reads/quit until saved or superseded.
const unsavedRotations = new Map<
  string,
  { profileId: string; userDataPath: string; session: EpsilonKitCloudSession }
>()

function writeEpsilonKitCloudSession(
  profileId: string,
  userDataPath: string,
  session: EpsilonKitCloudSession,
  requireSealed = false
): EpsilonKitCloudSessionPersistence {
  const cacheKey = epsilonkitCloudSessionKey(profileId, userDataPath)
  const secrets = getSecretStore()
  // Checked at write time: the store can change while a remote sign-in waits on the browser.
  const refusal = requireSealed ? sealedStorageRefusal(secrets) : null
  if (refusal) {
    throw new EpsilonKitCloudSessionStorageRefusedError(refusal)
  }
  if (secrets.isEncryptionAvailable()) {
    const encrypted: PersistedEncryptedSession = {
      version: 1,
      format: sealedSessionFormat(secrets),
      savedAt: Date.now(),
      ciphertext: secrets.encryptString(JSON.stringify(session)).toString('base64')
    }
    writeSecureJsonFile(getEpsilonKitCloudSessionPath(profileId, userDataPath), encrypted)
    rememberMemorySession(cacheKey, { session, persistence: 'encrypted' })
    return 'encrypted'
  }

  if (allowsPlaintextEpsilonKitCloudSession()) {
    const plaintext: PersistedPlaintextSession = {
      version: 1,
      format: 'dev-plaintext-v1',
      savedAt: Date.now(),
      session
    }
    writeSecureJsonFile(getEpsilonKitCloudSessionPath(profileId, userDataPath), plaintext)
    rememberMemorySession(cacheKey, { session, persistence: 'dev-plaintext' })
    return 'dev-plaintext'
  }

  // Production refresh tokens must not fall back to plaintext; retain them in memory until restart.
  rememberMemorySession(cacheKey, { session, persistence: 'memory-only' })
  return 'memory-only'
}

export function saveEpsilonKitCloudSession(
  profileId: string,
  userDataPath: string,
  session: EpsilonKitCloudSession,
  options: { spentOnFailure?: boolean; requireSealed?: boolean } = {}
): EpsilonKitCloudSessionPersistence {
  const key = epsilonkitCloudSessionKey(profileId, userDataPath)
  try {
    const persistence = writeEpsilonKitCloudSession(
      profileId,
      userDataPath,
      session,
      options.requireSealed
    )
    unsavedRotations.delete(key)
    observeActiveTeamSession(userDataPath, profileId, session)
    return persistence
  } catch (error) {
    if (!options.spentOnFailure) {
      throw error
    }
    // Losing rotated tokens would replay spent disk tokens and risk revoking the family.
    unsavedRotations.set(key, { profileId, userDataPath, session })
    observeActiveTeamSession(userDataPath, profileId, session)
    try {
      rmSync(getEpsilonKitCloudSessionPath(profileId, userDataPath), { force: true })
    } catch {
      // A spent token left on disk costs one sign-in after restart, never a loop.
    }
    return 'memory-only'
  }
}

function retryUnsavedRotation(key: string): void {
  const unsaved = unsavedRotations.get(key)
  if (!unsaved) {
    return
  }
  try {
    writeEpsilonKitCloudSession(unsaved.profileId, unsaved.userDataPath, unsaved.session)
    unsavedRotations.delete(key)
  } catch {
    // Retry unsaved rotation on the next read or quit flush.
  }
}

export function flushUnsavedEpsilonKitCloudSessions(): void {
  for (const key of unsavedRotations.keys()) {
    retryUnsavedRotation(key)
  }
}

export function readEpsilonKitCloudSession(
  profileId: string,
  userDataPath: string
): EpsilonKitCloudSessionReadResult {
  const cacheKey = epsilonkitCloudSessionKey(profileId, userDataPath)
  retryUnsavedRotation(cacheKey)
  const unsaved = unsavedRotations.get(cacheKey)
  if (unsaved) {
    return { status: 'found', session: unsaved.session, persistence: 'memory-only' }
  }
  const memorySession = memorySessions.get(cacheKey)
  if (memorySession) {
    memorySessions.delete(cacheKey)
    memorySessions.set(cacheKey, memorySession)
    return {
      status: 'found',
      session: memorySession.session,
      persistence: memorySession.persistence
    }
  }

  const path = getEpsilonKitCloudSessionPath(profileId, userDataPath)
  if (!existsSync(path)) {
    return { status: 'missing', persistence: 'none' }
  }

  try {
    const result = decodeStoredEpsilonKitCloudSession(readFileSync(path, 'utf-8'))
    if (result.status === 'found' && result.persistence !== 'none') {
      rememberMemorySession(cacheKey, { session: result.session, persistence: result.persistence })
    }
    return result
  } catch (error) {
    const translate = getRuntimeDesktopSurface().translateNotification ?? englishTranslate
    if (isUnreadableError(error)) {
      return {
        status: 'unreadable',
        persistence: 'none',
        error: translate(
          'epsilonkitProfiles.session.errors.readFailed',
          'Cannot read the saved EpsilonKit account session: the read failed.'
        )
      }
    }
    return {
      status: 'decrypt-failed',
      persistence: 'none',
      error: translate(
        'epsilonkitProfiles.session.errors.decryptFailed',
        'Could not decrypt saved EpsilonKit account session.'
      )
    }
  }
}

export async function readStoredTeamPolicySession(
  profileId: string,
  userDataPath: string
): Promise<EpsilonKitCloudSession | undefined> {
  try {
    const contents = await readFile(getEpsilonKitCloudSessionPath(profileId, userDataPath), 'utf-8')
    const result = decodeStoredEpsilonKitCloudSession(contents)
    return result.status === 'found' ? result.session : undefined
  } catch {
    return undefined
  }
}

export function clearEpsilonKitCloudSession(profileId: string, userDataPath: string): void {
  const key = epsilonkitCloudSessionKey(profileId, userDataPath)
  unsavedRotations.delete(key)
  memorySessions.delete(key)
  observeActiveTeamSession(userDataPath, profileId, undefined)
  rmSync(getEpsilonKitCloudSessionPath(profileId, userDataPath), { force: true })
}
