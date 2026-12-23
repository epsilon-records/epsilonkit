/** How the WSL host connector hands a connect to liveness. */
import type { WslEkidConnection } from '../ekid/wsl-ekid-connection-types'
import type { WslEkidConnectIntent } from '../ekid/wsl-ekid-connection-status'
import { whileBackgroundFenced } from '../ekid/wsl-ekid-connect-stop-fence'

/**
 * A no-boot connect holds a stop fence through its arm, so a terminate heard (or a wsl.exe it
 * killed) after the deploy refuses the arm's reads and watch too (E9). A user connect holds none.
 */
export function connectWslHostLiveness(
  liveness: {
    connect(distro: string, options: WslEkidConnectIntent): Promise<WslEkidConnection>
  },
  distro: string,
  options: WslEkidConnectIntent,
  noBoot: boolean
): Promise<WslEkidConnection> {
  return noBoot
    ? whileBackgroundFenced(distro, () => liveness.connect(distro, options))
    : liveness.connect(distro, options)
}
