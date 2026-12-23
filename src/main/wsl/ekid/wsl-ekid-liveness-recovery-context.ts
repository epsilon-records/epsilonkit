/** What liveness recovery reaches for one supervised distro (see recoverWslEkid). */
import type { WslEkidConnection } from './wsl-ekid-connection-types'
import type { WslEkidConnectionStatus } from './wsl-ekid-connection-status'
import { cancellableWait } from './wsl-ekid-liveness-monitor'
import type { WslEkidRecoveryContext } from './wsl-ekid-liveness-recovery'
import {
  noteSupervisedLaunchRefusal,
  type Supervised,
  type WslEkidLivenessDependencies,
  type WslEkidTimer
} from './wsl-ekid-liveness-state'

export function supervisedRecoveryContext(
  entry: Supervised,
  deps: WslEkidLivenessDependencies,
  supervisor: {
    now: () => number
    schedule: (delayMs: number, task: () => void) => WslEkidTimer
    publish: (status: WslEkidConnectionStatus) => void
    arm: (connection: WslEkidConnection) => Promise<void>
  }
): WslEkidRecoveryContext {
  const generation = entry.generation
  // Recovery is never a user act: its reconnect re-checks the distro runs right before spawning.
  const { requireRunning } = deps
  return {
    distro: entry.distro,
    backoff: entry.backoff,
    now: supervisor.now,
    current: () => entry.generation === generation,
    wait: (delayMs) => cancellableWait(entry, supervisor.schedule, delayMs),
    publish: supervisor.publish,
    ensure: (options) =>
      deps.manager.ensure(entry.distro, { ...options, requireRunning }).catch((error: unknown) => {
        noteSupervisedLaunchRefusal(entry, error, generation)
        throw error
      }),
    collectCensus: deps.collectCensus,
    arm: supervisor.arm,
    readRunning: () => deps.readRunning({ distro: entry.distro })
  }
}
