import type { Store } from '../../persistence/loading-store/store'
import type { EpsilonKitRuntimeService } from '../../runtime/epsilonkit-runtime'
import type { AutomationService } from '../../automations/automation-service'
import { requireLoadedBotSubsystems } from '../../runtime/construction/bot-subsystems-slot'
import type { EkidUsageClients } from './ekid-usage-service'
import { isFinalAutomationRunStatus } from '../../../shared/automations/history/automation-run'

type AutomationStore = Pick<Store, 'listAutomations' | 'listAutomationRuns'>

let stopScheduler: (() => void) | null = null

export function startEkidAutomations(
  runtime: EpsilonKitRuntimeService,
  store: Store,
  usage: EkidUsageClients,
  registerCleanup: (cleanup: () => void) => void
): AutomationService {
  // Loaded before this host built its runtime.
  const service = requireLoadedBotSubsystems().createRuntimeAutomationService({
    store,
    runtime,
    ...usage,
    allowRemoteHostScheduling: true
  })
  stopScheduler = () => service.stop()
  // Stop before final profile flush so runs cannot persist afterward.
  registerCleanup(() => service.stop())
  service.start()
  return service
}

export function stopEkidAutomationScheduler(): void {
  stopScheduler?.()
}

/** Pending schedules/runs must keep the host alive. */
export function ekidAutomationsKeepHostBusy(store: AutomationStore): boolean {
  return (
    store.listAutomations().some((automation) => automation.enabled) ||
    store.listAutomationRuns().some((run) => !isFinalAutomationRunStatus(run.status))
  )
}
