/** Use the managed SSH repair gate for refused WSL enrollment: serialize, cap attempts and require the pinned host key. Read new offers inside the local distro. */
import { resolveEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import {
  findWslHostDeployment,
  refreshWslHostPairing
} from '../../../shared/remote-runtime/host-store/runtime-environment-wsl-host-store'
import type { KnownRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { readActiveManagedEkidReadiness } from '../../managed-server/lifecycle/ekid-managed-bound-port'
import {
  ManagedEkidPairingRepairs,
  type ManagedEkidPairingRepairDeps
} from '../../managed-server/lifecycle/ekid-managed-pairing-repair'

import { EkidManagedPairingRepairFailedError } from '../../managed-server/lifecycle/ekid-managed-pairing-repair-failure'
import { notifyManagedEkidPairingRepaired } from '../../managed-server/lifecycle/ekid-managed-pairing-repaired-listener'
import type { WslEkidHostTarget } from './wsl-ekid-host-target'
import { type WslEkidHostTransport, createWslEkidHostTransport } from './wsl-ekid-host-transport'
import type { WslEkidPairingRecovery } from './wsl-ekid-pairing-identity'
import {
  assertBackgroundStillRunning,
  assertNoBackgroundStopAtSpawn,
  isBackgroundFenced,
  proveBackgroundRunningNow
} from './wsl-ekid-background-stop-fences'

type WslEkidHostAccess = { target: WslEkidHostTarget; connection: WslEkidHostTransport }

export function liveWslEkidPairingRepairDeps(
  userDataPath: string
): ManagedEkidPairingRepairDeps<WslEkidHostAccess> {
  const record = async (environmentId: string) => {
    const found = await findWslHostDeployment(userDataPath, environmentId)
    if (!found) {
      throw new EkidManagedPairingRepairFailedError('this server is not a WSL host')
    }
    return found
  }
  return {
    resolve: async (environmentId) => await resolveEnvironment(userDataPath, environmentId),
    connect: async (environment: KnownRuntimeEnvironment) => {
      const target: WslEkidHostTarget = {
        kind: 'wsl',
        id: environment.id,
        distro: (await record(environment.id)).distro,
        label: environment.name
      }
      // A no-boot connect's repair runs after its deploy, under its still-held stop fence (E9). A
      // terminate nothing has reported yet leaves no note or mark, so each wsl.exe (a loop's too)
      // first proves the distro runs: a live loop's answer, else a running list.
      const connection = createWslEkidHostTransport({ target })
      if (isBackgroundFenced(target.distro)) {
        connection.gateSpawns(
          () => assertNoBackgroundStopAtSpawn(target.distro),
          (requestedAt) => proveBackgroundRunningNow(target.distro, requestedAt)
        )
      }
      return { target, connection }
    },
    readReadiness: async (access) => {
      try {
        // A dial the terminate killed may precede this repair: a background one re-proves first.
        await assertBackgroundStillRunning(access.target.distro)
        return await readActiveManagedEkidReadiness(access)
      } finally {
        access.connection.dispose()
      }
    },
    ports: async (environment) => {
      const found = await findWslHostDeployment(userDataPath, environment.id)
      return found ? { localPort: found.localPort, remotePort: found.remotePort } : null
    },
    refresh: async (environmentId, pairingCode) => {
      const { localPort, remotePort } = await record(environmentId)
      return (
        await refreshWslHostPairing(userDataPath, environmentId, {
          pairingCode,
          localPort,
          remotePort
        })
      ).environment
    },
    repaired: notifyManagedEkidPairingRepaired,
    now: Date.now
  }
}

/** One gate per desktop, so the cap and a standing failure hold across every WSL connect. */
export function createWslEkidPairingRecovery(
  userDataPath: string,
  deps: ManagedEkidPairingRepairDeps<WslEkidHostAccess> = liveWslEkidPairingRepairDeps(
    userDataPath
  )
): Omit<WslEkidPairingRecovery, 'environmentId'> {
  return { repairs: new ManagedEkidPairingRepairs(deps), resolve: deps.resolve }
}
