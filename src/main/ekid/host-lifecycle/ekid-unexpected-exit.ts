import { uptime } from 'node:os'
import type { EkidUnexpectedExit } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-unexpected-exit'
import type { EkidLockRecord } from '../instance-lock/ekid-instance-lock-record'

/** A reclaimed ekid lock from this boot means that run died; without boot evidence a reboot cannot be ruled out. */
export function reclaimedUnexpectedExit(
  holder: EkidLockRecord,
  self: Pick<EkidLockRecord, 'bootId'>,
  // Linux reads the kernel boot time; elsewhere the OS uptime gives it.
  bootStartedAtMs: number = Date.now() - uptime() * 1000
): EkidUnexpectedExit | null {
  const sameBoot =
    holder.bootId && self.bootId
      ? holder.bootId === self.bootId
      : Date.parse(holder.acquiredAt) >= bootStartedAtMs
  return holder.role !== 'desktop' && sameBoot
    ? { pid: holder.pid, version: holder.version, acquiredAt: holder.acquiredAt }
    : null
}

let previousUnexpectedExit: EkidUnexpectedExit | null = null
let runFailed = false

/** A fatal stop keeps the instance lock, so the next start reports this run as unexpected. */
export function markEkidRunFailed(): void {
  runFailed = true
}

export function ekidRunFailed(): boolean {
  return runFailed
}

/** Set once from the startup lock acquisition, before readiness publishes health. */
export function recordEkidPreviousUnexpectedExit(exit: EkidUnexpectedExit | null): void {
  previousUnexpectedExit = exit
}

export function ekidPreviousUnexpectedExit(): EkidUnexpectedExit | null {
  return previousUnexpectedExit
}
