import {
  parseEpsilonKitSessionAddress,
  type EpsilonKitSessionId
} from '../../../../../shared/agent-session/identity/epsilonkit-session-address'
import { structuredWorkerEpsilonKitSessionIdForIncarnation } from '../../terminal-authority/structured-sessions/structured-worker-identity'
import { canonicalEpsilonKitSessionId } from './canonical-epsilonkit-session-id'

/** Resolve structured incarnations or chat addresses to bare session ids; PTYs have none. */
export function dispatchAssigneeEpsilonKitSessionId(assignee: {
  handle: string
  processIncarnation: string | null | undefined
}): EpsilonKitSessionId | null {
  const epsilonkitSessionId =
    structuredWorkerEpsilonKitSessionIdForIncarnation(assignee.processIncarnation) ??
    parseEpsilonKitSessionAddress(assignee.handle)
  return epsilonkitSessionId === null ? null : canonicalEpsilonKitSessionId(epsilonkitSessionId)
}
