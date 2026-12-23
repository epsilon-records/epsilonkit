// Keep imports dependency-free for short-lived stop-completion commands.
export const EKID_SHUTDOWN_DEADLINE_MS = 15_000
export const EKID_DAEMON_RETIREMENT_TIMEOUT_MS = 5_000
export const EKID_MANAGED_STOP_PREPARE_DEADLINE_MS = 2 * EKID_DAEMON_RETIREMENT_TIMEOUT_MS

export const EKID_STOP_COMPLETION_POLL_MS = 250
// Retirement precedes the shutdown deadline; budget for both plus polling slack.
export const EKID_STOP_COMPLETION_BUDGET_MS =
  EKID_MANAGED_STOP_PREPARE_DEADLINE_MS + EKID_SHUTDOWN_DEADLINE_MS + 5_000
export const EKID_STOP_COMPLETION_POLL_ATTEMPTS = Math.ceil(
  EKID_STOP_COMPLETION_BUDGET_MS / EKID_STOP_COMPLETION_POLL_MS
)
