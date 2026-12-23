// Unreadable activation records must fail closed; treating them as absent could overwrite a live install and its rollback target.
import type { EkidHostTransport } from '../install/ekid-host-transport'
import { RELAY_REMOTE_DIR } from '../install/remote-install-root'
import {
  EKID_ACTIVATION_FILENAME,
  emptyEkidActivationRecord,
  parseEkidActivationRecord,
  parseEkidActivationRecordStrict,
  serializeEkidActivationRecord,
  type EkidActivationReadResult,
  type EkidActivationRecord
} from './ekid-activation-record'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import {
  readBoundedEkidRemoteRecord,
  writeAtomicEkidRemoteRecord
} from '../install/ekid-remote-record-file'

const EKID_ACTIVATION_RECORD_MAX_BYTES = 64 * 1024

type ActivationRecordTarget = {
  conn: EkidHostTransport
  host: RemoteHostPlatform
  remoteHome: string
  signal?: AbortSignal
}

export function ekidActivationPath(host: RemoteHostPlatform, remoteHome: string): string {
  return joinRemotePath(host, remoteHome, RELAY_REMOTE_DIR, EKID_ACTIVATION_FILENAME)
}

async function readActivationRecordState(
  options: ActivationRecordTarget
): Promise<EkidActivationReadResult> {
  const read = await readBoundedEkidRemoteRecord(
    options,
    ekidActivationPath(options.host, options.remoteHome),
    EKID_ACTIVATION_RECORD_MAX_BYTES
  )
  return read.state === 'absent' ? read : parseEkidActivationRecord(read.raw)
}

export async function readEkidActivationRecord(
  options: ActivationRecordTarget
): Promise<EkidActivationRecord> {
  const parsed = await readActivationRecordState(options)
  if (parsed.state === 'ok') {
    return parsed.record
  }
  if (parsed.state === 'unreadable') {
    throw new Error(`Cannot read this host's ekid activation record: ${parsed.reason}`)
  }
  return emptyEkidActivationRecord()
}

/** For a supervisor boot: only a missing file or an explicit null means nothing is active. */
export async function readEkidActivationRecordStrict(
  options: ActivationRecordTarget
): Promise<EkidActivationRecord> {
  const path = ekidActivationPath(options.host, options.remoteHome)
  const read = await readBoundedEkidRemoteRecord(options, path, EKID_ACTIVATION_RECORD_MAX_BYTES)
  if (read.state === 'absent') {
    return emptyEkidActivationRecord()
  }
  const parsed = parseEkidActivationRecordStrict(read.raw)
  if (parsed.state !== 'ok') {
    throw new Error(
      `The activation record at ${path} is malformed (${parsed.state === 'absent' ? 'empty' : parsed.reason}).`
    )
  }
  return parsed.record
}

/** Refuse replacement of unreadable records, including schemas written by newer clients. */
export async function writeEkidActivationRecord(
  options: ActivationRecordTarget,
  record: EkidActivationRecord
): Promise<void> {
  const existing = await readActivationRecordState(options)
  if (existing.state === 'unreadable') {
    throw new Error(`Refusing to overwrite this host's ekid activation record: ${existing.reason}`)
  }
  await writeAtomicEkidRemoteRecord(
    options,
    ekidActivationPath(options.host, options.remoteHome),
    serializeEkidActivationRecord(record)
  )
}
