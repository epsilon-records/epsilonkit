import type { EpsilonKitRuntimeService } from '../../runtime/epsilonkit-runtime'
import type { EkidFeatureReadiness } from '../../runtime/rpc/startup/ekid-readiness'
import { placeUnshownLiveTerminalsBestEffort } from '../../runtime/terminal/adoption/unshown-live-terminal-placement'
import type { createEkidStartupTiming } from '../diagnostics/ekid-startup-timing'

/** Restored orchestration authority, the legacy terminal reconcile and unshown placement, in order. */
export async function restoreEkidTerminalAuthority(
  runtime: EpsilonKitRuntimeService,
  timed: ReturnType<typeof createEkidStartupTiming>['time'],
  readiness: EkidFeatureReadiness
): Promise<void> {
  await timed('orchestration', () => runtime.refreshRestoredOrchestrationAuthority())
  readiness.open('orchestration')
  // Terminal inventory stays on the critical path: no latch, every client needs it at connect.
  await timed('reconcile-terminals', () => runtime.reconcileLegacyWorkerTerminals())
  // Off the critical path: it waits for chat continuations and reports what they left.
  void runtime.reportWorkerStopsAcrossRestartOnce()

  await placeUnshownLiveTerminalsBestEffort(runtime)

  readiness.open('unshownPlacement')
}
