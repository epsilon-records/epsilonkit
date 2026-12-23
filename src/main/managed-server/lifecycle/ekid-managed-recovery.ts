import { redactRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import type { EkidManagedRecoveryResult } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'
import { recoverInterruptedEkidActivation } from '../activation/ekid-activation-recovery'
import { managedEkidSlot, resolveLinkedEkidContext } from './ekid-managed-runtime-context'

import { refreshMaintainedEkidPairing } from './ekid-maintenance-pairing-refresh'
import type { LifecycleArgs } from './ekid-managed-lifecycle'
import { withManagedEkidLifecycle, followLaunchedServerPort } from './ekid-managed-lifecycle'

export async function recoverManagedEkidEnvironment(
  userDataPath: string,
  args: LifecycleArgs & { acceptChangedState?: boolean }
): Promise<EkidManagedRecoveryResult> {
  return await withManagedEkidLifecycle(
    userDataPath,
    args.selector,
    async ({ environment, deployment }) => {
      const context = await resolveLinkedEkidContext(environment, deployment, args.signal)
      const result = await recoverInterruptedEkidActivation({
        ...managedEkidSlot(context, deployment.remotePort, args.signal),
        acceptChangedState: args.acceptChangedState === true
      })
      if (result.outcome !== 'recovered') {
        return result
      }
      const updated = result.readiness
        ? await refreshMaintainedEkidPairing(userDataPath, environment.id, result.readiness)
        : environment
      if (result.activeVersion) {
        await followLaunchedServerPort(userDataPath, environment.id)
      }
      return {
        outcome: 'recovered',
        resolution: result.resolution,
        activeVersion: result.activeVersion,
        environment: redactRuntimeEnvironment(updated)
      }
    }
  )
}
