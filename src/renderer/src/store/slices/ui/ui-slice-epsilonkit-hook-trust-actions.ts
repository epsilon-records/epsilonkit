import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import type { UISlice, UISliceGet, UISliceSet } from './ui-slice-contract'
import type { UiMutateEpsilonKitHookTrustParams } from '../../../../../shared/rpc-contract/client-ui/client-ui-hook-trust-params'
import type { PersistedTrustedEpsilonKitHooks } from '../../../../../shared/workspace-setup/epsilonkit-yaml-hook-types'
import { getRepoExecutionHostId } from '../../../../../shared/execution-host/execution-host'
import {
  applyEpsilonKitHookTrustMutation,
  isPairedRuntimeHostId,
  syncPairedHostEpsilonKitHookTrustMutation
} from '../../../runtime/repo-hooks/remote-epsilonkit-hook-trust'
import { sanitizeTrustedEpsilonKitHooks } from './ui-slice-hydration-sanitizers'

async function restoreLocalHookTrustFromHost(
  set: UISliceSet,
  fallback: PersistedTrustedEpsilonKitHooks
): Promise<void> {
  try {
    const uiGet = typeof window !== 'undefined' ? window.api?.ui?.get : undefined
    if (typeof uiGet === 'function') {
      const ui = await uiGet()
      set({ trustedEpsilonKitHooks: sanitizeTrustedEpsilonKitHooks(ui?.trustedEpsilonKitHooks) })
      return
    }
  } catch {
    // Fall back to pre-mutation snapshot if reading host UI fails.
  }
  set({ trustedEpsilonKitHooks: fallback })
}

