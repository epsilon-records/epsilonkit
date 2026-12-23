// The host records quit/update/crash/reboot on the cut-turn row for Continue. Unknown wire causes retain the row's words without a named cause.

/** `reboot`: the computer restarted, which ends even agents the terminal host keeps. */
export const AGENT_SESSION_ORCA_STOP_CAUSES = ['update', 'quit', 'crash', 'reboot'] as const
/** The row's presentation, so a client that re-words host rows it can't name passes it through. */
export const AGENT_SESSION_ORCA_STOP_PRESENTATION = 'epsilonkit-stop'
export type AgentSessionEpsilonKitStopCause = (typeof AGENT_SESSION_ORCA_STOP_CAUSES)[number]
export type AgentSessionEpsilonKitStop = { cause: AgentSessionEpsilonKitStopCause }

export function isAgentSessionEpsilonKitStopCause(
  value: unknown
): value is AgentSessionEpsilonKitStopCause {
  return AGENT_SESSION_ORCA_STOP_CAUSES.some((cause) => cause === value)
}

/** Nobody chose this stop, so no offer was recorded before it: startup records the cut itself. */
export function isUnplannedAgentSessionEpsilonKitStop(
  cause: AgentSessionEpsilonKitStopCause | null | undefined
): boolean {
  return cause === 'crash' || cause === 'reboot'
}

/** The stop a row states, when this build knows its cause. */
export function readAgentSessionEpsilonKitStop(
  value: unknown
): AgentSessionEpsilonKitStop | undefined {
  const cause =
    typeof value === 'object' && value !== null && 'cause' in value ? value.cause : undefined
  return isAgentSessionEpsilonKitStopCause(cause) ? { cause } : undefined
}
