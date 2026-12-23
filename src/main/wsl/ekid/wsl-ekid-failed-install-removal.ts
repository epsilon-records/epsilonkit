/** A slot this connect uploaded whose candidate then failed its start check is deleted, so the next connect re-uploads it instead of relaunching the same broken bytes. */
import { readEkidActivationRecord } from '../../managed-server/activation/ekid-activation-record-store'
import { ekidGcPinnedDirNames } from '../../managed-server/activation/ekid-activation-record'
import {
  probeEkidSlotReadiness,
  provenLiveDaemonVersion
} from '../../managed-server/lifecycle/ekid-managed-version-gc'
import { withEkidActivationLock } from '../../managed-server/activation/ekid-activation-lock'
import { removeRemoteInstallVersionDir } from '../../managed-server/install/remote-install-gc'
import {
  EKID_INSTALL_MODEL,
  remoteInstallDirName
} from '../../managed-server/install/remote-install-model'
import { readEkidGcTransactionPins } from '../../managed-server/activation/ekid-gc-transaction-pins'
import {
  ekidSlotDir,
  type EkidSlotOptions
} from '../../managed-server/activation/ekid-recovery-slot'
import type { EkidDeployResult } from '../../managed-server/install/ekid-remote-deploy'
import { isWslEkidSlotInUse } from './wsl-ekid-slot-process-probe'

export async function removeFailedFreshWslEkidInstall(
  slot: EkidSlotOptions,
  deployed: EkidDeployResult
): Promise<void> {
  if (
    deployed.outcome !== 'installed-not-activated' ||
    !deployed.startCheckFailed ||
    !deployed.freshlyInstalled
  ) {
    return
  }
  const version = deployed.fullVersion
  try {
    // Under the activation fence, so no activator can preflight or launch this slot meanwhile.
    const outcome = await withEkidActivationLock(
      slot,
      async () => {
        if (!(await mayRemove(slot, version))) {
          return 'pinned'
        }
        const removed = await removeRemoteInstallVersionDir(
          slot.conn,
          EKID_INSTALL_MODEL,
          ekidSlotDir(slot, version),
          slot.host,
          { isDirLive: (dir) => isWslEkidSlotInUse(slot, dir) }
        )
        return removed ? 'removed' : 'in-use'
      },
      () => 'fenced'
    )
    console.warn(
      outcome === 'removed'
        ? `[wsl-ekid] Removed ekid ${version}, which failed its start check after install.`
        : `[wsl-ekid] Kept failed ekid ${version} (${outcome}): it may still be in use.`
    )
  } catch (error) {
    // The connect already failed; a cleanup error must not replace its reason.
    console.warn(`[wsl-ekid] Could not remove failed ekid ${version}:`, error)
  }
}

/** The GC's pins: active, rollback target, the active daemon's build and any journaled slot. */
async function mayRemove(slot: EkidSlotOptions, version: string): Promise<boolean> {
  const dirName = remoteInstallDirName(EKID_INSTALL_MODEL, version)
  const record = await readEkidActivationRecord(slot)
  // Nothing active serves terminals; a daemon the rejected candidate left here is caught by the process probe.
  const liveDaemonVersion = record.active
    ? provenLiveDaemonVersion(await probeEkidSlotReadiness(slot, record.active))
    : null
  if (liveDaemonVersion === undefined) {
    return false
  }
  if (ekidGcPinnedDirNames(record, liveDaemonVersion).includes(dirName)) {
    return false
  }
  const transaction = await readEkidGcTransactionPins(slot, { callerHoldsFence: true })
  return transaction.state === 'pinned' && !transaction.dirNames.includes(dirName)
}
