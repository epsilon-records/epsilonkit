import { activityMarkRegistryForStore } from './activity-marks/activity-mark-registry'
import { publishEveryonesActivityMarkChanges } from './activity-marks/teammate-activity-marks'
import {
  getCommittedStoreTrustedEpsilonKitHooks,
  mutateStoreTrustedEpsilonKitHooks,
  updateStoreUIWithHookTrust
} from './mutate-trusted-epsilonkit-hooks'
import { EpsilonKitRuntimeWithPtyForegroundProcessReads } from './runtime-client-state'
import type { ActivityMarks } from '../../../shared/agent-status/activity-marks/activity-mark-patch'
import type { PersistedUIState } from '../../../shared/epsilonkit-profiles/persisted-ui-state-types'
import type { PersistedTrustedEpsilonKitHooks } from '../../../shared/workspace-setup/epsilonkit-yaml-hook-types'
import type { UiMutateEpsilonKitHookTrustParams } from '../../../shared/rpc-contract/client-ui/client-ui-hook-trust-params'

/** While no desktop window publishes Agents-list verdicts, ekid answers read state from its own activity marks. */
export abstract class EpsilonKitRuntimeWithWindowlessReadMarks extends EpsilonKitRuntimeWithPtyForegroundProcessReads {
  /** The host's activity marks while no window owns verdicts (not even withheld during reload); null otherwise. */
  readWindowlessMarks(): ActivityMarks | null {
    if (this.agentList.hasPublication()) {
      return null
    }
    return activityMarkRegistryForStore(this.store)?.marks() ?? null
  }

  getCommittedTrustedEpsilonKitHooks(): PersistedTrustedEpsilonKitHooks {
    return getCommittedStoreTrustedEpsilonKitHooks(this.store)
  }

  async mutateEpsilonKitHookTrust(
    params: UiMutateEpsilonKitHookTrustParams
  ): Promise<PersistedUIState> {
    if (!this.store) {
      throw new Error('runtime_unavailable')
    }
    await mutateStoreTrustedEpsilonKitHooks(this.store, params)
    return this.getUIState()
  }

  async updateUIStateWithHookTrust(updates: Partial<PersistedUIState>): Promise<PersistedUIState> {
    if (!this.store) {
      throw new Error('runtime_unavailable')
    }
    await updateStoreUIWithHookTrust(this.store, updates)
    return this.getUIState()
  }

  protected wireActivityMarkChanges(): void {
    publishEveryonesActivityMarkChanges(this.store, (event, paneKeys) => {
      this.emitClientEvent(event)
      if (!event.accountId) {
        this.agentList.noteMarksChanged(paneKeys ?? null)
      }
    })
  }
}
