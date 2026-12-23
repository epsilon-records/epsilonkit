import { useEffect } from 'react'
import type { GitUpstreamStatus } from '../../../../../../shared/git/status/git-status-types'
import type { SourceControlWorktreeOperationState } from '../panel/use-worktree-operation-state'
import type { EpsilonKitRebaseMarker } from '../panel/worktree-operation-store'
import {
  epsilonkitRebaseMarkerIsRetired,
  epsilonkitRebaseMarkerMatches
} from './epsilonkit-rebase-marker'

/** After EpsilonKit's own rebase, hide Pull/Sync/FF/Push while the branch still diverges from the same tip. */
export function useEpsilonKitRebaseMarker({
  branchName,
  operationStore,
  epsilonkitRebase,
  remoteStatus
}: {
  branchName: string
  operationStore: SourceControlWorktreeOperationState['operationStore']
  epsilonkitRebase: EpsilonKitRebaseMarker | null
  remoteStatus: GitUpstreamStatus | undefined
}): boolean {
  const applies =
    epsilonkitRebase !== null &&
    epsilonkitRebaseMarkerMatches(epsilonkitRebase, branchName, remoteStatus)
  const retired =
    epsilonkitRebase !== null &&
    epsilonkitRebaseMarkerIsRetired(epsilonkitRebase, branchName, remoteStatus)
  // Readings right after the rebase are still pre-rebase ones; only a seen match arms mismatch retirement.
  const promote = applies && epsilonkitRebase?.state === 'done'
  const matchedBehind = remoteStatus?.behind
  useEffect(() => {
    const current = operationStore.getState().epsilonkitRebase
    if (retired) {
      operationStore.setState({ epsilonkitRebase: null })
    } else if (promote && current) {
      operationStore.setState({
        epsilonkitRebase: { ...current, state: 'active', behind: matchedBehind }
      })
    }
  }, [matchedBehind, operationStore, promote, retired])
  return applies && !retired
}
