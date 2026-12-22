import { randomUUID } from 'node:crypto'
import type {
  AgentSessionHistoryResult,
  AgentSessionMutationResult,
  AgentSessionPromptResult
} from '../../shared/agent-session/agent-session-wire'
import {
  createStructuredAgentSessionOperationId,
  structuredAgentSessionPayloadFingerprint
} from '../../shared/agent-session/lifecycle/operations/structured-agent-session-mutation'
import { getRequiredStringFlag } from '../arguments/flags'
import type { CommandHandler } from '../dispatch/dispatch'
import { printResult } from '../output/command-result-output'
import { RuntimeClientError } from '../runtime/connection/types'

function refuse(message: string): never {
  throw new RuntimeClientError('invalid_argument', message)
}

function pending(history: AgentSessionHistoryResult, sessionId: string) {
  const { items, fence } = history.page
  if (!history.ok || fence === undefined) {
    return []
  }
  return items.flatMap(({ itemId, revision, body, shortened }) => {
    if (
      body.kind !== 'approval' ||
      body.resolution.state !== 'pending' ||
      shortened ||
      body.personOnly ||
      body.subject ||
      body.declineFeedback
    ) {
      return []
    }
    const options = body.options.filter(
      (o) => o.intent === 'allow_once' || o.intent === 'reject_once'
    )
    if (!options.length) {
      return []
    }
    const token = structuredAgentSessionPayloadFingerprint({
      method: 'epsilonkit.review',
      sessionId,
      fields: { itemId, revision, fence, body }
    })
    return [
      {
        token,
        itemId,
        revision,
        fence,
        options,
        details: [
          body.title,
          body.toolName,
          body.description,
          body.decisionReason,
          body.blockedPath,
          body.detail,
          body.matchedAskRule && JSON.stringify(body.matchedAskRule)
        ].filter(Boolean)
      }
    ]
  })
}

function handler(decide: boolean): CommandHandler {
  return async ({ flags, client, json }) => {
    if (client.isRemote || !json) {
      refuse('Approval review requires a local session and --json.')
    }
    const sessionId = getRequiredStringFlag(flags, 'session')
    const history = await client.call<AgentSessionHistoryResult>('agentSession.history', {
      sessionId,
      direction: 'tail'
    })
    const approvals = pending(history.result, sessionId)
    if (!decide) {
      printResult({ ...history, result: { approvals } }, json, () => '')
      return
    }
    const token = getRequiredStringFlag(flags, 'review')
    const request = approvals.find((a) => a.token === token)
    if (!request) {
      refuse('Approval changed or expired. Refresh and review again.')
    }
    const optionId = getRequiredStringFlag(flags, 'option')
    if (!request.options.some((o) => o.id === optionId)) {
      refuse('Unavailable decision.')
    }
    const fields = { itemId: request.itemId, expectedRevision: request.revision, optionId }
    const response = await client.call<AgentSessionMutationResult<AgentSessionPromptResult>>(
      'agentSession.respondToApproval',
      {
        ...fields,
        envelope: {
          sessionId,
          clientOperationId: createStructuredAgentSessionOperationId(randomUUID),
          expectedRuntimeFence: request.fence,
          payloadFingerprint: structuredAgentSessionPayloadFingerprint({
            method: 'agentSession.respondTo:approval',
            sessionId,
            fields
          })
        }
      }
    )
    if (!response.result.ok) {
      refuse(response.result.refusal.message)
    }
    if (response.result.value.resolution.selectedOptionId !== optionId) {
      refuse('Decision not confirmed. Refresh the chat before retrying.')
    }
    printResult(response, json, () => '')
  }
}
export const APPROVAL_HANDLERS = { 'chat approvals': handler(false), 'chat decide': handler(true) }
