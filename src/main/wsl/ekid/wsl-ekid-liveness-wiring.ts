/** C7 supplies visible demand; these production probes serve the WSL liveness supervisor. */
import {
  probeThenWatchWslEkidBridges,
  type WslEkidBridgeActivity
} from './wsl-ekid-bridge-activity'
import { pairedRuntimeConnectionFromOffer } from '../../../shared/remote-runtime/pairing/paired-runtime-connection'
import { parsePairingCode } from '../../../shared/remote-runtime/pairing/pairing'
import {
  type EkidTerminalCensus,
  UNVERIFIABLE_EKID_TERMINAL_CENSUS
} from '../../../shared/remote-runtime/ekid-lifecycle/ekid-terminal-census'
import { requestEkidTerminalCensus } from '../../managed-server/lifecycle/ekid-terminal-census-client'
import { subscribeSystemPowerLifecycle } from '../../power/system-power-lifecycle'
import {
  deferUntilWslDistroRunning,
  readSettledConfirmedRunningWslDistros
} from '../discovery/wsl-background-distro-gate'
import { readWslEkidLivenessRunning } from './wsl-ekid-liveness-running-read'
import type { WslDistroHolder } from '../discovery/wsl-distro-holder-types'
import { readWslGuestIdentity } from '../execution/wsl-guest-process-identity'
import type { WslEkidConnection } from './wsl-ekid-connection-types'
import type { WslEkidConnectionManager } from './wsl-ekid-connection'
import { defaultWslEkidEnvironmentId } from './wsl-ekid-deploy'
import { requireConfirmedRunning } from './wsl-ekid-connection-errors'
import { WslEkidLivenessSupervisor } from './wsl-ekid-liveness-supervisor'
import { withStopFencedWslLivenessTransport } from './wsl-ekid-liveness-transport'
import { assertBackgroundStillRunning } from './wsl-ekid-background-stop-fences'
import { openWslEkidWatch, unverifiableWslEkidWatch } from './wsl-ekid-watch'
import { isWslHostIdleStopped } from '../host-lifecycle/wsl-host-idle-stop'

function targetFor(distro: string, environmentId = defaultWslEkidEnvironmentId(distro)) {
  return { kind: 'wsl' as const, id: environmentId, distro, label: distro }
}

/** Every session counts (activation time 0): liveness asks how many survived, not how new. */
function collectWslEkidCensus(connection: WslEkidConnection): Promise<EkidTerminalCensus> {
  const offer = parsePairingCode(connection.pairingOffer)
  return offer
    ? requestEkidTerminalCensus(pairedRuntimeConnectionFromOffer(offer), 0)
    : Promise.resolve(UNVERIFIABLE_EKID_TERMINAL_CENSUS)
}

export function createWslEkidLivenessSupervisor(options: {
  manager: WslEkidConnectionManager
  bridgeActivity: WslEkidBridgeActivity
  holder: WslDistroHolder
  hasUserVisibleWork: (distro: string) => boolean | Promise<boolean>
}): WslEkidLivenessSupervisor {
  return new WslEkidLivenessSupervisor({
    manager: options.manager,
    readRunning: readWslEkidLivenessRunning,
    readIdentity: (distro, ekidPid) =>
      withStopFencedWslLivenessTransport(
        targetFor(distro),
        (transport) => readWslGuestIdentity(transport, ekidPid),
        () => null
      ),
    openWatch: (connection) =>
      probeThenWatchWslEkidBridges(
        () =>
          withStopFencedWslLivenessTransport(
            targetFor(connection.distro, connection.environmentId),
            (transport) => openWslEkidWatch(transport, connection.remotePort),
            unverifiableWslEkidWatch
          ),
        options.bridgeActivity,
        connection.environmentId
      ),
    collectCensus: collectWslEkidCensus,
    hasUserVisibleWork: options.hasUserVisibleWork,
    // Registered hosts use the default id; the idle-stop close lands before the exit's settle ends.
    wasIdleStopped: (distro) => isWslHostIdleStopped(defaultWslEkidEnvironmentId(distro)),
    deferUntilRunning: deferUntilWslDistroRunning,
    requireRunning: async (distro) =>
      requireConfirmedRunning(await readSettledConfirmedRunningWslDistros(distro), distro),
    assertStillRunning: assertBackgroundStillRunning,
    // Liveness is background work: the holder may re-spawn only into a distro that runs (E9).
    ensureHolder: (distro) =>
      options.holder.ensureHeld(distro, {
        requireRunning: async () =>
          requireConfirmedRunning(await readSettledConfirmedRunningWslDistros(distro), distro)
      }),
    subscribePower: subscribeSystemPowerLifecycle
  })
}
