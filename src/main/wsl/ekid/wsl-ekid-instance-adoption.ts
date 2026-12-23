/** Adopt serving unrecorded ekid under the activation fence only when lock, readiness and installed build identify the same process. Never kill it without census; launching another loses the instance lock. Normal update admission handles version changes. */
import { EKID_LOCK_FILE_NAME } from '../../ekid/instance-lock/ekid-instance-lock'
import {
  parseEkidInstanceLockRecord,
  type EkidLockRecord
} from '../../ekid/instance-lock/ekid-instance-lock-record'
import { compareEkidProcessIdentity } from '../../ekid/instance-lock/ekid-process-start-time'
import type { EkidActivationRecord } from '../../managed-server/activation/ekid-activation-record'
import {
  readEkidActivationRecord,
  writeEkidActivationRecord
} from '../../managed-server/activation/ekid-activation-record-store'
import { evaluateEkidActivation } from '../../managed-server/activation/ekid-activation-gate'
import { withEkidActivationLock } from '../../managed-server/activation/ekid-activation-lock'
import { sameEkidActivationRecord } from '../../managed-server/activation/ekid-activation-transaction'
import { readEkidActivationTransaction } from '../../managed-server/activation/ekid-activation-transaction-store'
import { readRemoteEkidManagedStopTarget } from '../../managed-server/lifecycle/ekid-managed-remote-stop'
import {
  ekidSlotDir,
  resolveEkidSlotIdentity,
  type EkidSlotOptions
} from '../../managed-server/activation/ekid-recovery-slot'
import { EKID_PID_FILENAME } from '../../managed-server/install/ekid-remote-host-support'
import {
  parseEkidReadinessWaitOutput,
  readEkidReadinessNowCommand
} from '../../managed-server/install/ekid-remote-readiness-wait'
import { readBoundedEkidRemoteRecord } from '../../managed-server/install/ekid-remote-record-file'
import { execEkidRemote } from '../../managed-server/install/ekid-remote-runtime-control'
import {
  EKID_INSTALL_MODEL,
  remoteInstallDirName,
  remoteInstallVersionDirRegex
} from '../../managed-server/install/remote-install-model'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import {
  readWslGuestIdentity,
  wslGuestEkidIncarnation,
  type WslGuestIdentity
} from '../execution/wsl-guest-process-identity'
import type { WslEkidInstanceLockRead } from './wsl-ekid-connect-state-snapshot'

const LOCK_RECORD_MAX_BYTES = 64 * 1024
const UNRECORDED_EKID_CODE = 'wsl_ekid_unrecorded_instance_unverifiable'

export type WslEkidAdoption =
  | { outcome: 'none' }
  | { outcome: 'adopted'; version: string; pid: number; record: EkidActivationRecord }

export class WslEkidUnrecordedInstanceError extends Error {
  readonly code = UNRECORDED_EKID_CODE
  constructor(message: string) {
    super(message)
    this.name = 'WslEkidUnrecordedInstanceError'
  }
}

type LockHolder = { pid: number; version: string }

async function readLiveLockHolder(
  slot: EkidSlotOptions,
  preRead?: WslEkidInstanceLockRead
): Promise<LockHolder | null> {
  const lockPath = joinRemotePath(slot.host, slot.userDataDir, EKID_LOCK_FILE_NAME)
  const read =
    preRead ?? (await readBoundedEkidRemoteRecord(slot, lockPath, LOCK_RECORD_MAX_BYTES))
  const lock = read.state === 'present' ? parseEkidInstanceLockRecord(read.raw) : null
  // Desktop-role or malformed locks identify no ekid to adopt.
  if (!lock || lock.role === 'desktop') {
    return null
  }
  // Adopt only proven-live holders; otherwise let the host's instance lock arbitrate launch.
  // The snapshot's identity counts only if it was read for this same pid.
  const known =
    preRead?.state === 'present' && preRead.holder?.pid === lock.pid ? preRead.holder.guest : null
  return (await lockHolderLiveness(slot, lock, known)) === 'live'
    ? { pid: lock.pid, version: lock.version }
    : null
}

type LockHolderLiveness = 'live' | 'unverifiable' | 'exited'

/** A PID is no identity after a distro restart reuses it: the lock's boot id and start ticks are. */
async function lockHolderLiveness(
  slot: EkidSlotOptions,
  lock: EkidLockRecord,
  known: WslGuestIdentity | null = null
): Promise<LockHolderLiveness> {
  const guest = known ?? (await readWslGuestIdentity(slot.conn, lock.pid))
  if (!guest) {
    return 'unverifiable'
  }
  const incarnation = wslGuestEkidIncarnation(guest)
  // The guest answered, and no process has that PID.
  if (!incarnation) {
    return 'exited'
  }
  // Compare boot IDs case-insensitively because readers normalize them.
  const recorded = lock.bootId ? { ...lock, bootId: lock.bootId.toLowerCase() } : lock
  const verdict = compareEkidProcessIdentity(lock.pid, recorded, {
    incarnation: () => incarnation,
    // Ignore wall-clock starts: guest clocks jump after host sleep.
    startedAtMs: () => null,
    platform: 'linux'
  })
  return verdict === 'matches' ? 'live' : verdict === 'differs' ? 'exited' : 'unverifiable'
}