function showLocalSaveError(silent?: boolean): void {
  if (silent) {
    return
  }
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

function persistLocalHookTrustMutation(
  set: UISliceSet,
  mutation: UiMutateEpsilonKitHookTrustParams,
  options?: { silent?: boolean; force?: boolean }
): Promise<PersistedTrustedEpsilonKitHooks | null> | undefined {
  const runtimeCall = typeof window !== 'undefined' ? window.api?.runtime?.call : undefined
  if (typeof runtimeCall === 'function') {
    let previousLocal: PersistedTrustedEpsilonKitHooks = {}
    if (mutation.action === 'clear') {
      // Clear optimistically (fail-closed); approvals wait until durable persistence confirms.
      set((s) => {
        previousLocal = s.trustedEpsilonKitHooks
        const next = applyEpsilonKitHookTrustMutation(s.trustedEpsilonKitHooks, mutation)
        return next === s.trustedEpsilonKitHooks ? s : { trustedEpsilonKitHooks: next }
      })
    } else {
      set((s) => {
        previousLocal = s.trustedEpsilonKitHooks
        return s
      })
    }
    return runtimeCall({ method: 'ui.mutateEpsilonKitHookTrust', params: mutation })
      .then(async (response) => {
        if (response && typeof response === 'object' && 'ok' in response && response.ok) {
          const result = 'result' in response ? response.result : undefined
          const ui =
            result &&
            typeof result === 'object' &&
            'ui' in result &&
            result.ui &&
            typeof result.ui === 'object'
              ? result.ui
              : undefined
          const persisted = sanitizeTrustedEpsilonKitHooks(
            ui && 'trustedEpsilonKitHooks' in ui ? ui.trustedEpsilonKitHooks : undefined
          )
          set({ trustedEpsilonKitHooks: persisted })
          return persisted
        }
        await restoreLocalHookTrustFromHost(set, previousLocal)
        showLocalSaveError(options?.silent)
        return null
      })
      .catch(async (error) => {
        console.error('[epsilonkit-hook-trust] failed to persist local trust:', error)
        await restoreLocalHookTrustFromHost(set, previousLocal)
        showLocalSaveError(options?.silent)
        return null
      })
  }
  if (options?.force && mutation.action === 'clear') {
    // Derive forced desktop clears from authoritative desktop UI so an incomplete hydrated
    // renderer map cannot delete unrelated approvals or restore revoked entries.
    let previousLocal: PersistedTrustedEpsilonKitHooks = {}
    set((s) => {
      previousLocal = s.trustedEpsilonKitHooks
      const next = applyEpsilonKitHookTrustMutation(s.trustedEpsilonKitHooks, mutation)
      return next === s.trustedEpsilonKitHooks ? s : { trustedEpsilonKitHooks: next }
    })
    const uiGet = typeof window !== 'undefined' ? window.api?.ui?.get : undefined
    if (typeof uiGet === 'function') {
      return uiGet()
        .then(async (ui) => {
          const persisted = sanitizeTrustedEpsilonKitHooks(ui?.trustedEpsilonKitHooks)
          const next = applyEpsilonKitHookTrustMutation(persisted, mutation)
          if (next === persisted) {
            set({ trustedEpsilonKitHooks: persisted })
            return persisted
          }
          await window.api.ui.set({ trustedEpsilonKitHooks: next })
          set({ trustedEpsilonKitHooks: next })
          return next
        })
        .catch(async (error) => {
          console.error('[epsilonkit-hook-trust] failed to persist local trust:', error)
          await restoreLocalHookTrustFromHost(set, previousLocal)
          showLocalSaveError(options?.silent)
          return null
        })
    }
    const nextFallback = applyEpsilonKitHookTrustMutation(previousLocal, mutation)
    if (nextFallback === previousLocal) {
      return Promise.resolve(previousLocal)
    }
    return window.api.ui
      .set({ trustedEpsilonKitHooks: nextFallback })
      .then(() => nextFallback)
      .catch(async (error) => {
        console.error('[epsilonkit-hook-trust] failed to persist local trust:', error)
        await restoreLocalHookTrustFromHost(set, previousLocal)
        showLocalSaveError(options?.silent)
        return null
      })
  }
  let previousLocal: PersistedTrustedEpsilonKitHooks = {}
  let nextLocal: PersistedTrustedEpsilonKitHooks | null = null
  set((s) => {
    previousLocal = s.trustedEpsilonKitHooks
    const next = applyEpsilonKitHookTrustMutation(s.trustedEpsilonKitHooks, mutation)
    if (next === s.trustedEpsilonKitHooks) {
      return s
    }
    nextLocal = next
    return { trustedEpsilonKitHooks: next }
  })
  if (nextLocal === null) {
    return undefined
  }
  const submitted = nextLocal
  return window.api.ui
    .set({ trustedEpsilonKitHooks: submitted })
    .then(() => submitted)
    .catch(async (error) => {
      console.error('[epsilonkit-hook-trust] failed to persist local trust:', error)
      await restoreLocalHookTrustFromHost(set, previousLocal)
      showLocalSaveError(options?.silent)
      return null
    })
}

export function createEpsilonKitHookTrustActions(
  set: UISliceSet,
  get: UISliceGet
): Pick<
  UISlice,
  | 'trustedEpsilonKitHooks'
  | 'markEpsilonKitHookScriptConfirmed'
  | 'markEpsilonKitHookRepoAlwaysTrusted'
  | 'clearEpsilonKitHookTrustForRepo'
> {
  return {
    trustedEpsilonKitHooks: {},
    markEpsilonKitHookScriptConfirmed: (repoId, kind, contentHash, hostId, options) => {
      const mutation: UiMutateEpsilonKitHookTrustParams = {
        action: 'confirm',
        repoId,
        kind,
        contentHash
      }
      if (isPairedRuntimeHostId(hostId)) {
        return syncPairedHostEpsilonKitHookTrustMutation(hostId, mutation, options)
      }
      return persistLocalHookTrustMutation(set, mutation)
    },
    markEpsilonKitHookRepoAlwaysTrusted: (repoId, hostId, options) => {
      const mutation: UiMutateEpsilonKitHookTrustParams = { action: 'alwaysTrust', repoId }
      if (isPairedRuntimeHostId(hostId)) {
        return syncPairedHostEpsilonKitHookTrustMutation(hostId, mutation, options)
      }
      return persistLocalHookTrustMutation(set, mutation)
    },
    clearEpsilonKitHookTrustForRepo: (repoId, hostId, options) => {
      const mutation: UiMutateEpsilonKitHookTrustParams = { action: 'clear', repoId }
      if (isPairedRuntimeHostId(hostId)) {
        // Also sweep any legacy pre-1.4.313 desktop trust residue whenever no local/SSH repo shares
        // this ID so relayed mobile archive checks cannot keep honoring a revoked approval.
        const hasDesktopRepoWithSameId = get().repos.some(
          (repo) => repo.id === repoId && !isPairedRuntimeHostId(getRepoExecutionHostId(repo))
        )
        const serverClear = syncPairedHostEpsilonKitHookTrustMutation(hostId, mutation, options)
        if (hasDesktopRepoWithSameId) {
          return serverClear
        }
        const desktopClear = persistLocalHookTrustMutation(set, mutation, {
          silent: options?.silent,
          force: true
        })
        return Promise.all([serverClear, desktopClear ?? Promise.resolve({})]).then(
          ([serverResult, desktopResult]) =>
            serverResult !== null && desktopResult !== null ? serverResult : null
        )
      }
      return persistLocalHookTrustMutation(set, mutation, options)
    }
  }
}
