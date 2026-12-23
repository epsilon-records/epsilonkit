/** Desktop main publishes managed-server actions for runtime RPC; headless hosts without a registry advertise none. */
import type {
  EkidManagedPastLiveTerminals,
  EkidManagedCancelStopResult,
  EkidManagedDeployResult,
  EkidManagedForgetResult,
  EkidManagedRecoveryResult,
  EkidManagedRollbackResult,
  EkidManagedRuntimeStatus,
  EkidManagedStopResult
} from '../../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'

export type ManagedServerActions = {
  /** `terminalCensus: false` reports terminals as uncounted instead of asking the server. */
  status: (
    selector: string,
    options?: { terminalCensus?: boolean }
  ) => Promise<EkidManagedRuntimeStatus>
  update: (
    selector: string,
    force: boolean,
    pastLiveTerminals?: EkidManagedPastLiveTerminals,
    /** With force, accepts that terminals ekid runs itself end when the census cannot count them. */
    endInProcessTerminals?: boolean
  ) => Promise<EkidManagedDeployResult>
  rollback: (selector: string) => Promise<EkidManagedRollbackResult>
  /** `acceptChangedState` restores the snapshot over state a rejected build changed. */
  recover: (selector: string, acceptChangedState?: boolean) => Promise<EkidManagedRecoveryResult>
  stop: (selector: string) => Promise<EkidManagedStopResult>
  cancelStop: (selector: string) => Promise<EkidManagedCancelStopResult>
  forget: (selector: string) => Promise<EkidManagedForgetResult>
  /** Forget only while another saved entry still manages the same server. */
  forgetRedundant: (selector: string) => Promise<EkidManagedForgetResult>
}

let registered: ManagedServerActions | null = null

export function registerManagedServerActions(actions: ManagedServerActions | null): void {
  registered = actions
}

export function getManagedServerActions(): ManagedServerActions | null {
  return registered
}
