import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import {
  getManagedEkidFenceEnvironmentId,
  managedEkidServerName
} from '../../../shared/remote-runtime/ssh/managed-ekid-ssh-owner'
import { listEnvironments } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import { findEkidMigrationSourceCutoverForTarget } from '../../persistence/migrating-ekid-catalog/cutover-journals/ekid-migration-cutover-journal'
import { abandonEkidConversion } from '../../managed-server/migration/cutover/ekid-conversion-abandon'
import { retainEkidMigrationSource } from '../../persistence/migrating-ekid-catalog/retained-source/ekid-migration-source-retention'
import { enableMovedEkidAutomationsForTarget } from '../../persistence/migrating-ekid-catalog/retained-source/ekid-migration-moved-automations'
import { hasEkidTemplate } from '../../ekid/artifact-slots/ekid-artifact-materializer'
import { isEkidHostUnavailableFixableOnHost } from '../../ekid/diagnostics/ekid-host-unavailable'
import { managedServerUpdateDeps } from '../../ssh/host-server/managed-server-update-deps'
import { ensureEkidManagedTunnel } from '../../managed-server/lifecycle/ekid-managed-tunnel'
import { verifyEkidManagedServing } from '../../managed-server/lifecycle/ekid-managed-serving-verify'
import { convertSshTargetToManagedEkid } from '../../managed-server/lifecycle/ekid-runtime-conversion'
import {
  ekidMigrationDestinationFor,
  ekidServerAutomationEnablerFor,
  ekidServerFolderCatalogFor,
  ekidServerRepositoriesFor
} from '../../managed-server/lifecycle/ekid-runtime-conversion-wiring'
import { createManagedEkidEnvironment } from '../../managed-server/lifecycle/ekid-runtime-deployment'
import type { HostServerOnConnectDeps } from '../../ssh/host-server/ssh-host-server-on-connect'
import {
  censusSshHostRelaysBeforeSession,
  relayTerminalsOnConnect
} from '../../ssh/legacy-relay/endpoints/ssh-host-relay-terminals-on-connect'
import { requireManagedEkidInfrastructure } from '../../managed-server/lifecycle/ekid-managed-runtime-context'
import { censusHostRelayTerminalsFor } from '../../ssh/legacy-relay/endpoints/ssh-host-relay-census-for-target'
import { setSshHostServerStatus } from '../../ssh/host-server/ssh-host-server-status'
import { trackSshHostServerEvent } from '../../ssh/host-server/ssh-host-server-telemetry'
import { knownSshHostPlatform } from '../../ssh/remote-host/ssh-host-platform-memo'
import { knownEkidTunnelTransport } from '../../managed-server/lifecycle/ekid-tunnel-transport-memo'
import { getSshTargetRegistryStore } from '../../ssh/targets/ssh-target-registry'
import { releaseUnreachableEkidSetup } from '../../managed-server/migration/cutover/ekid-unreachable-setup-release'
import { broadcastSshState } from './ssh-renderer-broadcast'
import { connectInFlight } from './ssh-connect-attempt-registry'
import { startLegacyRelayBridge } from '../../ssh/legacy-relay/bridge/legacy-relay-bridge-loaded'
import { isBridgeableLease } from '../../ssh/legacy-relay/bridge/legacy-relay-bridge-leases'

