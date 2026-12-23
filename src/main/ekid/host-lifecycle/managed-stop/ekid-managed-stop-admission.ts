import type { EkidManagedStopRequest } from '../../../../shared/remote-runtime/ekid-lifecycle/ekid-stop-request'
import { persistEkidDaemonRetirementRecord } from './ekid-completed-stop-receipt'
import type { EkidDaemonRetirement } from '../../daemon/ekid-daemon-retirement'
import { stopEkidAutomationScheduler } from '../../host-runtime/ekid-automations'
import { holdEkidTerminalAdmissionUntilExit } from './ekid-stop-terminal-admission'
import { markHostShuttingDown } from '../../../startup/quit/host-shutdown-state'

// Keep daemon imports lazy so entry loading cannot initialize native code.
async function retireLazily(signal?: AbortSignal): Promise<EkidDaemonRetirement> {
  const { retireEkidDaemonIfIdle } = await import('../../daemon/ekid-daemon-retirement')
  return retireEkidDaemonIfIdle(signal ? { signal } : {})
}

/** Record managed-stop outcomes without vetoing the stop. */
export async function prepareEkidManagedStop(
  request: EkidManagedStopRequest,
  retire: (signal?: AbortSignal) => Promise<EkidDaemonRetirement> = retireLazily,
  stopAutomations: () => void = stopEkidAutomationScheduler,
  holdTerminalAdmission: () => void = holdEkidTerminalAdmissionUntilExit,
  signal?: AbortSignal
): Promise<void> {
  // Shutting down from here, before the drain, so nothing gated on it starts during retirement.
  markHostShuttingDown()
  // Fence spawns before potentially slow daemon retirement.
  holdTerminalAdmission()
  // Stop dispatch before census so new runs cannot race shutdown.
  stopAutomations()
  if (!request.retireIdleDaemon || signal?.aborted) {
    return
  }
  const outcome = await retire(signal).catch((error: unknown): EkidDaemonRetirement => ({
    retirement: 'unverifiable',
    liveSessions: null,
    reason: `Retirement failed: ${error instanceof Error ? error.message : String(error)}`
  }))
  // Late completion after the bounded prepare budget elapsed must not write stale receipts.
  if (signal?.aborted) {
    return
  }
  try {
    persistEkidDaemonRetirementRecord(request, outcome)
  } catch (error) {
    // Missing retirement records remain unverifiable to the completion reader.
    console.error('[ekid] could not record daemon retirement:', error)
  }
}
