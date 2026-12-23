import type {
  RemoteServerUpdateRestartImpact,
  RemoteServerUpdaterSnapshot
} from '../../../../../src/shared/remote-runtime/host-catalog/remote-server-update'
import type { RemoteServerUpdateEntry } from '../../../../../src/shared/remote-runtime/host-updates/remote-server-update-entry'

export type HostEpsilonKitRestartImpact =
  | { state: 'loading' }
  | { state: 'ready'; impact: RemoteServerUpdateRestartImpact }
  // The host didn't say; the confirm must not read as "nothing stops".
  | { state: 'unknown' }

export type HostEpsilonKitUpdate = {
  /** The computer's updater as last read. */
  snapshot: RemoteServerUpdaterSnapshot | null
  /** The update the phone is running or ran, from Download to back online. */
  entry: RemoteServerUpdateEntry | null
  impact: HostEpsilonKitRestartImpact | null
  /** A stage is in flight; a second tap does nothing. */
  busy: boolean
}

export const EMPTY: HostEpsilonKitUpdate = {
  snapshot: null,
  entry: null,
  impact: null,
  busy: false
}
