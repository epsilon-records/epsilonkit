import { pairedRuntimeConnectionFromOffer } from '../../../shared/remote-runtime/pairing/paired-runtime-connection'
import { parsePairingCode } from '../../../shared/remote-runtime/pairing/pairing'
import type { PairingOffer } from '../../../shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import type { ServeReadiness } from '../../server/serve-readiness'
import {
  EkidManagedIdentityError,
  ekidIdentityRefusal,
  verifyEkidPairingIdentity,
  type EkidTunnelIdentity
} from '../../managed-server/lifecycle/ekid-managed-tunnel-identity'
import { tunneledEkidPairingCode } from '../../managed-server/lifecycle/ekid-tunneled-pairing'
import { getPreferredPairingOffer } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import {
  buildWithPairingRepair,
  type ManagedEkidPairingRecovery
} from '../../managed-server/lifecycle/ekid-managed-tunnel-pairing-recovery'
import type { WslEkidLaunch } from './wsl-ekid-launch-contract'

/** The managed repair gate a refused enrolled token goes through, for one WSL host. */
export type WslEkidPairingRecovery = Omit<ManagedEkidPairingRecovery, 'ensure'> & {
  environmentId: string
}

/** Reconnect with enrolled token/pinned host key. Repair refusal once through the gate and verify the replacement; startup offers are for enrollment only. */
export async function resolveWslEkidPairing(
  launch: Extract<WslEkidLaunch, { outcome: 'ready' }>,
  localPort: number,
  paired: PairingOffer | null,
  verifyIdentity = verifyWslEkidIdentity,
  recovery?: WslEkidPairingRecovery
): Promise<string> {
  const verified = (offer: PairingOffer | null) =>
    verifyWslEkidPairing(launch, localPort, offer, verifyIdentity)
  // First-time pairing has no enrolled token to repair.
  if (!recovery || !paired) {
    return verified(paired)
  }
  let pairingOffer = ''
  await withWslIdentityWording(launch.distro, () =>
    buildWithPairingRepair(
      {
        ...recovery,
        ensure: async (environment) => {
          pairingOffer = await verified(getPreferredPairingOffer(environment))
        }
      },
      recovery.environmentId,
      async () => {
        pairingOffer = await verified(paired)
      }
    )
  )
  return pairingOffer
}

/** An enrolled WSL host's proven refusal names WSL causes and fixes (#49180); a guess stays as it was. */
async function withWslIdentityWording(distro: string, run: () => Promise<unknown>): Promise<void> {
  try {
    await run()
  } catch (error) {
    const proven =
      error instanceof EkidManagedIdentityError &&
      (error.sealed || error.kind === 'replaced-server')
    throw proven ? EkidManagedIdentityError.wslHostServer(distro, error) : error
  }
}

async function verifyWslEkidPairing(
  launch: Extract<WslEkidLaunch, { outcome: 'ready' }>,
  localPort: number,
  paired: PairingOffer | null,
  verifyIdentity: typeof verifyWslEkidIdentity
): Promise<string> {
  const pairingOffer = tunneledEkidPairingCode(launch.readiness, localPort, paired)
  const identity = await verifyIdentity(pairingOffer, launch.readiness)
  // A reset, not a restart: the account's key differed before launch and the server serves another.
  if (identity.verdict === 'foreign' && launch.pairedKeyChanged && servesOtherKey(launch, paired)) {
    throw EkidManagedIdentityError.wslHostKeyChanged(launch.distro, identity.detail)
  }
  if (identity.verdict === 'foreign' || identity.verdict === 'unpaired') {
    throw ekidIdentityRefusal(launch.port, identity)
  }
  if (identity.verdict === 'unreachable') {
    console.warn(
      `[wsl] EpsilonKit server in ${launch.distro} did not answer its bridge: ${identity.detail}`
    )
  }
  return pairingOffer
}

/** False only when the server's own startup offer names the paired key; unknown counts as other. */
function servesOtherKey(
  launch: Extract<WslEkidLaunch, { outcome: 'ready' }>,
  paired: PairingOffer | null
): boolean {
  const { pairing } = launch.readiness
  const served = pairing.available ? parsePairingCode(pairing.url)?.publicKeyB64 : undefined
  return !served || served !== paired?.publicKeyB64
}

/** Whether the server behind a WSL bridge is the ekid that published `readiness`. */
export async function verifyWslEkidIdentity(
  pairingOffer: string,
  readiness: ServeReadiness
): Promise<EkidTunnelIdentity> {
  const offer = parsePairingCode(pairingOffer)
  return offer
    ? verifyEkidPairingIdentity(pairedRuntimeConnectionFromOffer(offer), {
        runtimeId: readiness.runtimeId || null
      })
    : {
        verdict: 'foreign',
        detail: 'The EpsilonKit server in WSL published an invalid pairing offer.'
      }
}
