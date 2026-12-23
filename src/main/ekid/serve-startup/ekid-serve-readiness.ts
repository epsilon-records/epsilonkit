import type { ServeReadiness } from '../../server/serve-readiness'
import type { EpsilonKitRuntimeRpcServer } from '../../runtime/rpc/server/runtime-rpc'
import { buildServePairingReadiness } from '../../server/serve-pairing-readiness'
import type { EkidHealth } from '../diagnostics/ekid-health'
import type { EkidOptions } from './ekid-start-contract'

export async function buildEkidServeReadiness(input: {
  options: EkidOptions
  runtimeId: string
  rpc: Pick<EpsilonKitRuntimeRpcServer, 'getWebSocketEndpoint' | 'createPairingOffer'>
  collectHealth: () => Promise<EkidHealth>
}): Promise<ServeReadiness> {
  return {
    runtimeId: input.runtimeId,
    ...(await buildServePairingReadiness(input.options, input.rpc)),
    // WSL CLI reconciliation runs only in desktop launch, so no repair is pending here.
    managedWslCliReconciliation: 'settled',
    // Deployers inspect readiness health to reject hosts whose terminal daemon is unavailable.
    health: await input.collectHealth()
  }
}
