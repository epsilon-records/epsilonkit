import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { waitForPromiseWithSignal } from '../../../../shared/concurrency/abort-signal-reason'
import {
  getRepoExecutionHostId,
  parseExecutionHostId,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'
import { hasRuntimeRpcErrorCode } from '../../../../shared/remote-runtime/rpc/runtime-rpc-error-code'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { UiMutateEpsilonKitHookTrustParams } from '../../../../shared/rpc-contract/client-ui/client-ui-hook-trust-params'
import { applyEpsilonKitHookTrustMutation } from '../../../../shared/workspace-setup/hooks/epsilonkit-hook-trust-entries'
export { applyEpsilonKitHookTrustMutation } from '../../../../shared/workspace-setup/hooks/epsilonkit-hook-trust-entries'
import type { PersistedTrustedEpsilonKitHooks } from '../../../../shared/workspace-setup/epsilonkit-yaml-hook-types'
import { sanitizeTrustedEpsilonKitHooks } from '@/store/slices/ui/ui-slice-hydration-sanitizers'
import { runtimeEnvironmentPairingId } from '../hosts/teammate-views/teammate-view-environment'
import { callRuntimeRpc } from '../rpc/calls/runtime-rpc-call'
import {
  onRuntimeEnvironmentRevisionsChanged,
  onRuntimeEnvironmentRevisionsPublished,
  onRuntimeEnvironmentsRetired
} from '../rpc/environment-revisions/runtime-environment-revision'
import {
  captureRuntimeTargetPairing,
  type RuntimeTargetPairing
} from '../rpc/environment-revisions/runtime-target-pairing'
import { ipcOrRuntimeTargetForHostId } from '../rpc/targets/runtime-client-target'

type PairedEnvironmentTarget = { kind: 'environment'; environmentId: string }
export type PairedHookTrustPairing = RuntimeTargetPairing<PairedEnvironmentTarget>

const MAX_READ_RETRIES_ON_CONCURRENT_WRITE = 4
const pairedTrustSyncChains = new Map<string, Promise<void>>()
const pairedTrustListeners = new Map<
  string,
  Set<(trust: PersistedTrustedEpsilonKitHooks | null) => void>
>()
const pairedTrustAdmittedWriteSeqByEnv = new Map<string, number>()
const pairedTrustLatestByEnv = new Map<string, PersistedTrustedEpsilonKitHooks>()
const invalidatedEnvsPendingPublish = new Set<string>()

function invalidatePairedTrustEnvironments(environmentIds: readonly string[]): void {
  const affected = new Set(environmentIds)
  for (const envId of [
    ...pairedTrustLatestByEnv.keys(),
    ...pairedTrustListeners.keys(),
    ...environmentIds
  ]) {
    const pairingId = runtimeEnvironmentPairingId(envId)
    if (affected.has(envId) || (pairingId !== null && affected.has(pairingId))) {
      pairedTrustLatestByEnv.delete(envId)
      pairedTrustAdmittedWriteSeqByEnv.set(
        envId,
        (pairedTrustAdmittedWriteSeqByEnv.get(envId) ?? 0) + 1
      )
      invalidatedEnvsPendingPublish.add(envId)
    }
  }
}

onRuntimeEnvironmentsRetired(invalidatePairedTrustEnvironments)
onRuntimeEnvironmentRevisionsChanged(invalidatePairedTrustEnvironments)
onRuntimeEnvironmentRevisionsPublished(() => {
  if (invalidatedEnvsPendingPublish.size === 0) {
    return
  }
  const envIds = [...invalidatedEnvsPendingPublish]
  invalidatedEnvsPendingPublish.clear()
  for (const envId of envIds) {
    // Notify only after replacement registrations are published so reloads capture the new pairing.
    notifyPairedTrustListeners(envId, null)
  }
})

export function isPairedRuntimeHostId(hostId: ExecutionHostId | null | undefined): boolean {
  return parseExecutionHostId(hostId)?.kind === 'runtime'
}

export function isPairedHookTrustPairing(value: unknown): value is PairedHookTrustPairing {
  return (
    typeof value === 'object' &&
    value !== null &&
    'target' in value &&
    'isCurrent' in value &&
    'assertCurrent' in value &&
    typeof value.isCurrent === 'function' &&
    typeof value.assertCurrent === 'function'
  )
}

export function capturePairedHookTrustPairing(
  hostId: ExecutionHostId | null | undefined
): PairedHookTrustPairing | null {
  const target = ipcOrRuntimeTargetForHostId(hostId)
  return target?.kind === 'environment' ? captureRuntimeTargetPairing(target) : null
}

/** Narrow desktop's multi-host repo list to the paired server's own repos, matching `runtime.listRepos()`. */
export function reposForPairedHookTrustHost(
  repos: readonly Repo[],
  hostId: ExecutionHostId | null | undefined
): readonly Repo[] {
  return isPairedRuntimeHostId(hostId)
    ? repos.filter((repo) => getRepoExecutionHostId(repo) === hostId)
    : repos
}

function notifyPairedTrustListeners(
  environmentId: string,
  trust: PersistedTrustedEpsilonKitHooks | null
): void {
  pairedTrustListeners.get(environmentId)?.forEach((listener) => listener(trust))
}

export function evictCachedPairedHostEpsilonKitHookTrust(
  hostId: ExecutionHostId | null | undefined,
  repoId: string
): void {
  const target = ipcOrRuntimeTargetForHostId(hostId)
  if (!target || target.kind !== 'environment') {
    return
  }
  const envId = target.environmentId
  const cached = pairedTrustLatestByEnv.get(envId)
  if (!cached || !(repoId in cached)) {
    return
  }
  const next = { ...cached }
  delete next[repoId]
  pairedTrustLatestByEnv.set(envId, next)
  notifyPairedTrustListeners(envId, next)
}

function recordWrittenPairedTrust(
  environmentId: string,
  trust: PersistedTrustedEpsilonKitHooks,
  pairing?: PairedHookTrustPairing
): PersistedTrustedEpsilonKitHooks {
  if (pairing && !pairing.isCurrent()) {
    return trust
  }
  pairedTrustLatestByEnv.set(environmentId, trust)
  notifyPairedTrustListeners(environmentId, trust)
  return trust
}

export function subscribePairedHostEpsilonKitHookTrust(
  hostId: ExecutionHostId | null | undefined,
  listener: (trust: PersistedTrustedEpsilonKitHooks | null) => void
): () => void {
  const target = ipcOrRuntimeTargetForHostId(hostId)
  if (!target || target.kind !== 'environment') {
    return () => {}
  }
  const envId = target.environmentId
  const listeners = pairedTrustListeners.get(envId) ?? new Set()
  pairedTrustListeners.set(envId, listeners)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) {
      pairedTrustListeners.delete(envId)
    }
  }
}

