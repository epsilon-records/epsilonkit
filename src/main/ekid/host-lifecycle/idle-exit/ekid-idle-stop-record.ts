// Consume clean idle-stop evidence once; discard failed stops so later crashes cannot inherit it.
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { readNodeFileSyncWithinLimit } from '../../../../shared/file-content/node-bounded-file-reader'
import { writeDurableSecureJsonFile } from '../../../../shared/secure-storage/secure-file'
import {
  EKID_IDLE_STOP_RECORD_FILENAME,
  EkidIdleStopRecordSchema,
  type EkidIdleStopRecord
} from '../../../../shared/remote-runtime/ekid-lifecycle/ekid-idle-exit'
import type { EkidIdleExitEvidence } from './ekid-idle-exit-monitor'
import { hasErrorCode } from '../../../daemon/endpoint/identity/daemon-process-inspection'

const RECORD_MAX_BYTES = 16 * 1024

export function ekidIdleStopRecordPath(userDataPath: string): string {
  return join(userDataPath, EKID_IDLE_STOP_RECORD_FILENAME)
}

export function writeEkidIdleStopRecord(
  userDataPath: string,
  evidence: EkidIdleExitEvidence,
  version: string
): void {
  const record: EkidIdleStopRecord = {
    schemaVersion: 1,
    kind: 'ekid_idle_stop',
    pid: process.pid,
    version,
    quietSince: new Date(evidence.quietSince).toISOString(),
    stoppedAt: new Date(evidence.stoppedAt).toISOString(),
    idleTimeoutMs: evidence.timeoutMs
  }
  if (!writeDurableSecureJsonFile(ekidIdleStopRecordPath(userDataPath), record)) {
    throw new Error('ekid_idle_stop_record_permissions_unconfirmed')
  }
}

export function consumeEkidIdleStopRecord(userDataPath: string): EkidIdleStopRecord | null {
  const path = ekidIdleStopRecordPath(userDataPath)
  let record: EkidIdleStopRecord | null = null
  try {
    const raw = readNodeFileSyncWithinLimit(path, RECORD_MAX_BYTES).buffer.toString('utf8')
    record = EkidIdleStopRecordSchema.parse(JSON.parse(raw))
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) {
      return null
    }
    console.error('[ekid] ignoring an unreadable idle-stop record:', error)
  }
  rmSync(path, { force: true })
  return record
}

export function discardEkidIdleStopRecord(userDataPath: string): void {
  rmSync(ekidIdleStopRecordPath(userDataPath), { force: true })
}
