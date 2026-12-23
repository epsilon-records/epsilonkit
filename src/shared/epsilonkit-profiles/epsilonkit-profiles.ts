import './constants'
import { ORCA_BROWSER_PARTITION } from '../browser/browser-session-partition'
import type { ExecutionHostId } from '../execution-host/execution-host'
import type { HostCopyCode } from '../host-copy/host-copy'
import type { EpsilonKitCloudCapabilities } from './epsilonkit-cloud-capabilities'
import type { EpsilonKitManagedAuthGateState } from './epsilonkit-managed-policy'

export const ORCA_PROFILE_INDEX_SCHEMA_VERSION = 1
export const DEFAULT_LOCAL_ORCA_PROFILE_ID = 'local-default'
export const DEFAULT_LOCAL_ORCA_PROFILE_NAME = 'Personal'
export {
  ORCA_PROFILE_AUTH_STATUS_CHANGED_CHANNEL,
  ORCA_PROFILE_SIGN_IN_PROGRESS_CHANGED_CHANNEL
} from './epsilonkit-profile-channels'
const LEGACY_ORCA_BROWSER_SESSION_PARTITION_PREFIX = 'persist:epsilonkit-browser-session-'

export type EpsilonKitProfileAvatar = {
  kind: 'initials'
  initials: string
  color: 'neutral'
}

export type EpsilonKitProfileKind = 'local' | 'cloud-linked'

export type EpsilonKitProfileCloudSummary = {
  cloudProfileId: string
  userId: string
  email: string
  displayName?: string
  activeOrgId?: string
  activeOrgName?: string
  linkedAt: number
  lastAgentCliLock?: {
    profileId: string
    userId: string
    cloudProfileId: string
    mode: 'not_governed' | 'member' | 'off' | 'remind' | 'auto' | 'unknown'
  }
  /** Persisted when a revoked/rejected session is cleared; cleared on sign-in or explicit sign-out. */
  unexpectedSignoutEventId?: string
}

export type EpsilonKitCloudOrgSummary = {
  orgId: string
  name: string
  role?: string
}

export type {
  EpsilonKitCloudCapabilities,
  EpsilonKitCloudCapabilityFlags
} from './epsilonkit-cloud-capabilities'

export type EpsilonKitCloudSessionPersistence =
  | 'none'
  | 'encrypted'
  | 'memory-only'
  | 'dev-plaintext'

export type EpsilonKitProfileAuthState =
  | 'local'
  | 'unconfigured'
  | 'connected'
  | 'reconnect-required'

export type EpsilonKitProfileAuthStatus = {
  activeProfileId: string
  configured: boolean
  /** Configured EpsilonKit Cloud sign-in origin (e.g. production or staging), when cloud auth is configured. */
  signInOrigin?: string
  state: EpsilonKitProfileAuthState
  persistence: EpsilonKitCloudSessionPersistence
  cloud?: EpsilonKitProfileCloudSummary
  organizations?: EpsilonKitCloudOrgSummary[]
  capabilities?: EpsilonKitCloudCapabilities
  managedGate?: EpsilonKitManagedAuthGateState
  credentialError?: string
  setupMessage?: string
}

export type EpsilonKitProfileSummary = {
  id: string
  name: string
  avatar: EpsilonKitProfileAvatar
  kind: EpsilonKitProfileKind
  createdAt: number
  updatedAt: number
  lastOpenedAt: number
  cloud?: EpsilonKitProfileCloudSummary
}

export type EpsilonKitProfileIndex = {
  schemaVersion: number
  activeProfileId: string
  profiles: EpsilonKitProfileSummary[]
}

export type EpsilonKitProfileListState = {
  activeProfileId: string
  profiles: EpsilonKitProfileSummary[]
}

export type EpsilonKitProfileListResult = EpsilonKitProfileListState & {
  // Gate the multi-profile switcher; default builds use one-profile account menus.
  multiProfileUi: boolean
}

export type CreateLocalEpsilonKitProfileArgs = {
  name?: string
}

export type CreateLocalEpsilonKitProfileResult = EpsilonKitProfileListState & {
  profile: EpsilonKitProfileSummary
}

export type CreateCloudLinkedEpsilonKitProfileArgs = {
  orgId?: string
  name?: string
}

export type SwitchEpsilonKitProfileArgs = {
  profileId: string
}

/** A committed switch or move always quits; relaunch-failed means the user must reopen EpsilonKit. */
export type EpsilonKitProfileAppExit = 'relaunching' | 'relaunch-failed'

export type SwitchEpsilonKitProfileResult = {
  status: 'already-active' | EpsilonKitProfileAppExit
}

export type TransferEpsilonKitProfileProjectMode = 'move' | 'copy'

export type TransferEpsilonKitProfileProjectArgs = {
  sourceProfileId: string
  targetProfileId: string
  repoId: string
  mode: TransferEpsilonKitProfileProjectMode
}

export type FindEpsilonKitProfileProjectsByPathArgs = {
  path: string
  connectionId?: string | null
  executionHostId?: ExecutionHostId | null
  excludeProfileId?: string | null
}

