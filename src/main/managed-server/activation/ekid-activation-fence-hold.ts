/** Retry live fences later, clear abandoned bare fences, and require recovery for interrupted journaled state. */
import {
  ekidActivationFenceExists,
  withStaleEkidActivationRecoveryLock,
  type EkidActivationLockOptions
} from './ekid-activation-lock'
import { readEkidActivationTransaction } from './ekid-activation-transaction-store'
import { ekidActivationFenceLockDir } from './ekid-activation-transaction'
import { isRelayInstallLockStale } from '../install/remote-install-lock'
import { findExitedOwnLockToken } from './ekid-exited-own-lock'
import { ekidRemoteBaseDir } from '../install/ekid-remote-windows-node'

export const EKID_ACTIVATION_FENCE_BUSY_CODE = 'ekid_activation_fence_busy'
const EKID_ACTIVATION_RECOVERY_REQUIRED_CODE = 'ekid_activation_recovery_required'

type EkidActivationFenceRefusal = {
  code: string
  reason: string
  /** Bare stale fence cleared; the caller may retry immediately. */
  cleared?: true
}

export async function ekidActivationFenceRefusal(
  options: EkidActivationLockOptions,
  attempt: string
): Promise<EkidActivationFenceRefusal> {
  const lockDir = ekidActivationFenceLockDir(options.host, options.remoteHome)
  const journal = (await readEkidActivationTransaction(options).catch(() => null)) !== null
  const baseDir = ekidRemoteBaseDir(options.host, options.remoteHome)
  const stale =
    (await findExitedOwnLockToken(options, lockDir, { baseDir, guardsStateMutation: true })) !==
      null || (await isRelayInstallLockStale(options.conn, lockDir, options.host))
  if (stale && !journal && (await clearAbandonedFence(options))) {
    return {
      code: EKID_ACTIVATION_FENCE_BUSY_CODE,
      reason: `An abandoned fence held this host and was cleared; the ${attempt} is retried.`,
      cleared: true
    }
  }
  const stuck = stale || (journal && !(await ekidActivationFenceExists(options).catch(() => true)))
  return stuck
    ? {
        code: EKID_ACTIVATION_RECOVERY_REQUIRED_CODE,
        reason: `An interrupted update or stop holds this host, so the ${attempt} did not start. Recover it first.`
      }
    : {
        code: EKID_ACTIVATION_FENCE_BUSY_CODE,
        reason: `Another run is changing this host’s EpsilonKit server, so the ${attempt} did not start. It is retried on a later connect.`
      }
}

/** Drop a stale fence only after rechecking under takeover that no journal appeared. */
async function clearAbandonedFence(options: EkidActivationLockOptions): Promise<boolean> {
  try {
    return await withStaleEkidActivationRecoveryLock(options, async (lock) => {
      if (await readEkidActivationTransaction(options)) {
        lock.retain()
        return false
      }
      return true
    })
  } catch {
    // Failed takeover leaves the fence intact for normal refusal classification.
    return false
  }
}