export async function readPairedHostEpsilonKitHookTrust(
  hostId: ExecutionHostId | null | undefined,
  options: { signal?: AbortSignal; background?: boolean; pairing?: PairedHookTrustPairing } = {}
): Promise<PersistedTrustedEpsilonKitHooks | null> {
  const pairing = options.pairing ?? capturePairedHookTrustPairing(hostId)
  if (!pairing) {
    return null
  }
  const envId = pairing.target.environmentId
  for (let attempt = 0; attempt <= MAX_READ_RETRIES_ON_CONCURRENT_WRITE; attempt += 1) {
    pairing.assertCurrent()
    while (pairedTrustSyncChains.has(envId)) {
      await waitForPromiseWithSignal(pairedTrustSyncChains.get(envId)!, options.signal)
      pairing.assertCurrent()
    }
    const startWriteSeq = pairedTrustAdmittedWriteSeqByEnv.get(envId) ?? 0
    const response = await callRuntimeRpc<{ ui?: { trustedEpsilonKitHooks?: unknown } }>(
      pairing.target,
      'ui.get',
      undefined,
      {
        timeoutMs: 15_000,
        ...(options.signal ? { signal: options.signal } : {}),
        ...(options.background ? { background: true } : {})
      }
    )
    pairing.assertCurrent()
    // Re-read after any write admitted while this read was in flight so revocations are never masked.
    if ((pairedTrustAdmittedWriteSeqByEnv.get(envId) ?? 0) !== startWriteSeq) {
      continue
    }
    const trust = sanitizeTrustedEpsilonKitHooks(response?.ui?.trustedEpsilonKitHooks)
    pairedTrustLatestByEnv.set(envId, trust)
    notifyPairedTrustListeners(envId, trust)
    return trust
  }
  while (pairedTrustSyncChains.has(envId)) {
    await waitForPromiseWithSignal(pairedTrustSyncChains.get(envId)!, options.signal)
    pairing.assertCurrent()
  }
  return pairedTrustLatestByEnv.get(envId) ?? {}
}

