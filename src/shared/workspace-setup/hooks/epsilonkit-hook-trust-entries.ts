import type {
  PersistedTrustedEpsilonKitHookRepo,
  PersistedTrustedEpsilonKitHooks
} from '../epsilonkit-yaml-hook-types'

export type EpsilonKitHookTrustKind = Exclude<keyof PersistedTrustedEpsilonKitHookRepo, 'all'>

const ORCA_HOOK_TRUST_KINDS = [
  'setup',
  'initialize',
  'refresh',
  'commands',
  'archive',
  'issueCommand',
  'vmRecipe'
] as const satisfies readonly EpsilonKitHookTrustKind[]

export function isEpsilonKitHookRepoIdOnSeveralHosts(
  repos: readonly { id: string }[],
  repoId: string
): boolean {
  return repos.filter((repo) => repo.id === repoId).length > 1
}

export function canUseRepoWideTrust(
  trust: PersistedTrustedEpsilonKitHooks,
  repos: readonly { id: string }[],
  repoId: string
): boolean {
  // Why: with the id on two hosts, trusting one row's script could run the other's unseen.
  return Boolean(trust[repoId]?.all) && !isEpsilonKitHookRepoIdOnSeveralHosts(repos, repoId)
}

/**
 * Repo-wide trust; on a single host, an approval of any hook kind also trusts the repo.
 * A folder's archive runs in the folder every workspace shares, so only Always trust covers it.
 */
export function isEpsilonKitHookRepoTrusted(
  trust: PersistedTrustedEpsilonKitHooks,
  repos: readonly { id: string }[],
  repoId: string,
  { sharedFolderArchive = false }: { sharedFolderArchive?: boolean } = {}
): boolean {
  if (canUseRepoWideTrust(trust, repos, repoId)) {
    return true
  }
  return (
    !sharedFolderArchive &&
    !isEpsilonKitHookRepoIdOnSeveralHosts(repos, repoId) &&
    ORCA_HOOK_TRUST_KINDS.some(
      (kind) => approvedEpsilonKitHookContentHashes(trust, repoId, kind).length > 0
    )
  )
}

// Bounded, so a long-lived repo can't accumulate every script it ever had; large enough that
// switching between branches with different setup scripts rarely re-prompts.
export const MAX_APPROVED_ORCA_HOOK_HASHES = 20

/** Every content hash approved for this script, newest first. */
export function approvedEpsilonKitHookContentHashes(
  trust: PersistedTrustedEpsilonKitHooks,
  repoId: string,
  kind: EpsilonKitHookTrustKind
): string[] {
  const entry: unknown = trust[repoId]?.[kind]
  if (!entry || typeof entry !== 'object') {
    return []
  }
  const latest = 'contentHash' in entry ? entry.contentHash : undefined
  const previous = 'previousContentHashes' in entry ? entry.previousContentHashes : undefined
  const hashes = [latest, ...(Array.isArray(previous) ? previous : [])].filter(
    (hash): hash is string => typeof hash === 'string' && hash.length > 0 && hash.length <= 128
  )
  return [...new Set(hashes)].slice(0, MAX_APPROVED_ORCA_HOOK_HASHES)
}

export function isEpsilonKitHookContentApproved(
  trust: PersistedTrustedEpsilonKitHooks,
  repoId: string,
  kind: EpsilonKitHookTrustKind,
  contentHash: string
): boolean {
  return approvedEpsilonKitHookContentHashes(trust, repoId, kind).includes(contentHash)
}

/** Returns `trust` itself when the approval is already the latest one recorded. */
export function withEpsilonKitHookScriptConfirmed(
  trust: PersistedTrustedEpsilonKitHooks,
  repoId: string,
  kind: EpsilonKitHookTrustKind,
  contentHash: string,
  approvedAt: number = Date.now()
): PersistedTrustedEpsilonKitHooks {
  const existing = trust[repoId]
  if (existing?.[kind]?.contentHash === contentHash) {
    return trust
  }
  const previousContentHashes = approvedEpsilonKitHookContentHashes(trust, repoId, kind)
    .filter((hash) => hash !== contentHash)
    .slice(0, MAX_APPROVED_ORCA_HOOK_HASHES - 1)
  return {
    ...trust,
    [repoId]: {
      ...existing,
      [kind]: {
        contentHash,
        approvedAt,
        ...(previousContentHashes.length > 0 ? { previousContentHashes } : {})
      }
    }
  }
}

/** Returns `trust` itself when the repo is already always-trusted. */
export function withEpsilonKitHookRepoAlwaysTrusted(
  trust: PersistedTrustedEpsilonKitHooks,
  repoId: string,
  approvedAt: number = Date.now()
): PersistedTrustedEpsilonKitHooks {
  const existing = trust[repoId]
  if (existing?.all) {
    return trust
  }
  return { ...trust, [repoId]: { ...existing, all: { approvedAt } } }
}

export type EpsilonKitHookTrustMutation =
  | { action: 'confirm'; repoId: string; kind: EpsilonKitHookTrustKind; contentHash: string }
  | { action: 'alwaysTrust'; repoId: string }
  | { action: 'clear'; repoId: string }

/** Apply one atomic hook-trust mutation; returns `current` unchanged on no-op. */
export function applyEpsilonKitHookTrustMutation(
  current: PersistedTrustedEpsilonKitHooks,
  mutation: EpsilonKitHookTrustMutation
): PersistedTrustedEpsilonKitHooks {
  if (mutation.action === 'confirm') {
    return withEpsilonKitHookScriptConfirmed(
      current,
      mutation.repoId,
      mutation.kind,
      mutation.contentHash
    )
  }
  if (mutation.action === 'alwaysTrust') {
    return withEpsilonKitHookRepoAlwaysTrusted(current, mutation.repoId)
  }
  if (!(mutation.repoId in current)) {
    return current
  }
  const next = { ...current }
  delete next[mutation.repoId]
  return next
}
