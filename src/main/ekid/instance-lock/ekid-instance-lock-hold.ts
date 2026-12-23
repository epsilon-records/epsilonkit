// Holding the lock means re-proving it on every heartbeat, not only at acquisition.
import { dirname, relative, isAbsolute } from 'node:path'
import { unlinkSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { refreshEkidLockTimestamp } from './ekid-lock-timestamp'
import { startEkidLockHeartbeat } from './ekid-lock-clone-machine'
import { readBoundedLockFile, readBoundedLockFileAsync } from './ekid-instance-lock-reclaim'
import { hasErrorCode } from '../../daemon/endpoint/identity/daemon-process-inspection'
import {
  describeLockHolder,
  parseEkidInstanceLockRecord,
  type EkidLockRecord
} from './ekid-instance-lock-record'
import type { EkidUnexpectedExit } from '../../../shared/remote-runtime/ekid-lifecycle/ekid-unexpected-exit'

export type EkidInstanceLock = {
  readonly path: string
  readonly record: EkidLockRecord
  readonly previousUnexpectedExit: EkidUnexpectedExit | null
  /** `keepUnexpectedExit` puts back the crashed run's record this lock reclaimed, so the next
   * start still reports that run; for one-shot tools that must not consume the notice. */
  release(options?: { keepUnexpectedExit?: boolean }): void
}

const ownedProfileLocks = new Map<string, EkidLockRecord>()

export function ownsEkidProfileDirectory(
  directory: string,
  required?: EkidInstanceLock
): boolean {
  for (const [path, record] of ownedProfileLocks) {
    const child = relative(dirname(path), directory)
    if (required && (record !== required.record || path !== required.path || child !== '')) {
      continue
    }
    if (child.startsWith('..') || isAbsolute(child)) {
      continue
    }
    const current = parseEkidInstanceLockRecord(readBoundedLockFile(path) ?? '')
    if (current?.nonce === record.nonce && current.pid === process.pid) {
      return true
    }
  }
  return false
}

type EkidLockBeat = 'held' | 'lost' | 'unproven'

async function lockIsAbsent(lockPath: string): Promise<boolean> {
  try {
    await stat(lockPath)
    return false
  } catch (error) {
    // Unstattable (e.g. a Windows delete-pending file) proves nothing; the next beat retries.
    return hasErrorCode(error, 'ENOENT')
  }
}

/**
 * Re-assert ownership: a removed lock lets the next starter in, so re-publish it or yield to its new holder.
 * A release can land at any await, so a released beat neither restores nor judges the lock.
 */
async function beatEkidInstanceLock(
  lockPath: string,
  record: EkidLockRecord,
  publish: () => boolean,
  isHeld: () => boolean
): Promise<EkidLockBeat> {
  let current = await readBoundedLockFileAsync(lockPath)
  if (current === null && (await lockIsAbsent(lockPath)) && isHeld()) {
    try {
      if (publish()) {
        console.warn(
          `[ekid] The instance lock ${lockPath} was removed while ekid ran; restored it.`
        )
        return 'held'
      }
    } catch (error) {
      console.warn('[ekid] could not restore the removed instance lock:', error)
      return 'unproven'
    }
    // Another starter published between the read and the restore.
    current = await readBoundedLockFileAsync(lockPath)
  }
  if (!isHeld()) {
    return 'unproven'
  }
  const holder = parseEkidInstanceLockRecord(current ?? '')
  if (!holder) {
    // Starters refuse unreadable records, and torn ones show up as a new holder by the next beat.
    console.warn(`[ekid] could not read the instance lock ${lockPath} to confirm ownership`)
    return 'unproven'
  }
  if (holder.nonce !== record.nonce) {
    console.error(
      `[ekid] ${describeLockHolder(holder)} (pid ${holder.pid}) took over the instance lock ` +
        `${lockPath}.`
    )
    return 'lost'
  }
  refreshEkidLockTimestamp(lockPath, record, isHeld)
  return 'held'
}

export function holdEkidInstanceLock(
  lockPath: string,
  record: EkidLockRecord,
  publish: () => boolean,
  {
    previousUnexpectedExit,
    restoreReclaimedRecord,
    onExclusivityLost
  }: {
    previousUnexpectedExit: EkidUnexpectedExit | null
    /** Republishes the reclaimed record without overwriting a successor's lock. */
    restoreReclaimedRecord?: () => void
    onExclusivityLost: () => void
  }
): EkidInstanceLock {
  ownedProfileLocks.set(lockPath, record)
  let released = false
  let lost = false
  let beating = false
  const isHeld = (): boolean => !released && !lost
  const stopHeartbeat = startEkidLockHeartbeat(() => {
    // A beat still waiting on a slow disk is not stacked; the next tick after it re-proves ownership.
    if (beating) {
      return
    }
    beating = true
    void beatEkidInstanceLock(lockPath, record, publish, isHeld)
      .then((beat) => {
        if (beat === 'lost' && isHeld()) {
          lost = true
          if (ownedProfileLocks.get(lockPath) === record) {
            ownedProfileLocks.delete(lockPath)
          }
          stopHeartbeat()
          onExclusivityLost()
        }
      })
      .finally(() => {
        beating = false
      })
  })
  return {
    path: lockPath,
    record,
    previousUnexpectedExit,
    release: (options) => {
      if (released) {
        return
      }
      released = true
      if (ownedProfileLocks.get(lockPath)?.nonce === record.nonce) {
        ownedProfileLocks.delete(lockPath)
      }
      stopHeartbeat()
      // Re-read ownership before unlinking so a successor’s live runtime cannot be unlocked.
      const current = parseEkidInstanceLockRecord(readBoundedLockFile(lockPath) ?? '')
      if (!current || current.nonce !== record.nonce) {
        return
      }
      try {
        unlinkSync(lockPath)
      } catch {
        // Dead-PID leftovers can be reclaimed on the next start.
      }
      if (options?.keepUnexpectedExit && previousUnexpectedExit) {
        restoreReclaimedRecord?.()
      }
    }
  }
}
