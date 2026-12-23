// Lost channels drop their sockets but keep the listener; tunnel reconnect logic owns recovery.
import { EkidStdioBridgeUnavailableError } from '../../ekid/diagnostics/ekid-host-unavailable'
import type { EkidHostTransport } from '../install/ekid-host-transport'
import {
  checkEkidStdioBridge,
  openEkidStdioBridgeChannel,
  resolveEkidStdioBridge,
  type EkidStdioBridge
} from './ekid-stdio-bridge'
import { listenEkidStdioBridge } from './ekid-stdio-bridge-listener'

import type { RemoteCommandChannel } from '../install/remote-install-transport'
import type { SshConnection } from '../../ssh/connection/ssh-connection'
import type {
  PortForwardStartOptions,
  SshPortForwardProvider,
  StartedPortForward
} from '../../ssh/port-forwarding/ssh-port-forward-provider'

export type EkidStdioBridgeDependencies = {
  resolveBridge: (conn: EkidHostTransport, port: number) => Promise<EkidStdioBridge>
  checkBridge: (conn: EkidHostTransport, bridge: EkidStdioBridge) => Promise<unknown>
  openChannel: (conn: EkidHostTransport, bridge: EkidStdioBridge) => Promise<RemoteCommandChannel>
}

export const EKID_STDIO_BRIDGE_DEPENDENCIES: EkidStdioBridgeDependencies = {
  resolveBridge: resolveEkidStdioBridge,
  checkBridge: checkEkidStdioBridge,
  openChannel: openEkidStdioBridgeChannel
}

export class EkidStdioBridgePortForwardProvider implements SshPortForwardProvider {
  constructor(
    private readonly dependencies: EkidStdioBridgeDependencies = EKID_STDIO_BRIDGE_DEPENDENCIES
  ) {}

  canHandle(conn: SshConnection): boolean {
    return conn.getClient() !== null || conn.usesSystemSshTransport()
  }

  start(conn: SshConnection, options: PortForwardStartOptions): Promise<StartedPortForward> {
    return startEkidStdioBridge(conn, options, this.dependencies)
  }
}

export async function startEkidStdioBridge(
  host: EkidHostTransport,
  options: PortForwardStartOptions,
  deps: EkidStdioBridgeDependencies,
  maxChannels?: number
): Promise<StartedPortForward> {
  let bridge: Promise<EkidStdioBridge> | null = null
  // Retry failed bridge resolution on the next socket.
  const resolveBridge = (): Promise<EkidStdioBridge> => {
    bridge ??= deps.resolveBridge(host, options.remotePort).catch((error: unknown) => {
      bridge = null
      throw error
    })
    return bridge
  }
  try {
    await deps.checkBridge(host, await resolveBridge())
  } catch (error) {
    if (error instanceof EkidStdioBridgeUnavailableError) {
      throw error
    }
    // Lost contact does not prove bridge absence; let new sockets resolve it again.
    console.warn('[ssh] EpsilonKit stdio bridge check was unverifiable:', error)
  }
  return listenEkidStdioBridge(
    options,
    async () => {
      const resolved = await resolveBridge()
      return { channel: await deps.openChannel(host, resolved), mode: resolved.mode }
    },
    maxChannels
  )
}
