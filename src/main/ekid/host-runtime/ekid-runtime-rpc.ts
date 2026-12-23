import { EpsilonKitRuntimeRpcServer } from '../../runtime/rpc/server/runtime-rpc'
import type { EpsilonKitRuntimeService } from '../../runtime/epsilonkit-runtime'
import type { EkidOptions } from '../serve-startup/ekid-start-contract'
import { ekidCandidateUncommitted } from '../host-lifecycle/ekid-supervisor-channel'
import { resolveEkidWebClientRoot } from '../serve-startup/ekid-command-arguments'
import {
  clearDesktopRuntimeFallbackPort,
  ekidWsPortOptions
} from '../serve-startup/ekid-ws-port-policy'

export function createEkidRuntimeRpcServer(
  runtime: EpsilonKitRuntimeService,
  userDataPath: string,
  options: EkidOptions,
  bindHost: string,
  onRemoteRuntimeClientReady?: () => void
): EpsilonKitRuntimeRpcServer {
  clearDesktopRuntimeFallbackPort(userDataPath)
  return new EpsilonKitRuntimeRpcServer({
    runtime,
    userDataPath,
    enableWebSocket: true,
    fenceUntilCommitted: ekidCandidateUncommitted(),
    // Pin operator exposure across restarts; pairing must not silently widen a loopback bind.
    pinnedBindHost: bindHost,
    onRemoteRuntimeClientReady: onRemoteRuntimeClientReady && {
      notify: onRemoteRuntimeClientReady,
      includeForwardedPairings: Boolean(options.pairingAddress)
    },
    serveNetworkSources: {
      allowPublic: options.allowPublic === true,
      refusePublic: options.refusePublic === true,
      pairingAddress: options.pairingAddress ?? null
    },
    webClientRoot: resolveEkidWebClientRoot(options.webClientRoot),
    ...ekidWsPortOptions(options.port)
  })
}
