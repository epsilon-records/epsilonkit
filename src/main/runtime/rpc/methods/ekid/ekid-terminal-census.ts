import type { z } from 'zod'
import { defineMethod } from '../../core'
import type { EpsilonKitRuntimeService } from '../../../epsilonkit-runtime'
import {
  EKID_TERMINAL_CENSUS_METHOD,
  EkidTerminalCensusParamsSchema,
  type EkidTerminalCensus
} from '../../../../../shared/remote-runtime/ekid-lifecycle/ekid-terminal-census'
import { getStructuredAgentSessionHost } from '../../../../native-chat/agent-session-wire/host/structured-agent-session-registry'

const UNVERIFIABLE: EkidTerminalCensus = {
  liveSessions: null,
  startedSinceActivation: null,
  daemonProtocolVersion: null
}

export const EKID_TERMINAL_CENSUS_METHODS = [
  defineMethod({
    name: EKID_TERMINAL_CENSUS_METHOD,
    permission: 'host-admin',
    share: 'not-shared',
    params: EkidTerminalCensusParamsSchema,
    handler: async (params, { runtime }) => {
      if (params.closeAdmissionForMs === undefined) {
        return withChatSessions(await countTerminals(params, runtime))
      }
      // Before counting: a terminal admitted after the count would die with the stop, uncounted.
      const drained = await runtime.terminalUpdateAdmission.closeAndCount(
        { durationMs: params.closeAdmissionForMs, fenceId: params.admissionFenceId },
        async () => withChatSessions(await countTerminals(params, runtime))
      )
      return drained.settled
        ? { ...drained.value, admissionClosedUntil: drained.closedUntil }
        : { ...UNVERIFIABLE, inProcessSessions: null, admissionClosedUntil: drained.closedUntil }
    }
  })
]

/** Chats are not terminals, but their providers run inside ekid and end with its stop. */
function withChatSessions(census: EkidTerminalCensus): EkidTerminalCensus {
  let chatSessions: number | null
  try {
    chatSessions = getStructuredAgentSessionHost()?.chatSessionCount() ?? 0
  } catch {
    chatSessions = null
  }
  return { ...census, chatSessions }
}

async function countTerminals(
  params: z.infer<typeof EkidTerminalCensusParamsSchema>,
  runtime: Pick<EpsilonKitRuntimeService, 'releaseFinishedAutomationRunTerminals'>
): Promise<EkidTerminalCensus> {
  // Import lazily: daemon modules install xterm's global window and must not contaminate every dispatcher process.
  const { collectEkidTerminalCensus } =
    await import('../../../../ekid/diagnostics/ekid-terminal-census')
  if (!params.releaseFinishedAutomationTerminals) {
    return collectEkidTerminalCensus(params.activatedAt)
  }
  const before = await collectEkidTerminalCensus(params.activatedAt)
  const released = await runtime.releaseFinishedAutomationRunTerminals()
  return settledCensus(
    () => collectEkidTerminalCensus(params.activatedAt),
    before.liveSessions === null ? null : before.liveSessions - released
  )
}

/** Closed sessions leave the daemon a moment after the close; wait briefly for the count to drop. */
async function settledCensus(
  collect: () => Promise<EkidTerminalCensus>,
  expectedAtMost: number | null
): Promise<EkidTerminalCensus> {
  let census = await collect()
  for (let attempt = 0; attempt < 15 && expectedAtMost !== null; attempt += 1) {
    if (census.liveSessions === null || census.liveSessions <= expectedAtMost) {
      break
    }
    await new Promise((resolve) => setTimeout(resolve, 200))
    census = await collect()
  }
  return census
}
