import { hostname } from 'node:os'
import type { EpsilonKitSignInServer } from '../../shared/bots/host-epsilonkit-sign-in'

/** This host's name for its signed-out copy when it is a headless EpsilonKit server (`eki serve`, ekid),
 *  as `eki auth login` names it; null on a computer with EpsilonKit's window. */
export function epsilonkitSignInServer(runtime: {
  servesWithoutWindow(): boolean
}): EpsilonKitSignInServer {
  return runtime.servesWithoutWindow() ? hostname().slice(0, 256) : null
}
