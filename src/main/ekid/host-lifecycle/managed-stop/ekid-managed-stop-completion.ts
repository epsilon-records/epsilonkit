// Request shutdown without signaling; only kernel identity, owner change or PID absence proves exit.
import { setTimeout as delay } from 'node:timers/promises'
import { writeDurableSecureJsonFile } from '../../../../shared/secure-storage/secure-file'
import {
  EkidManagedStopRequestSchema,
  ekidManagedStopRequestKey,
  type EkidManagedStopInstance,
  type EkidManagedStopRequest,
  type EkidManagedStopVerdict
} from '../../../../shared/remote-runtime/ekid-lifecycle/ekid-stop-request'
import {
  compareEkidProcessIdentity,
  recordedEkidProcessIncarnation,
  type EkidProcessIdentityReaders,
  type EkidRecordedIdentity
} from '../../instance-lock/ekid-process-start-time'
import { getPsProcessIdentityAsync } from '../../../daemon/endpoint/identity/daemon-process-identity-query'
import {
  hasErrorCode,
  inspectProcessSignal
} from '../../../daemon/endpoint/identity/daemon-process-inspection'
import { persistEkidCompletedStopReceipt } from './ekid-completed-stop-receipt'
import { readEkidManagedStopDecision } from './ekid-managed-stop-decision'
import { withdrawEkidManagedStopRequest } from './ekid-managed-stop-cancellation'
import {
  ekidInstanceLockNames,
  ekidManagedStopRequestPath,
  readEkidInstanceLockNaming,
  readEkidManagedStopRequest
} from './ekid-managed-stop-request'
import {
  EKID_STOP_COMPLETION_POLL_ATTEMPTS,
  EKID_STOP_COMPLETION_POLL_MS
} from './ekid-stop-deadlines'

type EkidProcessProbe = (pid: number) => 'alive' | 'missing' | 'unverifiable'

export type EkidManagedStopCompletionOptions = EkidProcessIdentityReaders & {
  probeProcess?: EkidProcessProbe
  sleep?: () => Promise<void>
  attempts?: number
  now?: () => Date
}

function defaultProbe(pid: number): ReturnType<EkidProcessProbe> {
  const signal = inspectProcessSignal(pid)
  // EPERM proves some process holds the PID; it cannot prove ours exited.
  return signal === 'occupied' ? 'alive' : signal === 'missing' ? 'missing' : 'unverifiable'
}

async function observeInstance(
  instance: EkidManagedStopInstance,
  recorded: EkidRecordedIdentity,
  options: EkidManagedStopCompletionOptions
): Promise<EkidManagedStopVerdict> {
  const probe = (options.probeProcess ?? defaultProbe)(instance.pid)
  if (probe !== 'alive') {
    return probe === 'missing' ? 'exited' : 'unverifiable'
  }
  // macOS reads start time by forking setuid ps: run it async so polls never block this loop.
  // Linux procfs, Windows kernel reads and recorded incarnations stay with the sync readers.
  const startedAtMs =
    process.platform !== 'darwin' ||
    options.startedAtMs ||
    recordedEkidProcessIncarnation(recorded)
      ? undefined
      : ((await getPsProcessIdentityAsync(instance.pid))?.startedAtMs ?? null)
  // Wall-clock drift alone cannot prove PID reuse.
  const identity = compareEkidProcessIdentity(
    instance.pid,
    recorded,
    startedAtMs === undefined ? options : { ...options, startedAtMs: () => startedAtMs }
  )
  return identity === 'differs' ? 'exited' : identity === 'unproven' ? 'unverifiable' : 'live'
}

/** Recover incarnation data from the lock for older clients that omit it. */
function recordedIdentity(instance: EkidManagedStopInstance): EkidRecordedIdentity {
  if (recordedEkidProcessIncarnation(instance)) {
    return instance
  }
  let record: EkidRecordedIdentity | null = null
  try {
    record = readEkidInstanceLockNaming(instance)
  } catch {
    return instance
  }
  if (!record) {
    return instance
  }
  return { ...instance, ...recordedEkidProcessIncarnation(record), identity: record.identity }
}

export async function completeEkidManagedStop(
  input: EkidManagedStopRequest,
  options: EkidManagedStopCompletionOptions = {}
): Promise<EkidManagedStopVerdict> {
  const request = EkidManagedStopRequestSchema.parse(input)
  const attempts = options.attempts ?? EKID_STOP_COMPLETION_POLL_ATTEMPTS
  if (!Number.isSafeInteger(attempts) || attempts < 1 || attempts > 240) {
    throw new Error('ekid_managed_stop_invalid_attempts')
  }
  const completed = (): 'exited' => {
    persistEkidCompletedStopReceipt(request, (options.now ?? (() => new Date()))())
    return 'exited'
  }
  const recorded = recordedIdentity(request.instance)
  let verdict = await observeInstance(request.instance, recorded, options)
  if (verdict !== 'live') {
    return verdict === 'exited' ? completed() : verdict
  }
  if (!lockStillNamesInstance(request.instance)) {
    // A live process that relinquished its lock is no longer ours to address.
    return 'unverifiable'
  }
  if (readEkidManagedStopDecision(request) === 'canceled') {
    return 'live'
  }
  const requestPath = ekidManagedStopRequestPath(request.instance)
  if (!existingRequestMatches(requestPath, request)) {
    return 'unverifiable'
  }
  if (!writeDurableSecureJsonFile(requestPath, request)) {
    throw new Error('ekid_managed_stop_request_permissions_unconfirmed')
  }
  // A cancel between the first check and write had no request file to remove.
  if (readEkidManagedStopDecision(request) === 'canceled') {
    withdrawEkidManagedStopRequest(request)
    return 'live'
  }
  for (let attempt = 0; attempt < attempts; attempt++) {
    await (options.sleep ?? (() => delay(EKID_STOP_COMPLETION_POLL_MS)))()
    verdict = await observeInstance(request.instance, recorded, options)
    if (verdict !== 'live') {
      return verdict === 'exited' ? completed() : verdict
    }
  }
  return 'live'
}

function lockStillNamesInstance(instance: EkidManagedStopInstance): boolean {
  try {
    return ekidInstanceLockNames(instance)
  } catch {
    return false
  }
}

function existingRequestMatches(path: string, request: EkidManagedStopRequest): boolean {
  try {
    return (
      ekidManagedStopRequestKey(readEkidManagedStopRequest(path)) ===
      ekidManagedStopRequestKey(request)
    )
  } catch (error) {
    return hasErrorCode(error, 'ENOENT')
  }
}
