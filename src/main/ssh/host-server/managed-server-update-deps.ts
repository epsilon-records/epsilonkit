import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import type { ManagedServerUpdateDeps } from './managed-server-update-check'
import { requireManagedEkidTargetStore } from '../../managed-server/lifecycle/ekid-managed-runtime-context'
import {
  ekidUpdateFailedThisLaunch,
  recordEkidUpdateFailedThisLaunch
} from '../../managed-server/lifecycle/ekid-managed-update-failure-memory'

export function managedServerUpdateDeps(userDataPath: string): ManagedServerUpdateDeps {
  const registry = requireManagedEkidTargetStore()
  const appVersion = getAppEnvironment().getVersion()
  return {
    // Only managed ekid hosts update; keep the deploy/install stack out of eager main.
    autoUpdate: async (environmentId, options) => {
      const { autoUpdateManagedEkidEnvironment } =
        await import('../../managed-server/lifecycle/ekid-managed-auto-update')
      return await autoUpdateManagedEkidEnvironment(userDataPath, {
        environmentId,
        appVersion,
        ...options
      })
    },
    // Re-read the store: caller snapshots may predate an overlapping check's failure.
    recordedUpdateFailure: (target) => {
      const failure = (registry.getTarget(target.id) ?? target).managedServerUpdateFailure
      return failure?.appVersion === appVersion ? failure.reason : null
    },
    // Only attempted failures suppress retry; keep launch-only state out of peer-published SshTarget.
    failedThisLaunch: (target) => ekidUpdateFailedThisLaunch({ kind: 'ssh', id: target.id }),
    recordUpdateFailure: (target, reason) => {
      recordEkidUpdateFailedThisLaunch(
        { kind: 'ssh', id: target.id },
        { code: 'ekid_update_failed', reason }
      )
      registry.updateTarget(target.id, { managedServerUpdateFailure: { reason, appVersion } })
    },
    clearUpdateFailure: (target) => {
      registry.updateTarget(target.id, { managedServerUpdateFailure: undefined })
    }
  }
}
