import {
  formatEpsilonKitSessionAddress,
  isEpsilonKitSessionId
} from '../../../../../shared/agent-session/identity/epsilonkit-session-address'
import type { OrchestrationSessionAddressResult } from '../../../../../shared/orchestration/orchestration-caller-status'
import { callRuntimeRpc } from '../../rpc/calls/runtime-rpc-call'
import { RuntimeRpcCallError } from '../../rpc/calls/runtime-rpc-result'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'

/**
 * A chat's EpsilonKit session ID: its `/clear` root's, which the host derives from the session records.
 * Null for an id that is not an EpsilonKit session id.
 */
export async function resolveStructuredSessionEpsilonKitSessionId(
  target: RuntimeClientTarget,
  sessionId: string
): Promise<string | null> {
  if (!isEpsilonKitSessionId(sessionId)) {
    return null
  }
  try {
    const result = await callRuntimeRpc<OrchestrationSessionAddressResult>(
      target,
      'orchestration.sessionAddress',
      { sessionId }
    )
    return result.epsilonkitSessionId
  } catch (error) {
    // Why: a host that predates the method routes the current session's ID to the same chat.
    if (error instanceof RuntimeRpcCallError && error.code === 'method_not_found') {
      return formatEpsilonKitSessionAddress(sessionId)
    }
    throw error
  }
}
