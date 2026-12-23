import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  isPairedRuntimeHostId,
  readPairedHostEpsilonKitHookTrust,
  reposForPairedHookTrustHost,
  subscribePairedHostEpsilonKitHookTrust
} from '@/runtime/repo-hooks/remote-epsilonkit-hook-trust'
import { sanitizeTrustedEpsilonKitHooks } from '@/store/slices/ui/ui-slice-hydration-sanitizers'
import { useAppStoreEntry, useAppStoreKey } from '@/store/use-app-store-keys'
import {
  getRepoExecutionHostId,
  type ExecutionHostId
} from '../../../../../../shared/execution-host/execution-host'
import { canUseRepoWideTrust } from '../../../../../../shared/workspace-setup/hooks/epsilonkit-hook-trust-entries'
import type { PersistedTrustedEpsilonKitHooks } from '../../../../../../shared/workspace-setup/epsilonkit-yaml-hook-types'

export type EpsilonKitYamlApprovalState = {
  isPairedHost: boolean
  pairedTrustLoading: boolean
  pairedTrustError: boolean
  isApproved: boolean
  hasPartialApproval: boolean
  refreshDesktopResidue: () => void
}

function hasNonEmptyEntry(
  trust: PersistedTrustedEpsilonKitHooks | null | undefined,
  repoId: string
): boolean {
  const entry = trust?.[repoId]
  return Boolean(entry && Object.keys(entry).length > 0)
}

export function useEpsilonKitYamlApprovalState(
  repoId: string,
  hostId: ExecutionHostId
): EpsilonKitYamlApprovalState {
  const isPairedHost = isPairedRuntimeHostId(hostId)
  const [pairedTrustState, setPairedTrustState] = useState<{
    hostId: ExecutionHostId
    trust: PersistedTrustedEpsilonKitHooks | null
    status: 'loading' | 'ready' | 'error'
  }>({ hostId, trust: null, status: isPairedHost ? 'loading' : 'ready' })
  const [desktopResidueState, setDesktopResidueState] = useState<{
    repoId: string
    hasResidue: boolean
  }>({ repoId, hasResidue: false })
  const [desktopRefreshToken, setDesktopRefreshToken] = useState(0)

  const refreshDesktopResidue = useCallback(() => {
    setDesktopRefreshToken((n) => n + 1)
  }, [])

  useEffect(() => {
    if (!isPairedHost) {
      return
    }
    const controller = new AbortController()
    let revision = 0
    let status: 'loading' | 'ready' | 'error' = 'loading'
    const applyTrust = (trust: PersistedTrustedEpsilonKitHooks): void => {
      revision += 1
      status = 'ready'
      setPairedTrustState({ hostId, trust, status: 'ready' })
    }
    const unsubscribe = subscribePairedHostEpsilonKitHookTrust(hostId, (trust) => {
      if (controller.signal.aborted) {
        return
      }
      if (trust === null) {
        revision += 1
        setPairedTrustState({ hostId, trust: null, status: 'loading' })
        loadTrust()
        return
      }
      applyTrust(trust)
    })
    const loadTrust = (): void => {
      const readRevision = revision
      status = 'loading'
      void readPairedHostEpsilonKitHookTrust(hostId, {
        signal: controller.signal,
        background: true
      }).then(
        (trust) => {
          if (!controller.signal.aborted && revision === readRevision) {
            applyTrust(trust ?? {})
          }
        },
        () => {
          if (!controller.signal.aborted && revision === readRevision) {
            status = 'error'
            setPairedTrustState({ hostId, trust: null, status: 'error' })
          }
        }
      )
    }
    loadTrust()
    const retryOnFocus = (): void => {
      if (!controller.signal.aborted && status === 'error') {
        loadTrust()
      }
    }
    window.addEventListener('focus', retryOnFocus)
    return () => {
      controller.abort()
      unsubscribe()
      window.removeEventListener('focus', retryOnFocus)
    }
  }, [hostId, isPairedHost])

  const repos = useAppStoreKey('repos')
  const repoTrust = useAppStoreEntry('trustedEpsilonKitHooks', repoId)
  const hasDesktopRepoWithSameId = useMemo(
    () =>
      isPairedHost &&
      repos.some((r) => r.id === repoId && !isPairedRuntimeHostId(getRepoExecutionHostId(r))),
    [isPairedHost, repos, repoId]
  )

  useEffect(() => {
    if (!isPairedHost || hasDesktopRepoWithSameId) {
      return
    }
    const uiGet = typeof window !== 'undefined' ? window.api?.ui?.get : undefined
    if (typeof uiGet !== 'function') {
      return
    }
    let cancelled = false
    const readResidue = (): void => {
      void uiGet().then(
        (ui) => {
          if (!cancelled) {
            const persisted = sanitizeTrustedEpsilonKitHooks(ui?.trustedEpsilonKitHooks)
            setDesktopResidueState({ repoId, hasResidue: hasNonEmptyEntry(persisted, repoId) })
          }
        },
        () => undefined
      )
    }
    readResidue()
    window.addEventListener('focus', readResidue)
    return () => {
      cancelled = true
      window.removeEventListener('focus', readResidue)
    }
  }, [isPairedHost, hasDesktopRepoWithSameId, repoId, repoTrust, desktopRefreshToken])

  const pairedTrustLoading =
    isPairedHost && (pairedTrustState.hostId !== hostId || pairedTrustState.status === 'loading')
  const pairedTrustError =
    isPairedHost && pairedTrustState.hostId === hostId && pairedTrustState.status === 'error'
  // Why canUseRepoWideTrust: matches worker-start --on and lets partial/versioned entries upgrade to Always trust.
  const { isApproved, hasPartialApproval } = useMemo(() => {
    const trustedEpsilonKitHooks: PersistedTrustedEpsilonKitHooks = isPairedHost
      ? pairedTrustState.hostId === hostId && pairedTrustState.trust
        ? pairedTrustState.trust
        : {}
      : repoTrust
        ? { [repoId]: repoTrust }
        : {}
    const trustRepos = [...reposForPairedHookTrustHost(repos, hostId)]
    const approved = canUseRepoWideTrust(trustedEpsilonKitHooks, trustRepos, repoId)
    const hasLegacyDesktopResidue =
      isPairedHost &&
      !hasDesktopRepoWithSameId &&
      (Boolean(repoTrust && Object.keys(repoTrust).length > 0) ||
        (desktopResidueState.repoId === repoId && desktopResidueState.hasResidue))
    return {
      isApproved: approved,
      hasPartialApproval:
        !approved && (hasNonEmptyEntry(trustedEpsilonKitHooks, repoId) || hasLegacyDesktopResidue)
    }
  }, [
    repos,
    isPairedHost,
    hasDesktopRepoWithSameId,
    pairedTrustState,
    desktopResidueState,
    repoTrust,
    repoId,
    hostId
  ])

  return {
    isPairedHost,
    pairedTrustLoading,
    pairedTrustError,
    isApproved,
    hasPartialApproval,
    refreshDesktopResidue
  }
}
