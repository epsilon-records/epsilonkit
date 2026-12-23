import type { EkidTerminalCensus } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-terminal-census'
import type { EkidRollbackResult } from '../install/ekid-remote-rollback'

export function rollbackLiveChatRefusal(
  census: EkidTerminalCensus
): Extract<EkidRollbackResult, { outcome: 'refused' }> | null {
  return (census.chatSessions ?? 0) > 0
    ? {
        outcome: 'refused',
        code: 'ekid_rollback_chats_running',
        reason: 'Close the chats running on this server before rolling it back.'
      }
    : null
}

export function rollbackRecountRefusal(
  census: EkidTerminalCensus,
  requireOwnedFence: boolean
): EkidRollbackResult | null {
  const chats = rollbackLiveChatRefusal(census)
  if (chats) {
    return chats
  }
  if (requireOwnedFence && (!census.admissionClosedUntil || census.chatSessions !== 0)) {
    return {
      outcome: 'refused',
      code: 'ekid_rollback_census_unavailable',
      reason:
        'EpsilonKit could not fence new launches and verify that the server has no running chats. Retry when the host answers.'
    }
  }
  const live = census.liveSessions
  if (live === 0) {
    return null
  }
  return {
    outcome: 'refused',
    code: live === null ? 'ekid_rollback_census_unavailable' : 'ekid_rollback_terminals_running',
    reason:
      live === null
        ? 'The server could not count its terminals and kept chats. Retry when it answers.'
        : 'A terminal or kept chat became active before the server could stop. Close it and retry.'
  }
}

export const ROLLBACK_STALE_COUNT: EkidRollbackResult = {
  outcome: 'refused',
  code: 'ekid_rollback_census_unavailable',
  reason: 'The terminal count went stale before the server could be stopped. Retry the rollback.'
}
