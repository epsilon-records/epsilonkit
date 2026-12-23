/** Pair with an already-running foreign build before considering update; an unpaired first deploy cannot census its terminals. */
import { ekidRecoveryRefusalError } from './ekid-launch-blocked'
import type { ServeReadiness } from '../../server/serve-readiness'
import type { EkidManagedDeferral } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-managed-runtime'
import { ekidActivationFenceRefusal } from './ekid-activation-fence-hold'
import { EkidActiveReadinessError, probeActiveEkidReadiness } from './ekid-active-readiness'
import type { EkidActivationRecord } from './ekid-activation-record'
import { readEkidActivationRecord } from './ekid-activation-record-store'
import { wakeStoppedManagedEkid } from '../lifecycle/ekid-managed-wake'
import { refreshManagedEkidSshAuthSock } from '../install/ekid-ssh-auth-sock'
import { resolveEkidSlotIdentity, type EkidSlotOptions } from './ekid-recovery-slot'

export type EkidRunningAdoption = {
  version: string
  readiness: ServeReadiness
  /** Reads the adopted slot's readiness again, e.g. after it rebinds its port. */
  reprobe: () => Promise<ServeReadiness>
}

/** No foreign activation returns null for normal deploy. A held peer fence defers: deploying without pairing would only fail census (#28833). */
export async function adoptRunningEkidVersion(
  slot: EkidSlotOptions,
  record: EkidActivationRecord,
  localVersion: string,
  retryClearedFence = true
): Promise<EkidRunningAdoption | EkidManagedDeferral | null> {
  if (!record.active || record.active === localVersion) {
    return null
  }
  // Wake only on proven server exit; idle stops leave daemon terminals alive.
  const wake = await wakeStoppedManagedEkid(slot)
  switch (wake.outcome) {
    // Another desktop stopped it meanwhile; the deploy's own gates decide.
    case 'not-activated':
      return null
    case 'fenced': {
      // E.g. another desktop starting it after a reboot; a later connect pairs with it.
      const { cleared, ...refusal } = await ekidActivationFenceRefusal(slot, 'server start')
      if (cleared && retryClearedFence) {
        return adoptRunningEkidVersion(slot, record, localVersion, false)
      }
      return { outcome: 'deferred', candidateVersion: localVersion, ...refusal, forceable: false }
    }
    case 'unverifiable':
      throw new EkidActiveReadinessError(
        'unverifiable',
        `EpsilonKit ${record.active} runs this host's server, but its process state is unverifiable, ` +
          'so it was left as it is. Try connecting again.'
      )
    case 'recovery-refused':
      throw ekidRecoveryRefusalError(wake)
    case 'serving':
      await refreshManagedEkidSshAuthSock({
        connection: slot.conn,
        host: slot.host,
        userDataDir: slot.userDataDir,
        signal: slot.signal
      })
      break
    case 'started':
      break
  }
  // Re-read activation because wake follows peer changes to the current record.
  const active = (await readEkidActivationRecord(slot)).active
  if (!active || active === localVersion) {
    return null
  }
  const identity = await resolveEkidSlotIdentity(slot, active)
  const reprobe = () =>
    probeActiveEkidReadiness(
      { ...slot, remoteInstallDir: identity.remoteDir },
      { buildHash: identity.buildHash, fullVersion: identity.version }
    )
  return { version: active, readiness: await reprobe(), reprobe }
}
