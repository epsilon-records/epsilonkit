import { registerAgentCliConsent } from '../../runtime/host-runtime-capabilities'
import { disposeAgentCliAutoUpdate } from '../../runtime/construction/runtime-agent-cli-auto-update'
import type { AutomationService } from '../../automations/automation-service'
import type { Store } from '../../persistence/loading-store/store'
import type { EpsilonKitRuntimeService } from '../../runtime/epsilonkit-runtime'
import { startWorkspaceCleanupRunner } from '../../workspaces/cleanup/workspace-cleanup-runner-startup'
import { getWorkspaceCleanupRunner } from '../../workspaces/cleanup/workspace-cleanup-runner-registry'
import { ekidAutomationsKeepHostBusy, startEkidAutomations } from './ekid-automations'
import type { EkidUsageClients } from './ekid-usage-service'

/** The host's own background jobs: automation schedules and workspace cleanup rules. */
export function startEkidSchedulers(
  runtime: EpsilonKitRuntimeService,
  store: Store,
  usage: EkidUsageClients,
  registerCleanup: (cleanup: () => void) => void
): { automations: AutomationService } {
  const automations = startEkidAutomations(runtime, store, usage, registerCleanup)
  const cleanupRunner = startWorkspaceCleanupRunner(runtime, store)
  registerCleanup(() => cleanupRunner?.stop())
  registerAgentCliConsent(runtime, store)
  void store.gcStaleWorktreeMeta().catch((error) => {
    console.warn('[worktrees] Failed to collect stale worktree metadata:', error)
  })
  runtime.agentCliAutoUpdate().activate()
  registerCleanup(() => disposeAgentCliAutoUpdate(runtime))
  return { automations }
}

/** A cleanup run mid-removal must finish before idle exit, like a pending automation run. */
export function ekidSchedulersKeepHostBusy(
  runtime: EpsilonKitRuntimeService,
  store: Store
): boolean {
  return (
    runtime.agentCliAutoUpdate().loaded?.installing() === true ||
    ekidAutomationsKeepHostBusy(store) ||
    getWorkspaceCleanupRunner(runtime)?.isRunning() === true
  )
}
