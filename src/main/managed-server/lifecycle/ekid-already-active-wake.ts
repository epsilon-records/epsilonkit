import { ekidRecoveryRefusalError } from '../activation/ekid-launch-blocked'
import { EkidCrashLoopError, wakeManagedEkidUnlessCrashLooping } from './ekid-managed-crash-loop'
import { wakeStoppedManagedEkid } from './ekid-managed-wake'
import type { EkidSlotOptions } from '../activation/ekid-recovery-slot'
import { refreshManagedEkidSshAuthSock } from '../install/ekid-ssh-auth-sock'

/** Already-active deploys launch nothing; wake that slot only on proven exit, including after reboot. Return whether it was started. */
export async function wakeAlreadyActiveEkid(
  options: EkidSlotOptions,
  /** SSH-managed hosts share the crash-loop brake with every other automatic wake. */
  managed?: { environmentId: string; hostLabel: string }
): Promise<boolean> {
  const wake = managed
    ? await wakeManagedEkidUnlessCrashLooping(managed.environmentId, managed.hostLabel, options)
    : await wakeStoppedManagedEkid(options)
  if (wake.outcome === 'crash-loop') {
    throw new EkidCrashLoopError(wake.detail)
  }
  if (wake.outcome === 'recovery-refused') {
    throw ekidRecoveryRefusalError(wake)
  }
  if (wake.outcome === 'serving') {
    await refreshManagedEkidSshAuthSock({
      connection: options.conn,
      host: options.host,
      userDataDir: options.userDataDir,
      signal: options.signal
    })
  }
  return wake.outcome === 'started'
}
