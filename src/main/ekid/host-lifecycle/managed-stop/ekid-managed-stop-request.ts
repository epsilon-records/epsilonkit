import { createHash } from 'node:crypto'
import { lstatSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { readNodeFileSyncWithinLimit } from '../../../../shared/file-content/node-bounded-file-reader'
import {
  EKID_MANAGED_STOP_REQUEST_MAX_BYTES,
  EKID_MANAGED_STOP_REQUEST_PREFIX,
  EkidManagedStopRequestSchema,
  type EkidManagedStopContext,
  type EkidManagedStopInstance,
  type EkidManagedStopRequest
} from '../../../../shared/remote-runtime/ekid-lifecycle/ekid-stop-request'
import {
  readEkidInstanceLockRecord,
  type EkidLockRecord
} from '../../instance-lock/ekid-instance-lock-record'

/** Nonce-scoped paths prevent requests from addressing a previous instance. */
export function ekidManagedStopRequestPath(instance: EkidManagedStopInstance): string {
  const digest = createHash('sha256').update(instance.nonce).digest('hex')
  return join(dirname(instance.lockPath), `${EKID_MANAGED_STOP_REQUEST_PREFIX}.${digest}`)
}

export function readEkidManagedStopRequest(path: string): EkidManagedStopRequest {
  if (!lstatSync(path).isFile()) {
    throw new Error('ekid_managed_stop_request_not_regular_file')
  }
  const { buffer } = readNodeFileSyncWithinLimit(path, EKID_MANAGED_STOP_REQUEST_MAX_BYTES)
  return EkidManagedStopRequestSchema.parse(JSON.parse(buffer.toString('utf8')))
}

function sameEkidManagedStopInstance(
  left: EkidManagedStopInstance,
  right: Pick<EkidManagedStopInstance, 'pid' | 'startedAtMs' | 'nonce'>
): boolean {
  return (
    left.pid === right.pid && left.startedAtMs === right.startedAtMs && left.nonce === right.nonce
  )
}

export function ekidInstanceLockNames(instance: EkidManagedStopInstance): boolean {
  return readEkidInstanceLockNaming(instance) !== null
}

export function readEkidInstanceLockNaming(
  instance: EkidManagedStopInstance
): EkidLockRecord | null {
  if (!lstatSync(instance.lockPath).isFile()) {
    return null
  }
  const record = readEkidInstanceLockRecord(instance.lockPath)
  return record !== null && sameEkidManagedStopInstance(instance, record) ? record : null
}

export function validateEkidManagedStopRequest(
  context: EkidManagedStopContext,
  requestPath: string
): EkidManagedStopRequest {
  const request = readEkidManagedStopRequest(requestPath)
  if (
    request.version !== context.version ||
    request.runtimeId !== context.runtimeId ||
    // Windows clients and servers may use different separators for the same lock.
    resolve(request.instance.lockPath) !== resolve(context.instance.lockPath) ||
    !sameEkidManagedStopInstance(request.instance, context.instance)
  ) {
    throw new Error('ekid_managed_stop_request_identity_mismatch')
  }
  if (!ekidInstanceLockNames(context.instance)) {
    throw new Error('ekid_managed_stop_instance_lock_changed')
  }
  return request
}