/** Mutate `trustedEpsilonKitHooks` atomically on a paired server, falling back to serialized `ui.get`/`ui.set` on older hosts. */
export function mutatePairedHostEpsilonKitHookTrust(
  hostId: ExecutionHostId | null | undefined,
  mutation: UiMutateEpsilonKitHookTrustParams,
  options: { pairing?: PairedHookTrustPairing } = {}
): Promise<PersistedTrustedEpsilonKitHooks | null> {
  const pairing = options.pairing ?? capturePairedHookTrustPairing(hostId)
  if (!pairing) {
    return Promise.resolve(null)
  }
  const envId = pairing.target.environmentId
  // Bump synchronously so any concurrent ui.get already in flight discards its pre-write snapshot.
  pairedTrustAdmittedWriteSeqByEnv.set(
    envId,
    (pairedTrustAdmittedWriteSeqByEnv.get(envId) ?? 0) + 1
  )
  const prior = pairedTrustSyncChains.get(envId) ?? Promise.resolve()
  const next = prior.then(async () => {
    pairing.assertCurrent()
    try {
      const saved = await callRuntimeRpc<{ ui?: { trustedEpsilonKitHooks?: unknown } }>(
        pairing.target,
        'ui.mutateEpsilonKitHookTrust',
        mutation,
        { timeoutMs: 15_000 }
      )
      return recordWrittenPairedTrust(
        envId,
        sanitizeTrustedEpsilonKitHooks(saved?.ui?.trustedEpsilonKitHooks),
        pairing
      )
    } catch (error) {
      if (!hasRuntimeRpcErrorCode(error, 'method_not_found')) {
        throw error
      }
      // Older paired servers lack `ui.mutateEpsilonKitHookTrust`; fall back to a serialized read-modify-write.
      const response = await callRuntimeRpc<{ ui?: { trustedEpsilonKitHooks?: unknown } }>(
        pairing.target,
        'ui.get',
        undefined,
        { timeoutMs: 15_000 }
      )
      pairing.assertCurrent()
      const current = sanitizeTrustedEpsilonKitHooks(response?.ui?.trustedEpsilonKitHooks)
      const updated = applyEpsilonKitHookTrustMutation(current, mutation)
      if (updated === current) {
        return recordWrittenPairedTrust(envId, current, pairing)
      }
      const saved = await callRuntimeRpc<{ ui?: { trustedEpsilonKitHooks?: unknown } }>(
        pairing.target,
        'ui.set',
        { trustedEpsilonKitHooks: updated },
        { timeoutMs: 15_000 }
      )
      return recordWrittenPairedTrust(
        envId,
        sanitizeTrustedEpsilonKitHooks(saved?.ui?.trustedEpsilonKitHooks ?? updated),
        pairing
      )
    }
  })
  const settled = next.then(
    () => undefined,
    () => undefined
  )
  pairedTrustSyncChains.set(envId, settled)
  void settled.finally(() => {
    if (pairedTrustSyncChains.get(envId) === settled) {
      pairedTrustSyncChains.delete(envId)
    }
  })
  return next
}

export function syncPairedHostEpsilonKitHookTrustMutation(
  hostId: ExecutionHostId | null | undefined,
  mutation: UiMutateEpsilonKitHookTrustParams,
  options: { silent?: boolean; pairing?: PairedHookTrustPairing } = {}
): Promise<PersistedTrustedEpsilonKitHooks | null> {
  if (!isPairedRuntimeHostId(hostId)) {
    return Promise.resolve(null)
  }
  return mutatePairedHostEpsilonKitHookTrust(hostId, mutation, { pairing: options.pairing }).catch(
    (error) => {
      console.error('[epsilonkit-hook-trust] failed to sync trust to paired host:', error)
      if (!options.silent) {
        toast.error(
          translate('worktree.archiveTrust.saveFailed', "Couldn't save epsilonkit.yaml approval."),
          {
            description: translate(
              'worktree.archiveTrust.saveFailedDescription',
              'Check that the repository host is reachable, then try again.'
            )
          }
        )
      }
      return null
    }
  )
}
