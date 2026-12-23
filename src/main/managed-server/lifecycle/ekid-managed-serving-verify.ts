import { resolveEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import type { EkidManagedServing } from './ekid-managed-serving'
import { verifyManagedTunnelServing } from './ekid-managed-tunnel'

/** Return unverifiable on failures rather than throwing. */
export function verifyEkidManagedServing(
  userDataPath: string,
  selector: string
): Promise<EkidManagedServing> {
  return Promise.resolve()
    .then(async () => verifyManagedTunnelServing(await resolveEnvironment(userDataPath, selector)))
    .catch((error: unknown) => ({ state: 'unverifiable', detail: String(error) }))
}
