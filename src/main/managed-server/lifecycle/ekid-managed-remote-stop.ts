// Readiness and instance-lock records must agree before the slot's own build requests a stop.
import { randomUUID } from 'node:crypto'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  selectEkidSlotEntryCommand,
  selectEkidSlotRuntimeCommand
} from '../install/ekid-remote-runtime'
import { readWindowsEkidSlotEntry } from '../install/ekid-remote-launch-windows'
import {
  parseEkidReadinessWaitOutput,
  readEkidReadinessNowCommand
} from '../install/ekid-remote-readiness-wait'
import { execEkidRemote } from '../install/ekid-remote-runtime-control'
import { readBoundedEkidRemoteRecord } from '../install/ekid-remote-record-file'
import { ekidSlotDir, type EkidSlotOptions } from '../activation/ekid-recovery-slot'
import { isWindowsRemoteHost, joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import {
  ekidWindowsNodeCommandLine,
  ekidWindowsSlotOpCommand,
  readEkidWindowsEncodedAnswer
} from '../install/ekid-remote-windows-node'
import { EKID_WINDOWS_RUNTIME_MARKER } from '../host-state/ekid-windows-host-script'
import { EKID_LOCK_FILE_NAME } from '../../ekid/instance-lock/ekid-instance-lock'
import { parseEkidInstanceLockRecord } from '../../ekid/instance-lock/ekid-instance-lock-record'
import {
  EKID_CANCEL_MANAGED_STOP_FLAG,
  EKID_COMPLETE_MANAGED_STOP_FLAG,
  EKID_MANAGED_STOP_REQUEST_FILE_FLAG,
  EKID_STOP_REQUESTS_CAPABILITY,
  EkidManagedStopCancellationSchema,
  EkidManagedStopCompletionSchema,
  type EkidManagedStopCancellation,
  type EkidManagedStopCompletion,
  type EkidManagedStopContext,
  type EkidManagedStopRequest
} from '../../../shared/remote-runtime/ekid-lifecycle/ekid-stop-request'

const LOCK_RECORD_MAX_BYTES = 64 * 1024

export class EkidManagedStopDispatchExpiredError extends Error {
  constructor() {
    super('The admission fence went stale before the stop could be sent. Ekid keeps serving.')
  }
}

export function createEkidManagedStopRequest(
  context: EkidManagedStopContext,
  transactionId: string,
  admissionDeadline?: number
): EkidManagedStopRequest {
  const request = { ...context, transactionId, retireIdleDaemon: true as const }
  return admissionDeadline === undefined
    ? { ...request, schemaVersion: 1 }
    : { ...request, schemaVersion: 2, admissionDeadline }
}

export type EkidManagedStopTarget =
  | { state: 'ready'; context: EkidManagedStopContext; fencedManagedStop: boolean }
  | { state: 'refused'; verdict: 'unverifiable'; code: string; reason: string }

function refused(code: string, reason: string): EkidManagedStopTarget {
  return { state: 'refused', verdict: 'unverifiable', code, reason }
}

export async function readRemoteEkidManagedStopTarget(
  options: EkidSlotOptions,
  version: string
): Promise<EkidManagedStopTarget> {
  const slotDir = ekidSlotDir(options, version)
  const readiness = parseEkidReadinessWaitOutput(
    options.host,
    await execEkidRemote(options, readEkidReadinessNowCommand(options.host, slotDir))
  )
  if (readiness.state !== 'ready' || !readiness.readiness.health) {
    return refused(
      'ekid_managed_stop_readiness_unverifiable',
      `ekid ${version} has no readable readiness record, so the running instance is unknown.`
    )
  }
  const { health, runtimeId } = readiness.readiness
  if (health.stopRequests !== EKID_STOP_REQUESTS_CAPABILITY) {
    return refused(
      'ekid_managed_stop_unsupported',
      `ekid ${version} predates managed stop requests; it can only be stopped by signal.`
    )
  }
  const lockPath = joinRemotePath(options.host, options.userDataDir, EKID_LOCK_FILE_NAME)
  const lockRead = await readBoundedEkidRemoteRecord(options, lockPath, LOCK_RECORD_MAX_BYTES)
  const lock = lockRead.state === 'present' ? parseEkidInstanceLockRecord(lockRead.raw) : null
  if (!lock || lock.pid !== health.pid || !runtimeId) {
    return refused(
      'ekid_managed_stop_instance_unverifiable',
      `The instance lock does not name the ekid ${version} that published readiness.`
    )
  }
  return {
    state: 'ready',
    fencedManagedStop: health.fencedManagedStop === true,
    context: {
      version,
      runtimeId,
      instance: {
        pid: lock.pid,
        startedAtMs: lock.startedAtMs,
        // Newer slots use boot/start ticks to avoid wall-clock drift; older readers drop them.
        ...(lock.linuxStartTicks && lock.bootId
          ? { linuxStartTicks: lock.linuxStartTicks, bootId: lock.bootId }
          : {}),
        nonce: lock.nonce,
        lockPath
      }
    }
  }
}

export async function completeRemoteEkidManagedStop(
  options: EkidSlotOptions,
  request: EkidManagedStopRequest,
  stillFenced?: () => boolean
): Promise<EkidManagedStopCompletion> {
  const beforeDispatch =
    stillFenced &&
    (() => {
      if (!stillFenced()) {
        throw new EkidManagedStopDispatchExpiredError()
      }
    })
  return EkidManagedStopCompletionSchema.parse(
    await runSlotCommand(options, request, EKID_COMPLETE_MANAGED_STOP_FLAG, beforeDispatch)
  )
}

export async function cancelRemoteEkidManagedStop(
  options: EkidSlotOptions,
  request: EkidManagedStopRequest
): Promise<EkidManagedStopCancellation> {
  return EkidManagedStopCancellationSchema.parse(
    await runSlotCommand(options, request, EKID_CANCEL_MANAGED_STOP_FLAG)
  )
}

// The slot's own build owns its stop-request format.
async function runSlotCommand(
  options: EkidSlotOptions,
  request: EkidManagedStopRequest,
  flag: string,
  beforeDispatch?: () => void
): Promise<unknown> {
  const slotDir = ekidSlotDir(options, request.version)
  const output = isWindowsRemoteHost(options.host)
    ? await runWindowsSlotCommand(options, slotDir, request, flag, beforeDispatch)
    : await execEkidRemote(
        options,
        `${selectEkidSlotRuntimeCommand(options.host, slotDir, options.nodePath)} && ` +
          `${selectEkidSlotEntryCommand(options.host, slotDir)}; ` +
          `unset BUN_BE_BUN BUN_OPTIONS; ` +
          `"$ekid_runtime" \${ekid_entry:+"$ekid_entry"} ${flag} ${quotePosixShell(JSON.stringify(request))}`,
        options.signal,
        beforeDispatch
      )
  const line = output
    .trim()
    .split('\n')
    .findLast((candidate) => candidate.trim().startsWith('{'))
  if (!line) {
    throw new Error('ekid managed stop command returned no verifiable answer')
  }
  const parsed: unknown = JSON.parse(line)
  if (typeof parsed !== 'object' || parsed === null) {
    throw new Error('ekid managed stop command returned no verifiable answer')
  }
  if (!('transactionId' in parsed) || parsed.transactionId !== request.transactionId) {
    throw new Error('ekid managed stop command answered another transaction')
  }
  if (
    request.schemaVersion === 2 &&
    (!('schemaVersion' in parsed) ||
      parsed.schemaVersion !== 2 ||
      !('admissionDeadline' in parsed) ||
      parsed.admissionDeadline !== request.admissionDeadline)
  ) {
    throw new Error('ekid managed stop command did not confirm the admission deadline')
  }
  if (
    request.schemaVersion === 2 &&
    flag === EKID_CANCEL_MANAGED_STOP_FLAG &&
    (!('outcome' in parsed) || (parsed.outcome !== 'canceled' && parsed.outcome !== 'dispatched'))
  ) {
    throw new Error('ekid managed stop command did not confirm the stop decision')
  }
  return parsed
}

// Stage JSON on Windows to avoid two command-line quoting layers.
async function runWindowsSlotCommand(
  options: EkidSlotOptions,
  slotDir: string,
  request: EkidManagedStopRequest,
  flag: string,
  beforeDispatch?: () => void
): Promise<string> {
  const slotAnswer = await execEkidRemote(
    options,
    ekidWindowsSlotOpCommand(options.host, slotDir, 'slot-runtime', [slotDir])
  )
  const runtime = readEkidWindowsEncodedAnswer(slotAnswer, EKID_WINDOWS_RUNTIME_MARKER)
  if (!runtime) {
    throw new Error('The Windows host did not name the runtime this ekid slot needs.')
  }
  const entry = readWindowsEkidSlotEntry(slotAnswer, options.host, slotDir)
  const staged = joinRemotePath(options.host, slotDir, `.ekid-stop-command-${randomUUID()}.json`)
  let removeStaged = true
  try {
    await options.conn.writeFile(staged, JSON.stringify(request), {
      hostPlatform: options.host,
      signal: options.signal
    })
    return await execEkidRemote(
      options,
      ekidWindowsNodeCommandLine(runtime, [
        ...(entry ? [entry] : []),
        flag,
        EKID_MANAGED_STOP_REQUEST_FILE_FLAG,
        staged
      ]),
      options.signal,
      beforeDispatch
    )
  } catch (error) {
    // Unconfirmed commands may still be reading the staged request.
    removeStaged = !isUnconfirmedSshCommandTermination(error)
    throw error
  } finally {
    if (removeStaged) {
      await execEkidRemote(
        options,
        ekidWindowsSlotOpCommand(options.host, slotDir, 'remove-file', [staged])
      ).catch(() => {})
    }
  }
}