async function readSlotPid(slot: EkidSlotOptions, version: string): Promise<number | null> {
  const pidFile = joinRemotePath(slot.host, ekidSlotDir(slot, version), EKID_PID_FILENAME)
  const raw = await execEkidRemote(slot, `cat ${quotePosixShell(pidFile)} 2>/dev/null || true`)
  const pid = Number.parseInt(raw.trim(), 10)
  return Number.isSafeInteger(pid) && pid > 0 ? pid : null
}

/** The holder's slot must publish readiness for this pid, from the build installed there. */
async function proveHolderServesItsSlot(slot: EkidSlotOptions, holder: LockHolder): Promise<void> {
  const label = `An ekid (pid ${holder.pid}, ${holder.version}) is running in this distro but is not the recorded one`
  const dirName = remoteInstallDirName(EKID_INSTALL_MODEL, holder.version)
  if (!remoteInstallVersionDirRegex(EKID_INSTALL_MODEL).test(dirName)) {
    throw new WslEkidUnrecordedInstanceError(`${label}, and its version is not a slot name.`)
  }
  const target = await readRemoteEkidManagedStopTarget(slot, holder.version)
  if (target.state !== 'ready' || target.context.instance.pid !== holder.pid) {
    throw new WslEkidUnrecordedInstanceError(
      `${label}, and it cannot be identified: ${target.state === 'refused' ? target.reason : 'its readiness names another process.'}`
    )
  }
  const identity = await resolveEkidSlotIdentity(slot, holder.version)
  const readiness = parseEkidReadinessWaitOutput(
    slot.host,
    await execEkidRemote(slot, readEkidReadinessNowCommand(slot.host, identity.remoteDir))
  )
  const verdict = evaluateEkidActivation(
    readiness.state === 'ready' ? readiness.readiness : null,
    {
      buildHash: identity.buildHash,
      fullVersion: identity.version
    }
  )
  if (verdict.decision === 'reject') {
    throw new WslEkidUnrecordedInstanceError(`${label}, and ${verdict.reason}`)
  }
}

function adoptedRecord(
  record: EkidActivationRecord,
  version: string,
  now: Date
): EkidActivationRecord {
  if (record.active === version) {
    return record
  }
  const { activeAppVersion, previousAppVersion: _previousAppVersion, ...rest } = record
  return {
    ...rest,
    active: version,
    previous: record.active ?? record.previous,
    ...(record.active && activeAppVersion ? { previousAppVersion: activeAppVersion } : {}),
    activatedAt: now.toISOString(),
    // Prelaunch snapshot belongs to another activation; rollback must not restore it.
    snapshot: null
  }
}

/** Adopt lock owners missing from record/pid file only with proof; otherwise refuse rather than launch into an occupied instance lock. */
export async function adoptUnrecordedWslEkid(
  slot: EkidSlotOptions,
  record: EkidActivationRecord,
  now: () => Date = () => new Date(),
  /** This connect's snapshot of the lock; the fenced re-check below always reads the host. */
  preReadLock?: WslEkidInstanceLockRead
): Promise<WslEkidAdoption> {
  const holder = await readLiveLockHolder(slot, preReadLock)
  if (!holder) {
    return { outcome: 'none' }
  }
  if (
    record.active === holder.version &&
    (await readSlotPid(slot, holder.version)) === holder.pid
  ) {
    return { outcome: 'none' }
  }
  await proveHolderServesItsSlot(slot, holder)
  return withEkidActivationLock(
    slot,
    async () => {
      const current = await readEkidActivationRecord(slot)
      if (!sameEkidActivationRecord(current, record)) {
        throw new WslEkidUnrecordedInstanceError(
          'The activation record changed while an unrecorded ekid was being adopted. Retry.'
        )
      }
      if (await readEkidActivationTransaction(slot)) {
        throw new WslEkidUnrecordedInstanceError(
          'An interrupted activation is pending, so an unrecorded ekid cannot be adopted yet.'
        )
      }
      const again = await readLiveLockHolder(slot)
      if (again?.pid !== holder.pid || again.version !== holder.version) {
        throw new WslEkidUnrecordedInstanceError(
          'The unrecorded ekid changed while it was being adopted. Retry.'
        )
      }
      const pidFile = joinRemotePath(
        slot.host,
        ekidSlotDir(slot, holder.version),
        EKID_PID_FILENAME
      )
      await execEkidRemote(
        slot,
        `(umask 077 && printf '%s\\n' ${String(holder.pid)} > ${quotePosixShell(pidFile)})`
      )
      const next = adoptedRecord(current, holder.version, now())
      if (next !== current) {
        await writeEkidActivationRecord(slot, next)
      }
      return {
        outcome: 'adopted' as const,
        version: holder.version,
        pid: holder.pid,
        record: next
      }
    },
    () => {
      throw new WslEkidUnrecordedInstanceError(
        'Another EpsilonKit is changing this distro’s server, so an unrecorded ekid cannot be adopted now.'
      )
    }
  )
}
