import type { AppState } from '@/store/types'
import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import { isEpsilonKitHookRepoIdOnSeveralHosts } from '../../../../shared/workspace-setup/hooks/epsilonkit-hook-trust-entries'
import { reposForPairedHookTrustHost } from './remote-epsilonkit-hook-trust'

export type HookTrustContext = 'workspace' | 'vm' | 'automation'

export function usesVersionedHookTrust(
  state: Pick<AppState, 'repos'>,
  repoId: string,
  context: HookTrustContext,
  hostId?: ExecutionHostId
): boolean {
  const trustRepos = reposForPairedHookTrustHost(state.repos, hostId)
  return context === 'vm' || isEpsilonKitHookRepoIdOnSeveralHosts(trustRepos, repoId)
}