export function hostServerOnConnectDeps(userDataPath: string): HostServerOnConnectDeps {
  const registry = getSshTargetRegistryStore()!
  const claims = registry.getEkidRuntimeClaims()
  const store = registry.getEkidMigrationSource()
  const appVersion = getAppEnvironment().getVersion()
  const isRegistered = async (environmentId: string): Promise<boolean> =>
    (await listEnvironments(userDataPath)).some((entry) => entry.id === environmentId)
  return {
    // A fence alone may be unfinished setup; only registered servers count.
    managedEnvironmentId: async (target) => {
      const environmentId = getManagedEkidFenceEnvironmentId(target)
      return environmentId && (await isRegistered(environmentId)) ? environmentId : null
    },
    ensureTunnel: async (environmentId) => {
      await ensureEkidManagedTunnel(userDataPath, environmentId)
    },
    ensureServing: (environmentId) => verifyEkidManagedServing(userDataPath, environmentId),
    retainCommittedSource: async (target) => {
      const head = findEkidMigrationSourceCutoverForTarget(userDataPath, target.id)
      if (head?.phase !== 'destination-committed') {
        return 0
      }
      await retainEkidMigrationSource(userDataPath, head.migrationId, store)
      // Retry what earlier connects could not reach the server to re-enable.
      const environment = (await listEnvironments(userDataPath)).find(
        (entry) => entry.id === head.destinationEnvironmentId
      )
      return environment
        ? enableMovedEkidAutomationsForTarget(
            userDataPath,
            target.id,
            ekidServerAutomationEnablerFor(environment)
          )
        : 0
    },
    hasTemplate: hasEkidTemplate,
    recordedUnavailable: (target) =>
      target.managedServerUnavailable?.appVersion === appVersion
        ? target.managedServerUnavailable.reason
        : null,
    recordUnavailable: (target, reason) => {
      if (!isEkidHostUnavailableFixableOnHost(reason)) {
        registry.updateTarget(target.id, { managedServerUnavailable: { reason, appVersion } })
      }
    },
    ...managedServerUpdateDeps(userDataPath),
    isEmptyHost: (target) => {
      // An interrupted empty-host deploy passes its own claim, recorded by its provisioning intent.
      const environmentId = getManagedEkidFenceEnvironmentId(target)
      return claims.preflight(
        target.id,
        environmentId
          ? { environmentId, recorded: target.ekidProvisioning !== undefined }
          : undefined
      ).claimable
    },
    relayTerminals: (target) =>
      relayTerminalsOnConnect({
        store,
        targetId: target.id,
        censusHost: async () =>
          censusSshHostRelaysBeforeSession(
            await requireManagedEkidInfrastructure().connectionManager.connect(target),
            target.id
          )
      }),
    deploy: (target) =>
      createManagedEkidEnvironment(userDataPath, {
        name: target.ekidProvisioning?.name ?? managedEkidServerName(target),
        sshTargetId: target.id
      }),
    convert: async (target, hostProof) => {
      // COMPAT(legacy-relay-bridge): find the panes old relays still run before the tabs remount.
      if (hostProof?.bridged) {
        await startLegacyRelayBridge(target.id)
      }
      const converted = await convertSshTargetToManagedEkid(userDataPath, {
        sshTargetId: target.id,
        name: managedEkidServerName(target),
        // The connect's own census already answered; a conversion before any session reuses it.
        censusHost: (host) =>
          hostProof ? Promise.resolve(hostProof) : censusHostRelayTerminalsFor(host)(),
        isBridgedPaneLease: isBridgeableLease,
        // Releasing the direct session here would cancel the connect that requested conversion.
        destinationFor: ekidMigrationDestinationFor,
        serverRepositoriesFor: ekidServerRepositoriesFor,
        serverFolderCatalogFor: ekidServerFolderCatalogFor,
        serverAutomationEnablerFor: ekidServerAutomationEnablerFor
      })
      // A quiet retry's refusal is not the user's attempt, so it keeps their consent.
      const quiet = connectInFlight.get(target.id)?.quiet?.active === true
      if (converted.outcome === 'converted' || (converted.outcome === 'refused' && !quiet)) {
        // Move-anyway consent covers one attempt; retain it on failure so held-fence verification can resume.
        registry.updateTarget(target.id, { managedServerLeaveBehind: undefined })
      }
      return converted
    },
    abandonDeploy: async (target) => {
      const environmentId =
        getManagedEkidFenceEnvironmentId(target) ??
        getManagedEkidFenceEnvironmentId(registry.getTarget(target.id))
      if (environmentId && !(await isRegistered(environmentId))) {
        claims.release(target.id, environmentId)
        await claims.flush()
      }
    },
    hasUnfinishedConversion: (target) => {
      const head = findEkidMigrationSourceCutoverForTarget(userDataPath, target.id)
      return (
        head !== null &&
        !head.supersedesMigrationId &&
        (head.phase === 'source-fenced' || head.phase === 'destination-staged')
      )
    },
    abandonConversion: async (target) => {
      await abandonEkidConversion({
        userDataPath,
        store,
        claims,
        targetId: target.id,
        destinationFor: ekidMigrationDestinationFor
      })
    },
    isFencedBeforeStaging: (target) =>
      findEkidMigrationSourceCutoverForTarget(userDataPath, target.id)?.phase === 'source-fenced',
    releaseUnreachableSetup: (target) =>
      releaseUnreachableEkidSetup({ userDataPath, claims, targetId: target.id }),
    // Read at report time: a deploy or conversion learns the platform while the decision runs.
    report: (target, event) =>
      trackSshHostServerEvent(
        event,
        knownSshHostPlatform(target.id),
        knownEkidTunnelTransport(target.id)
      ),
    progress: (target, phase) => {
      // Cancelled decisions keep running; their progress must not revive connection status.
      const attempt = connectInFlight.get(target.id)
      if (!attempt || attempt.quiet?.active) {
        return
      }
      setSshHostServerStatus(target.id, { kind: 'setting-up', phase })
      broadcastSshState(target.id, {
        targetId: target.id,
        status: 'connecting',
        error: null,
        reconnectAttempt: 0
      })
    }
  }
}