export type EpsilonKitProfileProjectPresence = {
  profileId: string
  profileName: string
  profileKind: EpsilonKitProfileKind
  repoId: string
  repoName: string
}

export type FindEpsilonKitProfileProjectsByPathResult = {
  projects: EpsilonKitProfileProjectPresence[]
}

export type TransferEpsilonKitProfileProjectResult =
  | {
      status: 'transferred'
      mode: TransferEpsilonKitProfileProjectMode
      sourceProfileId: string
      targetProfileId: string
      sourceRepoId: string
      targetRepoId: string
      targetProjectId: string | null
      appExit?: EpsilonKitProfileAppExit
    }
  | {
      status: 'duplicate-target'
      sourceProfileId: string
      targetProfileId: string
      sourceRepoId: string
      duplicateRepoId: string
    }

/** A sign-in in flight; `link` is set only while the browser has not answered yet. */
export type EpsilonKitCloudSignInProgress = { link: string | null }

export type ConnectCurrentEpsilonKitProfileResult =
  | {
      status: 'connected'
      auth: EpsilonKitProfileAuthStatus
      activeProfileId: string
      profiles: EpsilonKitProfileSummary[]
    }
  | {
      status: 'unconfigured'
      auth: EpsilonKitProfileAuthStatus
    }
  | {
      status: 'cancelled'
      auth: EpsilonKitProfileAuthStatus
    }
  | {
      status: 'timed-out'
      auth: EpsilonKitProfileAuthStatus
    }
  | {
      status: 'failed'
      auth: EpsilonKitProfileAuthStatus
      error: string
      /** A HOST_COPY code for `error`, so a client can show it in its own language. */
      errorCode?: HostCopyCode
      errorParams?: Record<string, string>
    }

export type CreateCloudLinkedEpsilonKitProfileResult =
  | {
      status: 'created'
      auth: EpsilonKitProfileAuthStatus
      activeProfileId: string
      profiles: EpsilonKitProfileSummary[]
      profile: EpsilonKitProfileSummary
    }
  | {
      status: 'unconfigured' | 'reconnect-required'
      auth: EpsilonKitProfileAuthStatus
    }
  | {
      status: 'failed'
      auth: EpsilonKitProfileAuthStatus
      error: string
    }

export type SignOutCurrentEpsilonKitProfileResult = {
  status: 'signed-out'
  auth: EpsilonKitProfileAuthStatus
  activeProfileId: string
  profiles: EpsilonKitProfileSummary[]
}

export type SelectEpsilonKitProfileOrgArgs = {
  orgId: string
}

export type SelectEpsilonKitProfileOrgResult =
  | {
      status: 'selected'
      auth: EpsilonKitProfileAuthStatus
      activeProfileId: string
      profiles: EpsilonKitProfileSummary[]
    }
  | {
      status: 'unconfigured' | 'reconnect-required'
      auth: EpsilonKitProfileAuthStatus
    }
  | {
      status: 'failed'
      auth: EpsilonKitProfileAuthStatus
      error: string
    }

export type RefreshCurrentEpsilonKitProfileAuthResult =
  | {
      status: 'refreshed'
      auth: EpsilonKitProfileAuthStatus
      activeProfileId: string
      profiles: EpsilonKitProfileSummary[]
    }
  | {
      status: 'local' | 'unconfigured' | 'reconnect-required'
      auth: EpsilonKitProfileAuthStatus
    }
  | {
      status: 'failed'
      auth: EpsilonKitProfileAuthStatus
      error: string
    }

export function createDefaultLocalEpsilonKitProfile(now: number): EpsilonKitProfileSummary {
  return {
    id: DEFAULT_LOCAL_ORCA_PROFILE_ID,
    name: DEFAULT_LOCAL_ORCA_PROFILE_NAME,
    avatar: { kind: 'initials', initials: 'P', color: 'neutral' },
    kind: 'local',
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now
  }
}

function profilePartitionHash(value: string): string {
  let hash = 2166136261
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function getEpsilonKitProfileBrowserPartitionSegment(profileId: string): string {
  const safe = profileId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 48) || 'profile'
  return `${safe}-${profilePartitionHash(profileId)}`
}

export function getEpsilonKitProfileBrowserDefaultPartition(profileId: string): string {
  if (profileId === DEFAULT_LOCAL_ORCA_PROFILE_ID) {
    return ORCA_BROWSER_PARTITION
  }
  return `persist:epsilonkit-profile-${getEpsilonKitProfileBrowserPartitionSegment(profileId)}-browser-default`
}

export function getEpsilonKitProfileBrowserSessionPartition(
  profileId: string,
  browserSessionProfileId: string
): string {
  if (profileId === DEFAULT_LOCAL_ORCA_PROFILE_ID) {
    return `${LEGACY_ORCA_BROWSER_SESSION_PARTITION_PREFIX}${browserSessionProfileId}`
  }
  return `persist:epsilonkit-profile-${getEpsilonKitProfileBrowserPartitionSegment(
    profileId
  )}-browser-session-${browserSessionProfileId}`
}
