import type { AppState } from '@/store/types'
import {
  getRepoExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import type { PersistedTrustedEpsilonKitHooks } from '../../../../shared/workspace-setup/epsilonkit-yaml-hook-types'
import {
  approvedEpsilonKitHookContentHashes,
  canUseRepoWideTrust,
  isEpsilonKitHookContentApproved,
  isEpsilonKitHookRepoIdOnSeveralHosts,
  isEpsilonKitHookRepoTrusted,
  type EpsilonKitHookTrustKind
} from '../../../../shared/workspace-setup/hooks/epsilonkit-hook-trust-entries'
import { projectGroupHookTrustKey } from '../../../../shared/workspace-setup/hooks/workspace-hook-owner'
import { MODAL_DISMISSED_KEY } from '@/store/slices/ui/modal-slot-dismissal'
import { hashEpsilonKitHookScript } from './epsilonkit-hook-trust'
import { findHookRepo, hookExecutionHostLabel, hookRepoOwnerHostId } from './hook-owner-resolution'
import {
  capturePairedHookTrustPairing,
  isPairedRuntimeHostId,
  reposForPairedHookTrustHost,
  type PairedHookTrustPairing
} from './remote-epsilonkit-hook-trust'
import {
  HOOK_TRUST_ABORTED,
  raceHookTrustAbort,
  readPairedTrustSnapshot
} from './hook-trust-prompt-queue'
export {
  HOOK_SKIPPED_WARNING_TOAST_MS,
  HOOK_TRUST_ABORTED,
  raceHookTrustAbort,
  showHookSkippedWarningToast,
  showEpsilonKitYamlReviewInspectionError
} from './hook-trust-prompt-queue'

export type HookTrustContext = 'workspace' | 'vm' | 'automation'
export type SkippedSetupReview = 'created-branch' | 'automation' | 'deleted-archive' | 'settings'

export function usesVersionedHookTrust(
  state: Pick<AppState, 'repos'>,
  repoId: string,
  context: HookTrustContext,
  hostId?: ExecutionHostId
): boolean {
  const trustRepos = reposForPairedHookTrustHost(state.repos, hostId)
  return context === 'vm' || isEpsilonKitHookRepoIdOnSeveralHosts(trustRepos, repoId)
}

function sharedArchiveFolder(
  state: Pick<AppState, 'repos' | 'projectGroups'>,
  repoId: string,
  scriptKind: EpsilonKitHookTrustKind | undefined,
  hostId: ExecutionHostId | undefined
): string | null {
  if (scriptKind !== 'archive') {
    return null
  }
  const owner = findHookRepo(state, repoId, hostId)
  return owner?.kind === 'folder' ? owner.path : null
}

export function isDesktopHookRepoTrusted(
  state: Pick<AppState, 'repos' | 'projectGroups' | 'trustedEpsilonKitHooks'>,
  repoId: string,
  context: HookTrustContext,
  scriptKind?: EpsilonKitHookTrustKind,
  hostId?: ExecutionHostId
): boolean {
  return context === 'vm' || scriptKind === 'setup'
    ? canUseRepoWideTrust(state.trustedEpsilonKitHooks, state.repos, repoId)
    : isEpsilonKitHookRepoTrusted(state.trustedEpsilonKitHooks, state.repos, repoId, {
        sharedFolderArchive: sharedArchiveFolder(state, repoId, scriptKind, hostId) !== null
      })
}

const NEVER_CANCEL_TRUST_CHECK = (): boolean => false

export type HookTrustSkipReason = 'declined' | 'inspection-failed' | 'cancelled' | 'save-failed'

/** A run carries the approved content's hash (empty content included) unless the whole repo is trusted. */
export type HookTrustApproval = {
  decision: 'run' | 'skip'
  approvedContentHash?: string
  /** Previously approved hashes for this scriptKind on the resolved owner host. */
  approvedContentHashes?: readonly string[]
  /** True when repo-wide trust applies on the resolved owner host (even if a hash is also returned). */
  repoWideTrusted?: true
  /** Existing desktop project trust must remain revocable for unpinned automations. */
  projectSetupApproved?: true
  skipReason?: HookTrustSkipReason
  /** True when inspection confirmed a non-empty shared script before skipping. */
  hasSharedScript?: boolean
}

export const SKIP: HookTrustApproval = { decision: 'skip' }
export const RUN_ANY: HookTrustApproval = { decision: 'run', repoWideTrusted: true }

export function skipHookApproval(
  skipReason: HookTrustSkipReason,
  options?: { hasSharedScript?: boolean }
): HookTrustApproval {
  return {
    decision: 'skip',
    skipReason,
    ...(options?.hasSharedScript ? { hasSharedScript: true } : {})
  }
}

export async function readPairedTrustOrSkip(
  hostId: ExecutionHostId | undefined,
  signal?: AbortSignal,
  isCancelled: () => boolean = NEVER_CANCEL_TRUST_CHECK,
  preCapturedPairing?: PairedHookTrustPairing | null
) {
  const res = await readPairedTrustSnapshot(hostId, signal, isCancelled, preCapturedPairing)
  return res.status === 'local'
    ? {}
    : res.status === 'ok'
      ? { trust: res.trust, pairing: res.pairing }
      : { skip: skipHookApproval(res.status === 'cancelled' ? 'cancelled' : 'inspection-failed') }
}

function resolveConfirmHostId(
  state: AppState,
  repoId: string,
  hostId?: ExecutionHostId,
  inspectedHostId?: ExecutionHostId
): ExecutionHostId | null {
  const explicit = inspectedHostId ?? hostId
  if (explicit) {
    return explicit
  }
  const group = state.projectGroups.find((entry) => projectGroupHookTrustKey(entry) === repoId)
  try {
    return group ? getRepoExecutionHostId(group) : hookRepoOwnerHostId(state, repoId)
  } catch {
    return null
  }
}

type ModalDecisionResolution = {
  decision: 'run' | 'trust' | 'skip'
  persistence?: Promise<PersistedTrustedEpsilonKitHooks | null>
}

export async function confirmScriptContent(
  state: AppState,
  repoId: string,
  scriptKind: EpsilonKitHookTrustKind,
  scriptContent: string,
  hostId?: ExecutionHostId,
  isCancelled: () => boolean = NEVER_CANCEL_TRUST_CHECK,
  signal?: AbortSignal,
  skippedSetupReview?: SkippedSetupReview,
  context: HookTrustContext = 'workspace',
  inspectedHostId: ExecutionHostId | undefined = hostId,
  effectiveTrustedEpsilonKitHooks?: PersistedTrustedEpsilonKitHooks,
  preCapturedPairing?: PairedHookTrustPairing | null
): Promise<HookTrustApproval> {
  if (isCancelled() || signal?.aborted) {
    return skipHookApproval('cancelled')
  }
  const resolvedHostId = resolveConfirmHostId(state, repoId, hostId, inspectedHostId)
  if (!resolvedHostId) {
    return skipHookApproval('inspection-failed')
  }
  const pairedHost = isPairedRuntimeHostId(resolvedHostId)
  let pairing = pairedHost
    ? (preCapturedPairing ?? capturePairedHookTrustPairing(resolvedHostId))
    : null
  let trustedEpsilonKitHooks = effectiveTrustedEpsilonKitHooks
  if (trustedEpsilonKitHooks === undefined) {
    if (pairedHost) {
      const paired = await readPairedTrustOrSkip(resolvedHostId, signal, isCancelled, pairing)
      if (paired.skip) {
        return paired.skip
      }
      trustedEpsilonKitHooks = paired.trust ?? {}
      pairing = paired.pairing ?? pairing
    } else {
      trustedEpsilonKitHooks = state.trustedEpsilonKitHooks
    }
  } else if (pairedHost && (!pairing || !pairing.isCurrent())) {
    return skipHookApproval('inspection-failed')
  }

  const trustRepos = [...reposForPairedHookTrustHost(state.repos, resolvedHostId)]
  const alreadyTrusted =
    skippedSetupReview === 'settings' || pairedHost
      ? canUseRepoWideTrust(trustedEpsilonKitHooks, trustRepos, repoId)
      : isDesktopHookRepoTrusted(
          { ...state, repos: trustRepos, trustedEpsilonKitHooks },
          repoId,
          context,
          scriptKind,
          resolvedHostId
        )
  if (alreadyTrusted) {
    return RUN_ANY
  }

  const versionOnly = usesVersionedHookTrust(state, repoId, context, resolvedHostId)
  const contentHash = await hashEpsilonKitHookScript(scriptContent)
  if (isCancelled() || signal?.aborted) {
    return skipHookApproval('cancelled')
  }
  if (pairedHost && (!pairing || !pairing.isCurrent())) {
    return skipHookApproval('inspection-failed')
  }
  const approvedWithHashes = (hashes: readonly string[]): HookTrustApproval => ({
    decision: 'run',
    approvedContentHash: contentHash,
    ...(hashes.length > 0 ? { approvedContentHashes: hashes } : {})
  })
  const existingHashes = approvedEpsilonKitHookContentHashes(trustedEpsilonKitHooks, repoId, scriptKind)
  const sharedFolder = sharedArchiveFolder(state, repoId, scriptKind, resolvedHostId)
  // Setup includes command tabs and must match the content the host will run.
  if (
    !scriptContent ||
    (skippedSetupReview !== 'settings' &&
      (versionOnly ||
        pairedHost ||
        sharedFolder !== null ||
        (scriptKind === 'setup' && skippedSetupReview !== 'automation')) &&
      existingHashes.includes(contentHash))
  ) {
    if (scriptKind === 'setup' && scriptContent) {
      return { ...approvedWithHashes(existingHashes), projectSetupApproved: true }
    }
    return approvedWithHashes(scriptContent ? existingHashes : [])
  }

  const repo = findHookRepo(state, repoId, resolvedHostId)
  const repoName = repo?.displayName ?? 'this repository'
  const executionHostName =
    context === 'vm' || scriptKind === 'vmRecipe'
      ? null
      : hookExecutionHostLabel(state, repo, resolvedHostId)
  const previouslyApproved = versionOnly && existingHashes.length > 0

  let cancelledByAbort = false
  const { decision, persistence } = await new Promise<ModalDecisionResolution>((resolve) => {
    let settled = false
    const settle = (
      nextDecision: 'run' | 'trust' | 'skip',
      nextPersistence?: Promise<PersistedTrustedEpsilonKitHooks | null>
    ): void => {
      if (settled) {
        return
      }
      settled = true
      signal?.removeEventListener('abort', cancel)
      resolve({ decision: nextDecision, persistence: nextPersistence })
    }
    const cancel = (): void => {
      if (settled) {
        return
      }
      cancelledByAbort = true
      settle('skip')
      state.closeModal()
    }
    signal?.addEventListener('abort', cancel, { once: true })
    state.openModal('confirm-epsilonkit-yaml-hooks', {
      repoId,
      repoName,
      scriptKind,
      scriptContent,
      contentHash,
      previouslyApproved,
      versionOnly,
      repoWideTrust: !isEpsilonKitHookRepoIdOnSeveralHosts(trustRepos, repoId),
      automation: context === 'automation',
      ...(executionHostName ? { executionHostName } : {}),
      hostId: resolvedHostId,
      ...(pairing ? { pairedTrustPairing: pairing } : {}),
      ...(sharedFolder ? { sharedFolder } : {}),
      ...(skippedSetupReview ? { skippedSetupReview } : {}),
      onResolve: settle,
      [MODAL_DISMISSED_KEY]: () => settle('skip')
    })
  })
  if (decision === 'skip') {
    return skipHookApproval(cancelledByAbort || isCancelled() ? 'cancelled' : 'declined', {
      hasSharedScript: true
    })
  }
  if (pairedHost && (!pairing || !pairing.isCurrent())) {
    return skipHookApproval('inspection-failed')
  }
  // Run once covers only the commands shown in the dialog.
  let postDecisionTrust = versionOnly || scriptKind !== 'setup' ? trustedEpsilonKitHooks : {}
  const requiresWrite = decision === 'trust' || (versionOnly && Boolean(contentHash))
  if (requiresWrite && (pairedHost || persistence !== undefined)) {
    if (isCancelled() || signal?.aborted) {
      return skipHookApproval('cancelled')
    }
    if (!persistence || (pairedHost && !pairing?.isCurrent())) {
      return skipHookApproval('save-failed', { hasSharedScript: true })
    }
    const savedTrust = await raceHookTrustAbort(
      persistence.catch(() => null),
      signal
    )
    if (savedTrust === HOOK_TRUST_ABORTED || isCancelled() || signal?.aborted) {
      return skipHookApproval('cancelled')
    }
    const trustConfirmed =
      savedTrust !== null &&
      (!pairedHost || Boolean(pairing?.isCurrent())) &&
      (decision === 'trust'
        ? Boolean(savedTrust[repoId]?.all)
        : !versionOnly || isEpsilonKitHookContentApproved(savedTrust, repoId, scriptKind, contentHash))
    if (!trustConfirmed) {
      return skipHookApproval('save-failed', { hasSharedScript: true })
    }
    postDecisionTrust = savedTrust
  }
  return decision === 'trust' && !versionOnly
    ? RUN_ANY
    : approvedWithHashes(approvedEpsilonKitHookContentHashes(postDecisionTrust, repoId, scriptKind))
}
