/** A reconnect that found the same ekid on the same port keeps its bridge; only its facts change. */
import type { WslEkidConnection } from './wsl-ekid-connection-types'
import type { WslEkidLaunch } from './wsl-ekid-launch-contract'

/** The connection with the launch's facts and offer, or null when none of them changed. */
export function refreshedWslEkidConnection(
  connection: WslEkidConnection,
  launch: Extract<WslEkidLaunch, { outcome: 'ready' }>,
  pairingOffer: string
): WslEkidConnection | null {
  const deferredUpdate = launch.deferredUpdate ?? null
  const changed =
    pairingOffer !== connection.pairingOffer ||
    launch.fullVersion !== connection.fullVersion ||
    launch.pid !== connection.pid ||
    JSON.stringify(deferredUpdate) !== JSON.stringify(connection.deferredUpdate)
  if (!changed) {
    return null
  }
  const { fullVersion, pid } = launch
  return { ...connection, pairingOffer, fullVersion, pid, deferredUpdate }
}
